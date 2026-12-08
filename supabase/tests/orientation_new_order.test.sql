begin;
select no_plan();

select has_column('private','orientation_events','game_stats','game statistics have a private stored cache');
select has_column('private','orientation_events','public_game_stats','the public game statistics are stored separately');
select col_is_null('private','orientation_events','game_stats','game statistics default to null');
select col_hasnt_default('private','orientation_events','game_stats','no game statistics are invented before finalization');
select col_is_null('private','orientation_events','public_game_stats','the public cache may be null before finalization');
select ok(not has_table_privilege(role,'private.orientation_events','SELECT'),role || ' cannot read the private event caches')
  from unnest(array['anon','authenticated','service_role']) role;

-- Undo only the authorized preload gate and public cache read; all other hot-path bytes must match.
select is(md5(replace((select prosrc from pg_proc where oid='public.orientation_poll(uuid)'::regprocedure),
  $new_gate$now_at >= e.starts_at - interval '5 seconds'$new_gate$,$old_gate$now_at >= e.starts_at$old_gate$)),
  '1ce05f293a8a8b6cceea601ee30cada6','orientation_poll changes only its preload gate, with no added query, join, count or lock');
select is(md5((select prosrc from pg_proc where oid='public.orientation_answer(uuid,uuid,integer)'::regprocedure)),
  'ea1b6cc7b8846d3db0551af1f5844c93','answer admission and timing checks are unchanged');
select is(md5(replace(replace((select prosrc from pg_proc where oid=
  'private.orientation_room(private.orientation_events,private.orientation_rounds,private.orientation_questions,uuid,uuid,integer,timestamp with time zone)'::regprocedure),
  $cache_read$    'gameStats',case when p_e.finalized_at is not null then coalesce(p_e.public_game_stats,'[]'::jsonb) else '[]'::jsonb end,
$cache_read$,''),$new_gate$p_now >= p_e.starts_at - interval '5 seconds'$new_gate$,$old_gate$p_now >= p_e.starts_at$old_gate$)),
  'd44803ba2aac99689614390d2c3f7cd7','room changes only its preload gate and public cache read, without per-poll JSON processing');

create temporary table people as select n,gen_random_uuid() as user_id,gen_random_uuid() as session_id from generate_series(0,4) n;
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'new-order-' || user_id || '@example.test',clock_timestamp() from people;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from people;
update public.profiles p set first_name='Player ' || w.n,department_id='10000000-0000-4000-8000-000000000002',
  academic_level_id='20000000-0000-4000-8000-000000000001',academic_period_id='30000000-0000-4000-8000-000000000001',
  selection_confirmed_at=clock_timestamp() from people w where p.id=w.user_id;
update public.profiles set role='operator' where id=(select user_id from people where n=0);
create temporary table fixture(event_id uuid);
create function pg_temp.setup(p_rounds integer default 15,p_players integer default 3) returns void language plpgsql as $$
declare ev uuid:=gen_random_uuid(); qu uuid; rd uuid; v_number integer; opening timestamptz;
begin
  delete from fixture;
  insert into fixture values(ev);
  insert into private.orientation_events(id,title,kind,phase,import_hash,starts_at)
    values(ev,'Local new order check','practice','live','local-new-order',clock_timestamp()-interval '1 hour');
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select ev,w.user_id,'Player ' || w.n,'Local' from people w where w.n between 1 and p_players;
  for v_number in 1..p_rounds loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(ev,v_number,'orientation',false,'Local question ' || v_number,'["First","Second"]',0) returning id into qu;
    opening:=clock_timestamp()-make_interval(secs=>(16-v_number)*60);
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at)
      values(ev,qu,v_number,opening,opening+interval '15 seconds') returning id into rd;
  end loop;
  update private.orientation_events set current_round=rd where id=ev;
end $$;
create function pg_temp.player(p_n integer) returns uuid language sql as $$
  select p.id from private.orientation_players p join people w on w.user_id=p.user_id
    where p.event_id=(select event_id from fixture) and w.n=p_n;
$$;
create function pg_temp.answer(p_n integer,p_number integer,p_option integer default 0,p_us bigint default 1000000) returns void language sql as $$
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    select r.event_id,r.id,pg_temp.player(p_n),p_option,r.opens_at+make_interval(secs=>p_us/1000000.0),p_us
      from private.orientation_rounds r where r.event_id=(select event_id from fixture) and r.number=p_number and not r.voided;
$$;
create function pg_temp.store() returns void language plpgsql as $$
declare rd record;
begin
  for rd in select r.id,r.event_id from private.orientation_rounds r where r.event_id=(select event_id from fixture)
    and not r.voided order by r.number loop
    perform private.orientation_tally(rd.event_id,rd.id);
  end loop;
end $$;
create function pg_temp.finalize() returns void language plpgsql as $$
declare ev uuid:=(select event_id from fixture);
begin
  perform pg_temp.store();
  insert into private.orientation_final_scores(event_id,player_id,score,time_us,position)
    select ev,s.* from private.orientation_standings(ev) s;
  update private.orientation_events set phase='ended',ended_at=clock_timestamp(),frozen_prizes=prizes,winners_finalized=true where id=ev;
  perform private.orientation_finalize(ev);
end $$;
create function pg_temp.stats() returns jsonb language sql as $$
  select game_stats from private.orientation_events where id=(select event_id from fixture);
$$;
create function pg_temp.public_stats() returns jsonb language sql as $$
  select public_game_stats from private.orientation_events where id=(select event_id from fixture);
$$;
create function pg_temp.candidate(p_kind text) returns jsonb language sql as $$
  select c.fact from private.orientation_game_stat_candidates((select event_id from fixture)) c where c.fact->>'kind'=p_kind;
$$;
create function pg_temp.room(p_finalized boolean default true) returns jsonb language sql as $$
  select private.orientation_room(case when p_finalized then e else jsonb_populate_record(e,'{"finalized_at":null}') end,
    r,q,r.id,null,(select count(*)::integer from private.orientation_players where event_id=e.id),clock_timestamp())
    from private.orientation_events e left join private.orientation_rounds r on r.id=e.current_round
    left join private.orientation_questions q on q.id=r.question_id where e.id=(select event_id from fixture);
$$;
create function pg_temp.void_round(p_number integer,p_player uuid) returns void language plpgsql as $$
declare ev uuid:=(select event_id from fixture); qu uuid; rd uuid; opening timestamptz:=clock_timestamp()-interval '2 hours';
begin
  insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
    values(ev,16,'general',true,'Voided local question','["First","Second"]',0) returning id into qu;
  insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at,voided)
    values(ev,qu,p_number,opening,opening+interval '15 seconds',true) returning id into rd;
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    values(ev,rd,p_player,0,opening+interval '0.001 seconds',1000);
end $$;

-- Real answers move the order between each standings page (after 5, 10 and 15) and the final standings.
select pg_temp.setup(15,4);
select pg_temp.answer(w.n,q.n,case when
  (w.n=1 and q.n=any(array[1,2,3,4,11,12,13])) or
  (w.n=2 and q.n=any(array[2,3,4,5,6,7,8,14])) or
  (w.n=3 and q.n>=4) or (w.n=4 and q.n%2=1) then 0 else 1 end,
  (array[3000000,2000000,1000000,5000000])[w.n])
  from generate_series(1,15) q(n) cross join generate_series(1,4) w(n);
select pg_temp.store();
select ok((select bool_and(s.top_movement is null) from private.orientation_tally_scores s
  join private.orientation_tallies t on t.id=s.tally_id join private.orientation_rounds r on r.id=t.round_id
  where r.event_id=(select event_id from fixture) and r.number=5),'question 5 has no prior As it stands movement');
select results_eq(format($query$
  select s.player_id,s.top_movement from private.orientation_round_stats rs
    join private.orientation_rounds r on r.id=rs.round_id join private.orientation_tally_scores s on s.tally_id=rs.tally_id
    where r.event_id=%L and r.number=%s order by s.player_id$query$,(select event_id from fixture),n),
  format($query$
  select now_score.player_id,old_score.position-now_score.position from private.orientation_round_stats rs
    join private.orientation_rounds r on r.id=rs.round_id join private.orientation_tally_scores now_score on now_score.tally_id=rs.tally_id
    join private.orientation_rounds previous on previous.event_id=r.event_id and previous.number=%s and not previous.voided
    join private.orientation_round_stats old_rs on old_rs.round_id=previous.id
    join private.orientation_tally_scores old_score on old_score.tally_id=old_rs.tally_id and old_score.player_id=now_score.player_id
    where r.event_id=%L and r.number=%s order by now_score.player_id$query$,n-5,(select event_id from fixture),n),
  'question ' || n || ' movement uses the tally at question ' || (n-5)) from unnest(array[10,15]) n;
select is((select array_agg(r.number order by r.number) from private.orientation_round_stats s
  join private.orientation_rounds r on r.id=s.round_id where s.event_id=(select event_id from fixture) and s.facts<>'[]'),
  array[2,8,12],'facts are stored only after questions 2, 8 and 12');
select is(pg_temp.stats(),null::jsonb,'the private game cache is null before finalization');
select is(pg_temp.public_stats(),null::jsonb,'the public game cache is null before finalization');
select is(pg_temp.room()->'gameStats','[]'::jsonb,'a live room has no game statistics');

-- A stale fact at question 11 must not replace the actual preceding facts page at 8 when question 12 picks its fact.
create function pg_temp.fact_at(p_number integer) returns text language sql as $$
  select private.orientation_choose_fact(r.event_id,r.id,s.tally_id,s.right_count)->>'kind'
    from private.orientation_rounds r join private.orientation_round_stats s on s.round_id=r.id
    where r.event_id=(select event_id from fixture) and r.number=p_number;
$$;
create function pg_temp.store_fact(p_number integer,p_kind text) returns void language sql as $$
  update private.orientation_round_stats s set facts=jsonb_build_array(jsonb_build_object('kind',p_kind,'text','Earlier fact')),
    fact_context=jsonb_build_object('kind',p_kind)
    from private.orientation_rounds r where r.id=s.round_id and r.event_id=(select event_id from fixture) and r.number=p_number;
$$;
create temporary table question_12 as select pg_temp.fact_at(12) as kind;
select isnt((select kind from question_12),null::text,'question 12 has a fact to choose');
select pg_temp.store_fact(11,(select kind from question_12));
select is(pg_temp.fact_at(12),(select kind from question_12),'previous-fact lookup ignores a stale fact at question 11');
select pg_temp.store_fact(8,(select kind from question_12));
select ok(pg_temp.fact_at(12) is not null and pg_temp.fact_at(12)<>(select kind from question_12),
  'previous-fact lookup uses question 8, so question 12 picks another kind');
select pg_temp.finalize();
select results_eq($query$
  select (x.value->>'playerId')::uuid,(x.value->>'movement')::integer
    from private.orientation_events e cross join lateral jsonb_array_elements(e.final_top) x(value)
    where e.id=(select event_id from fixture) order by 1$query$,
  $query$select f.player_id,s.position-f.position from private.orientation_final_scores f
    join private.orientation_rounds r on r.event_id=f.event_id and r.number=10 and not r.voided
    join private.orientation_round_stats rs on rs.round_id=r.id
    join private.orientation_tally_scores s on s.tally_id=rs.tally_id and s.player_id=f.player_id
    where f.event_id=(select event_id from fixture) order by 1$query$,'final_top movement uses question 10');
select is(pg_temp.room(false)->'gameStats','[]'::jsonb,'a populated cache is withheld when finalized_at is null');
select is(pg_temp.room()->'gameStats',pg_temp.public_stats(),'a finalized room returns the stored public cache');
select ok(pg_temp.room()::text not like '%"playerId"%','the entire room carries no playerId');
select ok(pg_temp.room()::text !~ '"(email|userId|accountId|claimCode)"','the room carries no email, account id or claim code');

-- Toughest ties use the earlier question and floor 2/3 to 66. Fastest ties use question, then id.
select pg_temp.setup(5,3);
select pg_temp.answer(w.n,q.n,case when w.n=3 and q.n in (3,5) then 1 else 0 end,2000000)
  from generate_series(1,5) q(n) cross join generate_series(1,3) w(n);
update private.orientation_answers a set elapsed_us=1040000 from private.orientation_rounds r
  where r.id=a.round_id and r.event_id=(select event_id from fixture)
    and ((r.number=1 and a.player_id<>(select min(p.id::text)::uuid from private.orientation_players p where p.event_id=r.event_id))
      or (r.number=2 and a.player_id=(select min(p.id::text)::uuid from private.orientation_players p where p.event_id=r.event_id)));
update private.orientation_answers a set elapsed_us=1 from private.orientation_rounds r
  where r.id=a.round_id and r.event_id=(select event_id from fixture) and r.number=3 and a.player_id=pg_temp.player(3);
select pg_temp.void_round(3,pg_temp.player(3));
create temporary table fastest_expected as select id,first_name || ' ' || surname as name from private.orientation_players
  where event_id=(select event_id from fixture) order by id offset 1 limit 1;
select pg_temp.finalize();
select is(jsonb_build_array(pg_temp.candidate('toughest'),pg_temp.candidate('fastest'),pg_temp.candidate('perfect'),pg_temp.candidate('streak')),
  jsonb_build_array(
  jsonb_build_object('kind','toughest','number',3,'percentage',66),
  jsonb_build_object('kind','fastest','playerId',(select id from fastest_expected),'name',(select name from fastest_expected),'number',1,'seconds',1.0),
  jsonb_build_object('kind','perfect','count',2),null), 'game results have exact values, ignore wrong/voided speeds, and perfect replaces streak');
select is(jsonb_path_query_array(pg_temp.stats(),'$[0 to 1]'),jsonb_build_array(jsonb_build_object('kind','perfect','count',2),
  jsonb_build_object('kind','close_finish','gap',0)),'the stored finale leads with its most interesting results');
select is(pg_temp.public_stats(),(select jsonb_agg(x.value-'playerId' order by x.ordinality)
  from jsonb_array_elements(pg_temp.stats()) with ordinality x(value,ordinality)),'the public copy removes only playerId and keeps the order');

-- A historical run wins even if it has ended; a voided round does not break it.
select pg_temp.setup(8,3);
select pg_temp.answer(w.n,q.n,0,2000000) from generate_series(1,4) q(n) cross join generate_series(1,3) w(n);
update private.orientation_answers set elapsed_us=500000 where event_id=(select event_id from fixture)
  and player_id=(select max(id::text)::uuid from private.orientation_players where event_id=(select event_id from fixture));
select pg_temp.void_round(2,pg_temp.player(1));
select pg_temp.finalize();
select is(pg_temp.candidate('streak'),jsonb_build_object('kind','streak','playerId',p.id,'name',p.first_name || ' ' || p.surname,'streak',4),
  'equal longest historical runs prefer the better final position before player id')
  from private.orientation_players p where p.id=(select max(id::text)::uuid from private.orientation_players where event_id=(select event_id from fixture));
create temporary table frozen as select game_stats,public_game_stats,finalized_at from private.orientation_events where id=(select event_id from fixture);
create function pg_temp.no_cache_write() returns trigger language plpgsql as $$ begin raise exception 'Game cache was rewritten'; end $$;
create trigger no_cache_write before update of game_stats,public_game_stats on private.orientation_events
  for each row execute function pg_temp.no_cache_write();
select lives_ok(format('select private.orientation_finalize(%L)',(select event_id from fixture)),'a second finalize does not write either cache');
select lives_ok('select pg_temp.room()','room reads do not write or recompute the cache');
drop trigger no_cache_write on private.orientation_events;
select is((select jsonb_build_array(e.game_stats,e.public_game_stats,e.finalized_at) from private.orientation_events e where e.id=(select event_id from fixture)),
  (select jsonb_build_array(game_stats,public_game_stats,finalized_at) from frozen),'repeat finalization preserves both caches and their origin');
update private.orientation_players set hidden=true where id=(pg_temp.stats()->2->>'playerId')::uuid;
select ok(masked=named and named>0,'hiding masks every entry for that player') from (
  select count(*) filter(where x->>'name'='Name hidden') as masked,count(*) filter(where p.hidden) as named
    from jsonb_array_elements(pg_temp.stats()) x left join private.orientation_players p on p.id::text=x->>'playerId') y;
select is(pg_temp.public_stats(),(select jsonb_agg(x.value-'playerId' order by x.ordinality)
  from jsonb_array_elements(pg_temp.stats()) with ordinality x(value,ordinality)),'hiding refreshes the public copy in order');
select is(pg_temp.room()->'gameStats',pg_temp.public_stats(),'the room immediately reads the masked public copy');

select pg_temp.setup(6,3);
select pg_temp.answer(w.n,q.n) from generate_series(1,4) q(n) cross join generate_series(1,3) w(n);
select pg_temp.finalize();
select is(pg_temp.candidate('streak')->>'playerId',(select min(id::text) from private.orientation_players where event_id=(select event_id from fixture)),
  'equal longest runs and equal final positions prefer player id');
select is(pg_temp.candidate('streak')->>'streak','4','the longest run is retained after unanswered rounds');
select is(public.admin_orientation_purge((select event_id from fixture),'Local tests','Game cache retention check')->>'state','purged','purge succeeds');
select ok((select game_stats is null and public_game_stats is null and podium is null and final_top is null
  and public_winners is null and ratings_summary is null from private.orientation_events where id=(select event_id from fixture)),
  'purge clears both game caches and all other stored names');

select pg_temp.setup(5,1);
select pg_temp.answer(1,n) from unnest(array[1,2,4,5]) n;
select pg_temp.finalize();
select is((select array_agg(c.fact->>'kind' order by c.n) from private.orientation_game_stat_candidates((select event_id from fixture)) c),
  array['toughest','fastest','quickest','easiest','answers'],'an unanswered round breaks a run, and a streak below 3 is omitted');

select pg_temp.setup(4,1);
select pg_temp.answer(1,n) from unnest(array[1,2,3]) n;
select pg_temp.store();
update private.orientation_round_stats s set players=0 from private.orientation_rounds r
  where r.id=s.round_id and r.event_id=(select event_id from fixture) and r.number=4;
select pg_temp.finalize();
select is(pg_temp.candidate('toughest'),jsonb_build_object('kind','toughest','number',1,'percentage',100),'a round with zero players is excluded from toughest');
select is(pg_temp.stats()->2->>'streak','3','a run of exactly three qualifies');

select pg_temp.setup(3,1);
select pg_temp.answer(1,n) from generate_series(1,3) n;
update private.orientation_players set hidden=true where id=pg_temp.player(1);
select pg_temp.finalize();
select is(pg_temp.stats()->1->>'name','Name hidden','a player hidden before finalization stays hidden');
select is(pg_temp.public_stats()->1->>'name','Name hidden','the initial public cache also masks an already hidden player');
select is(pg_temp.stats()->0,jsonb_build_object('kind','perfect','count',1),'one perfect player is counted');

-- Reset is authenticated and must remove every old display name as well as both new caches.
select set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text from people where n=0),true);
update private.orientation_settings set reset_allowed=true where id;
create temporary table reset_request as select id,current_round from private.orientation_events where id=(select event_id from fixture);
grant select on reset_request to authenticated;
set local role authenticated;
select is(public.orientation_host_command((select id from reset_request),'reset',
  (select current_round from reset_request))->>'phase','draft','the permitted test reset succeeds');
reset role;
select ok((select game_stats is null and public_game_stats is null and podium is null and final_top is null
  and public_winners is null and ratings_summary is null from private.orientation_events where id=(select event_id from fixture)),
  'test reset clears both game caches and every other stored name');

select pg_temp.setup(3,0);
select pg_temp.finalize();
select is(pg_temp.stats(),'[]'::jsonb,'a quiz with no players has no game statistics');
select is(pg_temp.public_stats(),'[]'::jsonb,'the no-player public copy is empty');
select is(pg_temp.room()->'gameStats','[]'::jsonb,'the no-player room remains empty');
select pg_temp.setup(0,1);
select pg_temp.finalize();
select is(pg_temp.stats(),'[]'::jsonb,'a quiz with no rounds does not invent a perfect player');
select pg_temp.setup(3,1);
select pg_temp.finalize();
select is(pg_temp.stats(),jsonb_build_array(jsonb_build_object('kind','toughest','number',1,'percentage',0)),
  'a quiz with no correct answers omits fastest, perfect and short streaks');
select ok((select bool_and(jsonb_array_length(game_stats)<=3) from private.orientation_events where finalized_at is not null),
  'every finalized fixture stores at most three game statistics');

-- Exercise the actual host timing commands with a valid operator session and local roster.
select pg_temp.setup(15,1);
update private.orientation_events set phase='lobby',current_round=null,starts_at=null,prizes='["Book voucher"]' where id=(select event_id from fixture);
delete from private.orientation_rounds where event_id=(select event_id from fixture);
insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
  select event_id,n,'general',true,'Local timing spare ' || n,'["First","Second"]',0
    from fixture cross join generate_series(16,17) n;
create temporary table commands(action text,before_at timestamptz,after_at timestamptz,result jsonb);
create function pg_temp.command(p_action text,p_label text default null) returns void language plpgsql as $$
declare ev uuid:=(select event_id from fixture); previous uuid; started timestamptz; result jsonb;
begin
  select current_round into previous from private.orientation_events where id=ev;
  started:=clock_timestamp();
  result:=public.orientation_host_command(ev,p_action,previous);
  insert into commands values(coalesce(p_label,p_action),started,clock_timestamp(),result);
end $$;
select pg_temp.command('start');
select is((select r.opens_at from private.orientation_events e join private.orientation_rounds r on r.id=e.current_round where e.id=(select event_id from fixture)),
  (select starts_at from private.orientation_events where id=(select event_id from fixture)),'question 1 opens exactly when the start countdown ends');
select is((select starts_at-started_at from private.orientation_events where id=(select event_id from fixture)),interval '5 seconds','the start countdown is five seconds');
select pg_temp.command('skip','skip-countdown');
select ok(after_at<(result->>'startsAt')::timestamptz,'the countdown skip runs before starts_at') from commands where action='skip-countdown';
select ok((result->>'opensAt')::timestamptz between before_at+interval '5 seconds' and after_at+interval '5 seconds'
    and (result->>'opensAt')::timestamptz>(result->>'startsAt')::timestamptz,
  'a skip during the five-second countdown opens the spare five seconds after the skip, after starts_at') from commands where action='skip-countdown';
-- Advance beyond the countdown without sleeping; later commands keep their five-second lead-in.
update private.orientation_events set starts_at=clock_timestamp()-interval '1 minute' where id=(select event_id from fixture);
select pg_temp.command('skip','skip-after-countdown');
select ok((result->>'opensAt')::timestamptz between before_at+interval '5 seconds' and after_at+interval '5 seconds',
  'a skip after the countdown opens its spare five seconds after the command') from commands where action='skip-after-countdown';
with moment as (select clock_timestamp() as at) update private.orientation_rounds r set opens_at=moment.at-interval '16 seconds',
  closes_at=moment.at-interval '1 second' from moment where r.id=(select current_round from private.orientation_events where id=(select event_id from fixture));
select is(public.orientation_host_command((select event_id from fixture),'next',(select current_round from private.orientation_events where id=(select event_id from fixture)))->>'status',
  'answer-shown','next still requires the six-second answer reveal');
with moment as (select clock_timestamp() as at) update private.orientation_rounds r set opens_at=moment.at-interval '22 seconds',
  closes_at=moment.at-interval '7 seconds' from moment where r.id=(select current_round from private.orientation_events where id=(select event_id from fixture));
select pg_temp.command('next');
select ok((result->>'opensAt')::timestamptz between before_at+interval '5 seconds' and after_at+interval '5 seconds',
  'next opens its question five seconds after the command') from commands where action='next';
select is((result->>'closesAt')::timestamptz-(result->>'opensAt')::timestamptz,interval '15 seconds',
  action || ' keeps a fifteen-second answering window') from commands order by before_at;
with moment as (select clock_timestamp() as at) update private.orientation_rounds r set number=15,opens_at=moment.at-interval '16 seconds',
  closes_at=moment.at-interval '1 second' from moment where r.id=(select current_round from private.orientation_events where id=(select event_id from fixture));
select is(public.orientation_host_command((select event_id from fixture),'end',(select current_round from private.orientation_events where id=(select event_id from fixture)))->>'status',
  'not-finished','end still requires the six-second answer reveal');

-- Exercise the exact preload boundary without sleeping or racing the database clock.
create function pg_temp.room_when(p_now timestamptz) returns jsonb language sql as $$
  select private.orientation_room(e,r,q,null,pg_temp.player(1),1,p_now)
    from private.orientation_events e join private.orientation_rounds r on r.id=e.current_round
    join private.orientation_questions q on q.id=r.question_id where e.id=(select event_id from fixture);
$$;
select pg_temp.setup(1,1);
select pg_temp.answer(1,1);
select pg_temp.store();
update private.orientation_events e set starts_at=r.opens_at from private.orientation_rounds r where r.id=e.current_round
  and e.id=(select event_id from fixture);
select is(pg_temp.room_when(starts_at-interval '5 seconds 1 microsecond')->'question','null'::jsonb,
  'room omits question 1 one microsecond before the preload boundary') from private.orientation_events where id=(select event_id from fixture);
select is(pg_temp.room_when(starts_at-interval '5 seconds')->'question'->>'id',current_round::text,
  'room includes question 1 exactly five seconds before starts_at') from private.orientation_events where id=(select event_id from fixture);
select is(jsonb_build_array(question->'prompt',question->'options',question->'correct',question->'counts',question->'right'),
  '["Local question 1",["First","Second"],null,null,null]'::jsonb,'preloading includes the question and options but withholds correct, counts and right')
  from (select pg_temp.room_when(starts_at-interval '5 seconds')->'question' as question
    from private.orientation_events where id=(select event_id from fixture)) x;
select is(jsonb_build_array(question->'correct',question->'counts',question->'right'),'[null,null,null]'::jsonb,
  'cached results stay hidden until the final microsecond before closes_at')
  from (select pg_temp.room_when(r.closes_at-interval '1 microsecond')->'question' as question
    from private.orientation_rounds r where r.id=(select current_round from private.orientation_events where id=(select event_id from fixture))) x;
select is(jsonb_build_array(question->'correct',question->'counts',question->'right'),'[0,[1,0],1]'::jsonb,
  'correct, counts and right appear exactly at closes_at')
  from (select pg_temp.room_when(r.closes_at)->'question' as question
    from private.orientation_rounds r where r.id=(select current_round from private.orientation_events where id=(select event_id from fixture))) x;

-- Capture actual RPC clocks together, before assertions consume any of the five-second window.
create temporary table preload(stage text,projection text,now_at timestamptz,starts_at timestamptz,question jsonb);
create temporary table preload_answer(at_time timestamptz,opens_at timestamptz,result jsonb);
create function pg_temp.capture_preload(p_stage text,p_lead interval) returns void language plpgsql as $$
declare ev uuid:=(select event_id from fixture); opening timestamptz:=clock_timestamp()+p_lead; state jsonb;
begin
  if p_lead is not null then
    update private.orientation_events set starts_at=opening where id=ev;
    update private.orientation_rounds set opens_at=opening,closes_at=opening+interval '15 seconds'
      where id=(select current_round from private.orientation_events where id=ev);
  end if;
  perform set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text from people where n=1),true);
  state:=public.orientation_poll(ev);
  insert into preload values(p_stage,'phone',(state->>'serverNow')::timestamptz,(state->>'startsAt')::timestamptz,state->'question'),
    (p_stage,'phone room',(state->>'serverNow')::timestamptz,(state->>'startsAt')::timestamptz,state->'room'->'question');
  if p_stage='window' then
    insert into preload_answer select clock_timestamp(),r.opens_at,public.orientation_answer(ev,r.id,0)
      from private.orientation_rounds r where r.id=(select current_round from private.orientation_events where id=ev);
  end if;
  perform set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text from people where n=0),true);
  state:=public.orientation_screen(ev);
  insert into preload values(p_stage,'screen',(state->'room'->>'serverNow')::timestamptz,
    (state->'room'->>'startsAt')::timestamptz,state->'room'->'question');
  state:=public.orientation_host_state(ev);
  insert into preload values(p_stage,'host room',(state->'room'->>'serverNow')::timestamptz,
    (state->'room'->>'startsAt')::timestamptz,state->'room'->'question');
end $$;
select pg_temp.setup(1,1);
select pg_temp.capture_preload('before',interval '1 hour');
select ok(bool_and(now_at<starts_at-interval '5 seconds'),'all RPC snapshots precede the preload boundary') from preload where stage='before';
select is(question,'null'::jsonb,projection || ' omits the round before starts_at minus five seconds') from preload where stage='before' order by projection;
select pg_temp.capture_preload('window',interval '5 seconds');
select ok(bool_and(now_at>=starts_at-interval '5 seconds' and now_at<starts_at),
  'all RPC snapshots are inside the last five seconds, before opens_at') from preload where stage='window';
select is(question->>'id',(select current_round::text from private.orientation_events where id=(select event_id from fixture)),
  projection || ' includes question 1 in the preload window') from preload where stage='window' order by projection;
select is(question->'correct','null'::jsonb,projection || ' still conceals correct during preload') from preload where stage='window' order by projection;
select is(jsonb_build_array(question->'counts',question->'right'),'[null,null]'::jsonb,
  projection || ' still conceals counts and right during preload') from preload where stage='window' and projection<>'phone' order by projection;
select is(question->'gotIt','null'::jsonb,'the phone does not reveal correctness through gotIt during preload') from preload where stage='window' and projection='phone';
select ok(at_time<opens_at,'the answer attempt occurs before opens_at') from preload_answer;
select is(result->>'status','closed','preloading does not admit an answer before opens_at') from preload_answer;
select is((select count(*) from private.orientation_answers where event_id=(select event_id from fixture)),0::bigint,
  'the pre-opening attempt stores no answer');

-- Once the start countdown has elapsed, next still publishes its new round immediately.
update private.orientation_events set starts_at=clock_timestamp()-interval '1 minute' where id=(select event_id from fixture);
with moment as (select clock_timestamp() as at) update private.orientation_rounds r set opens_at=moment.at-interval '22 seconds',
  closes_at=moment.at-interval '7 seconds' from moment where r.id=(select current_round from private.orientation_events where id=(select event_id from fixture));
insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
  select event_id,2,'orientation',false,'Local next question','["First","Second"]',0 from fixture;
select pg_temp.command('next');
select pg_temp.capture_preload('later',null);
select is(question->>'number','2',projection || ' includes the later question as soon as next runs') from preload where stage='later' order by projection;

select * from finish();
rollback;
