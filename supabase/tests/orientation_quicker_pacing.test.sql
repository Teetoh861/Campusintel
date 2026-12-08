begin;
select no_plan();

-- Quicker pacing (20261208100000): question 1 opens 5 s after Start and reaches phones at Start, a fact is worked
-- out only after questions 2, 8 and 12, and standings movement compares with the previous standings page (after 5
-- and 10), the final standings with question 10. Putting the changed lines back gives each previous definition.
select is(md5(replace((select prosrc from pg_proc where oid='public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure),
  $new$      e.starts_at := at_time + interval '5 seconds';$new$,$old$      e.starts_at := at_time + interval '10 seconds';$old$)),
  '093376cffc53e0a3277c3823133517aa','the host command changes only its start countdown');
select is(md5(replace(replace((select prosrc from pg_proc where oid='private.orientation_choose_fact(uuid,uuid,bigint,integer)'::regprocedure),
  $new$    where c.id = p_round and not r.voided and r.number in (2,8,12) and jsonb_array_length(s.facts) > 0$new$,
  $old$    where c.id = p_round and not r.voided and r.number in (1,2,4,5,7,8,10,11,13,14) and jsonb_array_length(s.facts) > 0$old$),
  $new$  where c.id = p_round and c.event_id = p_event and not c.voided and c.number in (2,8,12)$new$,
  $old$  where c.id = p_round and c.event_id = p_event and not c.voided and c.number in (1,2,4,5,7,8,10,11,13,14)$old$)),
  'd062eddb38f1fceec2c710b2abca11a4','choosing a fact changes only its cadence');
select is(md5(replace(replace((select prosrc from pg_proc where oid='private.orientation_store_event_stats(uuid,uuid,bigint)'::regprocedure),
  $new$    and number = ((r.number - 1) / 5) * 5$new$,$old$    and number = ((r.number - 1) / 3) * 3$old$),
  $new$  if r.number in (2,8,12) then$new$,$old$  if r.number in (1,2,4,5,7,8,10,11,13,14) then$old$)),
  '71765a83e110580d48fef15ce3e90cad','storing the stats changes only the standings baseline and the facts cadence');
select is(md5(replace((select prosrc from pg_proc where oid='private.orientation_finalize(uuid,boolean)'::regprocedure),
  $new$        join private.orientation_rounds r on r.id = t.round_id and r.number = 10 and not r.voided$new$,
  $old$        join private.orientation_rounds r on r.id = t.round_id and r.number = 12 and not r.voided$old$)),
  '407967dfcd6f8ad937949b71264f9acc','finalizing changes only the final standings baseline');
select ok(p.prosecdef and p.proconfig = array['search_path=""'],p.oid::regprocedure::text || ' runs as its owner with an empty search path')
  from pg_proc p where p.oid in ('public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure,
    'private.orientation_choose_fact(uuid,uuid,bigint,integer)'::regprocedure,'private.orientation_store_event_stats(uuid,uuid,bigint)'::regprocedure,
    'private.orientation_finalize(uuid,boolean)'::regprocedure) order by 1;
select ok(not has_function_privilege(r.role_name,f.fn,'execute'),r.role_name || ' cannot run ' || f.fn)
  from unnest(array['anon','authenticated','service_role']) r(role_name)
  cross join unnest(array['private.orientation_choose_fact(uuid,uuid,bigint,integer)','private.orientation_store_event_stats(uuid,uuid,bigint)',
    'private.orientation_finalize(uuid,boolean)']) f(fn) order by f.fn,r.role_name;
select ok(has_function_privilege('authenticated','public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','execute')
    and not has_function_privilege('anon','public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','execute')
    and not has_function_privilege('service_role','public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','execute'),
  'the host command keeps its grants: signed-in accounts only, and its own check still requires an operator');

create temporary table people as select n,gen_random_uuid() as user_id,gen_random_uuid() as session_id from generate_series(0,4) n;
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'quicker-pacing-' || user_id || '@example.test',clock_timestamp() from people;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from people;
update public.profiles p set first_name='Player ' || w.n,department_id='10000000-0000-4000-8000-000000000002',
  academic_level_id='20000000-0000-4000-8000-000000000001',academic_period_id='30000000-0000-4000-8000-000000000001',
  selection_confirmed_at=clock_timestamp() from people w where p.id=w.user_id;
update public.profiles set role='operator' where id=(select user_id from people where n=0);
create function pg_temp.claims(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text
    from people where n=p_n),true);
$$;

-- Start, through the real host command: a five-second countdown, and question 1 on phones from the moment of Start.
create temporary table start_event as select gen_random_uuid() as id;
insert into private.orientation_events(id,title,kind,phase,import_hash,prizes)
  select id,'Local quicker pacing start','practice','lobby','local-quicker-pacing-start','["Book voucher"]' from start_event;
insert into private.orientation_players(event_id,user_id,first_name,surname)
  select e.id,w.user_id,'Player ' || w.n,'Local' from start_event e cross join people w where w.n between 1 and 3;
insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
  select e.id,n,'orientation',n > 15,'Local pacing question ' || n,'["First","Second"]',0 from start_event e cross join generate_series(1,17) n;
select pg_temp.claims(0);
create temporary table start_command as
  select clock_timestamp() as before_at,public.orientation_host_command((select id from start_event),'start',null) as result,clock_timestamp() as after_at;
select is((select result->>'phase' from start_command),'live','Start begins the quiz');
select is((select starts_at-started_at from private.orientation_events where id=(select id from start_event)),interval '5 seconds',
  'the start countdown is five seconds');
select ok((select e.started_at between c.before_at and c.after_at from private.orientation_events e cross join start_command c
  where e.id=(select id from start_event)),'the countdown starts when the host presses Start');
select is((select jsonb_build_array(r.number,r.opens_at=e.starts_at,r.closes_at-r.opens_at=interval '15 seconds')
    from private.orientation_events e join private.orientation_rounds r on r.id=e.current_round where e.id=(select id from start_event)),
  '[1,true,true]'::jsonb,'question 1 opens when the countdown ends and keeps its fifteen seconds');

create function pg_temp.room_at(p_now timestamptz) returns jsonb language sql as $$
  select private.orientation_room(e,r,q,null,(select p.id from private.orientation_players p join people w on w.user_id=p.user_id
      where p.event_id=e.id and w.n=1),3,p_now)
    from private.orientation_events e join private.orientation_rounds r on r.id=e.current_round
    join private.orientation_questions q on q.id=r.question_id where e.id=(select id from start_event);
$$;
select is((select pg_temp.room_at(started_at)->'question'->>'number' from private.orientation_events where id=(select id from start_event)),'1',
  'question 1 is sent to phones at the moment of Start');
select is((select pg_temp.room_at(started_at-interval '1 microsecond')->'question' from private.orientation_events where id=(select id from start_event)),
  'null'::jsonb,'question 1 is not sent before Start');
select is((select jsonb_build_array(x->'correct',x->'counts',x->'right') from (select pg_temp.room_at(started_at)->'question' as x
    from private.orientation_events where id=(select id from start_event)) y),'[null,null,null]'::jsonb,
  'at Start the question comes without its answer or results');
select pg_temp.claims(1);
create temporary table phone as select public.orientation_poll((select id from start_event)) as state;
select ok((select (state->>'serverNow')::timestamptz<(state->>'startsAt')::timestamptz from phone),'the phone polls during the countdown');
select is((select jsonb_build_array(state->'question'->>'number',state->'question'->'correct',state->'question'->'gotIt') from phone),
  '["1",null,null]'::jsonb,'the phone has question 1 during the countdown, without the answer');
select is((select public.orientation_answer(e.id,e.current_round,0)->>'status' from private.orientation_events e where e.id=(select id from start_event)),
  'closed','an answer during the countdown is refused');
select is((select count(*) from private.orientation_answers where event_id=(select id from start_event)),0::bigint,
  'an answer during the countdown is not stored');

-- A full quiz with real answers. Four players change places between each standings page:
-- after 5: player 1, 2, 3, 4; after 10: 3, 4, 1, 2; after 15: 1, 2, 3, 4. Skipped questions 5 and 10 are ignored.
create temporary table quiz(event_id uuid);
create function pg_temp.play() returns void language plpgsql as $$
declare ev uuid:=gen_random_uuid(); qu uuid; rd uuid; v_number integer; opening timestamptz;
begin
  insert into quiz values(ev);
  insert into private.orientation_events(id,title,kind,phase,import_hash,starts_at)
    values(ev,'Local quicker pacing quiz','practice','live','local-quicker-pacing-quiz',clock_timestamp()-interval '1 hour');
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select ev,w.user_id,'Player ' || w.n,'Local' from people w where w.n between 1 and 4;
  for v_number in 1..15 loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(ev,v_number,'orientation',false,'Local quiz question ' || v_number,'["First","Second"]',0) returning id into qu;
    opening:=clock_timestamp()-make_interval(secs=>(16-v_number)*60);
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at)
      values(ev,qu,v_number,opening,opening+interval '15 seconds') returning id into rd;
    insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
      select ev,rd,p.id,case when
          (w.n=1 and (v_number<=5 or v_number>=11)) or (w.n=2 and (v_number<=4 or v_number>=11))
          or (w.n=3 and (v_number<=3 or v_number between 6 and 10)) or (w.n=4 and (v_number<=2 or v_number between 6 and 10))
        then 0 else 1 end,opening+make_interval(secs=>(1000000+w.n*1000)/1000000.0),1000000+w.n*1000
      from private.orientation_players p join people w on w.user_id=p.user_id where p.event_id=ev;
  end loop;
  -- Skipped questions 5 and 10, answered the other way round: they count for nothing.
  for v_number in 5..10 by 5 loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(ev,15+v_number/5,'general',true,'Local skipped question','["First","Second"]',0) returning id into qu;
    opening:=clock_timestamp()-interval '2 hours';
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at,voided)
      values(ev,qu,v_number,opening,opening+interval '15 seconds',true) returning id into rd;
    insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
      select ev,rd,p.id,case when w.n=4 then 0 else 1 end,opening+interval '0.001 seconds',1000
        from private.orientation_players p join people w on w.user_id=p.user_id where p.event_id=ev;
  end loop;
  update private.orientation_events set current_round=(select id from private.orientation_rounds where event_id=ev and number=15 and not voided)
    where id=ev;
  for rd in select r.id from private.orientation_rounds r where r.event_id=ev and not r.voided order by r.number loop
    perform private.orientation_tally(ev,rd);
  end loop;
end $$;
select pg_temp.play();
create temporary table standings as
  select r.number,w.n,s.position,s.top_movement from private.orientation_rounds r
    join private.orientation_round_stats rs on rs.round_id=r.id join private.orientation_tally_scores s on s.tally_id=rs.tally_id
    join private.orientation_players p on p.id=s.player_id join people w on w.user_id=p.user_id
  where r.event_id=(select event_id from quiz) and not r.voided;
select is((select count(distinct number) from standings),15::bigint,'all fifteen questions store standings');
select is((select array_agg(position order by n) from standings where number=5),array[1,2,3,4],'after question 5: players 1, 2, 3, 4');
select is((select array_agg(position order by n) from standings where number=10),array[3,4,1,2],'after question 10: players 3, 4, 1, 2');
select is((select array_agg(position order by n) from standings where number=15),array[1,2,3,4],'after question 15: players 1, 2, 3, 4');

-- Standings movement: none up to question 5, then the change since the previous standings page.
select ok(bool_and(top_movement is null),'question ' || number || ' has no standings movement: there is no earlier standings page')
  from standings where number<=5 group by number order by number;
select is(array_agg(s.top_movement order by s.n),array_agg(b.position-s.position order by s.n),
    'question ' || s.number || ' movement compares with the standings after question ' || b.number)
  from standings s join standings b on b.n=s.n and b.number=((s.number-1)/5)*5 where s.number>5
  group by s.number,b.number order by s.number;
select is((select array_agg(top_movement order by n) from standings where number=10),array[-2,-2,2,2],
  'the As it stands page after question 10 shows the change since question 5');
select is((select array_agg(top_movement order by n) from standings where number=15),array[2,2,-2,-2],
  'the standings after question 15 show the change since question 10');
select is((select jsonb_agg(x->'movement' order by (x->>'position')::integer) from private.orientation_round_stats rs
    join private.orientation_rounds r on r.id=rs.round_id cross join jsonb_array_elements(rs.top) x
    where r.event_id=(select event_id from quiz) and r.number=10 and not r.voided),'[2,2,-2,-2]'::jsonb,
  'the stored As it stands rows after question 10 carry that movement');

-- Facts: worked out after questions 2, 8 and 12 only, each from the real answers.
select is((select array_agg(r.number order by r.number) from private.orientation_round_stats rs join private.orientation_rounds r on r.id=rs.round_id
    where r.event_id=(select event_id from quiz) and not r.voided and rs.facts<>'[]'::jsonb),array[2,8,12],
  'a fact is stored after questions 2, 8 and 12 and after no other question');
select ok(bool_and(rs.facts=rs.public_facts and jsonb_array_length(rs.facts)=1 and rs.facts->0->>'text'<>''
    and rs.facts->0->>'kind'=rs.fact_context->>'kind'),'each of the three facts has a sentence, and the public copy matches')
  from private.orientation_round_stats rs join private.orientation_rounds r on r.id=rs.round_id
  where r.event_id=(select event_id from quiz) and r.number in (2,8,12) and not r.voided;
select is((select count(distinct rs.fact_context->>'kind') from private.orientation_round_stats rs join private.orientation_rounds r on r.id=rs.round_id
    where r.event_id=(select event_id from quiz) and r.number in (2,8,12) and not r.voided),3::bigint,'the three facts are three different kinds');
select ok(bool_and(rs.facts='[]'::jsonb and rs.public_facts='[]'::jsonb and rs.fact_context='{}'::jsonb),
    'question ' || r.number || ' stores no fact')
  from private.orientation_round_stats rs join private.orientation_rounds r on r.id=rs.round_id
  where r.event_id=(select event_id from quiz) and r.number not in (2,8,12) and not r.voided group by r.number order by r.number;

-- Final standings: movement compares with the standings after question 10.
insert into private.orientation_final_scores(event_id,player_id,score,time_us,position)
  select (select event_id from quiz),s.* from private.orientation_standings((select event_id from quiz)) s;
update private.orientation_events set phase='ended',ended_at=clock_timestamp(),frozen_prizes=prizes,winners_finalized=true
  where id=(select event_id from quiz);
select private.orientation_finalize((select event_id from quiz));
select is((select array_agg(position order by n) from private.orientation_final_scores f join private.orientation_players p on p.id=f.player_id
    join people w on w.user_id=p.user_id where f.event_id=(select event_id from quiz)),array[1,2,3,4],'final standings: players 1, 2, 3, 4');
select is((select jsonb_agg(x->'movement' order by (x->>'position')::integer) from private.orientation_events e
    cross join jsonb_array_elements(e.final_top) x where e.id=(select event_id from quiz)),'[2,2,-2,-2]'::jsonb,
  'the final standings show the change since question 10');

select * from finish();
rollback;
