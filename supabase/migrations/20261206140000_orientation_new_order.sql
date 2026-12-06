-- Deploy the app that accepts room.gameStats before applying this migration.
-- Copy the latest display/finalization functions; scoring, draws and answer admission stay intact.
alter table private.orientation_events add column game_stats jsonb,add column public_game_stats jsonb;

-- Source: 20261205100000_orientation_stats_nowait.sql (only movement baseline and facts cadence).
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
    and number = ((r.number - 1) / 3) * 3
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

  if r.number in (2,4,8,10,14) then
    fact_context := private.orientation_choose_fact(p_event,p_round,p_tally,correct_count);
  end if;
  if fact_context is not null then
    facts := jsonb_build_array(jsonb_build_object('kind',fact_context->>'kind','text',private.orientation_fact_text(fact_context)));
  end if;
  insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,closed_early,moments,facts,public_facts,top,fact_context)
    values(r.id,p_event,p_tally,r.participant_count,answered_count,correct_count,option_counts,fastest,r.closed_early,moments,facts,
      facts,leaders,coalesce(fact_context,'{}'::jsonb));
end $$;

-- Source: 20261204130000_orientation_facts.sql (only previous-fact cadence).
create or replace function private.orientation_choose_fact(p_event uuid,p_round uuid,p_tally bigint,p_right integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with previous as (
    select s.fact_context from private.orientation_round_stats s
    join private.orientation_rounds r on r.id = s.round_id
    join private.orientation_rounds now_round on now_round.id = p_round and r.number < now_round.number
    where s.event_id = p_event and not r.voided and r.number in (2,4,8,10,14)
      and jsonb_array_length(s.facts) > 0 order by r.number desc limit 1
  )
  select candidate.fact from private.orientation_fact_pool(p_event,p_round,p_tally,p_right) candidate
    left join previous p on true
    where candidate.fact->>'kind' is distinct from p.fact_context->>'kind'
      and (candidate.fact->>'playerId' is null or candidate.fact->>'playerId' is distinct from p.fact_context->>'playerId')
      and (candidate.fact->>'departmentId' is null or candidate.fact->>'departmentId' is distinct from p.fact_context->>'departmentId')
    order by candidate.interest desc,candidate.fact->>'kind',candidate.fact->>'playerId',candidate.fact->>'departmentId',candidate.fact->>'number' limit 1;
$$;

-- Source: 20261204100200_orientation_event_stats.sql (movement baseline and once-only game caches).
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
        join private.orientation_rounds r on r.id = t.round_id and r.number = 12 and not r.voided
        where t.event_id = p_event and old.player_id = s.player_id order by t.computed_at desc limit 1) as movement,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
      from private.orientation_scores(p_event) s join private.orientation_players p on p.id = s.player_id
  ), top as (
    select * from ranked order by position,player_id limit 10
  ), rounds as materialized (
    select r.id,r.number,q.correct,s.players,s.right_count
      from private.orientation_rounds r join private.orientation_questions q on q.id = r.question_id
      left join private.orientation_round_stats s on s.round_id = r.id
      where r.event_id = p_event and not r.voided
  ), responses as materialized (
    -- One indexed answer lookup per player/round, shared by fastest, perfect and longest run.
    -- Missing answers remain rows so they break a run; voided rounds never enter this pass.
    select p.player_id,p.name,p.position,r.number,a.elapsed_us,coalesce(a.option = r.correct,false) as right_answer
      from rounds r cross join ranked p
      left join private.orientation_answers a on a.round_id = r.id and a.player_id = p.player_id
  ), runs as (
    select x.*,count(*) filter(where not x.right_answer) over (
      partition by x.player_id order by x.number rows unbounded preceding) as run
      from responses x
  ), player_runs as materialized (
    select player_id,name,position,run,count(*) filter(where right_answer)::integer as streak
      from runs group by player_id,name,position,run
  ), perfect as (
    select count(*)::integer as players from player_runs
      where streak > 0 and streak = (select count(*) from rounds)
  ), game_stats as (
    select coalesce(jsonb_agg(x.fact order by x.n) filter(where x.fact is not null),'[]'::jsonb) as rows
      from (values
        (1,(select jsonb_build_object('kind','toughest','number',r.number,
            'percentage',floor(r.right_count * 100.0 / r.players)::integer)
          from rounds r where r.players > 0 order by r.right_count * 100.0 / r.players,r.number limit 1)),
        (2,(select jsonb_build_object('kind','fastest','playerId',x.player_id,'name',x.name,'number',x.number,
            'seconds',round(x.elapsed_us::numeric / 1000000,1))
          from responses x where x.right_answer order by x.elapsed_us,x.number,x.player_id limit 1)),
        (3,case when (select players from perfect) > 0 then
          jsonb_build_object('kind','perfect','count',(select players from perfect))
          else (select jsonb_build_object('kind','streak','playerId',x.player_id,'name',x.name,'streak',x.streak)
            from player_runs x where x.streak >= 3 order by x.streak desc,x.position,x.player_id limit 1) end)
      ) x(n,fact)
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('playerId',player_id,'name',name,'position',position,'score',score) order by position,player_id),'[]'::jsonb)
      from top where position <= 3),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'score',x.score,'movement',x.movement) order by x.position,x.player_id),'[]'::jsonb) from top x),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'prize',w.prize_name) order by w.prize),'[]'::jsonb)
      from private.orientation_winners w join ranked x on x.player_id = w.player_id where w.event_id = p_event),
    (select rows from game_stats)
    into v_podium,v_leaders,v_winners,v_game_stats;
  select coalesce(jsonb_agg(x.value - 'playerId' order by x.ordinality),'[]'::jsonb) into v_public_game_stats
    from jsonb_array_elements(v_game_stats) with ordinality x(value,ordinality);
  update private.orientation_events set podium = v_podium,final_top = v_leaders,public_winners = v_winners,
    game_stats = v_game_stats,public_game_stats = v_public_game_stats,finalized_at = clock_timestamp()
    where id = p_event;
end $$;

-- Source: 20261204100300_orientation_event_projection.sql (stored column read and preload gate; no added queries).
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
  if p_r.id is not null and not p_r.voided and p_e.phase <> 'off' and p_now >= p_e.starts_at - interval '3 seconds' then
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
    'gameStats',case when p_e.finalized_at is not null then coalesce(p_e.public_game_stats,'[]'::jsonb) else '[]'::jsonb end,
    'departments',(select coalesce(jsonb_agg(jsonb_build_object('name',d.value->>'name','position',(d.value->>'position')::integer,
      'players',(d.value->>'players')::integer,'average',(d.value->>'average')::numeric) order by d.ordinality),'[]'::jsonb)
      from jsonb_array_elements(coalesce(p_e.department_board,'[]'::jsonb)) with ordinality d(value,ordinality)),
    'drawPending',p_e.phase = 'ended' and not p_e.winners_finalized);
end $$;

-- Source: 20261204100300_orientation_event_projection.sql (only the three-second preload gate).
-- Screen and host projections use orientation_room and have no independent starts_at gate.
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
  if r.id is not null and not r.voided and e.phase <> 'off' and now_at >= e.starts_at - interval '3 seconds' then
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

-- Source: 20261204130000_orientation_facts.sql (mask both game caches in the existing name-hiding update).
create or replace function private.orientation_mask_player() returns trigger
language plpgsql security definer set search_path = '' as $$
declare selected record; masked jsonb;
begin
  if new.hidden and not old.hidden then
    update private.orientation_round_stats s set top = private.orientation_mask_rows(s.top,new.id),
      fastest = case when s.fastest->>'playerId' = new.id::text then jsonb_set(s.fastest,'{name}',to_jsonb('Name hidden'::text)) else s.fastest end,
      facts = (select coalesce(jsonb_agg(case when f.value->>'kind' = 'climbers' then
          jsonb_set(f.value,'{players}',private.orientation_mask_rows(f.value->'players',new.id))
        when f.value->>'playerId' = new.id::text then jsonb_set(f.value,'{name}',to_jsonb('Name hidden'::text))
        else f.value end order by f.ordinality),'[]'::jsonb) from jsonb_array_elements(s.facts) with ordinality f(value,ordinality))
      where s.event_id = new.event_id;
    for selected in select s.round_id,s.fact_context from private.orientation_round_stats s
      where s.event_id = new.event_id and s.fact_context->>'playerId' = new.id::text loop
      masked := jsonb_set(selected.fact_context,'{name}',to_jsonb('Name hidden'::text));
      update private.orientation_round_stats set fact_context = masked,
        facts = jsonb_build_array(jsonb_build_object('kind',masked->>'kind','text',private.orientation_fact_text(masked)))
        where round_id = selected.round_id;
    end loop;
    update private.orientation_round_stats s set public_facts = case when s.fact_context <> '{}'::jsonb or s.facts = '[]'::jsonb then s.facts else (
      select coalesce(jsonb_agg(private.orientation_fact_text(f.value) order by f.ordinality),'[]'::jsonb)
        from jsonb_array_elements(s.facts) with ordinality f(value,ordinality)) end where s.event_id = new.event_id;
    update private.orientation_events set podium = private.orientation_mask_rows(podium,new.id),
      final_top = private.orientation_mask_rows(final_top,new.id),public_winners = private.orientation_mask_rows(public_winners,new.id),
      game_stats = private.orientation_mask_rows(game_stats,new.id),
      public_game_stats = case when game_stats is null then null else (
        select coalesce(jsonb_agg(x.value - 'playerId' order by x.ordinality),'[]'::jsonb)
          from jsonb_array_elements(private.orientation_mask_rows(game_stats,new.id)) with ordinality x(value,ordinality)) end
      where id = new.event_id;
  end if;
  return null;
end $$;

-- Source: 20261204100300_orientation_event_projection.sql (clear both game caches).
create or replace function public.admin_orientation_purge(p_event uuid,p_actor text,p_reason text) returns jsonb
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
      podium = null,final_top = null,public_winners = null,ratings_summary = null,game_stats = null,public_game_stats = null where id = p_event;
    result := jsonb_set(result,'{removed}',(result->'removed') || jsonb_build_object('ratings',ratings,'questionStats',stats,'departments',departments));
    update private.orientation_purges set removed = result->'removed' where id = (
      select id from private.orientation_purges where event_id = p_event order by id desc limit 1);
  end if;
  return result;
end $$;
revoke all on function public.admin_orientation_purge(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_orientation_purge(uuid,text,text) to service_role;

-- Source: 20261206120000_orientation_test_reset.sql (opening offsets and reset cleanup only).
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
    opening := case when p_action = 'start' then e.starts_at else greatest(at_time + interval '3 seconds', e.starts_at) end;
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
      big_screen = false,sound = true,finalized_at = null,department_board = null,
      podium = null,final_top = null,public_winners = null,ratings_summary = null,
      game_stats = null,public_game_stats = null where id = e.id;
    delete from private.orientation_rounds where event_id = e.id;
    delete from private.orientation_tallies where event_id = e.id;
  else return jsonb_build_object('status','invalid');
  end if;
  return public.orientation_host_state(e.id);
end $$;

-- CREATE OR REPLACE preserves the existing host grants and each helper's private boundary.
revoke all on function private.orientation_store_event_stats(uuid,uuid,bigint) from public,anon,authenticated,service_role;
revoke all on function private.orientation_choose_fact(uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_finalize(uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function private.orientation_room(private.orientation_events,private.orientation_rounds,private.orientation_questions,uuid,uuid,integer,timestamptz) from public,anon,authenticated,service_role;
revoke all on function private.orientation_mask_player() from public,anon,authenticated,service_role;
notify pgrst, 'reload schema';
