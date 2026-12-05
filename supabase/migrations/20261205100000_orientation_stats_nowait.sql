-- Polls never queue behind closed-round standings, display stats, facts, or an answer still committing.
-- The exclusive try-claim uses the existing answer key: one transaction computes, rollback releases it.
-- Public JSON already supports missing room stats; no app rollout is required.

create or replace function private.orientation_tally_base(p_event uuid, p_round uuid, p_players integer default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare found_id bigint; through integer;
begin
  if p_event is null or p_round is null then return null; end if;
  select t.id into found_id from private.orientation_tallies t
    where t.event_id = p_event and t.round_id = p_round
      and t.players = coalesce(p_players, (select count(*) from private.orientation_players p where p.event_id = p_event));
  if found_id is not null then return found_id; end if;
  -- An accepted answer may still be committing, or another poll may be storing this round.
  -- Leave both alone and retry on a later poll; never queue database connections here.
  if not pg_try_advisory_xact_lock(private.orientation_round_key(p_round)) then return null; end if;
  select t.id into found_id from private.orientation_tallies t
    where t.event_id = p_event and t.round_id = p_round
      and t.players = (select count(*) from private.orientation_players p where p.event_id = p_event);
  if found_id is not null then return found_id; end if;
  select r.number into through from private.orientation_rounds r
    where r.id = p_round and r.event_id = p_event and not r.voided and r.closes_at <= clock_timestamp();
  if through is null then return null; end if;
  -- One statement, one snapshot: the roster count, the leaders and every row come from the same standings.
  with standings as materialized (
    select s.player_id, s.score, s.time_us, s.position from private.orientation_standings(p_event, through) s
  ), header as (
    insert into private.orientation_tallies(event_id, round_id, players, leaders)
      select p_event, p_round, count(*), count(*) filter (where standings.score > 0) from standings
      on conflict (event_id, round_id, players) do nothing
      returning id
  ), stored as (
    insert into private.orientation_tally_scores(tally_id, player_id, score, time_us, "position")
      select header.id, standings.player_id, standings.score, standings.time_us, standings.position
      from header cross join standings
  )
  select header.id into found_id from header;
  if found_id is null then
    select t.id into found_id from private.orientation_tallies t
      where t.event_id = p_event and t.round_id = p_round
        and t.players = (select count(*) from private.orientation_players p where p.event_id = p_event);
  end if;
  return found_id;
end $$;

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
    and number = case when r.number > 10 then 10 when r.number > 5 then 5 else 0 end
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

  if r.number in (2,4,6,8,12,14) then
    fact_context := private.orientation_choose_fact(p_event,p_round,p_tally,correct_count);
  end if;
  if fact_context is not null then
    facts := jsonb_build_array(jsonb_build_object('kind',fact_context->>'kind','text',private.orientation_fact_text(fact_context)));
  end if;
  insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,closed_early,moments,facts,public_facts,top,fact_context)
    values(r.id,p_event,p_tally,r.participant_count,answered_count,correct_count,option_counts,fastest,r.closed_early,moments,facts,
      facts,leaders,coalesce(fact_context,'{}'::jsonb));
end $$;

-- Last committed standings while a new tally is being stored. No live ranking on losing polls.
create or replace function private.orientation_stored_tally(p_event uuid,p_settled uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select t.id from private.orientation_tallies t
    join private.orientation_rounds r on r.id = t.round_id and r.event_id = t.event_id
    join private.orientation_rounds settled on settled.id = p_settled and settled.event_id = p_event
    where t.event_id = p_event and not r.voided and r.number <= settled.number
      and r.closes_at <= clock_timestamp()
    order by r.number desc,t.computed_at desc,t.id desc limit 1;
$$;

create or replace function private.orientation_scores(p_event uuid)
returns table(player_id uuid, score integer, time_us bigint, "position" integer)
language plpgsql security definer set search_path = '' as $$
declare settled uuid; tally bigint; zero integer;
begin
  if exists (select 1 from private.orientation_final_scores f where f.event_id = p_event) then
    return query select f.player_id, f.score, f.time_us, coalesce(d.drawn_position, f.position)
      from private.orientation_final_scores f left join private.orientation_drawn(p_event) d on d.player_id = f.player_id
      where f.event_id = p_event;
    return;
  end if;
  select r.id into settled from private.orientation_rounds r
    where r.event_id = p_event and not r.voided and r.closes_at <= clock_timestamp() order by r.number desc limit 1;
  if settled is null then
    return query select p.id, 0, 0::bigint, 1 from private.orientation_players p where p.event_id = p_event;
    return;
  end if;
  tally := coalesce(private.orientation_tally(p_event, settled), private.orientation_stored_tally(p_event, settled));
  select t.leaders + 1 into zero from private.orientation_tallies t where t.id = tally;
  return query select p.id, coalesce(s.score, 0), coalesce(s.time_us, 0::bigint), coalesce(s.position, zero, 1)
    from private.orientation_players p
    left join private.orientation_tally_scores s on s.tally_id = tally and s.player_id = p.id
    where p.event_id = p_event;
end $$;

create or replace function private.orientation_board_base(p_event uuid, p_settled uuid, p_player uuid, p_players integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tally bigint; mine_score integer; mine_position integer; top jsonb;
begin
  if exists (select 1 from private.orientation_final_scores f where f.event_id = p_event) then
    select f.score, coalesce(d.drawn_position, f.position) into mine_score, mine_position
      from private.orientation_final_scores f left join private.orientation_drawn(p_event) d on d.player_id = f.player_id
      where f.event_id = p_event and f.player_id = p_player;
    -- A draw orders players inside their tie, never above its frozen rank, so the leaders are ranked 1 to 5.
    select coalesce(jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name)
        order by x.position, x.player_id), '[]'::jsonb) into top
      from (select c.player_id, c.position, c.score,
          case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
        from (select f.player_id, f.score, coalesce(d.drawn_position, f.position) as position
            from private.orientation_final_scores f
            left join private.orientation_drawn(p_event) d on d.player_id = f.player_id
            where f.event_id = p_event and f.position <= 5) c
        join private.orientation_players pl on pl.id = c.player_id
        order by c.position, c.player_id limit 5) x;
    if mine_position is null then
      mine_score := 0;
      mine_position := 1 + (select count(*) from private.orientation_final_scores f where f.event_id = p_event and f.score > 0);
    end if;
  elsif p_settled is not null then
    tally := coalesce(private.orientation_tally(p_event, p_settled, p_players), private.orientation_stored_tally(p_event, p_settled));
    select s.score, s.position into mine_score, mine_position
      from private.orientation_tally_scores s where s.tally_id = tally and s.player_id = p_player;
    if mine_position is null then
      mine_score := 0;
      select t.leaders + 1 into mine_position from private.orientation_tallies t where t.id = tally;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name)
        order by x.position, x.player_id), '[]'::jsonb) into top
      from (select s.player_id, s.position, s.score,
          case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
        from private.orientation_tally_scores s join private.orientation_players pl on pl.id = s.player_id
        where s.tally_id = tally order by s.position, s.player_id limit 5) x;
  else
    -- No closed round yet: everyone shares position 1 with no correct answers.
    mine_score := 0; mine_position := 1;
    select coalesce(jsonb_agg(jsonb_build_object('position', 1, 'score', 0, 'name', x.name) order by x.id), '[]'::jsonb) into top
      from (select pl.id, case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
        from private.orientation_players pl where pl.event_id = p_event order by pl.id limit 5) x;
  end if;
  return jsonb_build_object('score', coalesce(mine_score, 0), 'position', coalesce(mine_position, 1), 'top', top);
end $$;

-- Old caches on rounds without a facts screen need no fact computation or retained subject metadata.
update private.orientation_round_stats s set facts = '[]'::jsonb,public_facts = '[]'::jsonb,fact_context = '{}'::jsonb
  from private.orientation_rounds r where r.id = s.round_id and r.number not in (2,4,6,8,12,14)
    and (s.facts <> '[]'::jsonb or s.public_facts <> '[]'::jsonb or s.fact_context <> '{}'::jsonb);

revoke all on function private.orientation_stored_tally(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function private.orientation_tally_base(uuid,uuid,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_store_event_stats(uuid,uuid,bigint) from public,anon,authenticated,service_role;
revoke all on function private.orientation_scores(uuid) from public,anon,authenticated,service_role;
revoke all on function private.orientation_board_base(uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
