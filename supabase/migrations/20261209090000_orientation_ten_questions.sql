-- Ten-question quiz: Start still opens question 1 after 5 s (phones receive it at Start); from question 2, Get ready
-- is 3 s; each question takes answers for 12 s; Next and End are accepted from 4 s after a question closes; the quiz
-- ends after question 10. Standings movement compares with the previous As it stands page (4 with 2, 6 with 4, 8 with
-- 6, 10 and the final standings with 8). No fact or finale statistic is worked out or stored. A pack has exactly ten
-- main questions in any categories; spares are optional.
-- Copied from the latest definitions; each function changes only the lines noted above it. No stored row is updated
-- or deleted. Scoring, answers, draws, prizes, ratings, staff, collection and both safety catches are unchanged.

-- Source: 20261208100000_orientation_quicker_pacing.sql (only Get ready from question 2, now 3 s; the answer time, now 12 s;
-- Next and End, now from 4 s after the close; and the last question, now 10). Start stays 5 s.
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
      if p_action = 'next' and clock_timestamp() < r.closes_at + interval '4 seconds' then
        return jsonb_build_object('status',case when clock_timestamp() < r.closes_at then 'still-open' else 'answer-shown' end);
      end if;
      next_number := r.number + case when p_action = 'skip' then 0 else 1 end;
      if next_number > 10 then return jsonb_build_object('status','finish'); end if;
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
      e.starts_at := at_time + interval '5 seconds';
      update private.orientation_events set started_at = at_time,starts_at = e.starts_at where id = e.id;
    end if;
    opening := case when p_action = 'start' then e.starts_at else greatest(at_time + interval '3 seconds', e.starts_at) end;
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at)
      values(e.id,next_q,next_number,opening,opening + interval '12 seconds') returning id into next_round;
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
    if e.phase <> 'live' or r.number <> 10 or r.voided or clock_timestamp() < r.closes_at + interval '4 seconds' then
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
      big_screen = false,sound = true,finalized_at = null,department_board = null,
      podium = null,final_top = null,public_winners = null,ratings_summary = null,
      game_stats = null,public_game_stats = null where id = e.id;
    delete from private.orientation_rounds where event_id = e.id;
    delete from private.orientation_tallies where event_id = e.id;
  else return jsonb_build_object('status','invalid');
  end if;
  return public.orientation_host_state(e.id);
end $$;

-- Source: 20261206170000_orientation_get_ready_5s.sql (only the last question, now 10: its standings leave out places 1 to 3,
-- which the finale reveals).
create or replace function private.orientation_room(p_e private.orientation_events,p_r private.orientation_rounds,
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
  if p_r.id is not null and not p_r.voided and p_e.phase <> 'off' and p_now >= p_e.starts_at - interval '5 seconds' then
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
      private.orientation_cached_public_rows(stats.public_top,stats.top_members,p_player,coalesce(p_r.number = 10,false))
      else private.orientation_public_rows(leaders,p_player,coalesce(p_r.number = 10,false)) end,
    'facts',facts,'moments',case when p_now >= p_r.closes_at then coalesce(current_stats.moments,'[]'::jsonb) else '[]'::jsonb end,
    'podium',podium,'winners',winners,
    'gameStats',case when p_e.finalized_at is not null then coalesce(p_e.public_game_stats,'[]'::jsonb) else '[]'::jsonb end,
    'departments',(select coalesce(jsonb_agg(jsonb_build_object('name',d.value->>'name','position',(d.value->>'position')::integer,
      'players',(d.value->>'players')::integer,'average',(d.value->>'average')::numeric) order by d.ordinality),'[]'::jsonb)
      from jsonb_array_elements(coalesce(p_e.department_board,'[]'::jsonb)) with ordinality d(value,ordinality)),
    'drawPending',p_e.phase = 'ended' and not p_e.winners_finalized);
end $$;

-- Source: 20261208100000_orientation_quicker_pacing.sql (only the standings baseline, now the previous even question, and the fact
-- step, which no question reaches now; its safety catch is kept as it was).
create or replace function private.orientation_store_event_stats(p_event uuid,p_round uuid,p_tally bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare r private.orientation_rounds%rowtype; prev_round uuid; prev_two uuid; prev_top uuid;
  prev_tally bigint; two_tally bigint; top_tally bigint; counted integer;
  correct_count integer; answered_count integer; option_counts jsonb; fastest jsonb; leaders jsonb;
  facts jsonb := '[]'::jsonb; moments jsonb := '[]'::jsonb; fact_context jsonb;
begin
  if not pg_try_advisory_xact_lock(private.orientation_round_key(p_round)) then return; end if;
  if (select event_stats_ready from private.orientation_tallies where id = p_tally) then return; end if;
  select * into r from private.orientation_rounds where id = p_round and event_id = p_event
    and not voided and closes_at <= clock_timestamp();
  if r.id is null then return; end if;
  select id into prev_round from private.orientation_rounds where event_id = p_event and not voided
    and number < r.number and closes_at <= clock_timestamp() order by number desc limit 1;
  select id into prev_two from private.orientation_rounds where event_id = p_event and not voided
    and number < r.number and closes_at <= clock_timestamp() order by number desc offset 1 limit 1;
  select id into prev_top from private.orientation_rounds where event_id = p_event and not voided
    and number = ((r.number - 1) / 2) * 2
    and closes_at <= clock_timestamp();
  if prev_round is not null then prev_tally := private.orientation_tally(p_event,prev_round); end if;
  if prev_two is not null then two_tally := private.orientation_tally(p_event,prev_two); end if;
  if prev_top is not null then top_tally := private.orientation_tally(p_event,prev_top); end if;
  -- A predecessor can be claimed by a different transaction. Do not freeze partial streaks
  -- or movement: leave this tally unfinished so a later poll retries the whole display step.
  if (prev_round is not null and not coalesce((select event_stats_ready from private.orientation_tallies where id = prev_tally),false))
    or (prev_two is not null and not coalesce((select event_stats_ready from private.orientation_tallies where id = two_tally),false))
    or (prev_top is not null and not coalesce((select event_stats_ready from private.orientation_tallies where id = top_tally),false)) then
    return;
  end if;
  select count(*) into counted from private.orientation_rounds where event_id = p_event and not voided
    and number <= r.number and closes_at <= clock_timestamp();

  -- Bind each lookup to this player through the existing (tally_id,player_id) primary key.
  -- A self-join can estimate a new tally as one row and rescan all 300 rows for every player.
  update private.orientation_tally_scores s set (streak,movement,movement_two,top_movement) = (
    select case when a.option = q.correct then coalesce(p.streak,0) + 1 else 0 end,
      p.position - s.position,t.position - s.position,b.position - s.position
    from private.orientation_questions q
    left join private.orientation_answers a on a.round_id = r.id and a.player_id = s.player_id
    left join private.orientation_tally_scores p on p.tally_id = prev_tally and p.player_id = s.player_id
    left join private.orientation_tally_scores t on t.tally_id = two_tally and t.player_id = s.player_id
    left join private.orientation_tally_scores b on b.tally_id = top_tally and b.player_id = s.player_id
    where q.id = r.question_id
  ) where s.tally_id = p_tally;
  update private.orientation_tallies set event_stats_ready = true where id = p_tally;
  -- Roster changes can require another phase-2 tally; the closed question's room stats stay frozen.
  if exists(select 1 from private.orientation_round_stats where round_id = r.id) then return; end if;

  select count(*),count(*) filter(where a.option = q.correct) into answered_count,correct_count
    from private.orientation_answers a join private.orientation_questions q on q.id = r.question_id where a.round_id = r.id;
  select jsonb_agg(coalesce(c.total,0) order by opt.n) into option_counts
    from generate_series(0,(select jsonb_array_length(options) - 1 from private.orientation_questions where id = r.question_id)) opt(n)
    left join (select option,count(*) as total from private.orientation_answers where round_id = r.id group by option) c on c.option = opt.n;
  select jsonb_build_object('playerId',p.id,'name',case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end,
      'seconds',round(a.elapsed_us::numeric / 1000000,2)) into fastest
    from private.orientation_answers a join private.orientation_questions q on q.id = r.question_id
    join private.orientation_players p on p.id = a.player_id
    where a.round_id = r.id and a.option = q.correct order by a.elapsed_us,p.id limit 1;
  select coalesce(jsonb_agg(x.row order by x.position,x.player_id),'[]'::jsonb) into leaders from (
    select s.player_id,s.position,jsonb_build_object('playerId',p.id,'name',case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end,
      'score',s.score,'position',s.position,'movement',s.top_movement) as row
    from private.orientation_tally_scores s join private.orientation_players p on p.id = s.player_id
    where s.tally_id = p_tally order by s.position,s.player_id limit 10
  ) x;

  if r.participant_count > 0 and correct_count = r.participant_count then
    moments := moments || jsonb_build_array('Everyone got it!');
  elsif r.participant_count > 0 and correct_count * 100.0 / r.participant_count < 40 then
    moments := moments || jsonb_build_array('Tough one! Only ' || floor(correct_count * 100.0 / r.participant_count)::integer || '% got it');
  end if;
  if r.closed_early then
    moments := moments || jsonb_build_array('Everyone answered in ' || ceil(extract(epoch from r.closes_at - r.opens_at))::integer || ' s');
  end if;

  -- A failed fact leaves this question without one; its results and standings are stored as always.
  if false then
    begin
      fact_context := private.orientation_choose_fact(p_event,p_round,p_tally,correct_count);
      if fact_context is not null then
        facts := jsonb_build_array(jsonb_build_object('kind',fact_context->>'kind','text',private.orientation_fact_text(fact_context)));
        if coalesce(facts->0->>'text','') = '' then raise exception 'no sentence for fact kind %',fact_context->>'kind'; end if;
      end if;
    exception when others then
      fact_context := null; facts := '[]'::jsonb;
      raise warning 'Orientation fact skipped for round %: %',p_round,sqlerrm;
    end;
  end if;
  insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,closed_early,moments,facts,public_facts,top,fact_context)
    values(r.id,p_event,p_tally,r.participant_count,answered_count,correct_count,option_counts,fastest,r.closed_early,moments,facts,
      facts,leaders,coalesce(fact_context,'{}'::jsonb));
end $$;

-- Source: 20261208100000_orientation_quicker_pacing.sql (only the final standings baseline, now question 8, and the finale statistics,
-- now none; their safety catch is kept as it was).
create or replace function private.orientation_finalize(p_event uuid,p_draw boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare e private.orientation_events%rowtype; v_podium jsonb; v_leaders jsonb; v_winners jsonb;
  v_game_stats jsonb; v_public_game_stats jsonb;
begin
  perform private.orientation_finalize_base(p_event,p_draw);
  select * into e from private.orientation_events where id = p_event for update;
  if e.phase not in ('ended','off') then return; end if;
  if e.department_board is null then
    update private.orientation_events set department_board = private.orientation_department_board(p_event) where id = p_event;
  end if;
  if not e.winners_finalized or e.finalized_at is not null then return; end if;
  with ranked as materialized (
    select s.player_id,s.score,s.position,
      (select old.position - s.position from private.orientation_tally_scores old join private.orientation_tallies t on t.id = old.tally_id
        join private.orientation_rounds r on r.id = t.round_id and r.number = 8 and not r.voided
        where t.event_id = p_event and old.player_id = s.player_id order by t.computed_at desc limit 1) as movement,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
      from private.orientation_scores(p_event) s join private.orientation_players p on p.id = s.player_id
  ), top as (
    select * from ranked order by position,player_id limit 10
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('playerId',player_id,'name',name,'position',position,'score',score) order by position,player_id),'[]'::jsonb)
      from top where position <= 3),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'score',x.score,'movement',x.movement) order by x.position,x.player_id),'[]'::jsonb) from top x),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'prize',w.prize_name) order by w.prize),'[]'::jsonb)
      from private.orientation_winners w join ranked x on x.player_id = w.player_id where w.event_id = p_event)
    into v_podium,v_leaders,v_winners;
  -- A failed statistic leaves the finale without game statistics; the results above are stored as always.
  begin
    v_game_stats := jsonb_build_array();
    select coalesce(jsonb_agg(x.value - 'playerId' order by x.ordinality),'[]'::jsonb) into v_public_game_stats
      from jsonb_array_elements(v_game_stats) with ordinality x(value,ordinality);
  exception when others then
    v_game_stats := '[]'::jsonb; v_public_game_stats := '[]'::jsonb;
    raise warning 'Orientation game statistics skipped for event %: %',p_event,sqlerrm;
  end;
  update private.orientation_events set podium = v_podium,final_top = v_leaders,public_winners = v_winners,
    game_stats = v_game_stats,public_game_stats = v_public_game_stats,finalized_at = clock_timestamp()
    where id = p_event;
end $$;

-- Source: 20261128100400_orientation_import.sql (only the pack rules: exactly ten main questions in any categories, spares
-- optional and still general or CampusIntell, 10 to 45 questions in all; the unused loop variable goes).
create or replace function public.orientation_import(p_event uuid, p_pack jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_live_operator(); q jsonb; opt jsonb; n integer := 0;
  correct_count integer; answer_index integer; options jsonb; existing_hash text;
begin
  if p_event is null or jsonb_typeof(p_pack) <> 'object'
    or p_pack->>'kind' not in ('official','practice') or p_pack->>'title' is null
    or char_length(btrim(p_pack->>'title')) not between 1 and 100
    or jsonb_typeof(p_pack->'questions') is distinct from 'array'
    or jsonb_array_length(p_pack->'questions') not between 10 and 45 then
    raise exception 'Invalid question pack' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(p_pack->'questions') x where x->>'spare' = 'false') <> 10 then
    raise exception 'Expected ten main questions' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_pack->'questions') x
      where x->>'spare' = 'true' and x->>'category' not in ('general','campusintell')) then
    raise exception 'Expected general or CampusIntell spares' using errcode = '22023';
  end if;
  -- Serialize duplicate imports even when the event row does not yet exist.
  perform pg_advisory_xact_lock(hashtextextended(p_event::text,0));
  select import_hash into existing_hash from private.orientation_events where id = p_event;
  if found then
    if existing_hash <> md5(p_pack::text) then raise exception 'Event already contains a different pack' using errcode = '22023'; end if;
    return p_event;
  end if;
  insert into private.orientation_events(id,title,kind,import_hash)
    values(p_event,btrim(p_pack->>'title'),p_pack->>'kind',md5(p_pack::text));
  -- Main ordinals always remain 1..10 regardless of where spares appear in the source file.
  for q in select value from jsonb_array_elements(p_pack->'questions') with ordinality order by (value->>'spare')::boolean, ordinality loop
    n := n + 1;
    if jsonb_typeof(q->'spare') is distinct from 'boolean' or q->>'category' not in ('orientation','general','campusintell')
      or q->>'prompt' is null or char_length(btrim(q->>'prompt')) not between 1 and 240
      or jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options') not between 2 and 4 then
      raise exception 'Invalid question' using errcode = '22023';
    end if;
    options := '[]'::jsonb; correct_count := 0; answer_index := null;
    for opt in select value from jsonb_array_elements(q->'options') loop
      if jsonb_typeof(opt->'text') is distinct from 'string' or char_length(btrim(opt->>'text')) not between 1 and 120
        or jsonb_typeof(opt->'correct') is distinct from 'boolean' then
        raise exception 'Invalid option' using errcode = '22023';
      end if;
      if (opt->>'correct')::boolean then correct_count := correct_count + 1; answer_index := jsonb_array_length(options); end if;
      options := options || jsonb_build_array(btrim(opt->>'text'));
    end loop;
    if (select count(distinct value) from jsonb_array_elements(options)) <> jsonb_array_length(options) then
      raise exception 'Options must be distinct' using errcode = '22023';
    end if;
    if correct_count <> 1 then raise exception 'Expected exactly one correct option' using errcode = '22023'; end if;
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(p_event,n,q->>'category',(q->>'spare')::boolean,btrim(q->>'prompt'),options,answer_index);
  end loop;
  return p_event;
end $$;

-- CREATE OR REPLACE keeps every grant; the private helpers' boundary and the import's grants are restated unchanged.
revoke all on function private.orientation_room(private.orientation_events,private.orientation_rounds,private.orientation_questions,uuid,uuid,integer,timestamptz) from public,anon,authenticated,service_role;
revoke all on function private.orientation_store_event_stats(uuid,uuid,bigint) from public,anon,authenticated,service_role;
revoke all on function private.orientation_finalize(uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function public.orientation_import(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.orientation_import(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
