begin;
select no_plan();

-- The ten-question quiz (20261209090000): Get ready 3 s from question 2, answers for 12 s, Next and End from 4 s after
-- the close, the end after question 10, standings pages after 2, 4, 6 and 8 with the final standings against 8, no
-- facts and no finale statistics, and packs of exactly ten main questions with optional spares.

-- Putting the changed lines back gives each previous definition byte for byte. The host command's reset guard, changed
-- since by 20261209150000 and then by 20261211200000, goes back first.
select is(md5(replace(replace(replace(replace(replace(replace(replace((select prosrc from pg_proc where oid='public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure),
  $no_off$    if e.phase = 'off' or (not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase <> 'ended') then return jsonb_build_object('status','reset-off'); end if;$no_off$,
  $after_end$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$after_end$),
  $after_end$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$after_end$,
  $guard$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) then return jsonb_build_object('status','reset-off'); end if;$guard$),
  $new$      if p_action = 'next' and clock_timestamp() < r.closes_at + interval '4 seconds' then$new$,
  $old$      if p_action = 'next' and clock_timestamp() < r.closes_at + interval '6 seconds' then$old$),
  $new$      if next_number > 10 then return jsonb_build_object('status','finish'); end if;$new$,
  $old$      if next_number > 15 then return jsonb_build_object('status','finish'); end if;$old$),
  $new$greatest(at_time + interval '3 seconds', e.starts_at)$new$,$old$greatest(at_time + interval '5 seconds', e.starts_at)$old$),
  $new$opening + interval '12 seconds') returning id into next_round;$new$,$old$opening + interval '15 seconds') returning id into next_round;$old$),
  $new$    if e.phase <> 'live' or r.number <> 10 or r.voided or clock_timestamp() < r.closes_at + interval '4 seconds' then$new$,
  $old$    if e.phase <> 'live' or r.number <> 15 or r.voided or clock_timestamp() < r.closes_at + interval '6 seconds' then$old$)),
  '444219ffbcead6c54ceeaa879723a824','the host command changes only Get ready, the answer time, the Next and End gates and the last question');
select is(md5(replace(replace((select prosrc from pg_proc where oid='private.orientation_store_event_stats(uuid,uuid,bigint)'::regprocedure),
  $new$    and number = ((r.number - 1) / 2) * 2$new$,$old$    and number = ((r.number - 1) / 5) * 5$old$),
  $new$  if false then$new$,$old$  if r.number in (2,8,12) then$old$)),
  'cecd491f9980d1eff5de2cf26ca0ca3f','storing the stats changes only the standings baseline, and never reaches the fact step');
select is(md5(replace(replace((select prosrc from pg_proc where oid='private.orientation_finalize(uuid,boolean)'::regprocedure),
  $new$r.number = 8 and not r.voided$new$,$old$r.number = 10 and not r.voided$old$),
  $new$    v_game_stats := jsonb_build_array();$new$,$old$    v_game_stats := private.orientation_game_stats(p_event);$old$)),
  '127382a8edfde521824c644ebb820bd4','finalizing changes only the final standings baseline, and stores no game statistics');
select is(md5(replace((select prosrc from pg_proc where oid=
  'private.orientation_room(private.orientation_events,private.orientation_rounds,private.orientation_questions,uuid,uuid,integer,timestamp with time zone)'::regprocedure),
  'coalesce(p_r.number = 10,false)','coalesce(p_r.number = 15,false)')),
  'a823e1750b88b575262eef74b41a80d9','the room changes only its last question, whose standings leave out places 1 to 3');
select is(md5(replace(replace(replace(replace((select prosrc from pg_proc where oid='public.orientation_import(uuid,jsonb)'::regprocedure),
  'options jsonb; existing_hash text;','options jsonb; existing_hash text; c text;'),
  'not between 10 and 45','not between 18 and 45'),
  $new$  if (select count(*) from jsonb_array_elements(p_pack->'questions') x where x->>'spare' = 'false') <> 10 then
    raise exception 'Expected ten main questions' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_pack->'questions') x
      where x->>'spare' = 'true' and x->>'category' not in ('general','campusintell')) then
    raise exception 'Expected general or CampusIntell spares' using errcode = '22023';
  end if;$new$,$old$  if (select count(*) from jsonb_array_elements(p_pack->'questions') x where x->>'spare' = 'false') <> 15 then
    raise exception 'Expected fifteen main questions' using errcode = '22023';
  end if;
  foreach c in array array['orientation','general','campusintell'] loop
    if (select count(*) from jsonb_array_elements(p_pack->'questions') x where x->>'category' = c and x->>'spare' = 'false') <> 5 then
      raise exception 'Expected five main questions per category' using errcode = '22023';
    end if;
  end loop;
  if (select count(*) from jsonb_array_elements(p_pack->'questions') x where x->>'spare' = 'true') < 3
    or exists(select 1 from jsonb_array_elements(p_pack->'questions') x
      where x->>'spare' = 'true' and x->>'category' not in ('general','campusintell')) then
    raise exception 'Expected at least three independent spares' using errcode = '22023';
  end if;$old$),
  'remain 1..10 regardless','remain 1..15 regardless')),
  'b1d7c810c217931c77878e8602eaadb9','the import changes only its pack rules');

select ok(p.prosecdef and p.proconfig = array['search_path=""'],p.oid::regprocedure::text || ' runs as its owner with an empty search path')
  from pg_proc p where p.oid in ('public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure,
    'private.orientation_room(private.orientation_events,private.orientation_rounds,private.orientation_questions,uuid,uuid,integer,timestamp with time zone)'::regprocedure,
    'private.orientation_store_event_stats(uuid,uuid,bigint)'::regprocedure,'private.orientation_finalize(uuid,boolean)'::regprocedure,
    'public.orientation_import(uuid,jsonb)'::regprocedure) order by p.oid::regprocedure::text;
select ok(not has_function_privilege(r.role_name,f.fn,'execute'),r.role_name || ' cannot run ' || f.fn)
  from unnest(array['anon','authenticated','service_role']) r(role_name)
  cross join unnest(array['private.orientation_room(private.orientation_events,private.orientation_rounds,private.orientation_questions,uuid,uuid,integer,timestamp with time zone)',
    'private.orientation_store_event_stats(uuid,uuid,bigint)','private.orientation_finalize(uuid,boolean)']) f(fn) order by f.fn,r.role_name;
select ok(has_function_privilege('authenticated','public.orientation_import(uuid,jsonb)','execute')
    and not has_function_privilege('anon','public.orientation_import(uuid,jsonb)','execute')
    and not has_function_privilege('service_role','public.orientation_import(uuid,jsonb)','execute'),
  'the import keeps its grants: signed-in accounts only, and its own check still requires an operator');
select ok(has_function_privilege('authenticated','public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','execute')
    and not has_function_privilege('anon','public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','execute')
    and not has_function_privilege('service_role','public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','execute'),
  'the host command keeps its grants');

create temporary table people as select n,gen_random_uuid() as user_id,gen_random_uuid() as session_id from generate_series(0,5) n;
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'ten-questions-' || user_id || '@example.test',clock_timestamp() from people;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from people;
update public.profiles p set first_name='Player ' || w.n,department_id='10000000-0000-4000-8000-000000000002',
  academic_level_id='20000000-0000-4000-8000-000000000001',academic_period_id='30000000-0000-4000-8000-000000000001',
  selection_confirmed_at=clock_timestamp() from people w where p.id=w.user_id;
update public.profiles set role='operator' where id=(select user_id from people where n=0);
create function pg_temp.claims(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text
    from people where n=p_n),true);
$$;
-- p_mains main questions in an uneven mix of categories, then p_spares spares; the first option is always right.
create function pg_temp.pack(p_mains integer,p_spares integer default 0,p_spare_category text default 'general') returns jsonb language sql as $$
  select jsonb_build_object('title','Local ten questions check','kind','practice','questions',jsonb_agg(x.q order by x.k))
  from (select k,jsonb_build_object('category',case when k > p_mains then p_spare_category
        else (array['orientation','orientation','general','orientation','campusintell'])[(k - 1) % 5 + 1] end,
      'spare',k > p_mains,'prompt','Local check question ' || k || ': choose the first option.',
      'options',jsonb_build_array(jsonb_build_object('text','First option','correct',true),
        jsonb_build_object('text','Second option','correct',false))) as q
    from generate_series(1,p_mains + p_spares) k) x
$$;

-- Import: exactly ten main questions in any categories; spares are optional and general or CampusIntell.
select pg_temp.claims(0);
select is(public.orientation_import('d1000000-0000-4000-8000-000000000001',pg_temp.pack(10)),'d1000000-0000-4000-8000-000000000001'::uuid,
  'a pack of exactly ten main questions and no spares imports');
select is((select jsonb_build_array(count(*),count(*) filter(where spare),min(ordinal),max(ordinal))
    from private.orientation_questions where event_id='d1000000-0000-4000-8000-000000000001'),'[10,0,1,10]'::jsonb,
  'ten main questions are stored in order, with no spare');
select is((select array_agg(category order by ordinal) from private.orientation_questions where event_id='d1000000-0000-4000-8000-000000000001'),
  array['orientation','orientation','general','orientation','campusintell','orientation','orientation','general','orientation','campusintell'],
  'the main questions keep their uneven mix of categories');
select is(public.orientation_import('d1000000-0000-4000-8000-000000000001',pg_temp.pack(10)),'d1000000-0000-4000-8000-000000000001'::uuid,
  'importing the same pack again returns the same event');
create temporary table spare_first as select jsonb_set(p,'{questions}',jsonb_build_array(p->'questions'->10) || ((p->'questions') - 10)) as pack
  from (select pg_temp.pack(10,3,'campusintell') as p) x;
select is(public.orientation_import('d1000000-0000-4000-8000-000000000002',(select pack from spare_first)),
  'd1000000-0000-4000-8000-000000000002'::uuid,'a pack with three CampusIntell spares, one listed first, imports');
select is((select array_agg(spare order by ordinal) from private.orientation_questions where event_id='d1000000-0000-4000-8000-000000000002'),
  array[false,false,false,false,false,false,false,false,false,false,true,true,true],'the spares follow the ten main questions');
select throws_ok($$select public.orientation_import(gen_random_uuid(),pg_temp.pack(9,3))$$,'22023','Expected ten main questions',
  'nine main questions are refused, whatever the spares');
select throws_ok($$select public.orientation_import(gen_random_uuid(),pg_temp.pack(11))$$,'22023','Expected ten main questions',
  'eleven main questions are refused');
select throws_ok($$select public.orientation_import(gen_random_uuid(),pg_temp.pack(15,3))$$,'22023','Expected ten main questions',
  'a fifteen-question pack is refused');
select throws_ok($$select public.orientation_import(gen_random_uuid(),pg_temp.pack(10,1,'orientation'))$$,'22023',
  'Expected general or CampusIntell spares','a spare from the orientation talks is refused');
select throws_ok($$select public.orientation_import(gen_random_uuid(),pg_temp.pack(9))$$,'22023','Invalid question pack',
  'fewer than ten questions are refused');
select throws_ok($$select public.orientation_import(gen_random_uuid(),pg_temp.pack(10,36))$$,'22023','Invalid question pack',
  'more than 45 questions are refused');

-- Five players and three prizes in a lobby; every step after that goes through the real host command.
create function pg_temp.lobby(p_event uuid) returns void language sql as $$
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select p_event,w.user_id,'Player ' || w.n,'Local' from people w where w.n between 1 and 5;
  update private.orientation_events set phase='lobby',prizes='["Prize one","Prize two","Prize three"]' where id=p_event;
$$;
create temporary table commands(event_id uuid,label text,before_at timestamptz,after_at timestamptz,result jsonb);
create function pg_temp.host(p_event uuid,p_action text,p_label text default null) returns jsonb language plpgsql as $$
declare started timestamptz; result jsonb;
begin
  perform pg_temp.claims(0);
  started:=clock_timestamp();
  result:=public.orientation_host_command(p_event,p_action,(select current_round from private.orientation_events where id=p_event));
  insert into commands values(p_event,coalesce(p_label,p_action),started,clock_timestamp(),result);
  return result;
end $$;
-- Moves the current question so that it opened p_seconds ago; its twelve seconds then ended p_seconds - 12 seconds ago.
create function pg_temp.opened(p_event uuid,p_seconds numeric) returns void language plpgsql as $$
begin
  update private.orientation_events set starts_at=least(starts_at,clock_timestamp()-interval '60 seconds') where id=p_event;
  with moment as materialized (select clock_timestamp() as at)
  update private.orientation_rounds r set opens_at=moment.at-make_interval(secs=>p_seconds),
    closes_at=moment.at-make_interval(secs=>p_seconds)+interval '12 seconds'
    from moment where r.id=(select current_round from private.orientation_events where id=p_event);
end $$;
create temporary table mismatches(step text,detail jsonb);
-- Who answers question n right: player 1 from question 3, player 2 up to question 7, player 3 on 1, 2, 4, 6, 8 and 10,
-- player 4 on odd questions, player 5 on question 1 only. Places after 8: 2, 1, 3, 4, 5; final places: 1 to 5.
create function pg_temp.right_answer(p_n integer,p_number integer) returns boolean language sql immutable as $$
  select case p_n when 1 then p_number >= 3 when 2 then p_number <= 7 when 3 then p_number in (1,2,4,6,8,10)
    when 4 then p_number % 2 = 1 else p_number = 1 end
$$;
create function pg_temp.play(p_event uuid,p_number integer) returns void language plpgsql as $$
declare n integer; reply jsonb;
begin
  perform pg_temp.opened(p_event,1);
  for n in 1..5 loop
    perform pg_temp.claims(n);
    reply:=public.orientation_answer(p_event,(select current_round from private.orientation_events where id=p_event),
      case when pg_temp.right_answer(n,p_number) then 0 else 1 end);
    if reply->>'status' is distinct from 'locked' then insert into mismatches values('answer ' || p_number || ' player ' || n,reply); end if;
  end loop;
  -- Fixed answer times keep equal scores in a known order: player 1 is fastest.
  update private.orientation_answers a set elapsed_us=1000000+w.n*1000
    from private.orientation_players p join people w on w.user_id=p.user_id
    where p.id=a.player_id and a.round_id=(select current_round from private.orientation_events where id=p_event);
end $$;
create temporary table pages(number integer,room jsonb);
create function pg_temp.page(p_event uuid) returns void language plpgsql as $$
declare state jsonb;
begin
  perform pg_temp.claims(1);
  state:=public.orientation_poll(p_event);
  insert into pages values((state->'room'->'question'->>'number')::integer,state->'room');
end $$;

-- Start: the countdown stays five seconds and question 1 then takes answers for twelve seconds.
select pg_temp.lobby('d1000000-0000-4000-8000-000000000001');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','start')->>'phase','live','Start begins the quiz');
select is((select jsonb_build_array(e.starts_at-e.started_at=interval '5 seconds',r.number,r.opens_at=e.starts_at,r.closes_at-r.opens_at=interval '12 seconds')
    from private.orientation_events e join private.orientation_rounds r on r.id=e.current_round where e.id='d1000000-0000-4000-8000-000000000001'),
  '[true,1,true,true]'::jsonb,'question 1 opens when the five-second countdown ends and takes answers for twelve seconds');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','next','next during question 1')->>'status','still-open',
  'Next is refused before question 1 closes');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','skip','skip with no spare')->>'status','no-spare',
  'with no spare, Skip reports that');
select is((select jsonb_build_array(r.number,r.voided) from private.orientation_events e join private.orientation_rounds r on r.id=e.current_round
    where e.id='d1000000-0000-4000-8000-000000000001'),'[1,false]'::jsonb,'and question 1 carries on');

-- Question 1, then the Next gate: the answer shows until 4 seconds after the close.
select pg_temp.play('d1000000-0000-4000-8000-000000000001',1);
select pg_temp.opened('d1000000-0000-4000-8000-000000000001',15.5);
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','next','next 3.5 s after the close')->>'status','answer-shown',
  '3.5 seconds after the close, Next still shows the answer');
select pg_temp.opened('d1000000-0000-4000-8000-000000000001',16.5);
select pg_temp.page('d1000000-0000-4000-8000-000000000001');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','next','next 2')->>'status','ok','4.5 seconds after the close, Next moves on');

-- Questions 2 to 9; End is refused before question 10.
do $$
declare n integer; ev uuid:='d1000000-0000-4000-8000-000000000001'; reply jsonb;
begin
  for n in 2..9 loop
    perform pg_temp.play(ev,n);
    perform pg_temp.opened(ev,22);
    perform pg_temp.page(ev);
    if n = 9 then perform pg_temp.host(ev,'end','end after 9'); end if;
    reply:=pg_temp.host(ev,'next','next ' || (n + 1));
    if reply->>'status' is distinct from 'ok' then insert into mismatches values('next after ' || n,reply); end if;
  end loop;
end $$;
select is((select result->>'status' from commands where label='end after 9'),'not-finished','End is refused after question 9');
select is((select count(*) from commands where label ~ '^next [0-9]+$' and result->>'status'='ok'),9::bigint,'Next moved on nine times');
select ok(bool_and((result->>'opensAt')::timestamptz between before_at+interval '3 seconds' and after_at+interval '3 seconds'
    and (result->>'closesAt')::timestamptz-(result->>'opensAt')::timestamptz=interval '12 seconds'),
  'questions 2 to 10 each open three seconds after Next and take answers for twelve seconds')
  from commands where label ~ '^next [0-9]+$';

-- Question 10: Next and End wait for the answer, then Next reports the end and End ends the quiz.
select pg_temp.play('d1000000-0000-4000-8000-000000000001',10);
select pg_temp.opened('d1000000-0000-4000-8000-000000000001',15.5);
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','next','next 3.5 s after question 10')->>'status','answer-shown',
  '3.5 seconds after question 10 closes, Next still shows the answer');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','end','end 3.5 s after question 10')->>'status','not-finished',
  '3.5 seconds after question 10 closes, End is refused');
select pg_temp.opened('d1000000-0000-4000-8000-000000000001',16.5);
select pg_temp.page('d1000000-0000-4000-8000-000000000001');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','next','next after question 10')->>'status','finish',
  'after question 10, Next reports that the quiz is finished');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000001','end','end')->>'phase','ended','4.5 seconds after question 10 closes, End ends the quiz');
select is((select count(*) from mismatches),0::bigint,'every answer was locked and every Next moved on');
select is((select jsonb_agg(m) from mismatches m),null::jsonb,'no mismatch details');

-- Standings pages: no arrows after 2; then each arrow compares with the previous standings page.
select is((select array_agg(distinct number order by number) from pages),array[1,2,3,4,5,6,7,8,9,10],'a page was read after every question');
select ok(bool_and(room->'facts'='[]'::jsonb),'no fact is shown after any question') from pages;
select is((select jsonb_agg(x->'movement') from pages p cross join jsonb_array_elements(p.room->'top') x where p.number=2),
  '[null,null,null,null,null]'::jsonb,'As it stands after question 2 shows all five players and no arrows');
select ok(bool_and(jsonb_typeof(x->'movement')='number'),'As it stands after question ' || p.number || ' has an arrow on every row')
  from pages p cross join jsonb_array_elements(p.room->'top') x where p.number in (4,6,8) group by p.number order by p.number;
select results_eq(format($query$
  select s.player_id,s.top_movement from private.orientation_round_stats rs
    join private.orientation_rounds r on r.id=rs.round_id join private.orientation_tally_scores s on s.tally_id=rs.tally_id
    where r.event_id=%L and r.number=%s order by s.player_id$query$,'d1000000-0000-4000-8000-000000000001',n),
  format($query$
  select now_score.player_id,old_score.position-now_score.position from private.orientation_round_stats rs
    join private.orientation_rounds r on r.id=rs.round_id join private.orientation_tally_scores now_score on now_score.tally_id=rs.tally_id
    join private.orientation_rounds previous on previous.event_id=r.event_id and previous.number=%s and not previous.voided
    join private.orientation_round_stats old_rs on old_rs.round_id=previous.id
    join private.orientation_tally_scores old_score on old_score.tally_id=old_rs.tally_id and old_score.player_id=now_score.player_id
    where r.event_id=%L and r.number=%s order by now_score.player_id$query$,n-2,'d1000000-0000-4000-8000-000000000001',n),
  'question ' || n || ' arrows compare with question ' || (n-2)) from unnest(array[4,6,8,10]) n;
select is((select jsonb_agg((x->>'position')::integer order by (x->>'position')::integer) from pages p
    cross join jsonb_array_elements(p.room->'top') x where p.number=8),'[1,2,3,4,5]'::jsonb,'As it stands after question 8 shows every place');
select is((select jsonb_agg(jsonb_build_array((x->>'position')::integer,x->'movement') order by (x->>'position')::integer) from pages p
    cross join jsonb_array_elements(p.room->'top') x where p.number=10),'[[4,0],[5,0]]'::jsonb,
  'after question 10 the standings leave out places 1 to 3 for the finale, with arrows against question 8');
select is((select count(*) from private.orientation_round_stats where event_id='d1000000-0000-4000-8000-000000000001'),10::bigint,
  'every question stored its results and standings');
select is((select count(*) from private.orientation_round_stats where event_id='d1000000-0000-4000-8000-000000000001'
    and (facts<>'[]'::jsonb or public_facts<>'[]'::jsonb or fact_context<>'{}'::jsonb)),0::bigint,'no fact is worked out or stored');

-- The finale: podium, then prize winners; the final standings compare with question 8; no game statistics.
select is((select jsonb_build_array(phase,winners_finalized,finalized_at is not null,game_stats,public_game_stats)
    from private.orientation_events where id='d1000000-0000-4000-8000-000000000001'),'["ended",true,true,[],[]]'::jsonb,
  'End finishes the quiz without a draw and stores no game statistics');
select is((select jsonb_agg((x->>'position')::integer order by (x->>'position')::integer) from private.orientation_events e
    cross join jsonb_array_elements(e.podium) x where e.id='d1000000-0000-4000-8000-000000000001'),'[1,2,3]'::jsonb,'the podium holds places 1, 2 and 3');
select is((select jsonb_agg(x->>'prize' order by (x->>'position')::integer) from private.orientation_events e
    cross join jsonb_array_elements(e.public_winners) x where e.id='d1000000-0000-4000-8000-000000000001'),
  '["Prize one","Prize two","Prize three"]'::jsonb,'the prize winners follow the podium');
select results_eq($query$
  select (x.value->>'playerId')::uuid,(x.value->>'movement')::integer
    from private.orientation_events e cross join lateral jsonb_array_elements(e.final_top) x(value)
    where e.id='d1000000-0000-4000-8000-000000000001' order by 1$query$,
  $query$select f.player_id,s.position-f.position from private.orientation_final_scores f
    join private.orientation_rounds r on r.event_id=f.event_id and r.number=8 and not r.voided
    join private.orientation_round_stats rs on rs.round_id=r.id
    join private.orientation_tally_scores s on s.tally_id=rs.tally_id and s.player_id=f.player_id
    where f.event_id='d1000000-0000-4000-8000-000000000001' order by 1$query$,'the final standings compare with question 8');
select is((select jsonb_agg((x->>'movement')::integer order by (x->>'position')::integer) from private.orientation_events e
    cross join jsonb_array_elements(e.final_top) x where e.id='d1000000-0000-4000-8000-000000000001'),'[1,-1,0,0,0]'::jsonb,
  'player 1 rose from second since question 8 and player 2 dropped one place');
select pg_temp.page('d1000000-0000-4000-8000-000000000001');
select is((select room->'gameStats' from pages where room->>'phase'='ended'),'[]'::jsonb,'the finale room shows no game statistics');

-- Skip has the same three-second Get ready (the second event: ten main questions and three CampusIntell spares).
select pg_temp.lobby('d1000000-0000-4000-8000-000000000002');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000002','start')->>'phase','live','the second event starts');
select is(pg_temp.host('d1000000-0000-4000-8000-000000000002','skip','skip early in the countdown')->>'status','ok',
  'a skip during the countdown replaces question 1 with a spare');
select ok((result->>'opensAt')::timestamptz=(result->>'startsAt')::timestamptz and after_at+interval '3 seconds'<(result->>'startsAt')::timestamptz,
  'a skip early in the countdown opens its spare when the countdown ends') from commands where label='skip early in the countdown';
update private.orientation_events set starts_at=clock_timestamp()+interval '1 second' where id='d1000000-0000-4000-8000-000000000002';
select is(pg_temp.host('d1000000-0000-4000-8000-000000000002','skip','skip late in the countdown')->>'status','ok',
  'a second spare replaces the first');
select ok((result->>'opensAt')::timestamptz between before_at+interval '3 seconds' and after_at+interval '3 seconds'
    and (result->>'opensAt')::timestamptz>(result->>'startsAt')::timestamptz,
  'a skip in the last three seconds of the countdown still gives three seconds to get ready') from commands where label='skip late in the countdown';
update private.orientation_events set starts_at=clock_timestamp()-interval '1 minute' where id='d1000000-0000-4000-8000-000000000002';
select is(pg_temp.host('d1000000-0000-4000-8000-000000000002','skip','skip after the countdown')->>'status','ok',
  'a third spare replaces the second');
select ok((result->>'opensAt')::timestamptz between before_at+interval '3 seconds' and after_at+interval '3 seconds',
  'a skip after the countdown opens its spare three seconds after the command') from commands where label='skip after the countdown';
select ok(bool_and((result->>'closesAt')::timestamptz-(result->>'opensAt')::timestamptz=interval '12 seconds' and (result->>'number')::integer=1),
  'each spare stands in for question 1 and takes answers for twelve seconds')
  from commands where event_id='d1000000-0000-4000-8000-000000000002' and label like 'skip%';
select is(pg_temp.host('d1000000-0000-4000-8000-000000000002','skip','skip with all spares used')->>'status','no-spare',
  'once all three spares are used, Skip reports that');

select * from finish();
rollback;
