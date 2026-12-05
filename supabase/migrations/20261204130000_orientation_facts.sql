-- One stored, public fact per closed round. Subject metadata stays private.
alter table private.orientation_round_stats add column fact_context jsonb not null default '{}'::jsonb;

create or replace function private.orientation_fact_text(p_fact jsonb) returns text
language sql immutable security definer set search_path = '' as $$
  select case
    when p_fact ? 'text' then p_fact->>'text'
    else case p_fact->>'kind'
      when 'department' then (p_fact->>'department') || ' students have ' || (p_fact->>'percentage') || '% right so far, the best in the hall.'
      when 'toughest' then 'Only ' || (p_fact->>'percentage') || '% got question ' || (p_fact->>'number') || ' right, the toughest so far.'
      when 'perfect' then (p_fact->>'players') || case when (p_fact->>'players')::integer = 1
        then ' player hasn''t missed a question yet.' else ' players haven''t missed a question yet.' end
      when 'close' then case when (p_fact->>'gap')::integer = 0
        then 'The top 2 are level on ' || (p_fact->>'score') || ' correct. Speed decides.'
        else 'The top 2 are just 1 correct answer apart.' end
      when 'climber' then (p_fact->>'name') || ' jumped ' || (p_fact->>'movement') || ' places.'
      when 'streak' then (p_fact->>'name') || ' has ' || (p_fact->>'streak') || ' right in a row.'
      when 'fastest' then case when p_fact ? 'number' then (p_fact->>'name') || ' got question ' || (p_fact->>'number') || ' right in ' ||
        trim(trailing '.' from trim(trailing '0' from to_char((p_fact->>'seconds')::numeric,'FM999999990.00'))) || ' s, the fastest of the game.'
        else 'Fastest: ' || (p_fact->>'name') || ' · ' || (p_fact->>'seconds') || ' s' end
      when 'trend_up' then (p_fact->>'percentage') || '% got the last two right, up from ' || (p_fact->>'before') || '%.'
      when 'trend_down' then (p_fact->>'percentage') || '% got the last two right, down from ' || (p_fact->>'before') || '%.'
      when 'stakes' then case when (p_fact->>'tied')::integer > 1
        then (p_fact->>'tied') || ' players are tied at the top going into the final question.'
        else (p_fact->>'name') || ' leads with ' || (p_fact->>'score') || ' correct going into the final question.' end
      -- Previously stored rounds remain readable and maskable during an app-first rollout.
      when 'climbers' then 'Biggest climbers: ' || (select string_agg((x.value->>'name') || ' ▲ ' || (x.value->>'movement'),', ' order by x.ordinality)
        from jsonb_array_elements(p_fact->'players') with ordinality x(value,ordinality))
      else '' end
    end;
$$;

-- Scores only measure interest; eligibility and repeat exclusions always win.
-- All percentages use admitted players × counted rounds: a missed answer is not a right answer.
create function private.orientation_fact_pool(p_event uuid,p_round uuid,p_tally bigint,p_right integer)
returns table(interest numeric, fact jsonb)
language sql stable security definer set search_path = '' as $$
  with current_round as materialized (
    select * from private.orientation_rounds where id = p_round and event_id = p_event and not voided
  ), rounds as materialized (
    select r.id,r.number,r.participant_count as players,s.right_count,
      row_number() over(order by r.number desc) as ago
    from private.orientation_rounds r join current_round c on r.event_id = c.event_id and r.number <= c.number
    left join private.orientation_round_stats s on s.round_id = r.id
    where not r.voided and r.closes_at <= clock_timestamp()
  ), totals as (
    select count(*)::integer as counted from rounds
  ), standings as materialized (
    select s.*,p.department_id,p.department_name,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
    from private.orientation_tally_scores s join private.orientation_players p on p.id = s.player_id
    where s.tally_id = p_tally and p.event_id = p_event
  ), room as (
    select count(*)::integer as players,max(score) as score,max(streak) as streak,max(movement_two) as climb from standings
  ), departments as (
    select s.department_id,s.department_name,100.0 * sum(s.score) / nullif(count(*) * t.counted,0) as percentage
    from standings s cross join totals t where s.department_id is not null
    group by s.department_id,s.department_name,t.counted
  ), department_best as (
    select d.*,d.percentage - coalesce((select max(x.percentage) from departments x where x.department_id <> d.department_id),d.percentage) as margin
    from departments d where d.percentage = (select max(percentage) from departments)
      and (select count(*) from departments) >= 2
  ), shares as materialized (
    select r.*,case when r.id = p_round then p_right else r.right_count end as correct_total,
      100.0 * case when r.id = p_round then p_right else r.right_count end / nullif(r.players,0) as percentage
    from rounds r
  ), perfect as (
    select count(*)::integer as players from standings s cross join totals t where s.score = t.counted
  ), leaders as (
    select s.*,row_number() over(order by score desc,time_us,player_id) as ordinal from standings s
  ), fast as materialized (
    select a.player_id,p.department_id,r.number,r.ago,a.elapsed_us,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
    from rounds r join private.orientation_rounds rd on rd.id = r.id
    join private.orientation_questions q on q.id = rd.question_id
    join private.orientation_answers a on a.round_id = r.id and a.option = q.correct
    join private.orientation_players p on p.id = a.player_id
    order by a.elapsed_us,r.number,a.accepted_at,a.player_id limit 1
  ), trend as (
    select count(*) as rounds,
      100.0 * sum(correct_total) filter(where ago <= 2) / nullif(sum(players) filter(where ago <= 2),0) as percentage,
      100.0 * sum(correct_total) filter(where ago between 3 and 4) / nullif(sum(players) filter(where ago between 3 and 4),0) as prior_percentage
    from shares where ago <= 4
  )
  select 45 + least(d.margin / 2,40), jsonb_build_object('kind','department','departmentId',d.department_id,
    'department',d.department_name,'percentage',round(d.percentage)::integer) from department_best d
  union all
  select 55 + (50 - s.percentage),jsonb_build_object('kind','toughest','number',s.number,'percentage',round(s.percentage)::integer)
    from shares s where s.ago <= 2 and s.percentage < 50 and s.percentage = (select min(percentage) from shares)
  union all
  select 80 - 40.0 * p.players / r.players,jsonb_build_object('kind','perfect','players',p.players)
    from perfect p cross join room r where p.players > 0 and p.players < r.players
  union all
  select case when a.score = b.score then 70 else 45 end,jsonb_build_object('kind','close','score',a.score,'gap',a.score - b.score)
    from leaders a join leaders b on a.ordinal = 1 and b.ordinal = 2 where a.score - b.score between 0 and 1
  union all
  select 55 + least(35,100.0 * s.movement_two / r.players),jsonb_build_object('kind','climber','playerId',s.player_id,
    'departmentId',s.department_id,'name',s.name,'movement',s.movement_two)
    from standings s cross join room r where s.movement_two = r.climb and s.movement_two >= greatest(2,ceil(r.players * 0.05))
  union all
  select 45 + 2 * s.streak,jsonb_build_object('kind','streak','playerId',s.player_id,'departmentId',s.department_id,'name',s.name,'streak',s.streak)
    from standings s cross join room r where s.streak = r.streak and s.streak >= 4
  union all
  select 80 + least(15,coalesce((select 100.0 * (min(a.elapsed_us) - f.elapsed_us) / nullif(min(a.elapsed_us),0)
    from rounds old join private.orientation_rounds rd on rd.id = old.id
    join private.orientation_questions q on q.id = rd.question_id
    join private.orientation_answers a on a.round_id = old.id and a.option = q.correct where old.number < f.number),0)),
    jsonb_build_object('kind','fastest','playerId',f.player_id,'departmentId',f.department_id,'name',f.name,
      'number',f.number,'seconds',round(f.elapsed_us::numeric / 1000000,2)) from fast f where f.ago <= 2
  union all
  select 50 + abs(t.percentage - t.prior_percentage),jsonb_build_object('kind',case when t.percentage > t.prior_percentage then 'trend_up' else 'trend_down' end,
    'percentage',round(t.percentage)::integer,'before',round(t.prior_percentage)::integer)
    from trend t where t.rounds = 4 and abs(t.percentage - t.prior_percentage) >= 15
  union all
  select 1000,jsonb_build_object('kind','stakes','tied',count(*),'score',max(s.score)) ||
      case when count(*) = 1 then jsonb_build_object('playerId',(array_agg(s.player_id))[1],
        'departmentId',(array_agg(s.department_id))[1],'name',min(s.name)) else '{}'::jsonb end
    from standings s cross join room r cross join current_round c where c.number = 14 and s.score = r.score
      and s.time_us = (select min(top.time_us) from standings top where top.score = r.score)
    having count(*) > 0;
$$;

create function private.orientation_choose_fact(p_event uuid,p_round uuid,p_tally bigint,p_right integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with previous as (
    select s.fact_context from private.orientation_round_stats s
    join private.orientation_rounds r on r.id = s.round_id
    join private.orientation_rounds now_round on now_round.id = p_round and r.number < now_round.number
    where s.event_id = p_event and not r.voided and r.number in (2,4,6,8,12,14)
      and jsonb_array_length(s.facts) > 0 order by r.number desc limit 1
  )
  select candidate.fact from private.orientation_fact_pool(p_event,p_round,p_tally,p_right) candidate
    left join previous p on true
    where candidate.fact->>'kind' is distinct from p.fact_context->>'kind'
      and (candidate.fact->>'playerId' is null or candidate.fact->>'playerId' is distinct from p.fact_context->>'playerId')
      and (candidate.fact->>'departmentId' is null or candidate.fact->>'departmentId' is distinct from p.fact_context->>'departmentId')
    order by candidate.interest desc,candidate.fact->>'kind',candidate.fact->>'playerId',candidate.fact->>'departmentId',candidate.fact->>'number' limit 1;
$$;

create or replace function private.orientation_store_event_stats(p_event uuid,p_round uuid,p_tally bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare r private.orientation_rounds%rowtype; prev_round uuid; prev_two uuid; prev_top uuid;
  prev_tally bigint; two_tally bigint; top_tally bigint; counted integer;
  correct_count integer; answered_count integer; option_counts jsonb; fastest jsonb; leaders jsonb;
  facts jsonb := '[]'::jsonb; moments jsonb := '[]'::jsonb; fact_context jsonb;
begin
  perform pg_advisory_xact_lock(private.orientation_round_key(p_round));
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
  select count(*) into counted from private.orientation_rounds where event_id = p_event and not voided
    and number <= r.number and closes_at <= clock_timestamp();

  -- A correct counted answer extends the previous counted streak; a miss or no answer resets it.
  -- The previous tally is already stored above, so the full answer history is not scanned again.
  with display as (
    select s.player_id,
      case when a.option = q.correct then coalesce(p.streak,0) + 1 else 0 end as streak,
      p.position - s.position as movement, t.position - s.position as movement_two,
      b.position - s.position as top_movement
    from private.orientation_tally_scores s
    join private.orientation_questions q on q.id = r.question_id
    left join private.orientation_answers a on a.round_id = r.id and a.player_id = s.player_id
    left join private.orientation_tally_scores p on p.tally_id = prev_tally and p.player_id = s.player_id
    left join private.orientation_tally_scores t on t.tally_id = two_tally and t.player_id = s.player_id
    left join private.orientation_tally_scores b on b.tally_id = top_tally and b.player_id = s.player_id
    where s.tally_id = p_tally
  )
  update private.orientation_tally_scores s set streak = d.streak, movement = d.movement,
    movement_two = d.movement_two, top_movement = d.top_movement
    from display d where s.tally_id = p_tally and s.player_id = d.player_id;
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

  fact_context := private.orientation_choose_fact(p_event,p_round,p_tally,correct_count);
  if fact_context is not null then
    facts := jsonb_build_array(jsonb_build_object('kind',fact_context->>'kind','text',private.orientation_fact_text(fact_context)));
  end if;
  insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,closed_early,moments,facts,public_facts,top,fact_context)
    values(r.id,p_event,p_tally,r.participant_count,answered_count,correct_count,option_counts,fastest,r.closed_early,moments,facts,
      facts,leaders,coalesce(fact_context,'{}'::jsonb));
end $$;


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
      final_top = private.orientation_mask_rows(final_top,new.id),public_winners = private.orientation_mask_rows(public_winners,new.id)
      where id = new.event_id;
  end if;
  return null;
end $$;

-- Convert historical caches once, in display order; every other stored stat is left intact.
do $$ declare cached record; chosen jsonb; public_fact jsonb; begin
  for cached in select s.round_id,s.event_id,s.tally_id,s.right_count from private.orientation_round_stats s
    join private.orientation_rounds r on r.id = s.round_id where not r.voided order by s.event_id,r.number loop
    chosen := private.orientation_choose_fact(cached.event_id,cached.round_id,cached.tally_id,cached.right_count);
    public_fact := case when chosen is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
      'kind',chosen->>'kind','text',private.orientation_fact_text(chosen))) end;
    update private.orientation_round_stats set facts = public_fact,public_facts = public_fact,
      fact_context = coalesce(chosen,'{}'::jsonb) where round_id = cached.round_id;
  end loop;
end $$;

revoke all on function private.orientation_fact_pool(uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_choose_fact(uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_fact_text(jsonb) from public,anon,authenticated,service_role;
revoke all on function private.orientation_store_event_stats(uuid,uuid,bigint) from public,anon,authenticated,service_role;
revoke all on function private.orientation_mask_player() from public,anon,authenticated,service_role;
notify pgrst, 'reload schema';
