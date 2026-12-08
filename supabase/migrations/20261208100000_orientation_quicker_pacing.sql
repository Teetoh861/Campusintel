-- Quicker quiz pacing: question 1 opens 5 s after Start (phones receive it at Start), a fact is worked out only
-- after questions 2, 8 and 12, and standings movement compares with the previous standings page, now every 5
-- questions. Copied from the latest definitions; each function changes only the lines noted above it.
-- No stored row is updated or deleted: quizzes already played keep the facts and movement they stored. Scoring,
-- answers, Get ready and answer times, Next, draws, prizes, the finale and its stats are unchanged, and both
-- safety catches stay. No reply changes shape, so either deploy order is safe; deploy the app first.

-- Source: 20261206170000_orientation_get_ready_5s.sql (only the start countdown, now 5 s).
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
      e.starts_at := at_time + interval '5 seconds';
      update private.orientation_events set started_at = at_time,starts_at = e.starts_at where id = e.id;
    end if;
    opening := case when p_action = 'start' then e.starts_at else greatest(at_time + interval '5 seconds', e.starts_at) end;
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

-- Source: 20261207120000_orientation_varied_facts.sql (only the facts cadence, now after questions 2, 8 and 12).
-- The same variety rules apply over those facts.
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
    where c.id = p_round and not r.voided and r.number in (2,8,12) and jsonb_array_length(s.facts) > 0
  )
  select candidate.fact || jsonb_build_object('sentence',case x.sentences->>(candidate.fact->>'kind')
      when '1' then 2 when '2' then 3 when '3' then 1 else 1 end)
  from private.orientation_rounds c cross join shown x
  cross join lateral private.orientation_fact_pool(p_event,p_round,p_tally,p_right) candidate
  where c.id = p_round and c.event_id = p_event and not c.voided and c.number in (2,8,12)
    and candidate.fact->>'kind' is distinct from x.facts->0->>'kind'
  -- 0: passes both rules; 1: names a person from the last 2 facts; 2: a kind from 2 or 3 facts back.
  order by case when candidate.fact->>'kind' in (x.facts->1->>'kind',x.facts->2->>'kind') then 2
      when candidate.fact->>'kind' <> 'stakes' and candidate.fact->>'playerId' in (x.facts->0->>'playerId',x.facts->1->>'playerId') then 1
      else 0 end,
    candidate.interest desc,candidate.fact->>'kind',candidate.fact->>'playerId',candidate.fact->>'number'
  limit 1;
$$;

-- Source: 20261207120000_orientation_varied_facts.sql (only the standings baseline, now the previous multiple of 5,
-- and the facts cadence, now after questions 2, 8 and 12).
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
    and number = ((r.number - 1) / 5) * 5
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
  if r.number in (2,8,12) then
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

-- Source: 20261207120000_orientation_varied_facts.sql (only the final standings baseline, now question 10).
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
        join private.orientation_rounds r on r.id = t.round_id and r.number = 10 and not r.voided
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

-- CREATE OR REPLACE keeps the host command's grants and each private helper's boundary.
revoke all on function private.orientation_choose_fact(uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
revoke all on function private.orientation_store_event_stats(uuid,uuid,bigint) from public,anon,authenticated,service_role;
revoke all on function private.orientation_finalize(uuid,boolean) from public,anon,authenticated,service_role;
notify pgrst, 'reload schema';
