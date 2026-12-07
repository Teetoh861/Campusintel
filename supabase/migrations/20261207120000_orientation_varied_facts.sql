-- Varied quiz facts and finale stats. Deploy the app that accepts the new fact kinds and game statistics first.
-- Only the fact and finale-stat functions change; no stored row is updated or deleted, so finished quizzes keep
-- every fact they showed. Scoring, answers, timing, standings, draws and prizes are untouched, and a failure in
-- either step is caught: the question still closes and the quiz still ends.

-- Source: 20261204130000_orientation_facts.sql. Three sentences per kind. The chosen fact stores its sentence,
-- so hiding a name re-renders the same one; a stored fact without a sentence keeps today's first sentence.
-- No department fact is chosen or rendered again; a round that showed one keeps its stored text. PL/pgSQL
-- keeps the compiled function for the connection, so a close no longer parses every sentence; only the branch
-- it needs is planned, once per connection.
create or replace function private.orientation_fact_text(p_fact jsonb) returns text
language plpgsql immutable security definer set search_path = '' as $$
declare v_pick text := coalesce(p_fact->>'sentence','1'); v_number text := p_fact->>'number';
  v_percentage text := p_fact->>'percentage'; v_score text := p_fact->>'score'; v_name text := p_fact->>'name';
  v_seconds text; v_picked text; v_answer text;
begin
  if p_fact ? 'text' then return p_fact->>'text'; end if;
  case p_fact->>'kind'
    when 'toughest' then
      if v_percentage = '0' then
        return case v_pick
          when '2' then 'Question ' || v_number || ' is the toughest so far: no one got it right.'
          when '3' then 'Question ' || v_number || ' beat everyone, the hardest yet.'
          else 'No one got question ' || v_number || ' right, the toughest so far.' end;
      end if;
      return case v_pick
        when '2' then 'Question ' || v_number || ' is the toughest so far, with ' || v_percentage || '% right.'
        when '3' then 'Question ' || v_number || ' is the hardest yet: only ' || v_percentage || '% got it right.'
        else 'Only ' || v_percentage || '% got question ' || v_number || ' right, the toughest so far.' end;
    when 'perfect' then
      if (p_fact->>'players')::integer = 1 then
        return case v_pick
          when '2' then '1 player has every answer right so far.'
          when '3' then '1 player is still on a perfect score.'
          else '1 player hasn''t missed a question yet.' end;
      end if;
      return case v_pick
        when '2' then (p_fact->>'players') || ' players have every answer right so far.'
        when '3' then (p_fact->>'players') || ' players are still on a perfect score.'
        else (p_fact->>'players') || ' players haven''t missed a question yet.' end;
    when 'close' then
      if (p_fact->>'gap')::integer = 0 then
        return case v_pick
          when '2' then '1st and 2nd both have ' || v_score || ' correct, so speed splits them.'
          when '3' then 'The top 2 are tied on ' || v_score || ' correct, and the quicker one leads.'
          else 'The top 2 are level on ' || v_score || ' correct. Speed decides.' end;
      end if;
      return case v_pick
        when '2' then 'Only 1 correct answer separates 1st and 2nd.'
        when '3' then '1st and 2nd are a single correct answer apart.'
        else 'The top 2 are just 1 correct answer apart.' end;
    when 'climber' then
      return case v_pick
        when '2' then v_name || ' climbed ' || (p_fact->>'movement') || ' places in the last two questions.'
        when '3' then v_name || ' is up ' || (p_fact->>'movement') || ' places.'
        else v_name || ' jumped ' || (p_fact->>'movement') || ' places.' end;
    when 'streak' then
      return case v_pick
        when '2' then v_name || ' has got the last ' || (p_fact->>'streak') || ' questions right.'
        when '3' then 'That''s ' || (p_fact->>'streak') || ' in a row for ' || v_name || '.'
        else v_name || ' has ' || (p_fact->>'streak') || ' right in a row.' end;
    when 'fastest' then
      if not p_fact ? 'number' then return 'Fastest: ' || v_name || ' · ' || (p_fact->>'seconds') || ' s'; end if;
      v_seconds := trim(trailing '.' from trim(trailing '0' from to_char((p_fact->>'seconds')::numeric,'FM999999990.00')));
      return case v_pick
        when '2' then v_name || ' answered question ' || v_number || ' correctly in ' || v_seconds || ' s, the quickest yet.'
        when '3' then v_name || ' holds the fastest right answer: ' || v_seconds || ' s on question ' || v_number || '.'
        else v_name || ' got question ' || v_number || ' right in ' || v_seconds || ' s, the fastest of the game.' end;
    when 'trend_up' then
      return case v_pick
        when '2' then 'Right answers are up to ' || v_percentage || '% over the last two questions, from ' || (p_fact->>'before') || '%.'
        when '3' then 'The last two questions went better: ' || v_percentage || '% right, up from ' || (p_fact->>'before') || '%.'
        else v_percentage || '% got the last two right, up from ' || (p_fact->>'before') || '%.' end;
    when 'trend_down' then
      return case v_pick
        when '2' then 'Right answers are down to ' || v_percentage || '% over the last two questions, from ' || (p_fact->>'before') || '%.'
        when '3' then 'The last two questions were harder: ' || v_percentage || '% right, down from ' || (p_fact->>'before') || '%.'
        else v_percentage || '% got the last two right, down from ' || (p_fact->>'before') || '%.' end;
    when 'stakes' then
      if (p_fact->>'tied')::integer > 1 then
        return case v_pick
          when '2' then (p_fact->>'tied') || ' players share the lead with one question left.'
          when '3' then 'It''s a ' || (p_fact->>'tied') || '-way tie at the top before the final question.'
          else (p_fact->>'tied') || ' players are tied at the top going into the final question.' end;
      end if;
      return case v_pick
        when '2' then v_name || ' is in front on ' || v_score || ' correct, with one question left.'
        when '3' then 'One question left, and ' || v_name || ' leads on ' || v_score || ' correct.'
        else v_name || ' leads with ' || v_score || ' correct going into the final question.' end;
    when 'new_leader' then
      return case v_pick
        when '2' then 'There''s a new leader: ' || v_name || ', on ' || v_score || ' correct.'
        when '3' then v_name || ' moves into 1st place with ' || v_score || ' correct.'
        else v_name || ' takes the lead with ' || v_score || ' correct.' end;
    when 'only_one' then
      return case v_pick
        when '2' then v_name || ' was the only one to get question ' || v_number || ' right.'
        when '3' then 'Question ' || v_number || ' beat everyone except ' || v_name || '.'
        else 'Only ' || v_name || ' got question ' || v_number || ' right.' end;
    when 'clean_sweep' then
      return case v_pick
        when '2' then 'All ' || (p_fact->>'answered') || ' answers to question ' || v_number || ' were right.'
        when '3' then 'Not a single wrong answer on question ' || v_number || '.'
        else 'Everyone who answered question ' || v_number || ' got it right, all ' || (p_fact->>'answered') || ' of them.' end;
    when 'popular_wrong' then
      v_picked := chr(65 + (p_fact->>'option')::integer); v_answer := chr(65 + (p_fact->>'correct')::integer);
      return case v_pick
        when '2' then v_picked || ' tempted ' || v_percentage || '% on question ' || v_number || ', but the answer was ' || v_answer || '.'
        when '3' then 'On question ' || v_number || ', ' || v_percentage || '% picked ' || v_picked || ' instead of ' || v_answer || '.'
        else v_percentage || '% went for ' || v_picked || ' on question ' || v_number || ', but the answer was ' || v_answer || '.' end;
    -- Previously stored rounds remain readable and maskable during an app-first rollout.
    when 'climbers' then
      return 'Biggest climbers: ' || (select string_agg((x.value->>'name') || ' ▲ ' || (x.value->>'movement'),', ' order by x.ordinality)
        from jsonb_array_elements(p_fact->'players') with ordinality x(value,ordinality));
    else
      return '';
  end case;
end $$;

-- Source: 20261204130000_orientation_facts.sql. Interest only ranks eligible facts; rare moments score above
-- common ones and stakes stays on top. Every fact that names a player carries its playerId for name hiding.
create or replace function private.orientation_fact_pool(p_event uuid,p_round uuid,p_tally bigint,p_right integer)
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
    select s.*,case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
    from private.orientation_tally_scores s join private.orientation_players p on p.id = s.player_id
    where s.tally_id = p_tally and p.event_id = p_event
  ), room as (
    -- firsts: players in 1st now; were_first: players who were in 1st after the previous counted question.
    select count(*)::integer as players,max(score) as score,max(streak) as streak,max(movement_two) as climb,
      count(*) filter(where position = 1) as firsts,count(*) filter(where position + movement = 1) as were_first from standings
  ), shares as materialized (
    select r.*,case when r.id = p_round then p_right else r.right_count end as correct_total,
      100.0 * case when r.id = p_round then p_right else r.right_count end / nullif(r.players,0) as percentage
    from rounds r
  ), perfect as (
    select count(*)::integer as players from standings s cross join totals t where s.score = t.counted
  ), leaders as (
    -- The same 1st and 2nd as before, without numbering the whole room.
    select s.score,row_number() over(order by s.score desc,s.time_us,s.player_id) as ordinal
    from (select * from standings order by score desc,time_us,player_id limit 2) s
  ), fast as materialized (
    -- The same record as before; only its one winner's name is looked up, after the record is found.
    select x.player_id,x.number,x.ago,x.elapsed_us,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
    from (select a.player_id,r.number,r.ago,a.elapsed_us
      from rounds r join private.orientation_rounds rd on rd.id = r.id
      join private.orientation_questions q on q.id = rd.question_id
      join private.orientation_answers a on a.round_id = r.id and a.option = q.correct
      order by a.elapsed_us,r.number,a.accepted_at,a.player_id limit 1) x
    join private.orientation_players p on p.id = x.player_id
  ), trend as (
    select count(*) as rounds,
      100.0 * sum(correct_total) filter(where ago <= 2) / nullif(sum(players) filter(where ago <= 2),0) as percentage,
      100.0 * sum(correct_total) filter(where ago between 3 and 4) / nullif(sum(players) filter(where ago between 3 and 4),0) as prior_percentage
    from shares where ago <= 4
  ), question as materialized (
    -- This question's answers by option, read once through the (round_id,player_id) key.
    select c.id,c.number,c.participant_count as players,q.correct,count(a.option)::integer as answered,
      array[count(*) filter(where a.option = 0),count(*) filter(where a.option = 1),
        count(*) filter(where a.option = 2),count(*) filter(where a.option = 3)]::integer[] as picks
    from current_round c join private.orientation_questions q on q.id = c.question_id
    left join private.orientation_answers a on a.round_id = c.id
    group by c.id,c.number,c.participant_count,q.correct
  )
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
    'name',s.name,'movement',s.movement_two)
    from standings s cross join room r where s.movement_two = r.climb and s.movement_two >= greatest(2,ceil(r.players * 0.05))
  union all
  select 45 + 2 * s.streak,jsonb_build_object('kind','streak','playerId',s.player_id,'name',s.name,'streak',s.streak)
    from standings s cross join room r where s.streak = r.streak and s.streak >= 4
  union all
  select 80 + least(15,coalesce((select 100.0 * (min(a.elapsed_us) - f.elapsed_us) / nullif(min(a.elapsed_us),0)
    from rounds old join private.orientation_rounds rd on rd.id = old.id
    join private.orientation_questions q on q.id = rd.question_id
    join private.orientation_answers a on a.round_id = old.id and a.option = q.correct where old.number < f.number),0)),
    jsonb_build_object('kind','fastest','playerId',f.player_id,'name',f.name,
      'number',f.number,'seconds',round(f.elapsed_us::numeric / 1000000,2)) from fast f where f.ago <= 2
  union all
  select 50 + abs(t.percentage - t.prior_percentage),jsonb_build_object('kind',case when t.percentage > t.prior_percentage then 'trend_up' else 'trend_down' end,
    'percentage',round(t.percentage)::integer,'before',round(t.prior_percentage)::integer)
    from trend t where t.rounds = 4 and abs(t.percentage - t.prior_percentage) >= 15
  union all
  select 1000,jsonb_build_object('kind','stakes','tied',count(*),'score',max(s.score)) ||
      case when count(*) = 1 then jsonb_build_object('playerId',(array_agg(s.player_id))[1],'name',min(s.name)) else '{}'::jsonb end
    from standings s cross join room r cross join current_round c where c.number = 14 and s.score = r.score
      and s.time_us = (select min(top.time_us) from standings top where top.score = r.score)
    having count(*) > 0
  union all
  -- Alone in 1st now, and not alone in 1st after the previous counted question (movement compares with that tally).
  select 82 + q.number,jsonb_build_object('kind','new_leader','playerId',l.player_id,'name',l.name,'score',l.score)
    from standings l cross join room r cross join question q
    where l.position = 1 and l.score > 0 and r.firsts = 1 and (l.movement is distinct from 0 or r.were_first > 1)
  union all
  -- Exactly one right answer in a room of at least two.
  select 70 + least(40,q.players),jsonb_build_object('kind','only_one','playerId',a.player_id,
      'name',case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end,'number',q.number)
    from question q join private.orientation_answers a on a.round_id = q.id and a.option = q.correct
    join private.orientation_players p on p.id = a.player_id
    where p_right = 1 and q.players >= 2
  union all
  -- Everyone who answered got it right, with at least three answers.
  select 60 + least(40,q.answered),jsonb_build_object('kind','clean_sweep','number',q.number,'answered',q.answered)
    from question q where q.answered >= 3 and p_right = q.answered
  union all
  -- The most-picked wrong option, when at least a quarter of those who answered picked it; ties go to the first letter.
  select least(90,50 + (100.0 * w.total / q.answered - 25)),jsonb_build_object('kind','popular_wrong','number',q.number,
      'option',w.option,'correct',q.correct,'percentage',floor(100.0 * w.total / q.answered)::integer)
    from question q cross join lateral (select x.ordinality::integer - 1 as option,x.total from unnest(q.picks) with ordinality x(total,ordinality)
      where x.ordinality - 1 <> q.correct order by x.total desc,x.ordinality limit 1) w
    where w.total > 0 and w.total * 4 >= q.answered;
$$;

-- Source: 20261206140000_orientation_new_order.sql. A fact after Stats questions 1, 2, 4, 5, 7, 8, 10, 11, 13 and 14.
-- Never a kind from the last 3 facts or a person from the last 2 (stakes may name the leader again). If nothing
-- passes, allow the same person first, then a kind from 2 or 3 facts back, but never the kind just shown.
-- A returning kind takes the next of its three sentences.
create or replace function private.orientation_choose_fact(p_event uuid,p_round uuid,p_tally bigint,p_right integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with shown as (
    -- Facts already shown in this quiz, newest first, and the sentence each kind used last (a fact stored
    -- before sentences existed used the first). A Stats question without a fact does not count.
    select coalesce(jsonb_agg(s.fact_context order by r.number desc),'[]'::jsonb) as facts,
      coalesce(jsonb_object_agg(s.fact_context->>'kind',coalesce(s.fact_context->'sentence','1'::jsonb) order by r.number)
        filter(where s.fact_context->>'kind' is not null),'{}'::jsonb) as sentences
    from private.orientation_rounds c
    join private.orientation_rounds r on r.event_id = c.event_id and r.number < c.number
    join private.orientation_round_stats s on s.round_id = r.id
    where c.id = p_round and not r.voided and r.number in (1,2,4,5,7,8,10,11,13,14) and jsonb_array_length(s.facts) > 0
  )
  select candidate.fact || jsonb_build_object('sentence',case x.sentences->>(candidate.fact->>'kind')
      when '1' then 2 when '2' then 3 when '3' then 1 else 1 end)
  from private.orientation_rounds c cross join shown x
  cross join lateral private.orientation_fact_pool(p_event,p_round,p_tally,p_right) candidate
  where c.id = p_round and c.event_id = p_event and not c.voided and c.number in (1,2,4,5,7,8,10,11,13,14)
    and candidate.fact->>'kind' is distinct from x.facts->0->>'kind'
  -- 0: passes both rules; 1: names a person from the last 2 facts; 2: a kind from 2 or 3 facts back.
  order by case when candidate.fact->>'kind' in (x.facts->1->>'kind',x.facts->2->>'kind') then 2
      when candidate.fact->>'kind' <> 'stakes' and candidate.fact->>'playerId' in (x.facts->0->>'playerId',x.facts->1->>'playerId') then 1
      else 0 end,
    candidate.interest desc,candidate.fact->>'kind',candidate.fact->>'playerId',candidate.fact->>'number'
  limit 1;
$$;

-- Source: 20261206140000_orientation_new_order.sql (only the facts cadence and its safety catch).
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

  -- A failed fact leaves this question without one; its results and standings are stored as always.
  if r.number in (1,2,4,5,7,8,10,11,13,14) then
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

-- Every finale result that applies, at most one per kind, with its interest. n fixes the order of equal interest.
-- Named rows keep a private playerId for name hiding.
create function private.orientation_game_stat_candidates(p_event uuid) returns table(n integer, interest numeric, fact jsonb)
language sql stable security definer set search_path = '' as $$
  with ranked as materialized (
    select s.player_id,s.score,s.time_us,s.position,
      case when p.hidden then 'Name hidden' else p.first_name || ' ' || p.surname end as name
      from private.orientation_scores(p_event) s join private.orientation_players p on p.id = s.player_id
  ), rounds as materialized (
    select r.id,r.number,q.correct,s.players,s.right_count
      from private.orientation_rounds r join private.orientation_questions q on q.id = r.question_id
      left join private.orientation_round_stats s on s.round_id = r.id
      where r.event_id = p_event and not r.voided
  ), responses as materialized (
    -- One indexed answer lookup per player/round, shared by fastest, perfect, longest run and answers.
    -- Missing answers remain rows so they break a run; voided rounds never enter this pass.
    select p.player_id,p.name,p.position,r.number,a.elapsed_us,a.player_id is not null as answered,
      coalesce(a.option = r.correct,false) as right_answer
      from rounds r cross join ranked p
      left join private.orientation_answers a on a.round_id = r.id and a.player_id = p.player_id
  ), runs as (
    select x.*,count(*) filter(where not x.right_answer) over (
      partition by x.player_id order by x.number rows unbounded preceding) as run
      from responses x
  ), player_runs as materialized (
    select player_id,name,position,run,count(*) filter(where right_answer)::integer as streak
      from runs group by player_id,name,position,run
  ), totals as (
    select (select count(*)::integer from rounds) as rounds,(select count(*)::integer from ranked) as players,
      (select count(*)::integer from player_runs where streak > 0 and streak = (select count(*) from rounds)) as perfect,
      (select count(*)::integer from responses where answered) as answers
  ), shares as (
    select r.number,r.right_count * 100.0 / r.players as share from rounds r where r.players > 0
  ), toughest as (
    select s.* from shares s order by s.share,s.number limit 1
  ), lowest as (
    -- Each player's lowest standing after any counted question.
    select s.player_id,max(s.position) as position
      from private.orientation_tallies t join private.orientation_rounds r on r.id = t.round_id and not r.voided
      join private.orientation_tally_scores s on s.tally_id = t.id
      where t.event_id = p_event and r.event_id = p_event group by s.player_id
  ), top_two as (
    select (array_agg(x.score order by x.position,x.player_id))[1] as first,
      (array_agg(x.score order by x.position,x.player_id))[2] as second from ranked x
  ), candidates(n,interest,fact) as (
    select 1,90 + 10.0 * (t.players - t.perfect) / t.players,jsonb_build_object('kind','perfect','count',t.perfect)
      from totals t where t.perfect > 0
    union all
    select 2,case when x.first = x.second then 88 else 80 end,jsonb_build_object('kind','close_finish','gap',x.first - x.second)
      from top_two x where x.first > 0 and x.first - x.second between 0 and 1
    union all
    select 3,60 + least(25,50.0 * x.places / t.players),jsonb_build_object('kind','climb',
        'playerId',x.player_id,'name',x.name,'places',x.places)
      from totals t cross join lateral (select y.player_id,y.name,l.position - y.position as places
        from ranked y join lowest l on l.player_id = y.player_id
        order by l.position - y.position desc,y.position,y.player_id limit 1) x
      where x.places >= greatest(2,ceil(t.players * 0.05))
    union all
    select 4,55 + 2 * x.streak,jsonb_build_object('kind','streak','playerId',x.player_id,'name',x.name,'streak',x.streak)
      from totals t cross join lateral (select * from player_runs y where y.streak >= 3
        order by y.streak desc,y.position,y.player_id limit 1) x
      where t.perfect = 0
    union all
    select 5,50 + (50 - s.share) / 2,jsonb_build_object('kind','toughest','number',s.number,'percentage',floor(s.share)::integer)
      from toughest s
    union all
    select 6,70,jsonb_build_object('kind','fastest','playerId',x.player_id,'name',x.name,'number',x.number,
        'seconds',round(x.elapsed_us::numeric / 1000000,1))
      from (select * from responses y where y.right_answer order by y.elapsed_us,y.number,y.player_id limit 1) x
    union all
    select 7,62,jsonb_build_object('kind','quickest','playerId',x.player_id,'name',x.name,
        'seconds',round(x.time_us::numeric / x.score / 1000000,1))
      from totals t cross join lateral (select * from ranked y where y.score > 0 and y.score * 2 >= t.rounds
        order by y.time_us::numeric / y.score,y.position,y.player_id limit 1) x
    union all
    select 8,40 + (s.share - 50) / 5,jsonb_build_object('kind','easiest','number',s.number,'percentage',floor(s.share)::integer)
      from (select y.* from shares y where y.share > (select share from toughest) order by y.share desc,y.number limit 1) s
    union all
    select 9,30,jsonb_build_object('kind','answers','count',t.answers) from totals t where t.answers > 0
  )
  select c.n,c.interest,c.fact from candidates c;
$$;

-- The finale's three most interesting results, most interesting first. Each kind has at most one candidate, so
-- two of a kind never appear, and equal interest keeps a fixed order: the result is the same every time.
create function private.orientation_game_stats(p_event uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.fact order by x.interest desc,x.n),'[]'::jsonb)
    from (select c.n,c.interest,c.fact from private.orientation_game_stat_candidates(p_event) c order by c.interest desc,c.n limit 3) x;
$$;

-- Source: 20261206140000_orientation_new_order.sql (game statistics come from orientation_game_stats, guarded).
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
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('playerId',player_id,'name',name,'position',position,'score',score) order by position,player_id),'[]'::jsonb)
      from top where position <= 3),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'score',x.score,'movement',x.movement) order by x.position,x.player_id),'[]'::jsonb) from top x),
    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'prize',w.prize_name) order by w.prize),'[]'::jsonb)
      from private.orientation_winners w join ranked x on x.player_id = w.player_id where w.event_id = p_event)
    into v_podium,v_leaders,v_winners;
  -- A failed statistic leaves the finale without game statistics; the results above are stored as always.
  begin
    v_game_stats := private.orientation_game_stats(p_event);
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

-- CREATE OR REPLACE keeps each helper's private boundary; the new helper starts private too.
revoke all on function private.orientation_fact_text(jsonb) from public,anon,authenticated,service_role;
revoke all on function private.orientation_fact_pool(uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_choose_fact(uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_store_event_stats(uuid,uuid,bigint) from public,anon,authenticated,service_role;
revoke all on function private.orientation_game_stat_candidates(uuid) from public,anon,authenticated,service_role;
revoke all on function private.orientation_game_stats(uuid) from public,anon,authenticated,service_role;
revoke all on function private.orientation_finalize(uuid,boolean) from public,anon,authenticated,service_role;
notify pgrst, 'reload schema';
