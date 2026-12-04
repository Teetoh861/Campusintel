-- Event upgrade 4: explicit room-only projection, private player stats, ratings and retention.
create function private.orientation_public_rows(p_rows jsonb,p_player uuid default null,p_hide_podium boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name',x.value->>'name','position',(x.value->>'position')::integer,
      'score',(x.value->>'score')::integer,'movement',(x.value->>'movement')::integer,
      'isMe',coalesce(x.value->>'playerId' = p_player::text,false)) order by x.ordinality),'[]'::jsonb)
    from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) with ordinality x(value,ordinality)
    where not p_hide_podium or (x.value->>'position')::integer between 4 and 10;
$$;

create function private.orientation_cached_public_rows(p_rows jsonb,p_members jsonb,p_player uuid,p_hide_podium boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb := coalesce(p_rows,'[]'::jsonb); mine integer;
begin
  mine := (p_members->>p_player::text)::integer;
  if mine is not null then result := jsonb_set(result,array[mine::text,'isMe'],'true'::jsonb); end if;
  if not p_hide_podium then return result; end if;
  select coalesce(jsonb_agg(x.value order by x.ordinality),'[]'::jsonb) into result
    from jsonb_array_elements(result) with ordinality x(value,ordinality)
    where (x.value->>'position')::integer between 4 and 10;
  return result;
end $$;

create function private.orientation_room(p_e private.orientation_events,p_r private.orientation_rounds,
  p_q private.orientation_questions,p_settled uuid,p_player uuid,p_joined integer,p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare stats private.orientation_round_stats%rowtype; current_stats private.orientation_round_stats%rowtype;
  question jsonb := null; leaders jsonb; facts jsonb := '[]'::jsonb; podium jsonb := '[]'::jsonb; winners jsonb := '[]'::jsonb;
begin
  if p_settled is not null then
    select * into stats from private.orientation_round_stats where round_id = p_settled;
    if stats.round_id is null then
      perform private.orientation_tally(p_e.id,p_settled,p_joined);
      select * into stats from private.orientation_round_stats where round_id = p_settled;
    end if;
  end if;
  leaders := stats.top;
  if p_e.finalized_at is not null then
    leaders := p_e.final_top;
    select coalesce(jsonb_agg(jsonb_build_object('name',x.value->>'name','position',(x.value->>'position')::integer,
      'score',(x.value->>'score')::integer) order by x.ordinality),'[]'::jsonb) into podium
      from jsonb_array_elements(coalesce(p_e.podium,'[]'::jsonb)) with ordinality x(value,ordinality);
    select coalesce(jsonb_agg(jsonb_build_object('name',x.value->>'name','position',(x.value->>'position')::integer,
      'prize',x.value->>'prize') order by x.ordinality),'[]'::jsonb) into winners
      from jsonb_array_elements(coalesce(p_e.public_winners,'[]'::jsonb)) with ordinality x(value,ordinality);
  end if;
  if p_r.id is not null and not p_r.voided and p_e.phase <> 'off' and p_now >= p_e.starts_at then
    if p_now >= p_r.closes_at then
      select * into current_stats from private.orientation_round_stats where round_id = p_r.id;
      facts := coalesce(current_stats.public_facts,'[]'::jsonb);
    end if;
    question := jsonb_build_object('id',p_r.id,'number',p_r.number,'prompt',p_q.prompt,'options',p_q.options,
      'opensAt',p_r.opens_at,'closesAt',p_r.closes_at,'answered',p_r.answer_count,'players',p_r.participant_count,
      'correct',case when p_now >= p_r.closes_at then p_q.correct else null end,
      'counts',case when p_now >= p_r.closes_at then current_stats.counts else null end,
      'right',case when p_now >= p_r.closes_at then current_stats.right_count else null end,
      'fastest',case when p_now >= p_r.closes_at and current_stats.fastest is not null then jsonb_build_object(
        'name',current_stats.fastest->>'name','seconds',(current_stats.fastest->>'seconds')::numeric) else null end,
      'closedEarly',p_now >= p_r.closes_at and p_r.closed_early);
  end if;
  return jsonb_build_object('eventId',p_e.id,'title',p_e.title,'kind',p_e.kind,'phase',p_e.phase,
    'pin',case when p_e.phase in ('lobby','live') then p_e.pin else null end,
    'joined',p_joined,'joiners',(select coalesce(jsonb_agg(recent.name order by recent.joined_at desc,recent.id),'[]'::jsonb)
      from (select p.id,p.joined_at,p.first_name || ' ' || left(p.surname,1) || '.' as name
        from private.orientation_players p where p.event_id = p_e.id and not p.hidden order by p.joined_at desc,p.id limit 20) recent),
    'serverNow',p_now,'startsAt',p_e.starts_at,'finalizedAt',p_e.finalized_at,
    'bigScreen',p_e.big_screen,'sound',p_e.sound,'question',question,
    'top',case when p_e.finalized_at is null then
      private.orientation_cached_public_rows(stats.public_top,stats.top_members,p_player,coalesce(p_r.number = 15,false))
      else private.orientation_public_rows(leaders,p_player,coalesce(p_r.number = 15,false)) end,
    'facts',facts,'moments',case when p_now >= p_r.closes_at then coalesce(current_stats.moments,'[]'::jsonb) else '[]'::jsonb end,
    'podium',podium,'winners',winners,
    'departments',(select coalesce(jsonb_agg(jsonb_build_object('name',d.value->>'name','position',(d.value->>'position')::integer,
      'players',(d.value->>'players')::integer,'average',(d.value->>'average')::numeric) order by d.ordinality),'[]'::jsonb)
      from jsonb_array_elements(coalesce(p_e.department_board,'[]'::jsonb)) with ordinality d(value,ordinality)),
    'drawPending',p_e.phase = 'ended' and not p_e.winners_finalized);
end $$;

create function private.orientation_personal(p_event uuid,p_settled uuid,p_player uuid,p_players integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  -- One indexed read of the stored personal result; no answer history or repeated event/player lookup.
  select jsonb_build_object('streak',coalesce(mine.streak,0),'movement',mine.movement,
    'tenthScore',(select s.score from private.orientation_tally_scores s
      where s.tally_id = t.id order by s.position,s.player_id offset 9 limit 1),
    'department',(select jsonb_build_object('name',d.value->>'name','position',(d.value->>'position')::integer,
        'total',jsonb_array_length(e.department_board))
      from jsonb_array_elements(coalesce(e.department_board,'[]'::jsonb)) d(value)
      where d.value->>'departmentId' = p.department_id::text)) into result
  from (values (1)) anchor(n)
  left join private.orientation_players p on p.id = p_player and p.event_id = p_event
  left join private.orientation_events e on e.id = p_event
  left join private.orientation_tallies t on t.event_id = p_event and t.round_id = p_settled and t.players = p_players
  left join private.orientation_tally_scores mine on mine.tally_id = t.id and mine.player_id = p_player;
  return result;
end $$;

-- Keep the phase-2 score/rank fields and its five-row compatibility board unchanged.
-- The event, round, question and last closed round are still read together without row locks.
create or replace function public.orientation_poll(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.orientation_viewer(); now_at timestamptz := clock_timestamp(); picked record;
  e private.orientation_events%rowtype; r private.orientation_rounds%rowtype; q private.orientation_questions%rowtype; settled uuid;
  p private.orientation_players%rowtype; w private.orientation_winners%rowtype; mine integer; joined integer; question jsonb := null; board jsonb;
begin
  select x as ev,cr as rd,cq as qu,done.id as settled into picked
    from private.orientation_events x
    left join private.orientation_rounds cr on cr.id = x.current_round
    left join private.orientation_questions cq on cq.id = cr.question_id
    left join lateral (select s.id from private.orientation_rounds s where s.event_id = x.id and not s.voided
      and s.closes_at <= now_at order by s.number desc limit 1) done on true
    where x.phase <> 'draft' and x.id = coalesce(p_event,(
      select y.id from private.orientation_events y left join private.orientation_players m on m.event_id = y.id and m.user_id = u
      where y.phase in ('lobby','live','ended') order by (y.phase in ('lobby','live')) desc,(y.kind = 'official') desc,
      (m.id is not null) desc,y.created_at desc limit 1));
  e := picked.ev; r := picked.rd; q := picked.qu; settled := picked.settled;
  if e.id is null then return jsonb_build_object('status','inactive'); end if;
  select * into p from private.orientation_players where event_id = e.id and user_id = u;
  if p.id is null then
    if e.phase in ('off','ended') then return jsonb_build_object('status','inactive'); end if;
    if not private.orientation_can_play(u,e.kind) then return jsonb_build_object('status','ineligible'); end if;
    return jsonb_build_object('status','join','eventId',e.id,'title',e.title,'phase',e.phase,
      'firstName',(select first_name from public.profiles where id = u));
  end if;
  if r.id is not null and not r.voided and e.phase <> 'off' and now_at >= e.starts_at then
    select a.option into mine from private.orientation_answers a where a.round_id = r.id and a.player_id = p.id;
    question := jsonb_build_object('id',r.id,'number',r.number,'prompt',q.prompt,'options',q.options,
      'opensAt',r.opens_at,'closesAt',r.closes_at,'selected',mine,
      'correct',case when now_at >= r.closes_at then q.correct else null end,
      'gotIt',case when now_at >= r.closes_at then coalesce(mine = q.correct,false) else null end);
  end if;
  select count(*) into joined from private.orientation_players where event_id = e.id;
  board := private.orientation_board(e.id,settled,p.id,joined);
  select * into w from private.orientation_winners where event_id = e.id and player_id = p.id;
  return jsonb_build_object('status','ok','eventId',e.id,'title',e.title,'kind',e.kind,'phase',e.phase,
    'serverNow',now_at,'startsAt',e.starts_at,'joined',joined,'question',question,
    'me',jsonb_build_object('name',p.first_name || ' ' || p.surname,'score',(board->>'score')::integer,
      'position',(board->>'position')::integer,'prize',w.prize_name,
      'prizePosition',case when w.player_id is null then null else (board->>'position')::integer end,
      'claimCode',w.claim_code,'collected',case when w.player_id is null then null else w.collected_at is not null end),
    'top',board->'top','drawPending',e.phase = 'ended' and not e.winners_finalized,
    'room',private.orientation_room(e,r,q,settled,p.id,joined,now_at),
    'personal',private.orientation_personal(e.id,settled,p.id,joined),
    'rating',(select rating from private.orientation_ratings where event_id = e.id and player_id = p.id));
end $$;

create function public.orientation_screen(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); is_operator boolean; picked record; now_at timestamptz := clock_timestamp(); joined integer;
  e private.orientation_events%rowtype; r private.orientation_rounds%rowtype; q private.orientation_questions%rowtype;
begin
  if not private.has_live_account_session() then raise exception 'Account session required' using errcode = '42501'; end if;
  is_operator := exists(select 1 from public.profiles where id = actor and role = 'operator');
  select x as ev,cr as rd,cq as qu,done.id as settled into picked
    from private.orientation_events x left join private.orientation_rounds cr on cr.id = x.current_round
    left join private.orientation_questions cq on cq.id = cr.question_id
    left join lateral (select s.id from private.orientation_rounds s where s.event_id = x.id and not s.voided
      and s.closes_at <= now_at order by s.number desc limit 1) done on true
    where (p_event is null or x.id = p_event) and (is_operator or exists(
      select 1 from private.orientation_staff m where m.event_id = x.id and m.user_id = actor))
    order by x.created_at desc limit 1;
  e := picked.ev; r := picked.rd; q := picked.qu;
  if e.id is null then
    if is_operator and p_event is null then return jsonb_build_object('status','empty','operator',true,'room',null); end if;
    raise exception 'Event staff authorization required' using errcode = '42501';
  end if;
  select count(*) into joined from private.orientation_players where event_id = e.id;
  return jsonb_build_object('status','ok','operator',is_operator,'room',private.orientation_room(e,r,q,picked.settled,null,joined,now_at));
end $$;
revoke all on function public.orientation_screen(uuid) from public, anon, authenticated, service_role;
grant execute on function public.orientation_screen(uuid) to authenticated;

alter function public.orientation_host_state(uuid) set schema private;
alter function private.orientation_host_state(uuid) rename to orientation_host_state_legacy;
revoke all on function private.orientation_host_state_legacy(uuid) from public, anon, authenticated, service_role;
create function public.orientation_host_state(p_event uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare state jsonb := private.orientation_host_state_legacy(p_event); picked record; now_at timestamptz := clock_timestamp(); joined integer;
  e private.orientation_events%rowtype; r private.orientation_rounds%rowtype; q private.orientation_questions%rowtype; questions jsonb;
begin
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
revoke all on function public.orientation_host_state(uuid) from public, anon, authenticated, service_role;
grant execute on function public.orientation_host_state(uuid) to authenticated;

create function public.orientation_rate(p_event uuid,p_rating text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.orientation_player_account(); e private.orientation_events%rowtype; player uuid;
begin
  select * into e from private.orientation_events where id = p_event for update;
  if e.id is null or e.phase = 'off' then return jsonb_build_object('status','closed'); end if;
  if e.phase <> 'ended' or e.finalized_at is null or clock_timestamp() < e.finalized_at + interval '25 seconds' then
    return jsonb_build_object('status','not-ready');
  end if;
  if p_rating is null or p_rating not in ('loved','okay','not-for-me') then return jsonb_build_object('status','invalid'); end if;
  select id into player from private.orientation_players where event_id = p_event and user_id = actor;
  if player is null then return jsonb_build_object('status','not-joined'); end if;
  insert into private.orientation_ratings(event_id,player_id,rating) values(p_event,player,p_rating)
    on conflict(event_id,player_id) do update set rating = excluded.rating,updated_at = clock_timestamp();
  update private.orientation_events set ratings_summary = private.orientation_rating_summary(p_event) where id = p_event;
  return public.orientation_poll(p_event);
end $$;
revoke all on function public.orientation_rate(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.orientation_rate(uuid,text) to authenticated;

alter function public.admin_orientation_purge(uuid,text,text) set schema private;
alter function private.admin_orientation_purge(uuid,text,text) rename to orientation_purge_base;
revoke all on function private.orientation_purge_base(uuid,text,text) from public, anon, authenticated, service_role;
create function public.admin_orientation_purge(p_event uuid,p_actor text,p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb; ratings integer; stats integer; departments integer;
begin
  perform 1 from private.orientation_events where id = p_event for update;
  select count(*) into ratings from private.orientation_ratings where event_id = p_event;
  select count(*) into stats from private.orientation_round_stats where event_id = p_event;
  select coalesce(jsonb_array_length(department_board),0) into departments from private.orientation_events where id = p_event;
  result := private.orientation_purge_base(p_event,p_actor,p_reason);
  if result->>'state' = 'purged' then
    update private.orientation_events set big_screen = false,sound = true,finalized_at = null,department_board = null,
      podium = null,final_top = null,public_winners = null,ratings_summary = null where id = p_event;
    result := jsonb_set(result,'{removed}',(result->'removed') || jsonb_build_object('ratings',ratings,'questionStats',stats,'departments',departments));
    update private.orientation_purges set removed = result->'removed' where id = (
      select id from private.orientation_purges where event_id = p_event order by id desc limit 1);
  end if;
  return result;
end $$;
revoke all on function public.admin_orientation_purge(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_orientation_purge(uuid,text,text) to service_role;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname like 'orientation_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role',f.signature);
  end loop;
end $$;

-- Recompile transitions against the new projection and finalization wrappers.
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
notify pgrst, 'reload schema';
