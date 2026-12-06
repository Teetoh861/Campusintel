-- Reset is disabled by default everywhere; only the test database owner may enable it.
create table private.orientation_settings (
  id boolean primary key default true check (id),
  reset_allowed boolean not null default false
);
insert into private.orientation_settings default values;
alter table private.orientation_settings enable row level security;
revoke all on table private.orientation_settings from public, anon, authenticated, service_role;

-- Both function bodies are copied from 20261204100300_orientation_event_projection.sql.
-- The command changes only its reset guard; the host projection adds only resetAllowed.
create or replace function public.orientation_host_state(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare state jsonb := private.orientation_host_state_legacy(p_event); picked record; now_at timestamptz := clock_timestamp(); joined integer;
  e private.orientation_events%rowtype; r private.orientation_rounds%rowtype; q private.orientation_questions%rowtype; questions jsonb;
begin
  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false));
  if state->>'status' <> 'ok' then return state; end if;
  select x as ev,cr as rd,cq as qu,done.id as settled into picked
    from private.orientation_events x left join private.orientation_rounds cr on cr.id = x.current_round
    left join private.orientation_questions cq on cq.id = cr.question_id
    left join lateral(select id from private.orientation_rounds where event_id = x.id and not voided and closes_at <= now_at
      order by number desc limit 1) done on true where x.id = (state->>'eventId')::uuid;
  e := picked.ev; r := picked.rd; q := picked.qu;
  select count(*) into joined from private.orientation_players where event_id = e.id;
  select coalesce(jsonb_agg(case when e.phase = 'draft' or ((x.value->>'current')::boolean and now_at >= r.closes_at)
    then x.value else jsonb_set(x.value,'{correct}','null'::jsonb) end order by x.ordinality),'[]'::jsonb) into questions
    from jsonb_array_elements(state->'questions') with ordinality x(value,ordinality);
  return state || jsonb_build_object('questions',questions,'room',private.orientation_room(e,r,q,picked.settled,null,joined,now_at),
    'ratings',coalesce(e.ratings_summary,private.orientation_rating_summary(e.id)));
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
    if not coalesce((select reset_allowed from private.orientation_settings where id),false) then return jsonb_build_object('status','reset-off'); end if;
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
notify pgrst, 'reload schema';
