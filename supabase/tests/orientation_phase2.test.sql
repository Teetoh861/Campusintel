-- Orientation quiz phase 2: stored standings match phase 1's live computation at every closed round (ties, a late
-- joiner, a skip after the close, a hidden name, End and the draw); test-site reset; reset is refused when disabled; purge.
begin;
select no_plan();

create temporary table who(tag text primary key, user_id uuid not null, session_id uuid not null, first_name text not null);
insert into who values
  ('host','b0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','Host'),
  ('A','b0000000-0000-4000-8000-0000000000a1','c0000000-0000-4000-8000-0000000000a1','Ada'),
  ('B','b0000000-0000-4000-8000-0000000000a2','c0000000-0000-4000-8000-0000000000a2','Bola'),
  ('C','b0000000-0000-4000-8000-0000000000a3','c0000000-0000-4000-8000-0000000000a3','Chidi'),
  ('D','b0000000-0000-4000-8000-0000000000a4','c0000000-0000-4000-8000-0000000000a4','Dayo'),
  ('E','b0000000-0000-4000-8000-0000000000a5','c0000000-0000-4000-8000-0000000000a5','Emeka'),
  ('F','b0000000-0000-4000-8000-0000000000a6','c0000000-0000-4000-8000-0000000000a6','Funmi'),
  ('G','b0000000-0000-4000-8000-0000000000a7','c0000000-0000-4000-8000-0000000000a7','Gbenga');
insert into auth.users(id, email, email_confirmed_at)
  select user_id, 'orientation-phase2-' || lower(tag) || '@example.test', now() from who;
insert into auth.sessions(id, user_id, created_at, updated_at) select session_id, user_id, now(), now() from who;
update public.profiles p set first_name = w.first_name, department_id = '10000000-0000-4000-8000-000000000002',
  academic_level_id = '20000000-0000-4000-8000-000000000001', academic_period_id = '30000000-0000-4000-8000-000000000001'
  from who w where p.id = w.user_id;
update public.profiles set role = 'operator' where id = 'b0000000-0000-4000-8000-000000000001';
create temporary table mismatches(step text not null, detail jsonb);

create function pg_temp.act(p_tag text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', (select json_build_object('sub', user_id, 'role', 'authenticated',
    'session_id', session_id)::text from who where tag = p_tag), true);
end $$;
create function pg_temp.uid(p_tag text) returns uuid language sql stable as $$ select user_id from who where tag = p_tag $$;
create function pg_temp.pid(p_tag text, p_event uuid) returns uuid language sql stable as $$
  select pl.id from private.orientation_players pl where pl.event_id = p_event and pl.user_id = (select user_id from who where tag = p_tag)
$$;
create function pg_temp.pack(p_kind text) returns jsonb language sql as $$
  select jsonb_build_object('title', 'Phase 2 check ' || p_kind, 'kind', p_kind, 'questions', jsonb_agg(x.q order by x.n))
  from (select n, jsonb_build_object('category', (array['orientation','general','campusintell'])[(n - 1) / 5 + 1], 'spare', false,
      'prompt', 'Local check question ' || n || ': choose the first option.',
      'options', jsonb_build_array(jsonb_build_object('text','First option','correct',true),
        jsonb_build_object('text','Second option','correct',false))) as q
    from generate_series(1, 15) n
    union all
    select 15 + k, jsonb_build_object('category', (array['general','general','campusintell'])[k], 'spare', true,
      'prompt', 'Local spare ' || k || ': choose the first option.',
      'options', jsonb_build_array(jsonb_build_object('text','First option','correct',true),
        jsonb_build_object('text','Second option','correct',false)))
    from generate_series(1, 3) k) x
$$;
create function pg_temp.host(p_event uuid, p_action text, p_target uuid default null, p_prizes jsonb default null) returns jsonb
language plpgsql as $$
begin
  perform pg_temp.act('host');
  return public.orientation_host_command(p_event, p_action,
    (select current_round from private.orientation_events where id = p_event), p_target, p_prizes, null);
end $$;
create function pg_temp.join(p_tag text, p_event uuid) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act(p_tag);
  return public.orientation_join((select pin from private.orientation_events where id = p_event),
    (select first_name from who where tag = p_tag), 'Test');
end $$;
create function pg_temp.poll(p_tag text, p_event uuid) returns jsonb language plpgsql as $$
begin perform pg_temp.act(p_tag); return public.orientation_poll(p_event); end $$;
create function pg_temp.answer(p_tag text, p_event uuid, p_option integer) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act(p_tag);
  return public.orientation_answer(p_event, (select current_round from private.orientation_events where id = p_event), p_option);
end $$;
-- Moves the current round so it opened p_seconds ago (22 leaves its close seven seconds ago, beyond the event reveal gate).
create function pg_temp.age(p_event uuid, p_seconds numeric) returns void language plpgsql as $$
begin
  update private.orientation_events set starts_at = least(starts_at, clock_timestamp() - interval '60 seconds') where id = p_event;
  with moment as materialized (select clock_timestamp() as at)
  update private.orientation_rounds r set opens_at = moment.at - make_interval(secs => p_seconds),
    closes_at = moment.at - make_interval(secs => p_seconds) + interval '15 seconds'
    from moment where r.id = (select current_round from private.orientation_events where id = p_event);
end $$;
-- Who answers question n, and whether correctly (null: no answer). Ada 15, Bola 13, Chidi 13 (an exact tie with
-- Bola), Funmi 11 (joins at question 2), Dayo 7, Emeka none.
create function pg_temp.correct(p_tag text, p_number integer) returns boolean language sql immutable as $$
  select case p_tag when 'A' then true when 'B' then p_number not in (1, 2) when 'C' then p_number not in (3, 4)
    when 'D' then p_number % 2 = 0 when 'F' then p_number % 5 <> 0 else null end
$$;
create function pg_temp.play(p_event uuid, p_number integer) returns void language plpgsql as $$
declare w record; right_answer boolean; status jsonb;
begin
  perform pg_temp.age(p_event, 1);
  for w in select who.tag from who join private.orientation_players pl on pl.user_id = who.user_id and pl.event_id = p_event
    order by who.tag loop
    right_answer := pg_temp.correct(w.tag, p_number);
    if right_answer is null then continue; end if;
    status := pg_temp.answer(w.tag, p_event, case when right_answer then 0 else 1 end);
    if status->>'status' is distinct from 'locked' then
      insert into mismatches values ('answer ' || p_number || ' ' || w.tag, status);
    end if;
  end loop;
  -- Each answer takes one second, except Ada's two seconds at question 1 (a time tie-break mid-game).
  update private.orientation_answers a set elapsed_us = case when p_number = 1 and pl.user_id = pg_temp.uid('A')
      then 2000000 else 1000000 end
    from private.orientation_players pl
    where pl.id = a.player_id and a.round_id = (select current_round from private.orientation_events where id = p_event);
  perform pg_temp.age(p_event, 22);
end $$;
create function pg_temp.expected_top(p_event uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name)
    order by x.position, x.player_id), '[]'::jsonb)
  from (select s.player_id, s.position, s.score,
      case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
    from private.orientation_standings(p_event) s join private.orientation_players pl on pl.id = s.player_id
    order by s.position, s.player_id limit 5) x
$$;
-- Every player's poll and the host's scores against phase 1's live computation at this moment.
create function pg_temp.compare(p_event uuid, p_step text) returns void language plpgsql as $$
declare w record; got jsonb; want_score integer; want_position integer; top jsonb := pg_temp.expected_top(p_event);
begin
  for w in select who.tag, pl.id as player_id from who
    join private.orientation_players pl on pl.user_id = who.user_id and pl.event_id = p_event loop
    got := pg_temp.poll(w.tag, p_event);
    select s.score, s.position into want_score, want_position from private.orientation_standings(p_event) s where s.player_id = w.player_id;
    if (got->'me'->>'score')::integer is distinct from want_score or (got->'me'->>'position')::integer is distinct from want_position
      or got->'top' is distinct from top then
      insert into mismatches values (p_step || ' ' || w.tag, jsonb_build_object('me', got->'me', 'top', got->'top',
        'wantScore', want_score, 'wantPosition', want_position, 'wantTop', top));
    end if;
  end loop;
  if exists (select s.player_id, s.score, s.time_us, s.position from private.orientation_scores(p_event) s
      except select l.player_id, l.score, l.time_us, l.position from private.orientation_standings(p_event) l)
    or exists (select l.player_id, l.score, l.time_us, l.position from private.orientation_standings(p_event) l
      except select s.player_id, s.score, s.time_us, s.position from private.orientation_scores(p_event) s) then
    insert into mismatches values (p_step || ' host scores', null);
  end if;
end $$;

-- A practice game: import, three prizes, five players in the lobby.
do $$ begin
  perform pg_temp.act('host');
  perform public.orientation_import('d0000000-0000-4000-8000-000000000001', pg_temp.pack('practice'));
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'prizes', null, '["Prize one","Prize two","Prize three"]');
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'lobby');
  perform pg_temp.join(tag, 'd0000000-0000-4000-8000-000000000001') from who where tag in ('A','B','C','D','E');
end $$;
select is((select count(*)::integer from private.orientation_players where event_id = 'd0000000-0000-4000-8000-000000000001'), 5,
  'five players join the practice lobby');
select is(pg_temp.poll('A','d0000000-0000-4000-8000-000000000001')->'me'->>'position', '1', 'before any question closes everyone is first');

-- Question 1, then the stored standings: equal correct counts are ordered by time and everyone else shares a place.
do $$ begin
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'start');
  perform pg_temp.play('d0000000-0000-4000-8000-000000000001', 1);
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 1');
end $$;
select is((select count(*)::integer from private.orientation_tallies where event_id = 'd0000000-0000-4000-8000-000000000001'), 1,
  'question 1 is stored once, however many polls read it');
select is(array(select (pg_temp.poll(u.t,'d0000000-0000-4000-8000-000000000001')->'me'->>'position')::integer
  from unnest(array['C','A','B','D','E']) with ordinality u(t, n) order by u.n), array[1,2,3,3,3], 'Chidi is faster than Ada; three players tie with none correct');

-- Question 2 with a late joiner, who sees the standings of question 1 with nothing correct yet.
do $$ begin
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'next');
  perform pg_temp.join('F', 'd0000000-0000-4000-8000-000000000001');
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 2 open, late joiner');
  perform pg_temp.play('d0000000-0000-4000-8000-000000000001', 2);
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 2');
  for n in 3..6 loop
    perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'next');
    perform pg_temp.play('d0000000-0000-4000-8000-000000000001', n);
    perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question ' || n);
  end loop;
end $$;
select is((select players from private.orientation_tallies t join private.orientation_rounds r on r.id = t.round_id
  where t.event_id = 'd0000000-0000-4000-8000-000000000001' and r.number = 1 order by t.players limit 1), 5,
  'question 1 was first stored for five players');
select ok(exists(select 1 from private.orientation_tallies t join private.orientation_rounds r on r.id = t.round_id
  where t.event_id = 'd0000000-0000-4000-8000-000000000001' and r.number = 1 and t.players = 6),
  'the late joiner stored question 1 again for six players');

-- Question 7 is skipped after it closed: the standings return to question 6, then the spare counts instead.
do $$ begin
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'next');
  perform pg_temp.play('d0000000-0000-4000-8000-000000000001', 7);
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 7');
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'skip');
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 7 voided');
  perform pg_temp.play('d0000000-0000-4000-8000-000000000001', 7);
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 7 spare');
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'next');
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'hide', pg_temp.pid('D', 'd0000000-0000-4000-8000-000000000001'));
  perform pg_temp.play('d0000000-0000-4000-8000-000000000001', 8);
  perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question 8, name hidden');
  for n in 9..15 loop
    perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'next');
    perform pg_temp.play('d0000000-0000-4000-8000-000000000001', n);
    perform pg_temp.compare('d0000000-0000-4000-8000-000000000001', 'question ' || n);
  end loop;
end $$;
select ok((pg_temp.poll('B','d0000000-0000-4000-8000-000000000001')->'top') @> '[{"name":"Name hidden"}]'::jsonb,
  'a hidden name stays hidden in the stored leaders');
select is((select count(*)::integer from private.orientation_tallies where event_id = 'd0000000-0000-4000-8000-000000000001'), 17,
  'one stored standings per closed round and roster: 15 rounds, the voided round, and question 1 again for the late joiner');
select is((select count(*)::integer from mismatches), 0, 'polls and host scores matched phase 1 at every closed round');
select is((select jsonb_agg(m) from mismatches m), null, 'no mismatch details');

-- End freezes the stored standings; they equal phase 1's computation at End, including the exact tie for 2 and 3.
create temporary table phase1_end as select * from private.orientation_standings('d0000000-0000-4000-8000-000000000001');
create temporary table ended as select pg_temp.host('d0000000-0000-4000-8000-000000000001', 'end') as state;
select is((select count(*)::integer from (
    select player_id, score, time_us, position from private.orientation_final_scores where event_id = 'd0000000-0000-4000-8000-000000000001'
    except select player_id, score, time_us, position from phase1_end) x), 0, 'End froze exactly phase 1''s results');
select is((select count(*)::integer from private.orientation_final_scores where event_id = 'd0000000-0000-4000-8000-000000000001'),
  (select count(*)::integer from phase1_end), 'every player has a frozen result');
select is(array(select (pg_temp.poll(u.t,'d0000000-0000-4000-8000-000000000001')->'me'->>'position')::integer
  from unnest(array['A','B','C','F','D','E']) with ordinality u(t, n) order by u.n), array[1,2,2,4,5,6], 'final ranks: Bola and Chidi tie for second');
select is((select state->'ties'->'groups'->0->>'position' from ended), '2', 'the tie for prizes two and three needs a draw');
select is(pg_temp.poll('B','d0000000-0000-4000-8000-000000000001')->>'drawPending', 'true', 'phones show the pending draw');

-- The draw: positions follow the recorded order, and phones read their own row and the leaders from frozen rows.
create temporary table drawn as select pg_temp.host('d0000000-0000-4000-8000-000000000001', 'draw') as state;
create temporary table draw_order as
  select o.value::uuid as player_id, ((g.value->>'position')::integer + o.ordinality - 1)::integer as position
  from private.orientation_draws d cross join lateral jsonb_array_elements(d.groups) g
  cross join lateral jsonb_array_elements_text(g.value->'order') with ordinality o(value, ordinality)
  where d.event_id = 'd0000000-0000-4000-8000-000000000001';
select is(array(select (pg_temp.poll(u.t,'d0000000-0000-4000-8000-000000000001')->'me'->>'position')::integer
  from unnest(array['B','C']) with ordinality u(t, n) order by u.n),
  array[(select position from draw_order where player_id = pg_temp.pid('B','d0000000-0000-4000-8000-000000000001')),
    (select position from draw_order where player_id = pg_temp.pid('C','d0000000-0000-4000-8000-000000000001'))],
  'each tied player''s position is their place in the recorded draw');
select is(pg_temp.poll('E','d0000000-0000-4000-8000-000000000001')->'top',
  (select jsonb_agg(jsonb_build_object('position', x.position, 'score', x.score, 'name', x.name) order by x.position, x.player_id)
    from (select f.player_id, coalesce(d.position, f.position) as position, f.score,
        case when pl.hidden then 'Name hidden' else pl.first_name || ' ' || pl.surname end as name
      from private.orientation_final_scores f join private.orientation_players pl on pl.id = f.player_id
      left join draw_order d on d.player_id = f.player_id
      where f.event_id = 'd0000000-0000-4000-8000-000000000001'
      order by coalesce(d.position, f.position), f.player_id limit 5) x),
  'the leaders after the draw are the frozen results with the drawn positions');
select is((select jsonb_agg(w->>'position' order by w->>'position') from drawn, jsonb_array_elements(state->'winners') w),
  '["1","2","3"]'::jsonb, 'three winners at positions 1, 2 and 3');

-- A test-site reset clears the run and keeps the questions, prizes and staff.
update private.orientation_settings set reset_allowed = true where id;
do $$ begin
  perform pg_temp.act('host');
  perform public.orientation_host_command('d0000000-0000-4000-8000-000000000001', 'staff-add', null, null, null,
    'orientation-phase2-g@example.test');
end $$;
select is((pg_temp.host('d0000000-0000-4000-8000-000000000001', 'reset')->>'phase'), 'draft', 'a practice event resets to a draft');
select is((select row(phase, pin, started_at, starts_at, current_round, ended_at, frozen_prizes, winners_finalized)::text
  from private.orientation_events where id = 'd0000000-0000-4000-8000-000000000001'), '(draft,,,,,,,f)', 'the run state is cleared');
select is((select prizes from private.orientation_events where id = 'd0000000-0000-4000-8000-000000000001'),
  '["Prize one","Prize two","Prize three"]'::jsonb, 'the prizes stay');
select is((select count(*)::integer from private.orientation_questions where event_id = 'd0000000-0000-4000-8000-000000000001'), 18,
  'the questions stay');
select is((select count(*)::integer from private.orientation_staff where event_id = 'd0000000-0000-4000-8000-000000000001'), 1,
  'the staff stay');
select is((select array[
    (select count(*) from private.orientation_players where event_id = 'd0000000-0000-4000-8000-000000000001'),
    (select count(*) from private.orientation_rounds where event_id = 'd0000000-0000-4000-8000-000000000001'),
    (select count(*) from private.orientation_answers where event_id = 'd0000000-0000-4000-8000-000000000001'),
    (select count(*) from private.orientation_final_scores where event_id = 'd0000000-0000-4000-8000-000000000001'),
    (select count(*) from private.orientation_winners where event_id = 'd0000000-0000-4000-8000-000000000001'),
    (select count(*) from private.orientation_draws where event_id = 'd0000000-0000-4000-8000-000000000001'),
    (select count(*) from private.orientation_tallies where event_id = 'd0000000-0000-4000-8000-000000000001')]::integer[]),
  array[0,0,0,0,0,0,0], 'players, rounds, answers, results, claim codes, the draw and stored standings are gone');
-- And it runs again: a new lobby with a new PIN, three players for the three prizes, a start.
do $$ begin
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'lobby');
  perform pg_temp.join(tag, 'd0000000-0000-4000-8000-000000000001') from who where tag in ('A','B','C');
  perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'start');
end $$;
select is(pg_temp.poll('A','d0000000-0000-4000-8000-000000000001')->>'phase', 'live', 'the reset practice event runs again');
select is((pg_temp.poll('A','d0000000-0000-4000-8000-000000000001')->'me'->>'score')::integer, 0, 'with a fresh score');

-- Purge refuses a running event, then removes the personal records of a switched-off one.
select is(public.admin_orientation_purge('d0000000-0000-4000-8000-000000000001', 'EST', 'Retention check')->>'state', 'running',
  'a live event is never purged');
do $$ begin perform pg_temp.host('d0000000-0000-4000-8000-000000000001', 'off'); end $$;
select is(public.admin_orientation_purge('d0000000-0000-4000-8000-000000000001', 'EST', 'Retention check')->'removed'->>'players', '3',
  'a switched-off practice event is purged');

-- With reset disabled, an official event keeps its run; purge still keeps its questions.
update private.orientation_settings set reset_allowed = false where id;
do $$ begin
  perform pg_temp.act('host');
  perform public.orientation_import('d0000000-0000-4000-8000-000000000002', pg_temp.pack('official'));
  perform pg_temp.host('d0000000-0000-4000-8000-000000000002', 'prizes', null, '["Book voucher"]');
  perform pg_temp.host('d0000000-0000-4000-8000-000000000002', 'lobby');
  perform pg_temp.join('A', 'd0000000-0000-4000-8000-000000000002');
  perform pg_temp.join('B', 'd0000000-0000-4000-8000-000000000002');
  perform pg_temp.act('host');
  perform public.orientation_host_command('d0000000-0000-4000-8000-000000000002', 'staff-add', null, null, null,
    'orientation-phase2-g@example.test');
end $$;
insert into private.orientation_pin_attempts(user_id, window_start, attempts)
  values (pg_temp.uid('G'), clock_timestamp() - interval '10 minutes', 2)
  on conflict (user_id) do update set window_start = excluded.window_start, attempts = excluded.attempts;
update private.orientation_pin_attempts set window_start = clock_timestamp() where user_id = pg_temp.uid('E');
select is(pg_temp.host('d0000000-0000-4000-8000-000000000002', 'reset')->>'status', 'reset-off', 'an official event cannot reset when the setting is off');
select is((select phase from private.orientation_events where id = 'd0000000-0000-4000-8000-000000000002'), 'lobby',
  'the refused reset changed nothing');
select is(public.admin_orientation_purge('d0000000-0000-4000-8000-000000000002', 'EST', 'Retention check')->>'state', 'running',
  'an open lobby is never purged');
select throws_ok($$ select public.admin_orientation_purge('d0000000-0000-4000-8000-000000000002', 'EST', '') $$, '22023', null,
  'a purge needs a reason');
do $$ begin perform pg_temp.host('d0000000-0000-4000-8000-000000000002', 'off'); end $$;
create temporary table purged as
  select public.admin_orientation_purge('d0000000-0000-4000-8000-000000000002', 'EST', 'Retention, 15 December') as result;
select is((select result->>'state' from purged), 'purged', 'a switched-off official event is purged');
select is((select (result->'removed'->>'players')::integer + (result->'removed'->>'staff')::integer from purged), 3,
  'two players and one staff account are removed');
select is((select array[
    (select count(*) from private.orientation_players where event_id = 'd0000000-0000-4000-8000-000000000002'),
    (select count(*) from private.orientation_staff where event_id = 'd0000000-0000-4000-8000-000000000002'),
    (select count(*) from private.orientation_pin_attempts where user_id in (pg_temp.uid('A'), pg_temp.uid('B'), pg_temp.uid('G')))]::integer[]),
  array[0,0,0], 'no players, staff or their PIN attempts remain, nor any expired attempt');
select is((select count(*)::integer from private.orientation_pin_attempts where user_id = pg_temp.uid('E')), 1,
  'another student''s current PIN window is kept');
select is((select row(phase, pin)::text from private.orientation_events where id = 'd0000000-0000-4000-8000-000000000002'), '(off,)',
  'the event stays switched off and its PIN is released');
select is((select count(*)::integer from private.orientation_questions where event_id = 'd0000000-0000-4000-8000-000000000002'), 18,
  'the questions hold no personal data and stay');
select is((select count(*)::integer from private.orientation_purges
  where event_id in ('d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002')), 2, 'each purge is recorded');
select is((select result->'removed'->>'players' from purged), '2', 'the record holds counts only');

-- Only the operator's secret key reaches the purge; every new table is private.
select ok(not has_function_privilege('authenticated', 'public.admin_orientation_purge(uuid,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_orientation_purge(uuid,text,text)', 'EXECUTE'), 'students cannot purge');
select ok(has_function_privilege('service_role', 'public.admin_orientation_purge(uuid,text,text)', 'EXECUTE'),
  'the operator''s secret key can purge');
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relname in ('orientation_tallies','orientation_tally_scores','orientation_purges')
    and c.relrowsecurity and not has_table_privilege('authenticated', c.oid, 'SELECT')
    and not has_table_privilege('service_role', c.oid, 'SELECT')), 3, 'stored standings and purge records are private');
select ok(not has_function_privilege('authenticated', 'private.orientation_tally(uuid,uuid,integer)', 'EXECUTE'),
  'players cannot store standings directly');

select * from finish();
rollback;
