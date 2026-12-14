-- supabase/migrations/20261214100000_campus_bot_page.sql — The Campus Bot page, PR 1 (owner approval, 13 December 2026):
-- a student's saved chats about their courses, answered from each course's study guide.
--
-- What this adds; nothing else changes:
--   * private.campus_bot_settings.course_chat_enabled, off by default, read through public.get_campus_bot_page() and
--     switched with admin_set_campus_bot_feature('course-chat', ...). get_campus_bot_features is unchanged: its reader
--     (lib/campus-bot/features.ts) parses it strictly, so one more key there would switch every feature off.
--   * private.campus_bot_chats and private.campus_bot_chat_messages: saved chats. Row security on, no policy, and no API
--     role holds a privilege; a student reaches their own chats only through the functions below.
--   * private.campus_bot_replies.chat_id: the chat a course chat request belongs to. Deliberately no foreign key, so
--     deleting a chat never touches usage. Course chat rows stay feature 'chat', so every window, the free pass count,
--     the daily count, the one-reply-at-a-time rule and failed tries per day stay shared with Ask Campus Bot. Only the
--     rule that a chat row names a topic relaxes.
--   * public.begin_campus_bot_course_chat and public.finish_campus_bot_course_chat (service role) repeat
--     begin_campus_bot_chat (20261127300000) and finish_campus_bot_chat (20261124100000) step by step, with the same
--     helpers, settings, model and caps (the 'chat' step). They differ in three ways: an exam open in any course stops
--     them (owner decision D3); the course must be one the student can read now (the free pass's pinned topic stays
--     Ask's); and the saved-chat caps (owner decision D5) are checked before anything is reserved.
--   * public.list_my_campus_bot_chats, get_my_campus_bot_chat and delete_my_campus_bot_chat (authenticated).
--   * private.campus_bot_chat_keep (with owner decision D4's 30-day grace) and the daily job
--     private.purge_campus_bot_chats.

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. The switch.
-- ---------------------------------------------------------------------------------------------------------------------
alter table private.campus_bot_settings add column course_chat_enabled boolean not null default false;

-- What the menu and the page read: whether the Campus Bot page is switched on.
create function public.get_campus_bot_page() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('course_chat', s.course_chat_enabled) from private.campus_bot_settings s;
$$;

-- 20261117100000's function, with 'course-chat' added.
create or replace function public.admin_set_campus_bot_feature(p_feature text, p_enabled boolean, p_actor text,
  p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_before boolean;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_feature is null or p_feature not in ('explain', 'ask', 'topic-sets', 'course-chat') or p_enabled is null then
    raise exception 'Name the feature (explain, ask, topic-sets or course-chat) and its state' using errcode = '22023';
  end if;
  select case p_feature when 'explain' then explain_enabled when 'ask' then ask_enabled
      when 'topic-sets' then topic_sets_enabled else course_chat_enabled end
    into strict v_before from private.campus_bot_settings for update;
  if v_before = p_enabled then
    return jsonb_build_object('state', 'unchanged', 'feature', p_feature, 'enabled', p_enabled);
  end if;
  update private.campus_bot_settings
    set explain_enabled = case when p_feature = 'explain' then p_enabled else explain_enabled end,
      ask_enabled = case when p_feature = 'ask' then p_enabled else ask_enabled end,
      topic_sets_enabled = case when p_feature = 'topic-sets' then p_enabled else topic_sets_enabled end,
      course_chat_enabled = case when p_feature = 'course-chat' then p_enabled else course_chat_enabled end,
      updated_at = now(), updated_by = left('operator:' || btrim(p_actor), 120)
    where singleton;
  perform private.log_entitlement_event(null, null, 'campus-bot.feature-changed',
    left('operator:' || btrim(p_actor), 120),
    jsonb_build_object('reason', btrim(p_reason), 'feature', p_feature, 'enabled', p_enabled));
  return jsonb_build_object('state', 'changed', 'feature', p_feature, 'enabled', p_enabled);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Saved chats.
-- ---------------------------------------------------------------------------------------------------------------------
-- A chat is made by the server for a student's first message and stays hidden (no title, no messages) until that
-- message is answered. Ids are the server's, so a deleted chat can never come back.
create table private.campus_bot_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete restrict,
  -- The first message as saved, cut to 60 characters.
  title text check (char_length(title) between 1 and 60),
  -- Messages of both sides: at most 100 (owner decision D5).
  message_count integer not null default 0 check (message_count between 0 and 100),
  last_message_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  constraint campus_bot_chats_shown_check check ((message_count > 0) = (title is not null)
    and (message_count > 0) = (last_message_at is not null))
);
create index campus_bot_chats_course_idx on private.campus_bot_chats (user_id, course_id, last_message_at desc);
create index campus_bot_chats_age_idx on private.campus_bot_chats (last_message_at) where message_count > 0;
create index campus_bot_chats_empty_idx on private.campus_bot_chats (created_at) where message_count = 0;

-- The student's message as it was sent (cleaned: emails and phone numbers removed), or Campus Bot's reply as it was
-- shown. Never the answer to a check question.
create table private.campus_bot_chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references private.campus_bot_chats (id) on delete cascade,
  seq integer not null check (seq between 1 and 100),
  role text not null check (role in ('student', 'bot')),
  -- A reply's text; '' for flashcards, which are all in "reply".
  text text not null check (char_length(text) <= 4000),
  -- Campus Bot's reply apart from its text: {"in_notes", "verdict", "check", "memory_trick"}, or {"cards"}.
  reply jsonb check (reply is null or jsonb_typeof(reply) = 'object'),
  -- The study guide passages a reply drew on, as the server checked them:
  -- [{"kind": "guide", "item_id", "ordinal", "topic_number", "lesson"}], at most three.
  sources jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) <= 3),
  request_id uuid not null,
  -- The study guide topic the request was about, when it named one. Not linked: every use checks it again.
  topic_item_id uuid,
  mode text check (mode in ('reading', 'practising')),
  action text check (action in ('explain-again', 'flashcards', 'explain-topic')),
  prompt_version text check (char_length(prompt_version) between 1 and 60),
  model text check (char_length(model) between 1 and 80),
  created_at timestamptz not null default clock_timestamp(),
  constraint campus_bot_chat_messages_seq_key unique (chat_id, seq),
  -- Each request is saved once per chat.
  constraint campus_bot_chat_messages_request_key unique (chat_id, request_id, role),
  constraint campus_bot_chat_messages_shape_check check (case role
    when 'student' then reply is null and sources = '[]'::jsonb and char_length(btrim(text)) between 1 and 600
      and prompt_version is null and model is null
    else reply is not null and (reply ? 'cards') = (text = '') and mode is null and action is null end)
);

alter table private.campus_bot_chats enable row level security;
alter table private.campus_bot_chat_messages enable row level security;
revoke all on table private.campus_bot_chats, private.campus_bot_chat_messages
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Usage rows of a course chat.
-- ---------------------------------------------------------------------------------------------------------------------
alter table private.campus_bot_replies add column chat_id uuid;
alter table private.campus_bot_replies drop constraint campus_bot_replies_topic_check,
  add constraint campus_bot_replies_topic_check check ((feature = 'chat') = (item_id is not null or chat_id is not null)),
  -- A course chat reply is saved in its chat, never kept here.
  add constraint campus_bot_replies_chat_check check (chat_id is null or (feature = 'chat' and reply is null));
create index campus_bot_replies_chat_idx on private.campus_bot_replies (chat_id, state) where chat_id is not null;

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. What a course chat reads.
-- ---------------------------------------------------------------------------------------------------------------------
-- A course's best passages for a message: first up to two passages the last reply drew on (p_sticky, so a follow-up
-- such as "why?" keeps its context), then the p_limit passages that best match p_query, ranked as private.note_search
-- ranks them (both sides stemmed, any word may match), within p_max_chars (the first passage always). Nothing matched
-- and nothing sticky: no rows.
create function private.campus_bot_course_passages(p_course uuid, p_query text, p_sticky jsonb, p_limit integer,
  p_max_chars integer)
returns table (place integer, item_id uuid, ordinal integer, topic_number integer, topic_title text, heading text,
  body text)
language sql stable security definer set search_path = '' as $$
  with notes as (
    select i.id, (row_number() over (order by i.position nulls last, i.created_at, i.id))::integer as topic_number,
      r.payload ->> 'title' as topic_title
    from public.managed_content_items i
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
    where i.course_id = p_course and i.kind = 'note' and i.published_revision is not null
  ), query as (
    select private.tsquery_or(plainto_tsquery('simple'::regconfig, l.lexeme)) as q
    from (
      select w.lexeme from unnest(to_tsvector('english'::regconfig, left(coalesce(p_query, ''), 6000))) w
      order by w.lexeme limit 120
    ) l
  ), sticky as (
    select (s.value ->> 'item_id')::uuid as item_id, (s.value ->> 'ordinal')::integer as ordinal, s.n
    from jsonb_array_elements(case when jsonb_typeof(p_sticky) = 'array' then p_sticky else '[]'::jsonb end)
      with ordinality as s(value, n)
    where s.n <= 2 and jsonb_typeof(s.value) = 'object'
      and coalesce(s.value ->> 'item_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and coalesce(s.value ->> 'ordinal', '') ~ '^[0-9]{1,4}$'
  ), ranked as (
    select n.id as item_id, n.topic_number, n.topic_title, p.ordinal, p.heading, p.body, st.n as sticky,
      coalesce(ts_rank_cd(p.search, query.q, 32), 0) as rank
    from private.note_passages p
    join notes n on n.id = p.item_id
    cross join query
    left join sticky st on st.item_id = p.item_id and st.ordinal = p.ordinal
  ), picked as (
    select ranked.*,
      row_number() over (partition by ranked.sticky is null
        order by ranked.sticky, ranked.rank desc, ranked.topic_number, ranked.ordinal) as within
    from ranked
    where ranked.sticky is not null or ranked.rank > 0
  ), chosen as (
    select picked.*,
      (row_number() over (order by picked.sticky nulls last, picked.rank desc, picked.topic_number, picked.ordinal))
        ::integer as place,
      sum(char_length(picked.body)) over (order by picked.sticky nulls last, picked.rank desc, picked.topic_number,
        picked.ordinal) as running
    from picked
    where picked.sticky is not null or picked.within <= greatest(p_limit, 1)
  )
  select chosen.place, chosen.item_id, chosen.ordinal, chosen.topic_number, chosen.topic_title, chosen.heading,
    chosen.body
  from chosen
  where chosen.place = 1 or chosen.running <= p_max_chars
  order by chosen.place;
$$;

-- An exam is open for this student in any course (owner decision D3): a practice exam, or the free pass exam. Outside
-- the study guide, a course chat gives a short general answer, so a block on one course alone would leave a gap.
create function private.campus_bot_any_exam_open(p_user uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quiz_attempts a where a.user_id = p_user
      and a.status = 'in_progress' and a.mode = 'exam' and a.deadline_at > p_at)
    or exists (select 1 from private.discovery_previews p where p.user_id = p_user
      and p.kind = 'cbt' and p.submitted_at is null and p.deadline_at > p_at);
$$;

-- How long this student's chats are kept after their last message: 12 months with a paid Plus plan, 6 months with a
-- paid Standard plan or free access (Early Access), 90 days otherwise (Free, the free pass, testers). A plan keeps its
-- period for 30 days after it ends (owner decision D4). A paid plan still waiting for its semester counts as current,
-- and a revoked one never counts. It does not use private.campus_bot_plan, which needs the student's current course
-- scope: a department change must never cut a student's chats short.
create function private.campus_bot_chat_keep(p_user uuid, p_at timestamptz) returns interval
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when bool_or(g.source = 'paid' and g.campus_bot_tier = 'plus') then interval '12 months'
      else interval '6 months' end
    from public.entitlement_grants g
    where g.user_id = p_user and g.revoked_at is null
      and ((g.source = 'paid' and g.order_id is not null
          and coalesce(private.grant_effective_end(g), g.ends_at) + interval '30 days' > p_at)
        or (g.source = 'early_access' and g.ends_at + interval '30 days' > p_at))
    having count(*) > 0), interval '90 days');
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Sending a message: admission.
-- ---------------------------------------------------------------------------------------------------------------------
-- begin_campus_bot_chat's steps in its order, with the same helpers. p_chat_id is the chat being continued (null: a new
-- chat); p_item_id the study guide topic a starter or a reply's button names (null: the whole course); p_query the
-- student's cleaned message, used only to find passages. The history (6 or 12 messages, as Ask's) comes from the chat
-- itself, never from the browser.
create function public.begin_campus_bot_course_chat(p_session_id uuid, p_request_id uuid, p_course_id uuid,
  p_chat_id uuid, p_item_id uuid, p_query text, p_generate boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_settings private.campus_bot_settings;
  v_existing private.campus_bot_replies;
  v_chat private.campus_bot_chats;
  v_session private.campus_bot_windows;
  v_week private.campus_bot_windows;
  v_topic_state text;
  v_topic_number integer;
  v_title text;
  v_passages jsonb;
  v_history jsonb;
  v_history_messages integer;
  v_previous text;
  v_sticky jsonb;
  v_now timestamptz;
  v_refill_at timestamptz;
  v_mode text;
  v_source text;
  v_grant uuid;
  v_session_hours integer;
  v_session_tokens integer;
  v_week_days integer;
  v_week_tokens integer;
  v_weight integer;
  v_model text;
  v_provider_model text;
  v_price_weight integer;
  v_read_max integer;
  v_written_max integer;
  v_reserved bigint;
  v_left bigint;
  v_used integer;
  v_rows integer;
  v_reply uuid;
  v_course_code text;
  v_course_title text;
begin
  if p_session_id is null or p_request_id is null or p_course_id is null or p_generate is null
      or char_length(coalesce(p_query, '')) > 2000 then
    raise exception 'Invalid chat request' using errcode = '22023';
  end if;
  v_user := private.open_course_session_write(p_session_id);
  if v_user is null then return jsonb_build_object('state', 'signed-out'); end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-practice-generation:' || v_user::text, 0));
  perform private.bind_pending_course_grants(v_user);
  perform 1 from private.campus_bot_windows where user_id = v_user order by id for update;
  select * into strict v_settings from private.campus_bot_settings;
  if private.course_session_user(p_session_id) is distinct from v_user then
    return jsonb_build_object('state', 'signed-out');
  end if;
  if not v_settings.course_chat_enabled then return jsonb_build_object('state', 'disabled'); end if;

  select coalesce(max(r.at), '-infinity'::timestamptz) into v_refill_at
    from private.campus_bot_refills r where r.user_id = v_user or r.user_id is null;
  v_now := greatest(clock_timestamp(), v_refill_at + interval '1 microsecond');
  perform private.release_abandoned_campus_bot_replies(v_user, v_now);
  update private.campus_bot_replies set reply = null
    where user_id = v_user and reply is not null and reply_expires_at <= v_now;

  -- The chat being continued: this student's, about this course, and shown. Deleted, or never theirs: one answer.
  if p_chat_id is not null then
    select * into v_chat from private.campus_bot_chats c where c.id = p_chat_id and c.user_id = v_user for update;
    if v_chat.id is null or v_chat.message_count = 0 then return jsonb_build_object('state', 'chat-deleted'); end if;
    if v_chat.course_id <> p_course_id then return jsonb_build_object('state', 'not-found'); end if;
  end if;

  -- The course: one with a study guide, that this student can read now (the study guide's own rule).
  if not exists (select 1 from private.note_passages p where p.course_id = p_course_id) then
    return jsonb_build_object('state', 'not-found');
  end if;
  if not private.can_read_course_content(v_user, p_course_id) then
    return jsonb_build_object('state', 'locked');
  end if;
  -- A topic, when the request names one: one of this course's study guide topics, by the rule Ask shares.
  if p_item_id is not null then
    select t.state, t.title, t.number into v_topic_state, v_title, v_topic_number
      from private.campus_bot_topic_context(v_user, p_course_id, p_item_id, v_now, 1) t;
    if v_topic_state is distinct from 'ready' then
      return jsonb_build_object('state', coalesce(v_topic_state, 'not-found'));
    end if;
  end if;

  -- Not while an exam is open in any course.
  if private.campus_bot_any_exam_open(v_user, v_now) then
    return jsonb_build_object('state', 'exam-open');
  end if;

  select f.mode, f.source, f.grant_id, f.session_hours, f.session_tokens, f.week_days, f.week_tokens,
      f.written_token_weight
    into v_mode, v_source, v_grant, v_session_hours, v_session_tokens, v_week_days, v_week_tokens, v_weight
    from private.campus_bot_reply_funding(v_user, v_now) f;
  if v_mode is null then return jsonb_build_object('state', 'not-entitled'); end if;

  -- The same message again, only after every check above, so a retry gets what a new message would. It is bound to
  -- its course and chat; an Ask Campus Bot request is not this function's. Still being answered: wait. Answered: it is
  -- saved in its chat, which the page reloads, free.
  select * into v_existing from private.campus_bot_replies
    where user_id = v_user and request_id = p_request_id and state <> 'released';
  if v_existing.id is not null and (v_existing.chat_id is null or v_existing.course_id <> p_course_id
      or v_existing.chat_id <> coalesce(p_chat_id, v_existing.chat_id)) then
    return jsonb_build_object('state', 'not-found');
  end if;
  if v_existing.id is not null and v_existing.state = 'reserved' then return jsonb_build_object('state', 'busy'); end if;
  if v_existing.id is not null then
    return case when exists (select 1 from private.campus_bot_chats c where c.id = v_existing.chat_id
        and c.user_id = v_user and c.message_count > 0)
      then jsonb_build_object('state', 'saved', 'chat_id', v_existing.chat_id)
      else jsonb_build_object('state', 'chat-deleted') end;
  end if;
  if not p_generate then return jsonb_build_object('state', 'disabled'); end if;

  -- The saved-chat caps (owner decision D5), before anything is reserved: reaching one costs nothing.
  if v_chat.id is not null and v_chat.message_count + 2 > 100 then
    return jsonb_build_object('state', 'chat-full');
  end if;
  if v_chat.id is null and (select count(*) from private.campus_bot_chats c where c.user_id = v_user
      and c.course_id = p_course_id and c.message_count > 0) >= 50 then
    return jsonb_build_object('state', 'course-full');
  end if;
  if (select coalesce(sum(c.message_count), 0) from private.campus_bot_chats c where c.user_id = v_user) + 2 > 5000 then
    return jsonb_build_object('state', 'saved-full');
  end if;

  if exists (select 1 from private.campus_bot_replies
      where user_id = v_user and feature = 'chat' and state = 'reserved') then
    return jsonb_build_object('state', 'busy');
  end if;
  if (select count(*) from private.campus_bot_replies where user_id = v_user and state = 'released'
        and reserved_at >= date_trunc('day', v_now at time zone 'utc') at time zone 'utc')
      >= v_settings.reply_undelivered_per_day then
    return jsonb_build_object('state', 'undelivered-limit');
  end if;

  select m.model, m.provider_model, m.price_weight into v_model, v_provider_model, v_price_weight
    from private.campus_bot_models m where m.model = v_settings.writing_model;
  select c.read_tokens_max, c.written_tokens_max into v_read_max, v_written_max
    from private.campus_bot_request_caps c where c.step = 'chat';
  if v_provider_model is null or v_read_max is null then return jsonb_build_object('state', 'capacity'); end if;

  if v_mode = 'tokens' then
    v_reserved := (v_read_max + v_weight::bigint * v_written_max) * v_price_weight;
    select * into v_session from private.campus_bot_open_window(v_user, 'session', v_now, v_refill_at);
    select * into v_week from private.campus_bot_open_window(v_user, 'week', v_now, v_refill_at);
    select v_session_tokens - u.used - u.in_flight into v_left from private.campus_bot_window_use(v_session.id) u;
    if v_left < v_reserved then
      return jsonb_build_object('state', 'session-limit', 'resets_at', v_session.ends_at);
    end if;
    select v_week_tokens - u.used - u.in_flight into v_left from private.campus_bot_window_use(v_week.id) u;
    if v_left < v_reserved then
      return jsonb_build_object('state', 'week-limit', 'resets_at', v_week.ends_at);
    end if;
  elsif v_mode = 'tester' then
    v_reserved := (v_read_max + v_weight::bigint * v_written_max) * v_price_weight;
    if private.tester_cap_left(v_user, v_now) < v_reserved then
      return jsonb_build_object('state', 'session-limit', 'resets_at', private.tester_day_end(v_now));
    end if;
  else
    select count(*) into v_used from private.campus_bot_replies r
      where r.funding_grant_id = v_grant and r.feature = 'chat' and (r.state = 'consumed' or (r.state = 'reserved'
        and r.reserved_at > v_now - make_interval(secs => v_settings.reply_reservation_seconds)));
    if v_used >= v_settings.pass_chat_messages then return jsonb_build_object('state', 'pass-limit'); end if;
  end if;

  insert into private.campus_bot_reply_days as d (day, feature, admitted)
    select (v_now at time zone 'utc')::date, 'chat', 1 where v_settings.daily_chat_messages > 0
    on conflict (day, feature) do update set admitted = d.admitted + 1
      where d.admitted < v_settings.daily_chat_messages;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return jsonb_build_object('state', 'capacity'); end if;

  if v_mode = 'tokens' then
    if v_session.id is null then
      insert into private.campus_bot_windows (user_id, kind, starts_at, ends_at)
        values (v_user, 'session', v_now, v_now + make_interval(hours => v_session_hours)) returning * into v_session;
    end if;
    if v_week.id is null then
      insert into private.campus_bot_windows (user_id, kind, starts_at, ends_at)
        values (v_user, 'week', v_now, v_now + make_interval(days => v_week_days)) returning * into v_week;
    end if;
  end if;
  if v_chat.id is null then
    insert into private.campus_bot_chats (user_id, course_id) values (v_user, p_course_id) returning * into v_chat;
  end if;
  insert into private.campus_bot_replies (user_id, feature, request_id, item_id, chat_id, course_id, funding_source,
      funding_grant_id, session_window_id, week_window_id, reserved_tokens, model, provider_model, price_weight,
      written_token_weight, read_tokens_max, written_tokens_max, reserved_at)
    values (v_user, 'chat', p_request_id, p_item_id, v_chat.id, p_course_id, v_source, v_grant, v_session.id,
      v_week.id, v_reserved, v_model, v_provider_model, v_price_weight, v_weight, v_read_max, v_written_max, v_now)
    returning id into v_reply;

  -- The chat so far, as Ask sends it: the last 6 or 12 messages, never flashcards or the message that asked for them.
  v_history_messages := case when v_mode = 'tester' or exists (
    select 1 from public.entitlement_grants g where g.id = v_grant and g.campus_bot_tier = 'plus') then 12 else 6 end;
  select coalesce(jsonb_agg(jsonb_build_object('role', h.role, 'text', h.text)
      || case when h.role = 'bot' and jsonb_typeof(h.reply -> 'check') = 'string'
        then jsonb_build_object('check', h.reply ->> 'check') else '{}'::jsonb end order by h.seq), '[]'::jsonb)
    into v_history
    from (select m.seq, m.role, m.text, m.reply from private.campus_bot_chat_messages m
      where m.chat_id = v_chat.id and m.action is distinct from 'flashcards' and not coalesce(m.reply ? 'cards', false)
      order by m.seq desc limit v_history_messages) h;

  if p_item_id is not null then
    -- A topic: the whole topic, as Ask sends it.
    select coalesce(jsonb_agg(jsonb_build_object('item_id', p_item_id, 'ordinal', t.ordinal,
        'topic_number', v_topic_number, 'topic_title', v_title, 'heading', t.heading, 'body', t.body)
        order by t.ordinal), '[]'::jsonb)
      into v_passages
      from (select p.ordinal, p.heading, p.body, row_number() over (order by p.ordinal) as place,
          sum(char_length(p.body)) over (order by p.ordinal) as running
        from private.note_passages p where p.item_id = p_item_id) t
      where t.place = 1 or t.running <= 36000;
  else
    -- The whole course: the passages that best match this message and the student's previous one, after up to two the
    -- last reply drew on. 8 passages within 12,000 characters.
    select m.text into v_previous from private.campus_bot_chat_messages m
      where m.chat_id = v_chat.id and m.role = 'student' and m.action is null order by m.seq desc limit 1;
    select m.sources into v_sticky from private.campus_bot_chat_messages m
      where m.chat_id = v_chat.id and m.role = 'bot' order by m.seq desc limit 1;
    select coalesce(jsonb_agg(jsonb_build_object('item_id', c.item_id, 'ordinal', c.ordinal,
        'topic_number', c.topic_number, 'topic_title', c.topic_title, 'heading', c.heading, 'body', c.body)
        order by c.place), '[]'::jsonb)
      into v_passages
      from private.campus_bot_course_passages(p_course_id, concat_ws(' ', p_query, v_previous), v_sticky, 8, 12000) c;
  end if;

  select c.course_code, c.display_title into v_course_code, v_course_title
    from public.institutional_courses c where c.repository_course_id = p_course_id;
  return jsonb_build_object('state', 'started', 'reply_id', v_reply, 'chat_id', v_chat.id, 'model', v_provider_model,
    'max_input_tokens', v_read_max, 'max_output_tokens', v_written_max, 'history', v_history,
    'reservation_seconds', v_settings.reply_reservation_seconds,
    'course', jsonb_build_object('code', v_course_code, 'title', v_course_title),
    'topic', case when p_item_id is null then null
      else jsonb_build_object('item_id', p_item_id, 'number', v_topic_number, 'title', v_title) end,
    'passages', v_passages)
    || case when v_mode = 'tester' then jsonb_build_object('funding', 'tester') else '{}'::jsonb end;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Sending a message: settlement.
-- ---------------------------------------------------------------------------------------------------------------------
-- finish_campus_bot_chat's checks and charge, then the chat: the student's message and the reply are saved together,
-- in order, under the chat's lock. A chat deleted meanwhile saves nothing and charges nothing. A new chat whose first
-- message failed is removed. p_message is the student's turn as the page shows it (what they typed, or a button's
-- words), cleaned by the server; p_sources the passages the reply drew on, as the server checked them.
create function public.finish_campus_bot_course_chat(p_user_id uuid, p_reply_id uuid, p_outcome text, p_message text,
  p_action text, p_mode text, p_reply jsonb, p_sources jsonb, p_prompt_version text, p_usage jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_reply private.campus_bot_replies;
  v_chat private.campus_bot_chats;
  v_outcome text := p_outcome;
  v_now timestamptz;
  v_read bigint;
  v_written bigint;
  v_flashcards boolean := p_reply is not null and jsonb_typeof(p_reply) = 'object' and p_reply ? 'cards';
  v_sources jsonb := coalesce(p_sources, '[]'::jsonb);
begin
  if p_user_id is null or p_reply_id is null or p_outcome is null or p_outcome not in ('answered', 'failed')
      or (p_outcome = 'answered') <> (p_reply is not null)
      or (p_reply is not null and jsonb_typeof(p_reply) <> 'object')
      or (p_usage is not null and jsonb_typeof(p_usage) <> 'object')
      or (p_action is not null and p_action not in ('explain-again', 'flashcards', 'explain-topic'))
      or (p_mode is not null and p_mode not in ('reading', 'practising'))
      or (p_outcome = 'answered' and (p_message is null or char_length(btrim(p_message)) not between 1 and 600
        or p_prompt_version is null or char_length(p_prompt_version) not between 1 and 60))
      or jsonb_typeof(v_sources) <> 'array' or jsonb_array_length(v_sources) > 3 then
    raise exception 'Invalid chat result' using errcode = '22023';
  end if;
  -- Flashcards, exactly as finish_campus_bot_chat holds them: {"cards": [...]}, 4 to 10 cards of {"term", "meaning"}.
  if v_flashcards and (jsonb_typeof(p_reply -> 'cards') is distinct from 'array'
      or p_reply - 'cards' <> '{}'::jsonb
      or jsonb_array_length(case when jsonb_typeof(p_reply -> 'cards') = 'array' then p_reply -> 'cards'
        else '[]'::jsonb end) not between 4 and 10
      or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_reply -> 'cards') = 'array'
          then p_reply -> 'cards' else '[]'::jsonb end) c(card)
        where case when jsonb_typeof(c.card) is distinct from 'object' then true
          else c.card - 'term' - 'meaning' <> '{}'::jsonb
            or jsonb_typeof(c.card -> 'term') is distinct from 'string'
            or jsonb_typeof(c.card -> 'meaning') is distinct from 'string'
            or char_length(c.card ->> 'term') not between 1 and 80 or btrim(c.card ->> 'term') = ''
            or char_length(c.card ->> 'meaning') not between 1 and 200 or btrim(c.card ->> 'meaning') = '' end)) then
    raise exception 'Invalid chat result' using errcode = '22023';
  end if;
  -- A reply: its text, whether it comes from the study guide, how an answer was marked, and the check question and
  -- memory trick shown with it (each null when there is none). Every key present, nothing else: never the answer.
  if p_reply is not null and not v_flashcards and (jsonb_typeof(p_reply -> 'text') is distinct from 'string'
      or char_length(btrim(p_reply ->> 'text')) not between 1 and 4000
      or jsonb_typeof(p_reply -> 'in_notes') is distinct from 'boolean'
      or jsonb_typeof(p_reply -> 'verdict') is distinct from 'string'
      or (p_reply ->> 'verdict') not in ('correct', 'not-quite', 'none')
      or coalesce(jsonb_typeof(p_reply -> 'check'), 'missing') not in ('string', 'null')
      or (jsonb_typeof(p_reply -> 'check') = 'string' and (char_length(p_reply ->> 'check') not between 1 and 300
        or btrim(p_reply ->> 'check') = ''))
      or coalesce(jsonb_typeof(p_reply -> 'memory_trick'), 'missing') not in ('string', 'null')
      or (jsonb_typeof(p_reply -> 'memory_trick') = 'string'
        and (char_length(p_reply ->> 'memory_trick') not between 1 and 200 or btrim(p_reply ->> 'memory_trick') = ''))
      or p_reply - 'text' - 'in_notes' - 'verdict' - 'check' - 'memory_trick' <> '{}'::jsonb) then
    raise exception 'Invalid chat result' using errcode = '22023';
  end if;
  -- Sources: up to three, each exactly {"kind": "guide", "item_id", "ordinal", "topic_number", "lesson"}; none for
  -- flashcards or for a reply from outside the study guide.
  if exists (select 1 from jsonb_array_elements(v_sources) s(v)
        where case when jsonb_typeof(s.v) is distinct from 'object' then true
          else s.v - 'kind' - 'item_id' - 'ordinal' - 'topic_number' - 'lesson' <> '{}'::jsonb
            or s.v ->> 'kind' is distinct from 'guide'
            or coalesce(s.v ->> 'item_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            or jsonb_typeof(s.v -> 'ordinal') is distinct from 'number'
            or coalesce(s.v ->> 'ordinal', '') !~ '^[0-9]{1,4}$'
            or jsonb_typeof(s.v -> 'topic_number') is distinct from 'number'
            or coalesce(s.v ->> 'topic_number', '') !~ '^[1-9][0-9]{0,3}$'
            or coalesce(jsonb_typeof(s.v -> 'lesson'), 'missing') not in ('string', 'null')
            or (jsonb_typeof(s.v -> 'lesson') = 'string' and (s.v ->> 'lesson') !~ '^[1-9][0-9]?\.[1-9][0-9]?$') end)
      or (jsonb_array_length(v_sources) > 0
        and (p_reply is null or v_flashcards or (p_reply ->> 'in_notes') is distinct from 'true')) then
    raise exception 'Invalid chat result' using errcode = '22023';
  end if;
  perform private.lock_course_access_scope(p_user_id);
  perform pg_advisory_xact_lock(hashtextextended('ai-practice-generation:' || p_user_id::text, 0));
  perform private.bind_pending_course_grants(p_user_id);
  select * into v_reply from private.campus_bot_replies
    where id = p_reply_id and user_id = p_user_id and feature = 'chat' and chat_id is not null for update;
  if v_reply.id is null then return jsonb_build_object('state', 'not-found'); end if;
  if v_reply.state <> 'reserved' then return jsonb_build_object('state', 'already-finished'); end if;
  select * into v_chat from private.campus_bot_chats where id = v_reply.chat_id and user_id = p_user_id for update;
  v_now := clock_timestamp();
  -- Delivered only if a new message would still be answered now, into a chat that is still there and has room.
  -- Otherwise it is neither saved nor charged.
  if v_outcome = 'answered' and (v_chat.id is null or v_chat.message_count + 2 > 100
      or exists (select 1 from private.account_deletion_jobs where user_id = p_user_id)
      or not private.can_read_course_content(p_user_id, v_reply.course_id)
      or (v_reply.item_id is not null and (select t.state from private.campus_bot_topic_context(p_user_id,
        v_reply.course_id, v_reply.item_id, v_now, 1) t) is distinct from 'ready')
      or private.campus_bot_any_exam_open(p_user_id, v_now)
      or not exists (select 1 from private.campus_bot_reply_funding(p_user_id, v_now) f where f.mode is not null)
      or exists (select 1 from jsonb_array_elements(v_sources) s(v) where not exists (
        select 1 from public.managed_content_items i where i.id = (s.v ->> 'item_id')::uuid
          and i.course_id = v_reply.course_id and i.kind = 'note'))) then
    v_outcome := 'failed';
  end if;
  v_read := coalesce((p_usage ->> 'inputTokens')::bigint, 0) + coalesce((p_usage ->> 'cacheReadInputTokens')::bigint, 0)
    + coalesce((p_usage ->> 'cacheCreationInputTokens')::bigint, 0);
  v_written := coalesce((p_usage ->> 'outputTokens')::bigint, 0);
  update private.campus_bot_replies
    set state = case when v_outcome = 'answered' then 'consumed' else 'released' end, outcome = v_outcome,
      settled_at = v_now, read_tokens = v_read, written_tokens = v_written,
      -- Never more than was reserved, whatever the provider reports.
      charged_tokens = case when reserved_tokens is null then null when v_outcome = 'answered'
        then least(reserved_tokens, (v_read + written_token_weight * v_written) * price_weight) else 0 end,
      cost_usd = (p_usage ->> 'estimatedCostUsd')::numeric, duration_ms = (p_usage ->> 'durationMs')::integer
    where id = p_reply_id;
  if v_outcome = 'answered' then
    insert into private.campus_bot_chat_messages (chat_id, seq, role, text, request_id, topic_item_id, mode, action)
      values (v_chat.id, v_chat.message_count + 1, 'student', btrim(p_message), v_reply.request_id, v_reply.item_id,
        p_mode, p_action);
    insert into private.campus_bot_chat_messages (chat_id, seq, role, text, reply, sources, request_id, topic_item_id,
        prompt_version, model)
      values (v_chat.id, v_chat.message_count + 2, 'bot',
        case when v_flashcards then '' else btrim(p_reply ->> 'text') end,
        case when v_flashcards then p_reply else p_reply - 'text' end, v_sources, v_reply.request_id, v_reply.item_id,
        p_prompt_version, v_reply.provider_model);
    update private.campus_bot_chats
      set message_count = message_count + 2, last_message_at = v_now,
        title = coalesce(title, btrim(left(regexp_replace(btrim(p_message), '\s+', ' ', 'g'), 60)))
      where id = v_chat.id;
    if v_flashcards then
      -- Flashcards are a set: once per request, as Ask records them.
      perform private.mark_plan_use(p_user_id, 'campus-bot-reply', v_reply.course_id,
        'flashcards:' || v_reply.request_id::text, v_reply.reserved_at);
    else
      perform private.mark_plan_use(p_user_id, 'campus-bot-message', v_reply.course_id,
        'chat:' || v_reply.request_id::text, v_reply.reserved_at);
    end if;
  elsif v_chat.id is not null and v_chat.message_count = 0 then
    -- A new chat whose first message failed: nothing of it is kept.
    delete from private.campus_bot_chats where id = v_chat.id;
  end if;
  return jsonb_build_object('state', 'finished', 'outcome', v_outcome, 'chat_id', v_chat.id,
    'chat_deleted', v_chat.id is null);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 7. A student's own chats. Each call starts with require_live_account: a scheduled deletion reads nothing. Another
-- student's chat id answers exactly as a missing one.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.list_my_campus_bot_chats() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_live_account();
  v_now timestamptz := clock_timestamp();
  v_keep interval;
begin
  v_keep := private.campus_bot_chat_keep(v_user, v_now);
  return jsonb_build_object(
    'chats', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'course_id', c.course_id, 'title', c.title,
        'message_count', c.message_count, 'last_message_at', c.last_message_at)
        order by c.last_message_at desc, c.id)
      from private.campus_bot_chats c where c.user_id = v_user and c.message_count > 0), '[]'::jsonb),
    -- The courses those chats are about, with the catalogue's code and title (null for a course outside it).
    'courses', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'content_key', k.content_key,
        'code', ic.course_code, 'title', ic.display_title) order by k.content_key)
      from public.courses k
      left join public.institutional_courses ic on ic.repository_course_id = k.id
      where k.id in (select c.course_id from private.campus_bot_chats c
        where c.user_id = v_user and c.message_count > 0)), '[]'::jsonb),
    'keep', case when v_keep >= interval '12 months' then '12-months'
      when v_keep >= interval '6 months' then '6-months' else '90-days' end,
    'saved_messages', (select coalesce(sum(c.message_count), 0)::integer from private.campus_bot_chats c
      where c.user_id = v_user),
    'exam_open', private.campus_bot_any_exam_open(v_user, v_now),
    'funded', exists (select 1 from private.campus_bot_reply_funding(v_user, v_now) f where f.mode is not null));
end;
$$;

create function public.get_my_campus_bot_chat(p_chat_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_live_account();
  v_chat private.campus_bot_chats;
begin
  if p_chat_id is null then return jsonb_build_object('state', 'not-found'); end if;
  select * into v_chat from private.campus_bot_chats c
    where c.id = p_chat_id and c.user_id = v_user and c.message_count > 0;
  if v_chat.id is null then return jsonb_build_object('state', 'not-found'); end if;
  return jsonb_build_object('state', 'ok',
    'chat', jsonb_build_object('id', v_chat.id, 'course_id', v_chat.course_id, 'title', v_chat.title,
      'message_count', v_chat.message_count, 'last_message_at', v_chat.last_message_at),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('seq', m.seq, 'role', m.role, 'text', m.text,
        'reply', m.reply, 'action', m.action, 'topic_item_id', m.topic_item_id,
        -- A source's topic as the study guide numbers it now; one no longer published is not linked.
        'sources', (select coalesce(jsonb_agg(s.v || jsonb_build_object(
            'topic_number', coalesce((tv.topic ->> 'number')::integer, (s.v ->> 'topic_number')::integer),
            'linked', tv.topic is not null) order by s.n), '[]'::jsonb)
          from jsonb_array_elements(m.sources) with ordinality s(v, n)
          cross join lateral (select private.note_topic_view(v_chat.course_id, (s.v ->> 'item_id')::uuid) as topic) tv),
        'created_at', m.created_at) order by m.seq)
      from private.campus_bot_chat_messages m where m.chat_id = v_chat.id), '[]'::jsonb));
end;
$$;

-- A student deletes one of their chats and its messages; usage stays. It waits for a message being admitted or saved
-- (the per-student lock and the chat's row), so a reply still being written finds no chat and saves nothing.
create function public.delete_my_campus_bot_chat(p_chat_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_live_account();
  v_deleted uuid;
begin
  if p_chat_id is null then return jsonb_build_object('state', 'not-found'); end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-practice-generation:' || v_user::text, 0));
  delete from private.campus_bot_chats c where c.id = p_chat_id and c.user_id = v_user and c.message_count > 0
    returning c.id into v_deleted;
  return jsonb_build_object('state', case when v_deleted is null then 'not-found' else 'deleted' end);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 8. The daily job: chats past their keep period, and empty chats a failed first message left.
-- ---------------------------------------------------------------------------------------------------------------------
-- One student at a time, by that student's own keep period, oldest first, at most p_students students a run. A chat
-- with a reply being written is skipped, as is one a send has locked. No advisory locks: row locks serialise it with
-- begin, finish and delete. Running it again deletes nothing more. Usage rows are never touched.
create function private.purge_campus_bot_chats(p_students integer default 2000) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_live interval;
  v_user uuid;
  v_keep interval;
  v_rows integer;
  v_deleted integer := 0;
begin
  if p_students is null or p_students < 1 then
    raise exception 'Name how many students a run looks at' using errcode = '22023';
  end if;
  select make_interval(secs => s.reply_reservation_seconds) into strict v_live from private.campus_bot_settings s;
  delete from private.campus_bot_chats c where c.id in (select x.id from private.campus_bot_chats x
      where x.message_count = 0 and x.created_at < v_now - interval '1 hour'
        and not exists (select 1 from private.campus_bot_replies r where r.chat_id = x.id and r.state = 'reserved'
          and r.reserved_at > v_now - v_live)
      order by x.created_at limit 10000
      for update of x skip locked);
  get diagnostics v_rows = row_count;
  v_deleted := v_rows;
  for v_user, v_keep in
    select s.user_id, s.keep from (
      select c.user_id, min(c.last_message_at) as oldest, private.campus_bot_chat_keep(c.user_id, v_now) as keep
      from private.campus_bot_chats c
      where c.message_count > 0 and c.last_message_at < v_now - interval '90 days'
      group by c.user_id
    ) s
    where s.oldest < v_now - s.keep
    order by s.oldest, s.user_id
    limit p_students
  loop
    delete from private.campus_bot_chats c where c.id in (select x.id from private.campus_bot_chats x
        where x.user_id = v_user and x.message_count > 0 and x.last_message_at < v_now - v_keep
          and not exists (select 1 from private.campus_bot_replies r where r.chat_id = x.id and r.state = 'reserved'
            and r.reserved_at > v_now - v_live)
        for update of x skip locked);
    get diagnostics v_rows = row_count;
    v_deleted := v_deleted + v_rows;
  end loop;
  return v_deleted;
end;
$$;
select cron.schedule('campusintell-campus-bot-chat-purge', '41 2 * * *', 'select private.purge_campus_bot_chats(2000)');

-- ---------------------------------------------------------------------------------------------------------------------
-- 9. Privileges.
-- ---------------------------------------------------------------------------------------------------------------------
revoke all on function private.campus_bot_course_passages(uuid, text, jsonb, integer, integer),
  private.campus_bot_any_exam_open(uuid, timestamptz), private.campus_bot_chat_keep(uuid, timestamptz),
  private.purge_campus_bot_chats(integer), public.get_campus_bot_page(),
  public.admin_set_campus_bot_feature(text, boolean, text, text),
  public.begin_campus_bot_course_chat(uuid, uuid, uuid, uuid, uuid, text, boolean),
  public.finish_campus_bot_course_chat(uuid, uuid, text, text, text, text, jsonb, jsonb, text, jsonb),
  public.list_my_campus_bot_chats(), public.get_my_campus_bot_chat(uuid), public.delete_my_campus_bot_chat(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_campus_bot_page() to authenticated, service_role;
grant execute on function public.admin_set_campus_bot_feature(text, boolean, text, text),
  public.begin_campus_bot_course_chat(uuid, uuid, uuid, uuid, uuid, text, boolean),
  public.finish_campus_bot_course_chat(uuid, uuid, text, text, text, text, jsonb, jsonb, text, jsonb)
  to service_role;
grant execute on function public.list_my_campus_bot_chats(), public.get_my_campus_bot_chat(uuid),
  public.delete_my_campus_bot_chat(uuid) to authenticated;
