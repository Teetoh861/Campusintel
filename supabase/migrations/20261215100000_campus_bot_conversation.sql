-- supabase/migrations/20261215100000_campus_bot_conversation.sql — The Campus Bot page's chat, part A: the conversation
-- (owner decisions of 14 December 2026). Each reply is one kind (answer, clarify, pushback, beyond or redirect), the
-- server checks the kind and the database keeps it; a vague follow-up keeps the topic the chat is on; a quick check is
-- shown only when its answer is in the passages its reply cites (checked in lib/campus-bot, before anything is saved).
--   1. private.campus_bot_course_passages: up to three passages the last reply drew on come first (was two), so the
--      passage that holds a quick check's answer is always sent with the student's answer.
--   2. public.begin_campus_bot_course_chat: a follow-up (the server sends no topic and nothing to search) gets the
--      topic the chat is on, whole, with the last reply's other passages; with no such topic, no passages. The topic
--      is the request's, so both saved turns name it and settlement checks it again. Every start also returns the
--      course's study guide topics, which a clarifying question may offer.
--   3. public.finish_campus_bot_course_chat: a reply names its kind, and a clarifying question the topics it offers
--      and what tapping one asks; the reply saved before this migration (no kind) is still accepted, unchanged, so the
--      app that is live while this deploys keeps working.
--   4. public.admin_campus_bot_course_chat_sample: what the human review needs to run the course chat's own prompt
--      (scripts/campus-bot/review-samples.cjs): the course's topics, and for given messages the passages begin sends,
--      chosen as begin chooses them. The service role's alone; it reads study guide content only, never a student.
-- 1 to 3 keep their signatures, so their privileges stand; 20261214100000_campus_bot_page.sql is unchanged.

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. What a course chat reads.
-- ---------------------------------------------------------------------------------------------------------------------
-- A course's best passages for a message: first up to three passages the last reply drew on (p_sticky, so a follow-up
-- such as "why?" keeps its context and an answer to a quick check is marked against the passage that holds it), then
-- the p_limit passages that best match p_query, ranked as private.note_search ranks them (both sides stemmed, any word
-- may match), within p_max_chars (the first passage always). Nothing matched and nothing sticky: no rows.
create or replace function private.campus_bot_course_passages(p_course uuid, p_query text, p_sticky jsonb, p_limit integer,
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
    where s.n <= 3 and jsonb_typeof(s.value) = 'object'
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

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Sending a message: admission.
-- ---------------------------------------------------------------------------------------------------------------------
-- 20261214100000's function, with the topic a chat is on. begin_campus_bot_chat's steps in its order, with the same
-- helpers. p_chat_id is the chat being continued (null: a new chat); p_item_id the study guide topic a starter, a
-- reply's button or the page names (null: none); p_query the student's cleaned message, used only to find passages.
-- No topic and nothing to search is a follow-up ("why?", "explain to me", Explain again with no topic): it gets the
-- topic of the chat's latest reply that is neither a redirect nor a clarifying question (that reply's first source's
-- topic, else the topic it was about), while the student can read it; after a reply from beyond the study guide there is
-- none. The history (6 or 12 messages, as Ask's) comes from the chat itself, never from the browser.
create or replace function public.begin_campus_bot_course_chat(p_session_id uuid, p_request_id uuid, p_course_id uuid,
  p_chat_id uuid, p_item_id uuid, p_query text, p_generate boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_settings private.campus_bot_settings;
  v_existing private.campus_bot_replies;
  v_chat private.campus_bot_chats;
  v_session private.campus_bot_windows;
  v_week private.campus_bot_windows;
  -- The request's topic: the one it names, or for a follow-up the one the chat is on.
  v_item uuid;
  v_follow_up boolean;
  v_topics jsonb;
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
  v_item := p_item_id;
  v_follow_up := p_item_id is null and btrim(coalesce(p_query, '')) = '';
  if p_item_id is not null then
    select t.state, t.title, t.number into v_topic_state, v_title, v_topic_number
      from private.campus_bot_topic_context(v_user, p_course_id, p_item_id, v_now, 1) t;
    if v_topic_state is distinct from 'ready' then
      return jsonb_build_object('state', coalesce(v_topic_state, 'not-found'));
    end if;
  elsif v_follow_up and v_chat.id is not null then
    -- A follow-up: the topic the chat is on, by the same rule, or none (a topic no longer readable is no topic).
    select coalesce((m.sources -> 0 ->> 'item_id')::uuid, m.topic_item_id) into v_item
      from private.campus_bot_chat_messages m
      where m.chat_id = v_chat.id and m.role = 'bot' and coalesce(m.reply ->> 'kind', '') not in ('redirect', 'clarify')
      order by m.seq desc limit 1;
    if v_item is not null then
      select t.state, t.title, t.number into v_topic_state, v_title, v_topic_number
        from private.campus_bot_topic_context(v_user, p_course_id, v_item, v_now, 1) t;
      if v_topic_state is distinct from 'ready' then v_item := null; end if;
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
    values (v_user, 'chat', p_request_id, v_item, v_chat.id, p_course_id, v_source, v_grant, v_session.id,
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

  if v_item is not null then
    -- A topic: the whole topic, as Ask sends it.
    select coalesce(jsonb_agg(jsonb_build_object('item_id', v_item, 'ordinal', t.ordinal,
        'topic_number', v_topic_number, 'topic_title', v_title, 'heading', t.heading, 'body', t.body)
        order by t.ordinal), '[]'::jsonb)
      into v_passages
      from (select p.ordinal, p.heading, p.body, row_number() over (order by p.ordinal) as place,
          sum(char_length(p.body)) over (order by p.ordinal) as running
        from private.note_passages p where p.item_id = v_item) t
      where t.place = 1 or t.running <= 36000;
    if v_follow_up then
      -- A follow-up also keeps the passages the last reply drew on from other topics, after its own topic's.
      select m.sources into v_sticky from private.campus_bot_chat_messages m
        where m.chat_id = v_chat.id and m.role = 'bot' order by m.seq desc limit 1;
      select coalesce(jsonb_agg(s.value order by s.n), '[]'::jsonb) into v_sticky
        from jsonb_array_elements(coalesce(v_sticky, '[]'::jsonb)) with ordinality s(value, n)
        where s.value ->> 'item_id' is distinct from v_item::text;
      if jsonb_array_length(v_sticky) > 0 then
        v_passages := v_passages || (select coalesce(jsonb_agg(jsonb_build_object('item_id', c.item_id,
            'ordinal', c.ordinal, 'topic_number', c.topic_number, 'topic_title', c.topic_title, 'heading', c.heading,
            'body', c.body) order by c.place), '[]'::jsonb)
          from private.campus_bot_course_passages(p_course_id, '', v_sticky, 1, 12000) c);
      end if;
    end if;
  elsif v_follow_up then
    -- A follow-up in a chat on no topic: nothing to search, so no passages, and Campus Bot asks what the student means.
    v_passages := '[]'::jsonb;
  else
    -- The whole course: the passages that best match this message and the student's previous one, after up to three
    -- the last reply drew on. 8 passages within 12,000 characters.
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

  -- The course's study guide topics, numbered as the study guide shows them: a clarifying question offers some.
  select coalesce(jsonb_agg(jsonb_build_object('item_id', n.id, 'number', n.number, 'title', n.title)
      order by n.number), '[]'::jsonb)
    into v_topics
    from (select i.id, (row_number() over (order by i.position nulls last, i.created_at, i.id))::integer as number,
        r.payload ->> 'title' as title
      from public.managed_content_items i
      join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
      where i.course_id = p_course_id and i.kind = 'note' and i.published_revision is not null) n
    where btrim(coalesce(n.title, '')) <> '' and exists (select 1 from private.note_passages p where p.item_id = n.id);

  select c.course_code, c.display_title into v_course_code, v_course_title
    from public.institutional_courses c where c.repository_course_id = p_course_id;
  return jsonb_build_object('state', 'started', 'reply_id', v_reply, 'chat_id', v_chat.id, 'model', v_provider_model,
    'max_input_tokens', v_read_max, 'max_output_tokens', v_written_max, 'history', v_history,
    'reservation_seconds', v_settings.reply_reservation_seconds,
    'course', jsonb_build_object('code', v_course_code, 'title', v_course_title),
    'topic', case when v_item is null then null
      else jsonb_build_object('item_id', v_item, 'number', v_topic_number, 'title', v_title) end,
    'topics', v_topics, 'passages', v_passages)
    || case when v_mode = 'tester' then jsonb_build_object('funding', 'tester') else '{}'::jsonb end;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Sending a message: settlement.
-- ---------------------------------------------------------------------------------------------------------------------
-- 20261214100000's function, with a reply's kind. finish_campus_bot_chat's checks and charge, then the chat: the
-- student's message and the reply are saved together, in order, under the chat's lock. A chat deleted meanwhile saves
-- nothing and charges nothing. A new chat whose first message failed is removed. p_message is the student's turn as the
-- page shows it (what they typed, or a button's words), cleaned by the server; p_sources the passages the reply drew on,
-- as the server checked them.
create or replace function public.finish_campus_bot_course_chat(p_user_id uuid, p_reply_id uuid, p_outcome text,
  p_message text, p_action text, p_mode text, p_reply jsonb, p_sources jsonb, p_prompt_version text, p_usage jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_reply private.campus_bot_replies;
  v_chat private.campus_bot_chats;
  v_kind text;
  v_topics jsonb;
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
        and (char_length(p_reply ->> 'memory_trick') not between 1 and 200 or btrim(p_reply ->> 'memory_trick') = ''))) then
    raise exception 'Invalid chat result' using errcode = '22023';
  end if;
  -- Its kind (from 20261215100000): an answer, a clarifying question, pushback on the student's objection, an answer from
  -- beyond the study guide, or a redirect to the course. Only an answer marks or asks a check question or has a memory
  -- trick; only an answer or pushback comes from the study guide; only a clarifying question offers topics (up to three,
  -- once each) and says what tapping one asks. A reply without a kind is one the app saved before: its five keys and
  -- nothing else, as 20261214100000 held it.
  if p_reply is not null and not v_flashcards then
    v_kind := p_reply ->> 'kind';
    v_topics := case when jsonb_typeof(p_reply -> 'topics') = 'array' then p_reply -> 'topics' end;
    if not (p_reply ? 'kind') then
      if p_reply - 'text' - 'in_notes' - 'verdict' - 'check' - 'memory_trick' <> '{}'::jsonb then
        raise exception 'Invalid chat result' using errcode = '22023';
      end if;
    elsif jsonb_typeof(p_reply -> 'kind') is distinct from 'string'
        or v_kind not in ('answer', 'clarify', 'pushback', 'beyond', 'redirect')
        or p_reply -> 'in_notes' is distinct from to_jsonb(v_kind in ('answer', 'pushback'))
        or (v_kind <> 'answer' and ((p_reply ->> 'verdict') is distinct from 'none'
          or jsonb_typeof(p_reply -> 'check') is distinct from 'null'
          or jsonb_typeof(p_reply -> 'memory_trick') is distinct from 'null'))
        or (v_kind = 'clarify') <> (p_reply ? 'topics') or (v_kind = 'clarify') <> (p_reply ? 'topic_action')
        or (v_kind = 'clarify' and (v_topics is null or jsonb_array_length(v_topics) > 3
          or jsonb_typeof(p_reply -> 'topic_action') is distinct from 'string'
          or (p_reply ->> 'topic_action') not in ('explain-topic', 'flashcards')
          or exists (select 1 from jsonb_array_elements(v_topics) t(v) where jsonb_typeof(t.v) is distinct from 'string'
            or (t.v #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
          or (select count(distinct t.v) from jsonb_array_elements(v_topics) t(v)) <> jsonb_array_length(v_topics)))
        or p_reply - 'text' - 'kind' - 'in_notes' - 'verdict' - 'check' - 'memory_trick' - 'topics' - 'topic_action'
          <> '{}'::jsonb then
      raise exception 'Invalid chat result' using errcode = '22023';
    end if;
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
          and i.course_id = v_reply.course_id and i.kind = 'note'))
      -- A clarifying question offers this course's study guide topics only.
      or exists (select 1 from jsonb_array_elements(coalesce(v_topics, '[]'::jsonb)) t(v) where not exists (
        select 1 from public.managed_content_items i where i.id = (t.v #>> '{}')::uuid
          and i.course_id = v_reply.course_id and i.kind = 'note' and i.published_revision is not null))) then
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
-- 4. The human review's sample of a course chat (scripts/campus-bot/review-samples.cjs).
-- ---------------------------------------------------------------------------------------------------------------------
-- For one course: its code and title, its study guide topics in the guide's order (as begin_campus_bot_course_chat
-- lists them), and for each of p_messages (at most 30) the passages begin_campus_bot_course_chat sends with such a
-- message, chosen as it chooses them:
--   {"item_id": a topic, "sticky": [...]}  the whole topic, then the passages of other topics in "sticky" (a follow-up's:
--                                          the passages the last reply drew on); a topic not in the guide gets none;
--   {"query": text, "sticky": [...]}       the course search for the text, after up to three "sticky" passages; no text
--                                          and nothing sticky (a follow-up on no topic) gets none.
-- "sticky" is a reply's sources as a chat keeps them ([{"item_id", "ordinal"}, ...]). The review works out from its own
-- chat which of these begin would choose. Study guide content only: nothing of any student is read, and nothing is
-- written.
create function public.admin_campus_bot_course_chat_sample(p_content_key text, p_messages jsonb)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with course as (
    select k.id, c.course_code, c.display_title
    from public.courses k left join public.institutional_courses c on c.repository_course_id = k.id
    where k.content_key = p_content_key
  ), topics as (
    select n.id, n.number, n.title
    from (select i.id, (row_number() over (order by i.position nulls last, i.created_at, i.id))::integer as number,
        r.payload ->> 'title' as title
      from course join public.managed_content_items i on i.course_id = course.id and i.kind = 'note'
        and i.published_revision is not null
      join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision) n
    where btrim(coalesce(n.title, '')) <> '' and exists (select 1 from private.note_passages p where p.item_id = n.id)
  ), messages as (
    select m.value, m.n, m.value ? 'item_id' as on_topic, t.id as item, t.number, t.title,
      case when jsonb_typeof(m.value -> 'sticky') = 'array' then m.value -> 'sticky' else '[]'::jsonb end as sticky
    from jsonb_array_elements(case when jsonb_typeof(p_messages) = 'array' then p_messages else '[]'::jsonb end)
      with ordinality m(value, n)
    left join topics t on t.id::text = m.value ->> 'item_id'
    where m.n <= 30 and jsonb_typeof(m.value) = 'object'
  )
  select jsonb_build_object(
    'course', (select jsonb_build_object('key', p_content_key, 'code', course.course_code, 'title', course.display_title)
      from course),
    'topics', coalesce((select jsonb_agg(jsonb_build_object('item_id', t.id, 'number', t.number, 'title', t.title)
      order by t.number) from topics t), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('passages', case
        when m.item is not null then
          -- The whole topic (begin's 36,000 characters), then the sticky passages of other topics.
          (select coalesce(jsonb_agg(jsonb_build_object('item_id', m.item, 'ordinal', w.ordinal,
              'topic_number', m.number, 'topic_title', m.title, 'heading', w.heading, 'body', w.body)
              order by w.ordinal), '[]'::jsonb)
            from (select p.ordinal, p.heading, p.body, row_number() over (order by p.ordinal) as place,
                sum(char_length(p.body)) over (order by p.ordinal) as running
              from private.note_passages p where p.item_id = m.item) w
            where w.place = 1 or w.running <= 36000)
          || (select coalesce(jsonb_agg(jsonb_build_object('item_id', c.item_id, 'ordinal', c.ordinal,
              'topic_number', c.topic_number, 'topic_title', c.topic_title, 'heading', c.heading, 'body', c.body)
              order by c.place), '[]'::jsonb)
            from course cross join lateral private.campus_bot_course_passages(course.id, '',
              (select coalesce(jsonb_agg(s.value order by s.n), '[]'::jsonb)
                from jsonb_array_elements(m.sticky) with ordinality s(value, n)
                where s.value ->> 'item_id' is distinct from m.item::text), 1, 12000) c)
        when m.on_topic then '[]'::jsonb
        else
          -- The course search (begin's 8 passages within 12,000 characters), after up to three sticky passages.
          (select coalesce(jsonb_agg(jsonb_build_object('item_id', c.item_id, 'ordinal', c.ordinal,
              'topic_number', c.topic_number, 'topic_title', c.topic_title, 'heading', c.heading, 'body', c.body)
              order by c.place), '[]'::jsonb)
            from course cross join lateral private.campus_bot_course_passages(course.id,
              coalesce(m.value ->> 'query', ''), m.sticky, 8, 12000) c)
      end) order by m.n) from messages m), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Privileges: 1 to 3 keep theirs; the review's sample is the service role's alone.
-- ---------------------------------------------------------------------------------------------------------------------
revoke all on function public.admin_campus_bot_course_chat_sample(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_campus_bot_course_chat_sample(text, jsonb) to service_role;
