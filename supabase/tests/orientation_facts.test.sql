begin;
select no_plan();

-- Small stored snapshots isolate eligibility boundaries. Existing phase-2/runtime suites
-- independently compare real answers, standings, moments, movement and cached projections.
create temporary table people(n integer primary key,user_id uuid not null);
insert into people select n,gen_random_uuid() from generate_series(1,41) n;
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'facts-' || user_id || '@example.test',clock_timestamp() from people;
create temporary table fixture(event_id uuid,round_id uuid,tally_id bigint,players integer);
create function pg_temp.setup(p_number integer default 4,p_players integer default 10) returns void language plpgsql as $$
declare e uuid := gen_random_uuid(); q uuid; r uuid; t bigint; n integer; opening timestamptz;
begin
  delete from fixture;
  insert into private.orientation_events(id,title,kind,phase,import_hash,starts_at)
    values(e,'Local facts check','practice','live','local-facts-check',clock_timestamp()-interval '1 hour');
  insert into private.orientation_players(event_id,user_id,first_name,surname,department_id,department_name)
    select e,user_id,'Player ' || people.n,'Local','10000000-0000-4000-8000-000000000002','Business Administration'
    from people where people.n <= p_players;
  for n in 1..p_number loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(e,n,'orientation',false,'Local facts question ' || n,'["First","Second"]',0) returning id into q;
    opening := clock_timestamp()-make_interval(secs=>(p_number-n+1)*60);
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at,participant_count,answer_count)
      values(e,q,n,opening,opening+interval '15 seconds',p_players,p_players) returning id into r;
    insert into private.orientation_tallies(event_id,round_id,players,leaders,event_stats_ready)
      values(e,r,p_players,p_players,true) returning id into t;
    insert into private.orientation_tally_scores(tally_id,player_id,score,time_us,position,streak,movement_two)
      select t,id,n,1000000,1,n,0 from private.orientation_players where event_id = e;
    insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,
      closed_early,moments,facts,public_facts,top)
      values(r,e,t,p_players,p_players,p_players,jsonb_build_array(p_players,0),null,false,'[]','[]','[]','[]');
  end loop;
  update private.orientation_events set current_round = r where id = e;
  insert into fixture values(e,r,t,p_players);
end $$;
create function pg_temp.pool(p_kind text) returns jsonb language sql as $$
  select fact from fixture f cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,
    (select right_count from private.orientation_round_stats where round_id = f.round_id)) x
    where fact->>'kind' = p_kind order by interest desc,fact->>'playerId',fact->>'departmentId' limit 1;
$$;
create function pg_temp.chosen() returns jsonb language sql as $$
  select private.orientation_choose_fact(f.event_id,f.round_id,f.tally_id,
    (select right_count from private.orientation_round_stats where round_id = f.round_id)) from fixture f;
$$;
create function pg_temp.player(p_n integer) returns uuid language sql as $$
  select p.id from private.orientation_players p join people w on w.user_id = p.user_id
    where p.event_id = (select event_id from fixture) and w.n = p_n;
$$;
create function pg_temp.scores(p_score integer,p_streak integer default 0,p_movement integer default 0) returns void language sql as $$
  update private.orientation_tally_scores set score = p_score,streak = p_streak,movement_two = p_movement
    where tally_id = (select tally_id from fixture);
$$;
create function pg_temp.shares(p_values integer[]) returns void language sql as $$
  update private.orientation_round_stats s set right_count = p_values[r.number]
    from private.orientation_rounds r where r.id = s.round_id and s.event_id = (select event_id from fixture);
$$;
create function pg_temp.fast(p_number integer,p_us bigint,p_player integer default 1) returns void language sql as $$
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    select f.event_id,r.id,pg_temp.player(p_player),0,r.opens_at+make_interval(secs=>p_us/1000000.0),p_us
      from fixture f join private.orientation_rounds r on r.event_id = f.event_id and r.number = p_number;
$$;
create function pg_temp.previous(p_kind text,p_player uuid default null,p_department uuid default null,p_number integer default 2) returns void language sql as $$
  update private.orientation_round_stats s set fact_context = jsonb_build_object('kind',p_kind,'playerId',p_player,'departmentId',p_department),
    facts = jsonb_build_array(jsonb_build_object('kind',p_kind,'text','Previous public fact.'))
    from private.orientation_rounds r where r.id = s.round_id and r.event_id = (select event_id from fixture) and r.number = p_number;
$$;

select pg_temp.setup();
select is(pg_temp.pool('department'),null::jsonb,'one playing department does not qualify');
update private.orientation_players set department_id = (select id from public.departments where key = 'finance'),department_name = 'Finance'
  where id = pg_temp.player(1);
select pg_temp.scores(2);
update private.orientation_tally_scores set score = 4 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
-- The department fact is never sent again (20261207120000), even when one department clearly leads.
select is(pg_temp.pool('department'),null::jsonb,'a leading department never becomes a fact');
select ok(not exists(select 1 from fixture f cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,
    (select right_count from private.orientation_round_stats where round_id = f.round_id)) x
    where x.fact ? 'departmentId' or x.fact ? 'department'),'no candidate fact carries a department');
select is(private.orientation_fact_text('{"kind":"department","department":"Finance","percentage":100}'),'','no department sentence is rendered again');

select pg_temp.setup();
select pg_temp.shares(array[6,6,2,4]);
select is(pg_temp.pool('toughest')->>'number','3','the previous question can be the toughest');
select is(private.orientation_fact_text(pg_temp.pool('toughest')),'Only 20% got question 3 right, the toughest so far.','toughest copy');
select pg_temp.shares(array[6,6,4,2]);
select is(pg_temp.pool('toughest')->>'number','4','the current question can be the toughest');
select pg_temp.shares(array[1,6,4,2]);
select is(pg_temp.pool('toughest'),null::jsonb,'an older tougher question prevents a recent claim');
select pg_temp.shares(array[6,6,5,5]);
select is(pg_temp.pool('toughest'),null::jsonb,'exactly 50 percent is not tough enough');
select pg_temp.shares(array[6,6,5,4]);
select ok(pg_temp.pool('toughest') is not null,'below 50 percent qualifies');

select pg_temp.setup();
select is(pg_temp.pool('perfect'),null::jsonb,'every player perfect does not qualify');
update private.orientation_tally_scores set score = 3 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.pool('perfect')->>'players','9','some but not all players perfect qualifies');
select is(private.orientation_fact_text(pg_temp.pool('perfect')),'9 players haven''t missed a question yet.','perfect copy');
select pg_temp.scores(3);
select is(pg_temp.pool('perfect'),null::jsonb,'no perfect player does not qualify');
update private.orientation_tally_scores set score = 4 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(private.orientation_fact_text(pg_temp.pool('perfect')),'1 player hasn''t missed a question yet.','one perfect player uses singular copy');

select pg_temp.setup();
select is(pg_temp.pool('close')->>'gap','0','equal correct totals qualify regardless of time');
select is(private.orientation_fact_text(pg_temp.pool('close')),'The top 2 are level on 4 correct. Speed decides.','level leaders copy');
select pg_temp.scores(2);
update private.orientation_tally_scores set score = 3 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.pool('close')->>'gap','1','one correct answer apart qualifies');
select is(private.orientation_fact_text(pg_temp.pool('close')),'The top 2 are just 1 correct answer apart.','one-apart copy');
update private.orientation_tally_scores set score = 4 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.pool('close'),null::jsonb,'two correct answers apart does not qualify');
select pg_temp.setup(4,1);
select is(pg_temp.pool('close'),null::jsonb,'a solo player cannot be a close top two');

select pg_temp.setup(4,40);
select pg_temp.scores(3,0,1);
select is(pg_temp.pool('climber'),null::jsonb,'one place is below the absolute minimum');
update private.orientation_tally_scores set movement_two = 2 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.pool('climber')->>'movement','2','two places is exactly five percent of forty players');
select is(private.orientation_fact_text(pg_temp.pool('climber')),'Player 1 Local jumped 2 places.','climber copy');
select pg_temp.setup(4,41);
select pg_temp.scores(3,0,2);
select is(pg_temp.pool('climber'),null::jsonb,'two places is below five percent of forty-one players');
update private.orientation_tally_scores set movement_two = 3 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(2);
select is(pg_temp.pool('climber')->>'playerId',pg_temp.player(2)::text,'three places clears the rounded-up population threshold');
update private.orientation_tally_scores set movement_two = 4 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.pool('climber')->>'movement','4','only the biggest rise is eligible');

select pg_temp.setup();
select pg_temp.scores(3,3);
select is(pg_temp.pool('streak'),null::jsonb,'three in a row is below the streak threshold');
update private.orientation_tally_scores set streak = 4 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.pool('streak')->>'streak','4','four in a row qualifies');
select is(private.orientation_fact_text(pg_temp.pool('streak')),'Player 1 Local has 4 right in a row.','streak copy');
update private.orientation_tally_scores set streak = 5 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(2);
select is(pg_temp.pool('streak')->>'playerId',pg_temp.player(2)::text,'only the longest current streak is eligible');

select pg_temp.setup();
select is(pg_temp.pool('fastest'),null::jsonb,'no correct answer gives no fastest fact');
select pg_temp.fast(1,1500000);
select is(pg_temp.pool('fastest'),null::jsonb,'an old game record is not a recent new record');
select pg_temp.fast(4,1500000);
select is(pg_temp.pool('fastest'),null::jsonb,'matching an old record does not set a new record');
update private.orientation_answers set elapsed_us = 1200000 where round_id = (select round_id from fixture);
select is(pg_temp.pool('fastest')->>'number','4','a new record on the current question qualifies');
select is(private.orientation_fact_text(pg_temp.pool('fastest')),'Player 1 Local got question 4 right in 1.2 s, the fastest of the game.','fastest copy');
update private.orientation_answers set elapsed_us = 1600000 where round_id = (select round_id from fixture);
select pg_temp.fast(3,1300000,2);
select is(pg_temp.pool('fastest')->>'number','3','a new record on the previous question qualifies');
update private.orientation_rounds set voided = true where event_id = (select event_id from fixture) and number = 3;
select is(pg_temp.pool('fastest'),null::jsonb,'a skipped record is excluded');

select pg_temp.setup();
select pg_temp.shares(array[5,5,8,5]);
select is(pg_temp.pool('trend_up')->>'percentage','65','an increase of exactly fifteen points qualifies');
select is(private.orientation_fact_text(pg_temp.pool('trend_up')),'65% got the last two right, up from 50%.','upward trend copy');
select pg_temp.shares(array[5,5,7,5]);
select is(pg_temp.pool('trend_up'),null::jsonb,'an increase below fifteen points does not qualify');
select pg_temp.shares(array[8,5,5,5]);
select is(pg_temp.pool('trend_down')->>'percentage','50','a decrease of exactly fifteen points qualifies');
select is(private.orientation_fact_text(pg_temp.pool('trend_down')),'50% got the last two right, down from 65%.','downward trend copy');
select pg_temp.shares(array[7,5,5,5]);
select is(pg_temp.pool('trend_down'),null::jsonb,'a decrease below fifteen points does not qualify');
select pg_temp.setup(4,41);
select pg_temp.shares(array[10,10,16,16]);
select is(pg_temp.pool('trend_up'),null::jsonb,'rounding a change close to fifteen points does not make it eligible');
select pg_temp.setup(3);
select pg_temp.shares(array[1,9,9]);
select is(pg_temp.pool('trend_up'),null::jsonb,'fewer than four counted questions cannot make a trend');

select pg_temp.setup(13);
select is(pg_temp.pool('stakes'),null::jsonb,'stakes is unavailable before question fourteen');
select pg_temp.setup(14);
select pg_temp.scores(11);
update private.orientation_tally_scores set score = 13 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(private.orientation_fact_text(pg_temp.pool('stakes')),'Player 1 Local leads with 13 correct going into the final question.','sole leader stakes copy');
select is((select x.fact->>'kind' from fixture f cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,
    (select right_count from private.orientation_round_stats where round_id = f.round_id)) x order by x.interest desc limit 1),
  'stakes','stakes still ranks first in the pool when eligible');
select is(pg_temp.chosen(),null::jsonb,'question 14 has no Stats page, so no fact is chosen there');
update private.orientation_tally_scores set score = 13 where tally_id = (select tally_id from fixture) and player_id in (pg_temp.player(2),pg_temp.player(3));
select is(private.orientation_fact_text(pg_temp.pool('stakes')),'3 players are tied at the top going into the final question.','equal correct and time totals are tied at the top');
update private.orientation_tally_scores set time_us = 2000000 where tally_id = (select tally_id from fixture) and player_id in (pg_temp.player(2),pg_temp.player(3));
select is(private.orientation_fact_text(pg_temp.pool('stakes')),'Player 1 Local leads with 13 correct going into the final question.','stakes uses the existing time tie-break to identify the leader');
select pg_temp.setup(15);
select is(pg_temp.pool('stakes'),null::jsonb,'stakes is unavailable after question fourteen');

-- Facts are chosen only after Stats questions 2, 8 and 12, so the choice is checked at question 8.
select pg_temp.setup(8);
select pg_temp.scores(3);
select pg_temp.shares(array[6,6,6,6,6,6,6,2]);
select is(pg_temp.chosen()->>'kind','toughest','interest selects an unusually tough recent question');
select pg_temp.previous('toughest');
select is(pg_temp.chosen()->>'kind','close','the previous facts kind is excluded');
select pg_temp.previous('close',null,null,3);
select is(pg_temp.chosen()->>'kind','close','a non-facts round does not replace the previous facts screen');
select pg_temp.setup(8);
select pg_temp.fast(8,1200000);
select is(pg_temp.chosen()->>'kind','fastest','a fresh record is interesting without prior exclusions');
select pg_temp.previous('perfect',pg_temp.player(1));
select isnt(pg_temp.chosen()->>'playerId',pg_temp.player(1)::text,'the same person is excluded across different kinds');
select pg_temp.previous('perfect',null,'10000000-0000-4000-8000-000000000002');
select ok(pg_temp.chosen()->>'departmentId' is null,'the same department is excluded even on a named-player fact');

-- A quiet room can have no qualifying fact, including after an empty facts round.
select pg_temp.setup(6);
select pg_temp.scores(3,3);
update private.orientation_tally_scores set score = 5 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select pg_temp.shares(array[5,5,5,5,6,6]);
select pg_temp.fast(1,1000000);
select is(pg_temp.chosen(),null::jsonb,'no qualifying kind produces no fact');
insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
  select f.event_id,f.round_id,p.id,case when w.n <= 6 then 0 else 1 end,r.opens_at+interval '2 seconds',2000000
    from fixture f join private.orientation_rounds r on r.id = f.round_id
    join private.orientation_players p on p.event_id = f.event_id join people w on w.user_id = p.user_id;
update private.orientation_tally_scores set streak = 2 where tally_id in (select s.tally_id from private.orientation_round_stats s
  join private.orientation_rounds r on r.id = s.round_id where s.event_id = (select event_id from fixture) and r.number = 5);
delete from private.orientation_round_stats where round_id = (select round_id from fixture);
update private.orientation_tallies set event_stats_ready = false where id = (select tally_id from fixture);
select private.orientation_store_event_stats(event_id,round_id,tally_id) from fixture;
select is((select facts from private.orientation_round_stats where round_id = (select round_id from fixture)),
  '[]'::jsonb,'the real write path stores an empty array when no fact qualifies');

select pg_temp.previous('close');
select pg_temp.previous('toughest',null,null,4);
update private.orientation_round_stats set facts = '[]',fact_context = '{}' where round_id in
  (select id from private.orientation_rounds where event_id = (select event_id from fixture) and number = 4);
update private.orientation_tally_scores set score = 4 where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(1);
select is(pg_temp.chosen(),null::jsonb,'an empty facts round does not cause the last shown kind to repeat');

-- Exercise the real once-only write path and the unchanged projection's stored read path, at Stats question 8.
select pg_temp.setup(8);
delete from private.orientation_round_stats where round_id = (select round_id from fixture);
update private.orientation_tallies set event_stats_ready = false where id = (select tally_id from fixture);
select private.orientation_store_event_stats(event_id,round_id,tally_id) from fixture;
select ok((select jsonb_array_length(facts) <= 1 and facts = public_facts from private.orientation_round_stats
  where round_id = (select round_id from fixture)),'the write path stores at most one fact and the same public cache');
select ok((select bool_and((select array_agg(key order by key) from jsonb_object_keys(f.value) key) = array['kind','text'])
  from private.orientation_round_stats s cross join lateral jsonb_array_elements(s.public_facts) f(value)
  where s.round_id = (select round_id from fixture)),'public facts expose exactly kind and text');
create temporary table original as select to_jsonb(s) as snapshot from private.orientation_round_stats s where round_id = (select round_id from fixture);
select private.orientation_store_event_stats(event_id,round_id,tally_id) from fixture;
select is((select to_jsonb(s) from private.orientation_round_stats s where round_id = (select round_id from fixture)),
  (select snapshot from original),'repeated storage leaves the entire closed snapshot unchanged');
select is((select private.orientation_room(e,r,q,r.id,null,f.players,clock_timestamp())->'facts'
  from fixture f join private.orientation_events e on e.id = f.event_id join private.orientation_rounds r on r.id = f.round_id
  join private.orientation_questions q on q.id = r.question_id),
  (select public_facts from private.orientation_round_stats where round_id = (select round_id from fixture)),'the room reads the stored fact without recomputing it');

-- Name hiding must rewrite every new named kind while keeping all other stats untouched.
create temporary table masking(kind text,masked boolean,unchanged boolean);
do $$ declare kind text; context jsonb; saved_before jsonb; saved_after jsonb; begin
  foreach kind in array array['climber','streak','fastest','stakes'] loop
    perform pg_temp.setup(4,1);
    context := jsonb_build_object('kind',kind,'playerId',pg_temp.player(1),'name','Player 1 Local',
      'movement',7,'streak',6,'number',3,'seconds',1.20,'tied',1,'score',13);
    update private.orientation_round_stats set fact_context = context,facts = jsonb_build_array(jsonb_build_object(
      'kind',kind,'text',private.orientation_fact_text(context))),public_facts = jsonb_build_array(jsonb_build_object(
      'kind',kind,'text',private.orientation_fact_text(context))) where round_id = (select round_id from fixture);
    select to_jsonb(s)-'facts'-'public_facts'-'fact_context' into saved_before from private.orientation_round_stats s where round_id = (select round_id from fixture);
    update private.orientation_players set hidden = true where id = pg_temp.player(1);
    select to_jsonb(s)-'facts'-'public_facts'-'fact_context' into saved_after from private.orientation_round_stats s where round_id = (select round_id from fixture);
    insert into masking select kind,public_facts->0->>'text' like '%Name hidden%' and public_facts::text not like '%Player 1 Local%' and facts = public_facts,
      saved_before = saved_after from private.orientation_round_stats where round_id = (select round_id from fixture);
  end loop;
end $$;
select ok(masked,kind || ' public fact is rewritten when its player is hidden') from masking order by kind;
select ok(unchanged,kind || ' masking preserves every other round stat') from masking order by kind;
select ok(not has_function_privilege('authenticated','private.orientation_fact_pool(uuid,uuid,bigint,integer)','EXECUTE'),'players cannot read the raw candidate pool');
select ok(not has_function_privilege('authenticated','private.orientation_choose_fact(uuid,uuid,bigint,integer)','EXECUTE'),'players cannot read private fact subjects');
select ok(not has_table_privilege('authenticated','private.orientation_round_stats','SELECT'),'private fact context remains inaccessible');
select * from finish();
rollback;
