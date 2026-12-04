-- Event upgrade 2: close exactly once when the complete admitted roster has answered.
-- Joins take the event lock exclusively (upgrade 1); answers share it. This linearizes a late join
-- against the last answer, and makes the join's returned poll safe while it still owns its roster update.
alter table private.orientation_events
  add column big_screen boolean not null default false,
  add column sound boolean not null default true,
  add column finalized_at timestamptz,
  add column department_board jsonb;
alter table private.orientation_rounds drop constraint orientation_rounds_check;
alter table private.orientation_rounds
  add constraint orientation_rounds_window_check check (closes_at >= opens_at and closes_at <= opens_at + interval '15 seconds'),
  add column participant_count integer not null default 0 check (participant_count >= 0),
  add column answer_count integer not null default 0 check (answer_count >= 0),
  add column last_answer_at timestamptz,
  add column closed_early boolean not null default false;
update private.orientation_rounds r set
  participant_count = (select count(*) from private.orientation_players p where p.event_id = r.event_id and p.joined_at <= r.closes_at),
  answer_count = (select count(*) from private.orientation_answers a where a.round_id = r.id),
  last_answer_at = (select max(accepted_at) from private.orientation_answers a where a.round_id = r.id);
create index orientation_recent_joiners on private.orientation_players(event_id,joined_at desc,id) where not hidden;

create function private.orientation_round_roster() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.participant_count := (select count(*) from private.orientation_players p where p.event_id = new.event_id);
  return new;
end $$;
create trigger orientation_round_roster before insert on private.orientation_rounds
  for each row execute function private.orientation_round_roster();

create function private.orientation_joined_counter() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.orientation_rounds r set participant_count = participant_count + 1
    from private.orientation_events e where e.id = new.event_id and e.phase = 'live'
      and r.id = e.current_round and not r.voided and r.closes_at > clock_timestamp();
  return null;
end $$;
create trigger orientation_joined_counter after insert on private.orientation_players
  for each row execute function private.orientation_joined_counter();

create function private.orientation_answered_counter() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- UPDATE sees the latest row after waiting for another accepted answer. No lock upgrade:
  -- answers never take a shared round-row lock. Acceptance and elapsed_us precede this counter.
  update private.orientation_rounds r set answer_count = answer_count + 1,
    last_answer_at = greatest(last_answer_at,new.accepted_at),
    closes_at = case when not closed_early and participant_count > 0 and answer_count + 1 >= participant_count
      and new.accepted_at >= opens_at and new.accepted_at < closes_at
      then greatest(last_answer_at,new.accepted_at) else closes_at end,
    closed_early = closed_early or (participant_count > 0 and answer_count + 1 >= participant_count
      and new.accepted_at >= opens_at and new.accepted_at < closes_at)
    where r.id = new.round_id and not r.voided;
  return null;
end $$;
create trigger orientation_answered_counter after insert on private.orientation_answers
  for each row execute function private.orientation_answered_counter();

create or replace function public.orientation_answer(p_event uuid, p_question uuid, p_option integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.orientation_player_account(); e private.orientation_events%rowtype;
  p private.orientation_players%rowtype; r private.orientation_rounds%rowtype;
  a private.orientation_answers%rowtype; accepted timestamptz; option_count integer;
begin
  -- Answers share the event lock. Their row-counter update follows acceptance, so measured answer time is unchanged.
  select * into e from private.orientation_events where id = p_event for share;
  select * into r from private.orientation_rounds where event_id = p_event and id = p_question;
  if r.id is not null then perform pg_advisory_xact_lock_shared(private.orientation_round_key(r.id)); end if;
  select * into p from private.orientation_players where event_id = p_event and user_id = u for update;
  if p.id is null or r.id is null then return jsonb_build_object('status','not-joined'); end if;
  -- Resolve an acknowledged or lost-response retry before testing the current deadline/phase.
  select * into a from private.orientation_answers where round_id = r.id and player_id = p.id;
  if a.round_id is not null then return jsonb_build_object('status','locked','selected',a.option); end if;
  accepted := clock_timestamp();
  if e.phase <> 'live' or e.current_round <> r.id or r.voided or not private.orientation_is_open(accepted,r.opens_at,r.closes_at) then
    return jsonb_build_object('status','closed');
  end if;
  select jsonb_array_length(options) into option_count from private.orientation_questions where id = r.question_id;
  if p_option is null or p_option < 0 or p_option >= option_count then return jsonb_build_object('status','invalid'); end if;
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    values(e.id,r.id,p.id,p_option,accepted,(extract(epoch from accepted - r.opens_at) * 1000000)::bigint);
  return jsonb_build_object('status','locked','selected',p_option);
end $$;

create or replace function public.orientation_host_command(p_event uuid, p_action text, p_question uuid,
  p_target uuid default null, p_prizes jsonb default null, p_email text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_live_operator(); e private.orientation_events%rowtype;
  r private.orientation_rounds%rowtype; next_q uuid; next_round uuid; next_number integer; staff_user uuid;
  pin_candidate text; at_time timestamptz; opening timestamptz; tally bigint;
begin
  select * into e from private.orientation_events where id = p_event for update;
  if e.id is null then return jsonb_build_object('status','missing'); end if;
  select * into r from private.orientation_rounds where id = e.current_round for update;
  if p_action in ('start','next','skip','end','reset') and p_question is distinct from e.current_round then
    return jsonb_build_object('status','stale');
  end if;
  if p_action in ('big-screen-on','big-screen-off','sound-on','sound-off') then
    update private.orientation_events set
      big_screen = case when p_action like 'big-screen-%' then p_action = 'big-screen-on' else big_screen end,
      sound = case when p_action like 'sound-%' then p_action = 'sound-on' else sound end
      where id = e.id;
  elsif p_action = 'lobby' then
    if e.phase <> 'draft' then return public.orientation_host_state(e.id); end if;
    -- Retry collision rather than failing while opening the hall.
    loop
      pin_candidate := lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint % 1000000)::text,6,'0');
      begin
        update private.orientation_events set phase = 'lobby',pin = pin_candidate where id = e.id;
        exit;
      exception when unique_violation then null;
      end;
    end loop;
  elsif p_action in ('start','next','skip') then
    if p_action = 'start' then
      if e.phase = 'live' then return public.orientation_host_state(e.id); end if;
      if e.phase <> 'lobby' then return jsonb_build_object('status','invalid'); end if;
      if e.winner_count < 1 then return jsonb_build_object('status','prizes-required'); end if;
      if (select count(*) from private.orientation_players where event_id = e.id) < e.winner_count then
        return jsonb_build_object('status','too-few-players');
      end if;
      next_number := 1;
    else
      if e.phase <> 'live' or r.id is null then return jsonb_build_object('status','invalid'); end if;
      if p_action = 'next' and clock_timestamp() < r.closes_at + interval '6 seconds' then
        return jsonb_build_object('status',case when clock_timestamp() < r.closes_at then 'still-open' else 'answer-shown' end);
      end if;
      next_number := r.number + case when p_action = 'skip' then 0 else 1 end;
      if next_number > 15 then return jsonb_build_object('status','finish'); end if;
    end if;
    if p_action = 'skip' then
      select q.id into next_q from private.orientation_questions q where q.event_id = e.id and q.spare
        and not exists(select 1 from private.orientation_rounds x where x.question_id = q.id)
        order by q.ordinal limit 1;
      if next_q is null then return jsonb_build_object('status','no-spare'); end if;
      update private.orientation_rounds set voided = true where id = r.id;
    else
      select q.id into next_q from private.orientation_questions q where q.event_id = e.id and not q.spare
        and q.ordinal = next_number;
    end if;
    if next_q is null then return jsonb_build_object('status','invalid'); end if;
    at_time := clock_timestamp();
    if p_action = 'start' then
      e.starts_at := at_time + interval '10 seconds';
      update private.orientation_events set started_at = at_time,starts_at = e.starts_at where id = e.id;
    end if;
    opening := greatest(at_time,e.starts_at) + interval '4 seconds';
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at)
      values(e.id,next_q,next_number,opening,opening + interval '15 seconds') returning id into next_round;
    update private.orientation_events set phase = 'live',current_round = next_round where id = e.id;
  elsif p_action = 'prizes' then
    if e.phase not in ('draft','lobby','live') then return jsonb_build_object('status','frozen'); end if;
    if not private.orientation_valid_prizes(p_prizes) then return jsonb_build_object('status','invalid'); end if;
    if e.phase = 'live' and jsonb_array_length(p_prizes) < 1 then return jsonb_build_object('status','prizes-required'); end if;
    if e.phase = 'live' and jsonb_array_length(p_prizes) >
      (select count(*) from private.orientation_players where event_id = e.id) then
      return jsonb_build_object('status','too-few-players');
    end if;
    update private.orientation_events set prizes = p_prizes where id = e.id;
  elsif p_action = 'staff-add' then
    if p_email is null or char_length(p_email) > 254 then return jsonb_build_object('status','invalid'); end if;
    select u.id into staff_user from auth.users u where lower(u.email) = lower(btrim(p_email))
      and u.email_confirmed_at is not null;
    if staff_user is null then return jsonb_build_object('status','staff-missing'); end if;
    insert into private.orientation_staff(event_id,user_id,added_by) values(e.id,staff_user,actor) on conflict do nothing;
  elsif p_action = 'staff-remove' then
    delete from private.orientation_staff where event_id = e.id and user_id = p_target;
  elsif p_action = 'hide' then
    update private.orientation_players set hidden = true where event_id = e.id and id = p_target;
    if not found then return jsonb_build_object('status','missing'); end if;
  elsif p_action = 'end' then
    if e.phase = 'ended' then return public.orientation_host_state(e.id); end if;
    if e.phase <> 'live' or r.number <> 15 or r.voided or clock_timestamp() < r.closes_at + interval '6 seconds' then
      return jsonb_build_object('status','not-finished');
    end if;
    -- The event and round locks have waited for every answer to the last round; freeze its stored standings.
    tally := private.orientation_tally(e.id, r.id);
    if tally is null then
      insert into private.orientation_final_scores(event_id,player_id,score,time_us,position)
        select e.id,s.* from private.orientation_standings(e.id) s;
    else
      -- Stored totals for the current players (none yet for anyone who joined after they were stored), ranked once.
      insert into private.orientation_final_scores(event_id,player_id,score,time_us,position)
        select e.id, x.id, x.score, x.time_us, rank() over (order by x.score desc, x.time_us)::integer
        from (select p.id, coalesce(s.score,0) as score, coalesce(s.time_us,0::bigint) as time_us
          from private.orientation_players p
          left join private.orientation_tally_scores s on s.tally_id = tally and s.player_id = p.id
          where p.event_id = e.id) x;
    end if;
    update private.orientation_events set phase = 'ended',ended_at = clock_timestamp(),frozen_prizes = prizes where id = e.id;
    perform private.orientation_finalize(e.id);
  elsif p_action = 'draw' then
    if e.phase <> 'ended' then return jsonb_build_object('status','invalid'); end if;
    perform private.orientation_finalize(e.id,true);
  elsif p_action = 'collect' then
    update private.orientation_winners set collected_at = clock_timestamp(),collected_by = actor
      where event_id = e.id and player_id = p_target and collected_at is null;
    -- Existing collection remains authoritative; no new receipt/code is generated on replay.
  elsif p_action = 'off' then
    update private.orientation_events set phase = 'off' where id = e.id;
  elsif p_action = 'reset' then
    -- Rehearsal only: back to a draft with the same questions, prizes and staff, and none of the run.
    if e.kind <> 'practice' then return jsonb_build_object('status','official'); end if;
    if e.phase = 'draft' then return public.orientation_host_state(e.id); end if;
    delete from private.orientation_draws where event_id = e.id;
    -- Answers, frozen results and winners go with their players; the trigger drops the stored standings.
    delete from private.orientation_players where event_id = e.id;
    update private.orientation_events set phase = 'draft',pin = null,started_at = null,starts_at = null,
      current_round = null,ended_at = null,frozen_prizes = null,winners_finalized = false,
      big_screen = false,sound = true,finalized_at = null,department_board = null where id = e.id;
    delete from private.orientation_rounds where event_id = e.id;
    delete from private.orientation_tallies where event_id = e.id;
  else return jsonb_build_object('status','invalid');
  end if;
  return public.orientation_host_state(e.id);
end $$;

revoke all on function private.orientation_round_roster(),private.orientation_joined_counter(),private.orientation_answered_counter()
  from public, anon, authenticated, service_role;
