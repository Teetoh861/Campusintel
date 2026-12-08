begin;
select no_plan();

-- Varied facts and finale statistics (20261207120000). Stored snapshots isolate each rule; real answers through
-- the unchanged tally cover the close and the finale end to end. Overrides that make a step fail come last.

-- The close and the finale change only in their fact and game-statistics blocks.
select is(md5(replace((select prosrc from pg_proc where oid='private.orientation_store_event_stats(uuid,uuid,bigint)'::regprocedure),$new_fact_1$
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
$new_fact_1$,$old_fact_1$
  if r.number in (2,4,8,10,14) then
    fact_context := private.orientation_choose_fact(p_event,p_round,p_tally,correct_count);
  end if;
  if fact_context is not null then
    facts := jsonb_build_array(jsonb_build_object('kind',fact_context->>'kind','text',private.orientation_fact_text(fact_context)));
  end if;
$old_fact_1$)),
  '63fbf36fc390728d91028de14209d11d','the close changes only its fact block: with the old block back it is today''s function byte for byte');
select is(md5(replace(replace((select prosrc from pg_proc where oid='private.orientation_finalize(uuid,boolean)'::regprocedure),$new_stats_1$    select * from ranked order by position,player_id limit 10
  )
$new_stats_1$,$old_stats_1$    select * from ranked order by position,player_id limit 10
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
$old_stats_1$),$new_stats_2$    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'prize',w.prize_name) order by w.prize),'[]'::jsonb)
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
$new_stats_2$,$old_stats_2$    (select coalesce(jsonb_agg(jsonb_build_object('playerId',x.player_id,'name',x.name,'position',x.position,'prize',w.prize_name) order by w.prize),'[]'::jsonb)
      from private.orientation_winners w join ranked x on x.player_id = w.player_id where w.event_id = p_event),
    (select rows from game_stats)
    into v_podium,v_leaders,v_winners,v_game_stats;
  select coalesce(jsonb_agg(x.value - 'playerId' order by x.ordinality),'[]'::jsonb) into v_public_game_stats
    from jsonb_array_elements(v_game_stats) with ordinality x(value,ordinality);
  update private.orientation_events set podium = v_podium,final_top = v_leaders,public_winners = v_winners,
$old_stats_2$)),
  'd0e867667515622a7141101f08e69806','the finale changes only its game statistics: with the old block back it is today''s function byte for byte');
select ok(not has_function_privilege(r.role,f.signature,'EXECUTE'),r.role || ' cannot run ' || f.signature)
  from unnest(array['anon','authenticated','service_role']) r(role)
  cross join unnest(array['private.orientation_fact_text(jsonb)','private.orientation_fact_pool(uuid,uuid,bigint,integer)',
    'private.orientation_choose_fact(uuid,uuid,bigint,integer)','private.orientation_store_event_stats(uuid,uuid,bigint)',
    'private.orientation_game_stat_candidates(uuid)','private.orientation_game_stats(uuid)',
    'private.orientation_finalize(uuid,boolean)']) f(signature);
select ok(p.prosecdef and p.proconfig = array['search_path=""'],p.oid::regprocedure::text || ' runs as its owner with an empty search path')
  from pg_proc p where p.oid in ('private.orientation_fact_text(jsonb)'::regprocedure,
    'private.orientation_fact_pool(uuid,uuid,bigint,integer)'::regprocedure,
    'private.orientation_choose_fact(uuid,uuid,bigint,integer)'::regprocedure,
    'private.orientation_game_stat_candidates(uuid)'::regprocedure,'private.orientation_game_stats(uuid)'::regprocedure)
  order by p.oid::regprocedure::text;

-- Every sentence of every kind, plus the stored shapes an app-first rollout can still meet.
create temporary table sentences(label text primary key,fact jsonb not null,expected text not null,legacy boolean not null default false);
insert into sentences(label,fact,expected) values
  ('toughest 1','{"kind":"toughest","number":3,"percentage":20,"sentence":1}','Only 20% got question 3 right, the toughest so far.'),
  ('toughest 2','{"kind":"toughest","number":3,"percentage":20,"sentence":2}','Question 3 is the toughest so far, with 20% right.'),
  ('toughest 3','{"kind":"toughest","number":3,"percentage":20,"sentence":3}','Question 3 is the hardest yet: only 20% got it right.'),
  ('toughest at 0% 1','{"kind":"toughest","number":3,"percentage":0,"sentence":1}','No one got question 3 right, the toughest so far.'),
  ('toughest at 0% 2','{"kind":"toughest","number":3,"percentage":0,"sentence":2}','Question 3 is the toughest so far: no one got it right.'),
  ('toughest at 0% 3','{"kind":"toughest","number":3,"percentage":0,"sentence":3}','Question 3 beat everyone, the hardest yet.'),
  ('perfect 1','{"kind":"perfect","players":9,"sentence":1}','9 players haven''t missed a question yet.'),
  ('perfect 2','{"kind":"perfect","players":9,"sentence":2}','9 players have every answer right so far.'),
  ('perfect 3','{"kind":"perfect","players":9,"sentence":3}','9 players are still on a perfect score.'),
  ('perfect for one 1','{"kind":"perfect","players":1,"sentence":1}','1 player hasn''t missed a question yet.'),
  ('perfect for one 2','{"kind":"perfect","players":1,"sentence":2}','1 player has every answer right so far.'),
  ('perfect for one 3','{"kind":"perfect","players":1,"sentence":3}','1 player is still on a perfect score.'),
  ('close level 1','{"kind":"close","score":4,"gap":0,"sentence":1}','The top 2 are level on 4 correct. Speed decides.'),
  ('close level 2','{"kind":"close","score":4,"gap":0,"sentence":2}','1st and 2nd both have 4 correct, so speed splits them.'),
  ('close level 3','{"kind":"close","score":4,"gap":0,"sentence":3}','The top 2 are tied on 4 correct, and the quicker one leads.'),
  ('close apart 1','{"kind":"close","score":4,"gap":1,"sentence":1}','The top 2 are just 1 correct answer apart.'),
  ('close apart 2','{"kind":"close","score":4,"gap":1,"sentence":2}','Only 1 correct answer separates 1st and 2nd.'),
  ('close apart 3','{"kind":"close","score":4,"gap":1,"sentence":3}','1st and 2nd are a single correct answer apart.'),
  ('climber 1','{"kind":"climber","name":"Ada Obi","movement":12,"sentence":1}','Ada Obi jumped 12 places.'),
  ('climber 2','{"kind":"climber","name":"Ada Obi","movement":12,"sentence":2}','Ada Obi climbed 12 places in the last two questions.'),
  ('climber 3','{"kind":"climber","name":"Ada Obi","movement":12,"sentence":3}','Ada Obi is up 12 places.'),
  ('streak 1','{"kind":"streak","name":"Ada Obi","streak":5,"sentence":1}','Ada Obi has 5 right in a row.'),
  ('streak 2','{"kind":"streak","name":"Ada Obi","streak":5,"sentence":2}','Ada Obi has got the last 5 questions right.'),
  ('streak 3','{"kind":"streak","name":"Ada Obi","streak":5,"sentence":3}','That''s 5 in a row for Ada Obi.'),
  ('fastest 1','{"kind":"fastest","name":"Ada Obi","number":4,"seconds":1.20,"sentence":1}','Ada Obi got question 4 right in 1.2 s, the fastest of the game.'),
  ('fastest 2','{"kind":"fastest","name":"Ada Obi","number":4,"seconds":1.20,"sentence":2}','Ada Obi answered question 4 correctly in 1.2 s, the quickest yet.'),
  ('fastest 3','{"kind":"fastest","name":"Ada Obi","number":4,"seconds":1.20,"sentence":3}','Ada Obi holds the fastest right answer: 1.2 s on question 4.'),
  ('fastest in hundredths','{"kind":"fastest","name":"Ada Obi","number":4,"seconds":0.95,"sentence":1}','Ada Obi got question 4 right in 0.95 s, the fastest of the game.'),
  ('fastest in whole seconds','{"kind":"fastest","name":"Ada Obi","number":4,"seconds":3.00,"sentence":2}','Ada Obi answered question 4 correctly in 3 s, the quickest yet.'),
  ('trend_up 1','{"kind":"trend_up","percentage":65,"before":50,"sentence":1}','65% got the last two right, up from 50%.'),
  ('trend_up 2','{"kind":"trend_up","percentage":65,"before":50,"sentence":2}','Right answers are up to 65% over the last two questions, from 50%.'),
  ('trend_up 3','{"kind":"trend_up","percentage":65,"before":50,"sentence":3}','The last two questions went better: 65% right, up from 50%.'),
  ('trend_down 1','{"kind":"trend_down","percentage":50,"before":65,"sentence":1}','50% got the last two right, down from 65%.'),
  ('trend_down 2','{"kind":"trend_down","percentage":50,"before":65,"sentence":2}','Right answers are down to 50% over the last two questions, from 65%.'),
  ('trend_down 3','{"kind":"trend_down","percentage":50,"before":65,"sentence":3}','The last two questions were harder: 50% right, down from 65%.'),
  ('stakes tied 1','{"kind":"stakes","tied":3,"score":13,"sentence":1}','3 players are tied at the top going into the final question.'),
  ('stakes tied 2','{"kind":"stakes","tied":3,"score":13,"sentence":2}','3 players share the lead with one question left.'),
  ('stakes tied 3','{"kind":"stakes","tied":3,"score":13,"sentence":3}','It''s a 3-way tie at the top before the final question.'),
  ('stakes leader 1','{"kind":"stakes","tied":1,"score":13,"name":"Ada Obi","sentence":1}','Ada Obi leads with 13 correct going into the final question.'),
  ('stakes leader 2','{"kind":"stakes","tied":1,"score":13,"name":"Ada Obi","sentence":2}','Ada Obi is in front on 13 correct, with one question left.'),
  ('stakes leader 3','{"kind":"stakes","tied":1,"score":13,"name":"Ada Obi","sentence":3}','One question left, and Ada Obi leads on 13 correct.'),
  ('new_leader 1','{"kind":"new_leader","name":"Ada Obi","score":6,"sentence":1}','Ada Obi takes the lead with 6 correct.'),
  ('new_leader 2','{"kind":"new_leader","name":"Ada Obi","score":6,"sentence":2}','There''s a new leader: Ada Obi, on 6 correct.'),
  ('new_leader 3','{"kind":"new_leader","name":"Ada Obi","score":6,"sentence":3}','Ada Obi moves into 1st place with 6 correct.'),
  ('only_one 1','{"kind":"only_one","name":"Ada Obi","number":7,"sentence":1}','Only Ada Obi got question 7 right.'),
  ('only_one 2','{"kind":"only_one","name":"Ada Obi","number":7,"sentence":2}','Ada Obi was the only one to get question 7 right.'),
  ('only_one 3','{"kind":"only_one","name":"Ada Obi","number":7,"sentence":3}','Question 7 beat everyone except Ada Obi.'),
  ('clean_sweep 1','{"kind":"clean_sweep","number":7,"answered":120,"sentence":1}','Everyone who answered question 7 got it right, all 120 of them.'),
  ('clean_sweep 2','{"kind":"clean_sweep","number":7,"answered":120,"sentence":2}','All 120 answers to question 7 were right.'),
  ('clean_sweep 3','{"kind":"clean_sweep","number":7,"answered":120,"sentence":3}','Not a single wrong answer on question 7.'),
  ('popular_wrong 1','{"kind":"popular_wrong","number":7,"option":2,"correct":0,"percentage":41,"sentence":1}','41% went for C on question 7, but the answer was A.'),
  ('popular_wrong 2','{"kind":"popular_wrong","number":7,"option":2,"correct":0,"percentage":41,"sentence":2}','C tempted 41% on question 7, but the answer was A.'),
  ('popular_wrong 3','{"kind":"popular_wrong","number":7,"option":2,"correct":0,"percentage":41,"sentence":3}','On question 7, 41% picked C instead of A.'),
  ('popular_wrong letters','{"kind":"popular_wrong","number":2,"option":3,"correct":1,"percentage":25,"sentence":1}','25% went for D on question 2, but the answer was B.'),
  ('no stored sentence','{"kind":"climber","name":"Ada Obi","movement":12}','Ada Obi jumped 12 places.'),
  ('unknown sentence','{"kind":"climber","name":"Ada Obi","movement":12,"sentence":9}','Ada Obi jumped 12 places.');
insert into sentences(label,fact,expected,legacy) values
  ('legacy stored text','{"text":"Stored sentence."}','Stored sentence.',true),
  ('legacy climbers','{"kind":"climbers","players":[{"name":"Ada Obi","movement":3},{"name":"Name hidden","movement":2}]}',
    'Biggest climbers: Ada Obi ▲ 3, Name hidden ▲ 2',true),
  ('legacy fastest','{"kind":"fastest","name":"Ada Obi","seconds":1.2}','Fastest: Ada Obi · 1.2 s',true),
  ('legacy department','{"kind":"department","department":"Finance","percentage":100}','',true),
  ('unknown kind','{"kind":"mystery"}','',true);
select is(private.orientation_fact_text(fact),expected,label) from sentences order by label;
select ok(expected ~ '^[ -~]+$',label || ' is plain text') from sentences where not legacy order by label;
select is(count(distinct expected),3::bigint,regexp_replace(label,' [123]$','') || ' has three different sentences')
  from sentences where label ~ ' [123]$' group by regexp_replace(label,' [123]$','') order by regexp_replace(label,' [123]$','');
select is((select array_agg(distinct fact->>'kind' order by fact->>'kind') from sentences where label ~ ' [123]$'),
  array['clean_sweep','climber','close','fastest','new_leader','only_one','perfect','popular_wrong','stakes','streak','toughest',
    'trend_down','trend_up'],'every fact kind has its sentences');

-- Stored snapshots. From question 3 on, the quiet room has nothing to tell: player 1 leads alone with one miss and
-- stays there, nobody climbs or runs, every question was answered right by all, and none has answered the current one.
create temporary table people(n integer primary key,user_id uuid not null);
insert into people select n,gen_random_uuid() from generate_series(1,45) n;
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'varied-facts-' || user_id || '@example.test',clock_timestamp() from people;
create temporary table fixture(event_id uuid,round_id uuid,tally_id bigint);
create function pg_temp.setup(p_number integer default 5,p_players integer default 10) returns void language plpgsql as $$
declare e uuid := gen_random_uuid(); q uuid; r uuid; t bigint; v_number integer; opening timestamptz;
begin
  delete from fixture;
  insert into private.orientation_events(id,title,kind,phase,import_hash,starts_at)
    values(e,'Local varied facts check','practice','live','local-varied-facts',clock_timestamp()-interval '1 hour');
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select e,user_id,'Player ' || people.n,'Local' from people where people.n <= p_players;
  for v_number in 1..p_number loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(e,v_number,'orientation',false,'Local varied question ' || v_number,'["First","Second","Third","Fourth"]',0) returning id into q;
    opening := clock_timestamp()-make_interval(secs=>(p_number-v_number+1)*60);
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at)
      values(e,q,v_number,opening,opening+interval '15 seconds') returning id into r;
    insert into private.orientation_tallies(event_id,round_id,players,leaders,event_stats_ready)
      values(e,r,p_players,p_players,true) returning id into t;
    insert into private.orientation_tally_scores(tally_id,player_id,score,time_us,position,streak,movement,movement_two)
      select t,p.id,case when w.n = 1 then v_number - 1 else 0 end,1000000,case when w.n = 1 then 1 else 2 end,1,0,0
        from private.orientation_players p join people w on w.user_id = p.user_id where p.event_id = e;
    insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,fastest,
      closed_early,moments,facts,public_facts,top)
      values(r,e,t,p_players,p_players,p_players,jsonb_build_array(p_players,0,0,0),null,false,'[]','[]','[]','[]');
  end loop;
  update private.orientation_events set current_round = r where id = e;
  insert into fixture values(e,r,t);
end $$;
create function pg_temp.player(p_n integer) returns uuid language sql as $$
  select p.id from private.orientation_players p join people w on w.user_id = p.user_id
    where p.event_id = (select event_id from fixture) and w.n = p_n;
$$;
-- One player's standing after the current question.
create function pg_temp.standing(p_n integer,p_score integer,p_position integer,p_movement integer default 0,
  p_streak integer default 1,p_climb integer default 0) returns void language sql as $$
  update private.orientation_tally_scores set score = p_score,position = p_position,movement = p_movement,
    streak = p_streak,movement_two = p_climb
    where tally_id = (select tally_id from fixture) and player_id = pg_temp.player(p_n);
$$;
-- Player i answers option p_options[i] (null: no answer) to the current question; the room's counts follow.
create function pg_temp.answers(p_options integer[]) returns void language plpgsql as $$
declare f record;
begin
  select * into f from fixture;
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    select f.event_id,f.round_id,pg_temp.player(i),p_options[i],r.opens_at+make_interval(secs=>(1000000+i*1000)/1000000.0),1000000+i*1000
      from private.orientation_rounds r cross join generate_subscripts(p_options,1) i
      where r.id = f.round_id and p_options[i] is not null;
  update private.orientation_round_stats s set answered = x.answered,right_count = x.right_count
    from (select count(*)::integer as answered,count(*) filter(where a.option = q.correct)::integer as right_count
      from private.orientation_answers a join private.orientation_rounds r on r.id = a.round_id
      join private.orientation_questions q on q.id = r.question_id where a.round_id = f.round_id) x
    where s.round_id = f.round_id;
end $$;
-- A 0.1 s right answer to question 1 that no later answer beats, so no new record qualifies.
create function pg_temp.old_record() returns void language sql as $$
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    select r.event_id,r.id,pg_temp.player(1),q.correct,r.opens_at+interval '0.1 seconds',100000
      from private.orientation_rounds r join private.orientation_questions q on q.id = r.question_id
      where r.event_id = (select event_id from fixture) and r.number = 1;
$$;
-- A fact already shown after question p_number (p_sentence null: stored before sentences existed).
create function pg_temp.shown(p_number integer,p_kind text,p_player integer default null,p_sentence integer default 1) returns void language sql as $$
  update private.orientation_round_stats s set fact_context = jsonb_strip_nulls(jsonb_build_object('kind',p_kind,
      'playerId',pg_temp.player(p_player),'sentence',p_sentence)),
    facts = jsonb_build_array(jsonb_build_object('kind',p_kind,'text','Earlier fact.')),
    public_facts = jsonb_build_array(jsonb_build_object('kind',p_kind,'text','Earlier fact.'))
    from private.orientation_rounds r where r.id = s.round_id and r.event_id = (select event_id from fixture) and r.number = p_number;
$$;
create function pg_temp.chosen() returns jsonb language sql as $$
  select private.orientation_choose_fact(f.event_id,f.round_id,f.tally_id,s.right_count)
    from fixture f join private.orientation_round_stats s on s.round_id = f.round_id;
$$;
create function pg_temp.pool(p_kind text) returns jsonb language sql as $$
  select x.fact from fixture f join private.orientation_round_stats s on s.round_id = f.round_id
    cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,s.right_count) x
    where x.fact->>'kind' = p_kind order by x.interest desc,x.fact->>'playerId' limit 1;
$$;
create function pg_temp.interest(p_kind text) returns numeric language sql as $$
  select x.interest from fixture f join private.orientation_round_stats s on s.round_id = f.round_id
    cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,s.right_count) x
    where x.fact->>'kind' = p_kind order by x.interest desc limit 1;
$$;

select pg_temp.setup(5);
select is((select count(*) from fixture f join private.orientation_round_stats s on s.round_id = f.round_id
  cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,s.right_count) x),0::bigint,'the quiet room has no fact');

-- new_leader: alone in 1st now, and not alone in 1st after the previous counted question.
select pg_temp.standing(1,4,2,-1);
select pg_temp.standing(2,5,1,1);
select is(pg_temp.pool('new_leader'),jsonb_build_object('kind','new_leader','playerId',pg_temp.player(2),'name','Player 2 Local','score',5),
  'overtaking the leader makes a new leader');
select is(pg_temp.interest('new_leader'),87::numeric,'a new leader ranks by question number, from 83 to 96');
select pg_temp.standing(1,5,1,0);
select is(pg_temp.pool('new_leader'),null::jsonb,'sharing 1st is not a new lead');
select pg_temp.setup(5);
select is(pg_temp.pool('new_leader'),null::jsonb,'staying alone in 1st is not news');
select pg_temp.standing(2,5,2,-1);
select is(pg_temp.pool('new_leader')->>'playerId',pg_temp.player(1)::text,'leading alone after sharing 1st is a new lead');
select pg_temp.setup(5);
select pg_temp.standing(1,0,1,1);
select is(pg_temp.pool('new_leader'),null::jsonb,'nobody leads on 0 correct');
select pg_temp.setup(1);
select pg_temp.standing(1,1,1,null);
select is(pg_temp.pool('new_leader')->>'playerId',pg_temp.player(1)::text,'the leader after question 1 is new');

-- only_one: exactly one right answer in a room of at least two.
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[1,1,0,1,2,3,1,null,null,1]);
select is(pg_temp.pool('only_one'),jsonb_build_object('kind','only_one','playerId',pg_temp.player(3),'name','Player 3 Local','number',7),
  'one right answer names its player');
select is(pg_temp.interest('only_one'),80::numeric,'only one ranks by room size, up to 110');
update private.orientation_players set hidden = true where id = pg_temp.player(3);
select is(pg_temp.pool('only_one')->>'name','Name hidden','only one never names a hidden player');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,1,0,1]);
select is(pg_temp.pool('only_one'),null::jsonb,'two right answers are not only one');
select pg_temp.setup(7,1);
select pg_temp.old_record();
select pg_temp.answers(array[0]);
select is(pg_temp.pool('only_one'),null::jsonb,'a room of one cannot have only one');

-- clean_sweep: everyone who answered got it right, with at least three answers.
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0]);
select is(pg_temp.pool('clean_sweep'),'{"kind":"clean_sweep","number":7,"answered":3}'::jsonb,
  'three right answers and no wrong one sweep, even with others unanswered');
select is(pg_temp.interest('clean_sweep'),63::numeric,'a sweep ranks by answers, up to 100');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0]);
select is(pg_temp.pool('clean_sweep'),null::jsonb,'two answers are too few to sweep');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0,1]);
select is(pg_temp.pool('clean_sweep'),null::jsonb,'one wrong answer breaks the sweep');

-- popular_wrong: the most-picked wrong option, when at least a quarter of the answers picked it.
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0,0,0,2,2,2,1,3]);
select is(pg_temp.pool('popular_wrong'),'{"kind":"popular_wrong","number":7,"option":2,"correct":0,"percentage":30}'::jsonb,
  'the most-picked wrong option qualifies at 30%');
select is(pg_temp.interest('popular_wrong'),55::numeric,'a popular wrong answer ranks by its share, up to 90');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0,0,1,1,2,3]);
select is(pg_temp.pool('popular_wrong')->>'percentage','25','exactly a quarter qualifies');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0,0,0,1,1,2,3]);
select is(pg_temp.pool('popular_wrong'),null::jsonb,'under a quarter does not qualify');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0,0,1,1,1,2,2,2]);
select is(pg_temp.pool('popular_wrong')->>'option','1','equal wrong picks name the earlier letter');
select pg_temp.setup(7);
select pg_temp.old_record();
select pg_temp.answers(array[0,0,0,0,0,0,1,1,1,2]);
select is(pg_temp.pool('popular_wrong')->>'option','1','the right answer is never the popular wrong one');
select pg_temp.setup(7);
update private.orientation_questions set correct = 1 where id = (select question_id from private.orientation_rounds where id = (select round_id from fixture));
select pg_temp.old_record();
select pg_temp.answers(array[1,1,1,1,1,3,3,3,0,0]);
select is(private.orientation_fact_text(pg_temp.pool('popular_wrong')),'30% went for D on question 7, but the answer was B.',
  'the letters follow the options when the answer is not A');

-- Every fact that names a player carries its playerId, so hiding the name finds it. No fact carries a department.
select pg_temp.setup(14);
select pg_temp.standing(1,12,1,1);
select pg_temp.standing(2,11,2,-1);
select pg_temp.standing(3,5,3,0,1,4);
select pg_temp.standing(4,5,3,0,6);
select pg_temp.answers(array[1,1,1,1,0,1,1,1,1,1]);
create temporary table rich as select x.interest,x.fact from fixture f join private.orientation_round_stats s on s.round_id = f.round_id
  cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,s.right_count) x;
select is((select array_agg(fact->>'kind' order by fact->>'kind') from rich where fact ? 'name'),
  array['climber','fastest','new_leader','only_one','stakes','streak'],'six kinds name a player');
select is(fact->>'playerId',(select p.id::text from private.orientation_players p where p.event_id = (select event_id from fixture)
  and p.first_name || ' ' || p.surname = fact->>'name'),fact->>'kind' || ' carries the playerId of the player it names')
  from rich where fact ? 'name' order by fact->>'kind';
select ok(not exists(select 1 from rich where fact ? 'departmentId' or fact ? 'department' or fact->>'kind' = 'department'),
  'no fact carries a department');

-- Stakes stays on top; rare moments rank above common ones.
select is(pg_temp.chosen()->>'kind','stakes','stakes is chosen at question 14');
select pg_temp.setup(14,40);
select pg_temp.old_record();
select pg_temp.answers((select array_agg(case when i = 7 then 0 else 1 end order by i) from generate_series(1,40) i));
select is(pg_temp.chosen()->>'kind','stakes','stakes beats even only one right answer in a full room');
select pg_temp.setup(13,40);
select pg_temp.old_record();
select pg_temp.answers((select array_agg(case when i = 7 then 0 else 1 end order by i) from generate_series(1,40) i));
select is(pg_temp.interest('only_one') > pg_temp.interest('toughest') and pg_temp.interest('toughest') > pg_temp.interest('popular_wrong'),true,
  'only one (110) ranks above the toughest question (102.5), which ranks above a popular wrong answer (90)');
select is(pg_temp.chosen()->>'kind','only_one','only one right answer is chosen over the toughest question so far');
select pg_temp.setup(13,40);
select pg_temp.old_record();
select pg_temp.standing(n,13,1) from generate_series(1,5) n;
select pg_temp.answers((select array_agg(0) from generate_series(1,40)));
select is(pg_temp.chosen()->>'kind','clean_sweep','a clean sweep of 40 answers is chosen over perfect scores and a level top two');
select pg_temp.setup(5);
select pg_temp.standing(1,5,2,-1);
select pg_temp.standing(2,5,1,1);
select is(pg_temp.chosen()->>'kind','new_leader','a new leader is chosen over a level top two');

-- Cadence: a fact after Stats questions 1, 2, 4, 5, 7, 8, 10, 11, 13 and 14 only, even when every question has one.
select pg_temp.setup(15);
update private.orientation_tally_scores s set score = 3 from private.orientation_tallies t
  where t.id = s.tally_id and t.event_id = (select event_id from fixture) and s.player_id in (pg_temp.player(1),pg_temp.player(2));
select is((select count(distinct r.number) from private.orientation_rounds r join private.orientation_round_stats s on s.round_id = r.id
    cross join lateral private.orientation_fact_pool(r.event_id,r.id,s.tally_id,s.right_count) x
    where r.event_id = (select event_id from fixture)),15::bigint,'every question in this room has a candidate fact');
select is((select array_agg(r.number order by r.number) from private.orientation_rounds r
    join private.orientation_round_stats s on s.round_id = r.id where r.event_id = (select event_id from fixture)
      and private.orientation_choose_fact(r.event_id,r.id,s.tally_id,s.right_count) is not null),
  array[1,2,4,5,7,8,10,11,13,14],'a fact is chosen after Stats questions 1, 2, 4, 5, 7, 8, 10, 11, 13 and 14 only');

-- Variety at question 13. Candidates: climber (player 4, 90), perfect (76) and streak (player 3, 57).
create function pg_temp.variety() returns void language plpgsql as $$
begin
  perform pg_temp.setup(13);
  perform pg_temp.standing(1,13,1);
  perform pg_temp.standing(2,11,2);
  perform pg_temp.standing(3,5,3,0,6);
  perform pg_temp.standing(4,5,3,0,1,5);
end $$;
select pg_temp.variety();
select is((select jsonb_agg(x.fact->>'kind' order by x.interest desc) from fixture f join private.orientation_round_stats s on s.round_id = f.round_id
    cross join lateral private.orientation_fact_pool(f.event_id,f.round_id,f.tally_id,s.right_count) x),'["climber","perfect","streak"]'::jsonb,
  'the variety room offers climber, perfect and streak, in that order');
select is(pg_temp.chosen(),jsonb_build_object('kind','climber','playerId',pg_temp.player(4),'name','Player 4 Local','movement',5,'sentence',1),
  'with nothing shown the most interesting fact is chosen with its first sentence');
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'trend_up');
select pg_temp.shown(8,'climber',9);
select is(pg_temp.chosen()->>'kind','perfect','a kind from 3 facts back is not repeated');
select pg_temp.variety();
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'trend_up');
select pg_temp.shown(8,'trend_down');
select pg_temp.shown(7,'climber',9);
select is(pg_temp.chosen()->>'kind','climber','a kind from 4 facts back may return');
select pg_temp.variety();
select pg_temp.shown(11,'only_one',4);
select is(pg_temp.chosen()->>'kind','perfect','the person just named is not named again');
select pg_temp.variety();
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'only_one',4);
select is(pg_temp.chosen()->>'kind','perfect','a person from 2 facts back is not named again');
select pg_temp.variety();
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'trend_up');
select pg_temp.shown(8,'only_one',4);
select is(pg_temp.chosen()->>'kind','climber','a person from 3 facts back may be named again');
select pg_temp.variety();
select pg_temp.shown(11,'perfect');
select pg_temp.shown(10,'climber',3);
select is(pg_temp.chosen(),jsonb_build_object('kind','streak','playerId',pg_temp.player(3),'name','Player 3 Local','streak',6,'sentence',1),
  'when nothing passes, the same person comes back before an older kind');
select pg_temp.variety();
select pg_temp.shown(11,'streak',5);
select pg_temp.shown(10,'perfect');
select pg_temp.shown(8,'climber',4);
select is(pg_temp.chosen(),jsonb_build_object('kind','climber','playerId',pg_temp.player(4),'name','Player 4 Local','movement',5,'sentence',2),
  'then a kind from 2 or 3 facts back comes back, with its next sentence');
select pg_temp.variety();
select pg_temp.standing(1,12,1);
select pg_temp.standing(2,10,2);
select pg_temp.standing(3,5,3);
select pg_temp.shown(11,'climber',9);
select is(pg_temp.chosen(),null::jsonb,'the kind just shown never repeats, even when nothing else applies');
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'climber',9);
select is(pg_temp.chosen()->>'kind','climber','a kind from 2 facts back returns when nothing else applies');
select pg_temp.setup(14);
select pg_temp.standing(4,5,3,0,1,5);
select pg_temp.shown(13,'new_leader',1);
select is(pg_temp.chosen()->>'kind','stakes','stakes may name the leader the previous fact named');
select pg_temp.variety();
select pg_temp.shown(10,'toughest');
select pg_temp.shown(8,'trend_up');
select pg_temp.shown(7,'climber',9);
select is(pg_temp.chosen()->>'kind','perfect','a Stats question without a fact does not count as a fact shown');
select pg_temp.variety();
select pg_temp.shown(12,'climber',9);
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'trend_up');
select pg_temp.shown(8,'trend_down');
select is(pg_temp.chosen()->>'kind','climber','a fact stored after a non-Stats question is ignored');
select pg_temp.variety();
select pg_temp.shown(11,'climber',9);
update private.orientation_rounds set voided = true where event_id = (select event_id from fixture) and number = 11;
select is(pg_temp.chosen()->>'kind','climber','a fact from a skipped question is ignored');
select pg_temp.variety();
select pg_temp.shown(11,'department',null,null);
select is(pg_temp.chosen(),jsonb_build_object('kind','climber','playerId',pg_temp.player(4),'name','Player 4 Local','movement',5,'sentence',1),
  'a department fact shown before this change blocks no kind and no person');

-- Sentences rotate: a returning kind takes the next of its three; the most recent fact of the kind decides.
create temporary table rotation(previous integer,next integer);
do $$ declare k integer; begin
  foreach k in array array[1,2,3] loop
    perform pg_temp.variety();
    perform pg_temp.shown(11,'toughest');
    perform pg_temp.shown(10,'trend_up');
    perform pg_temp.shown(8,'trend_down');
    perform pg_temp.shown(7,'climber',9,k);
    insert into rotation select k,(pg_temp.chosen()->>'sentence')::integer;
  end loop;
end $$;
select is(array_agg(next order by previous),array[2,3,1],'after sentence 1, 2 or 3 a returning kind uses 2, 3 or 1') from rotation;
select pg_temp.variety();
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'trend_up');
select pg_temp.shown(8,'trend_down');
select pg_temp.shown(7,'climber',9,null);
select is(pg_temp.chosen()->>'sentence','2','a fact stored before sentences counts as the first sentence');
select pg_temp.variety();
select pg_temp.shown(11,'toughest');
select pg_temp.shown(10,'trend_up');
select pg_temp.shown(8,'trend_down');
select pg_temp.shown(7,'climber',9,1);
select pg_temp.shown(5,'climber',8,3);
select is(pg_temp.chosen()->>'sentence','2','the most recent fact of the kind decides the next sentence');

-- Hiding a name re-renders the stored sentence with "Name hidden" and leaves every other stat as it was.
create temporary table masking(kind text,sentence integer,expected text,shown_text text,kept boolean);
do $$ declare v_kind text; k integer; context jsonb; before_mask jsonb; after_mask jsonb; begin
  foreach v_kind in array array['climber','fastest','new_leader','only_one','stakes','streak'] loop
    foreach k in array array[1,2,3] loop
      perform pg_temp.setup(4,2);
      context := jsonb_build_object('kind',v_kind,'playerId',pg_temp.player(1),'name','Player 1 Local','movement',7,'streak',6,
        'number',3,'seconds',1.20,'tied',1,'score',13,'sentence',k);
      update private.orientation_round_stats set fact_context = context,
        facts = jsonb_build_array(jsonb_build_object('kind',v_kind,'text',private.orientation_fact_text(context))),
        public_facts = jsonb_build_array(jsonb_build_object('kind',v_kind,'text',private.orientation_fact_text(context)))
        where round_id = (select round_id from fixture);
      select to_jsonb(s)-'facts'-'public_facts'-'fact_context' into before_mask from private.orientation_round_stats s
        where round_id = (select round_id from fixture);
      update private.orientation_players set hidden = true where id = pg_temp.player(1);
      select to_jsonb(s)-'facts'-'public_facts'-'fact_context' into after_mask from private.orientation_round_stats s
        where round_id = (select round_id from fixture);
      insert into masking select v_kind,k,private.orientation_fact_text(jsonb_set(context,'{name}','"Name hidden"')),s.public_facts->0->>'text',
          s.fact_context->>'sentence' = k::text and s.facts = s.public_facts and before_mask = after_mask
            and s.facts::text || s.fact_context::text not like '%Player 1 Local%'
        from private.orientation_round_stats s where s.round_id = (select round_id from fixture);
    end loop;
  end loop;
end $$;
select is(shown_text,expected,kind || ' sentence ' || sentence || ' is shown again with the name hidden') from masking order by kind,sentence;
select ok(kept,kind || ' sentence ' || sentence || ' keeps its pick, drops the name everywhere and leaves every other stat')
  from masking order by kind,sentence;

-- A department fact shown before this change keeps its stored text, also when a name is hidden afterwards.
select pg_temp.setup(4,2);
update private.orientation_round_stats s set fact_context = jsonb_build_object('kind','department',
    'departmentId',(select id from public.departments where key = 'finance'),'department','Finance','percentage',100),
  facts = '[{"kind":"department","text":"Finance students have 100% right so far, the best in the hall."}]',
  public_facts = '[{"kind":"department","text":"Finance students have 100% right so far, the best in the hall."}]'
  from private.orientation_rounds r where r.id = s.round_id and r.event_id = (select event_id from fixture) and r.number = 2;
create temporary table department_shown as select jsonb_build_array(s.facts,s.public_facts,s.fact_context) as stored
  from private.orientation_round_stats s join private.orientation_rounds r on r.id = s.round_id
  where r.event_id = (select event_id from fixture) and r.number = 2;
update private.orientation_players set hidden = true where id = pg_temp.player(1);
select is((select jsonb_build_array(s.facts,s.public_facts,s.fact_context) from private.orientation_round_stats s
    join private.orientation_rounds r on r.id = s.round_id where r.event_id = (select event_id from fixture) and r.number = 2),
  (select stored from department_shown),'a department fact shown before this change is kept when a name is hidden');

-- Finale: real answers through the unchanged tally, then the real finale.
create temporary table game(event_id uuid);
create temporary table seen(event_id uuid,fact jsonb);
create function pg_temp.game(p_rounds integer,p_players integer) returns void language plpgsql as $$
declare e uuid := gen_random_uuid(); q uuid; r uuid; v_number integer; opening timestamptz;
begin
  delete from game;
  insert into game values(e);
  insert into private.orientation_events(id,title,kind,phase,import_hash,starts_at)
    values(e,'Local varied finale check','practice','live','local-varied-finale',clock_timestamp()-interval '1 hour');
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select e,w.user_id,'Player ' || w.n,'Local' from people w where w.n <= p_players;
  for v_number in 1..p_rounds loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(e,v_number,'orientation',false,'Local finale question ' || v_number,'["First","Second","Third","Fourth"]',0) returning id into q;
    opening := clock_timestamp()-make_interval(secs=>(16-v_number)*60);
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at)
      values(e,q,v_number,opening,opening+interval '15 seconds') returning id into r;
  end loop;
  update private.orientation_events set current_round = r where id = e;
end $$;
create function pg_temp.gplayer(p_n integer) returns uuid language sql as $$
  select p.id from private.orientation_players p join people w on w.user_id = p.user_id
    where p.event_id = (select event_id from game) and w.n = p_n;
$$;
create function pg_temp.play(p_n integer,p_number integer,p_option integer default 0,p_us bigint default 2000000) returns void language sql as $$
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    select r.event_id,r.id,pg_temp.gplayer(p_n),p_option,r.opens_at+make_interval(secs=>p_us/1000000.0),p_us
      from private.orientation_rounds r where r.event_id = (select event_id from game) and r.number = p_number and not r.voided;
$$;
create function pg_temp.close_all() returns void language plpgsql as $$
declare rd record;
begin
  for rd in select r.id,r.event_id from private.orientation_rounds r where r.event_id = (select event_id from game)
    and not r.voided order by r.number loop
    perform private.orientation_tally(rd.event_id,rd.id);
  end loop;
end $$;
create function pg_temp.end_game() returns void language plpgsql as $$
declare ev uuid := (select event_id from game);
begin
  perform pg_temp.close_all();
  insert into private.orientation_final_scores(event_id,player_id,score,time_us,position)
    select ev,s.* from private.orientation_standings(ev) s;
  update private.orientation_events set phase = 'ended',ended_at = clock_timestamp(),frozen_prizes = prizes,winners_finalized = true where id = ev;
  perform private.orientation_finalize(ev);
  insert into seen select ev,c.fact from private.orientation_game_stat_candidates(ev) c;
end $$;
create function pg_temp.candidates() returns jsonb language sql as $$
  select coalesce(jsonb_agg(c.fact order by c.n),'[]'::jsonb) from private.orientation_game_stat_candidates((select event_id from game)) c;
$$;
create function pg_temp.candidate(p_kind text) returns jsonb language sql as $$
  select c.fact from private.orientation_game_stat_candidates((select event_id from game)) c where c.fact->>'kind' = p_kind;
$$;
create function pg_temp.stats() returns jsonb language sql as $$
  select game_stats from private.orientation_events where id = (select event_id from game);
$$;
create function pg_temp.public_stats() returns jsonb language sql as $$
  select public_game_stats from private.orientation_events where id = (select event_id from game);
$$;
create function pg_temp.without_ids(p_rows jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(x.value - 'playerId' order by x.ordinality),'[]'::jsonb) from jsonb_array_elements(p_rows) with ordinality x(value,ordinality);
$$;
-- Podium, final top and winners as stored, without player ids, to compare finales of identical games.
create function pg_temp.results() returns jsonb language sql as $$
  select jsonb_build_array(pg_temp.without_ids(e.podium),pg_temp.without_ids(e.final_top),pg_temp.without_ids(e.public_winners))
    from private.orientation_events e where e.id = (select event_id from game);
$$;
-- Player 4 leads after question 1, falls to last after question 2 and wins with question 3. A skipped question's
-- 1 ms answer counts for nothing.
create function pg_temp.climb_game() returns void language plpgsql as $$
declare ev uuid; qu uuid; rd uuid; opening timestamptz := clock_timestamp()-interval '2 hours';
begin
  perform pg_temp.game(3,4);
  ev := (select event_id from game);
  perform pg_temp.play(4,1,0,5000000);
  perform pg_temp.play(n,1,1) from generate_series(1,3) n;
  perform pg_temp.play(1,2,0,2000000);
  perform pg_temp.play(2,2,0,2500000);
  perform pg_temp.play(3,2,0,3000000);
  perform pg_temp.play(4,2,1);
  perform pg_temp.play(4,3,0,1000000);
  perform pg_temp.play(n,3,1) from generate_series(1,3) n;
  insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
    values(ev,16,'general',true,'Skipped local question','["First","Second"]',0) returning id into qu;
  insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at,voided)
    values(ev,qu,2,opening,opening+interval '15 seconds',true) returning id into rd;
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    values(ev,rd,pg_temp.gplayer(1),0,opening+interval '0.001 seconds',1000);
end $$;

-- Three players, four questions: players 1 and 2 are perfect and level; player 1 has the fastest answer.
select pg_temp.game(4,3);
select pg_temp.play(w.n,q.n,case when w.n = 3 and q.n > 2 then 1 else 0 end,case when w.n = 1 and q.n = 1 then 1240000 else 2000000 end)
  from generate_series(1,4) q(n) cross join generate_series(1,3) w(n);
select pg_temp.end_game();
select is(pg_temp.candidates(),jsonb_build_array(
    jsonb_build_object('kind','perfect','count',2),
    jsonb_build_object('kind','close_finish','gap',0),
    jsonb_build_object('kind','toughest','number',3,'percentage',66),
    jsonb_build_object('kind','fastest','playerId',pg_temp.gplayer(1),'name','Player 1 Local','number',1,'seconds',1.2),
    jsonb_build_object('kind','quickest','playerId',pg_temp.gplayer(1),'name','Player 1 Local','seconds',1.8),
    jsonb_build_object('kind','easiest','number',1,'percentage',100),
    jsonb_build_object('kind','answers','count',12)),
  'every result that applies, once each: equal toughest questions keep the earlier one and percentages round down');
select is(pg_temp.stats(),jsonb_build_array(
    jsonb_build_object('kind','perfect','count',2),
    jsonb_build_object('kind','close_finish','gap',0),
    jsonb_build_object('kind','fastest','playerId',pg_temp.gplayer(1),'name','Player 1 Local','number',1,'seconds',1.2)),
  'the finale stores the three most interesting results, most interesting first');
select is(pg_temp.public_stats(),pg_temp.without_ids(pg_temp.stats()),'the public copy drops only playerId and keeps the order');
select is(private.orientation_game_stats((select event_id from game)),pg_temp.stats(),'the pick is the same when worked out again');
select is(private.orientation_game_stats((select event_id from game)),private.orientation_game_stats((select event_id from game)),
  'the pick is the same every time');

-- The climb is measured from each player's lowest standing; a skipped question is never counted.
select pg_temp.climb_game();
select pg_temp.end_game();
select is(pg_temp.candidates(),jsonb_build_array(
    jsonb_build_object('kind','close_finish','gap',1),
    jsonb_build_object('kind','climb','playerId',pg_temp.gplayer(4),'name','Player 4 Local','places',3),
    jsonb_build_object('kind','toughest','number',1,'percentage',25),
    jsonb_build_object('kind','fastest','playerId',pg_temp.gplayer(4),'name','Player 4 Local','number',3,'seconds',1.0),
    jsonb_build_object('kind','quickest','playerId',pg_temp.gplayer(4),'name','Player 4 Local','seconds',3.0),
    jsonb_build_object('kind','easiest','number',2,'percentage',75),
    jsonb_build_object('kind','answers','count',12)),
  'climb counts from the lowest standing, quickest needs half right, and skipped answers count for nothing');
select is(pg_temp.stats(),jsonb_build_array(
    jsonb_build_object('kind','climb','playerId',pg_temp.gplayer(4),'name','Player 4 Local','places',3),
    jsonb_build_object('kind','close_finish','gap',1),
    jsonb_build_object('kind','fastest','playerId',pg_temp.gplayer(4),'name','Player 4 Local','number',3,'seconds',1.0)),
  'a big climb leads the finale');
create temporary table normal_finale as select pg_temp.results() as results;
update private.orientation_players set hidden = true where id = pg_temp.gplayer(4);
select is((select jsonb_agg(x->>'name') from jsonb_array_elements(pg_temp.stats()) x where x ? 'playerId'),'["Name hidden","Name hidden"]'::jsonb,
  'hiding a player masks both of their finale results');
select is(pg_temp.public_stats(),pg_temp.without_ids(pg_temp.stats()),'hiding refreshes the public copy in order');

-- Thresholds and ties for each result.
select pg_temp.game(2,4);
select pg_temp.play(1,1,0,1000000);
select pg_temp.play(2,1,0,2000000);
select pg_temp.play(3,1,0,3000000);
select pg_temp.play(4,1,1);
select pg_temp.play(4,2,0,1500000);
select pg_temp.play(n,2,1) from generate_series(1,3) n;
select pg_temp.end_game();
select is(pg_temp.candidate('climb'),jsonb_build_object('kind','climb','playerId',pg_temp.gplayer(4),'name','Player 4 Local','places',2),
  'a climb of 2 places counts');
select pg_temp.game(2,4);
select pg_temp.play(1,1,0,1000000);
select pg_temp.play(2,1,0,2000000);
select pg_temp.play(3,1,0,3000000);
select pg_temp.play(4,1,1);
select pg_temp.play(4,2,0,2500000);
select pg_temp.play(n,2,1) from generate_series(1,3) n;
select pg_temp.end_game();
select is(pg_temp.candidate('climb'),null::jsonb,'a climb of 1 place does not count');

select pg_temp.game(5,2);
select pg_temp.play(1,n,case when n = 5 then 1 else 0 end) from generate_series(1,5) n;
select pg_temp.play(2,n,case when n = 4 then 1 else 0 end) from generate_series(1,5) n;
select pg_temp.end_game();
select is(pg_temp.candidate('streak'),jsonb_build_object('kind','streak','playerId',pg_temp.gplayer(1),'name','Player 1 Local','streak',4),
  'the longest run counts when nobody is perfect');
select is(pg_temp.candidate('perfect'),null::jsonb,'nobody perfect gives no perfect result');

select pg_temp.game(3,2);
select pg_temp.play(1,n) from generate_series(1,3) n;
select pg_temp.play(2,1);
select pg_temp.play(2,n,1) from generate_series(2,3) n;
select pg_temp.end_game();
select is(pg_temp.candidate('close_finish'),null::jsonb,'2 correct answers apart is not a close finish');

select pg_temp.game(2,2);
select pg_temp.play(n,q) from generate_series(1,2) n cross join generate_series(1,2) q;
select pg_temp.end_game();
select is(pg_temp.candidate('easiest'),null::jsonb,'with every question equally easy there is no easiest');
select is(pg_temp.candidate('perfect'),jsonb_build_object('kind','perfect','count',2),'two perfect players are counted');

select pg_temp.game(2,2);
select pg_temp.play(n,q,1) from generate_series(1,2) n cross join generate_series(1,2) q;
select pg_temp.end_game();
select is(pg_temp.stats(),jsonb_build_array(jsonb_build_object('kind','toughest','number',1,'percentage',0),
    jsonb_build_object('kind','answers','count',4)),
  'with no right answers only the toughest question and the answer count apply, so the finale shows two');

-- A full quiz with real answers: 20 players, 15 questions, answers from a fixed hash.
create function pg_temp.h(i integer,n integer,tag text) returns float8 language sql immutable as $$
  select ('x' || substr(md5(i || ':' || n || ':' || tag),1,8))::bit(32)::bigint / 4294967296.0;
$$;
select pg_temp.game(15,20);
update private.orientation_questions set correct = ordinal % 4 where event_id = (select event_id from game);
insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
  select r.event_id,r.id,p.id,
    case when pg_temp.h(w.n,r.number,'r') < (array[0.85,0.6,0.45,0.7,0.3,0.8,0.55,0.65,0.4,0.75,0.5,0.6,0.35,0.7,0.55])[r.number]
        + (pg_temp.h(w.n,0,'s') - 0.5) * 0.4 then q.correct
      else (q.correct + case when pg_temp.h(w.n,r.number,'w') < 0.6 then 1 when pg_temp.h(w.n,r.number,'w') < 0.8 then 2 else 3 end) % 4 end,
    r.opens_at + make_interval(secs => (800000 + floor(pg_temp.h(w.n,r.number,'t') * 12000000)) / 1000000.0),
    (800000 + floor(pg_temp.h(w.n,r.number,'t') * 12000000))::bigint
  from private.orientation_rounds r join private.orientation_questions q on q.id = r.question_id
  join private.orientation_players p on p.event_id = r.event_id join people w on w.user_id = p.user_id
  where r.event_id = (select event_id from game) and pg_temp.h(w.n,r.number,'a') >= 0.05;
select pg_temp.close_all();
create temporary table quiz_facts as
  select r.number,s.facts,s.public_facts,s.fact_context,row_number() over(order by r.number) as ordinal
  from private.orientation_round_stats s join private.orientation_rounds r on r.id = s.round_id
  where r.event_id = (select event_id from game) and s.facts <> '[]'::jsonb;
select is((select array_agg(number order by number) from quiz_facts),array[1,2,4,5,7,8,10,11,13,14],
  'real answers give a fact after every Stats question and none after 3, 6, 9, 12 or 15');
select ok(bool_and(facts = public_facts and facts = jsonb_build_array(jsonb_build_object('kind',fact_context->>'kind',
    'text',private.orientation_fact_text(fact_context))) and facts->0->>'text' <> ''),
  'each stored sentence is its stored pick rendered, and the public copy matches') from quiz_facts;
select ok(bool_and(fact_context->>'sentence' in ('1','2','3')),'each fact stores its sentence') from quiz_facts;
select ok(bool_and(not exists(select 1 from quiz_facts o where o.ordinal between n.ordinal - 3 and n.ordinal - 1
    and o.fact_context->>'kind' = n.fact_context->>'kind')),'no kind repeats within 3 facts') from quiz_facts n;
select ok(bool_and(n.fact_context->>'kind' = 'stakes' or not exists(select 1 from quiz_facts o where o.ordinal between n.ordinal - 2 and n.ordinal - 1
    and o.fact_context->>'playerId' = n.fact_context->>'playerId')),'no person is named twice within 2 facts') from quiz_facts n;
select ok(bool_and(n.fact_context->>'sentence' = case (select o.fact_context->>'sentence' from quiz_facts o where o.ordinal < n.ordinal
    and o.fact_context->>'kind' = n.fact_context->>'kind' order by o.ordinal desc limit 1) when '1' then '2' when '2' then '3' when '3' then '1' else '1' end),
  'a returning kind takes its next sentence') from quiz_facts n;
select is((select fact_context->>'kind' from quiz_facts where number = 14),'stakes','the last Stats question shows the stakes');
select ok((select count(distinct fact_context->>'kind') >= 6 from quiz_facts),'a full quiz shows at least six kinds of fact');
select pg_temp.end_game();
select is(jsonb_array_length(pg_temp.stats()),3,'a full quiz finale shows three results');
select is(pg_temp.public_stats(),pg_temp.without_ids(pg_temp.stats()),'the full quiz public copy drops only playerId');

-- Every finale in this file: at most one of each kind, three or fewer, the most interesting first, agreed fields only.
select ok(bool_and(jsonb_array_length(e.game_stats) = least(3,(select count(*) from seen s where s.event_id = e.id))
    and (select count(distinct x->>'kind') from jsonb_array_elements(e.game_stats) x) = jsonb_array_length(e.game_stats)),
  'each finale shows three results, or every result when fewer apply, never two of a kind')
  from private.orientation_events e where e.id in (select event_id from seen);
select ok(bool_and((select count(*) from seen s where s.event_id = e.id) = (select count(distinct s.fact->>'kind') from seen s where s.event_id = e.id)),
  'each kind has at most one candidate') from private.orientation_events e where e.id in (select event_id from seen);
select is((select array_agg(distinct fact->>'kind' order by fact->>'kind') from seen),
  array['answers','climb','close_finish','easiest','fastest','perfect','quickest','streak','toughest'],'the fixtures cover all nine finale results');
select is(keys,case kind when 'toughest' then array['kind','number','percentage'] when 'easiest' then array['kind','number','percentage']
    when 'fastest' then array['kind','name','number','playerId','seconds'] when 'streak' then array['kind','name','playerId','streak']
    when 'perfect' then array['count','kind'] when 'climb' then array['kind','name','places','playerId']
    when 'close_finish' then array['gap','kind'] when 'quickest' then array['kind','name','playerId','seconds']
    when 'answers' then array['count','kind'] end,kind || ' has exactly its agreed fields (playerId stays private)')
  from (select distinct s.fact->>'kind' as kind,(select array_agg(k order by k) from jsonb_object_keys(s.fact) k) as keys from seen s) x
  order by kind;
select ok(bool_and((not fact ? 'number' or fact->>'number' ~ '^([1-9]|1[0-5])$')
    and (not fact ? 'percentage' or (fact->>'percentage' ~ '^\d+$' and (fact->>'percentage')::integer between 0 and 100))
    and (not fact ? 'seconds' or fact->>'seconds' ~ '^\d+\.\d$')
    and (not fact ? 'places' or fact->>'places' ~ '^[1-9]\d*$') and (not fact ? 'streak' or fact->>'streak' ~ '^[1-9]\d*$')
    and (not fact ? 'count' or fact->>'count' ~ '^[1-9]\d*$') and (not fact ? 'gap' or fact->>'gap' ~ '^\d+$')),
  'numbers are 1-15, percentages whole 0-100, seconds to one decimal, places, streaks and counts whole and above 0, gaps 0 or more')
  from seen;

-- Safety, last: overrides live only in this transaction. A failed fact or statistic is left out; nothing else changes.
create temporary table reclosed(label text,number integer,stats_before jsonb,scores_before jsonb,facts_before jsonb,
  stats_after jsonb,scores_after jsonb,facts jsonb,public_facts jsonb,fact_context jsonb,ready boolean);
create function pg_temp.reclose(p_label text,p_number integer) returns void language plpgsql as $$
declare e uuid := (select event_id from game); rid uuid; tid bigint; v_stats jsonb; v_scores jsonb; v_facts jsonb;
begin
  select s.round_id,s.tally_id,to_jsonb(s)-'facts'-'public_facts'-'fact_context'-'computed_at',s.facts into rid,tid,v_stats,v_facts
    from private.orientation_round_stats s join private.orientation_rounds r on r.id = s.round_id where r.event_id = e and r.number = p_number;
  select jsonb_agg(to_jsonb(t) order by t.player_id) into v_scores from private.orientation_tally_scores t where t.tally_id = tid;
  delete from private.orientation_round_stats where round_id = rid;
  update private.orientation_tallies set event_stats_ready = false where id = tid;
  perform private.orientation_store_event_stats(e,rid,tid);
  insert into reclosed select p_label,p_number,v_stats,v_scores,v_facts,to_jsonb(s)-'facts'-'public_facts'-'fact_context'-'computed_at',
      (select jsonb_agg(to_jsonb(t) order by t.player_id) from private.orientation_tally_scores t where t.tally_id = tid),
      s.facts,s.public_facts,s.fact_context,(select event_stats_ready from private.orientation_tallies where id = tid)
    from private.orientation_round_stats s where s.round_id = rid;
end $$;
select lives_ok($$select pg_temp.reclose('normal',13)$$,'question 13 closes again');
select ok(facts = facts_before and jsonb_array_length(facts) = 1 and stats_after = stats_before and scores_after = scores_before,
  'closing question 13 again stores the same fact and results') from reclosed where label = 'normal';
create or replace function private.orientation_fact_text(p_fact jsonb) returns text
language plpgsql immutable security definer set search_path = '' as $$ begin return ''; end $$;
select lives_ok($$select pg_temp.reclose('no sentence',13)$$,'question 13 still closes when its sentence is missing');
select is(jsonb_build_array(facts,public_facts,fact_context),'[[],[],{}]'::jsonb,'without a sentence question 13 closes with no fact')
  from reclosed where label = 'no sentence';
select ok(stats_after = stats_before and scores_after = scores_before and ready,
  'without a sentence every other result, the standings, streaks and movement are stored as before') from reclosed where label = 'no sentence';
create or replace function private.orientation_choose_fact(p_event uuid,p_round uuid,p_tally bigint,p_right integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$ begin raise exception 'Local fact failure'; end $$;
select lives_ok($$select pg_temp.reclose('failed fact',14)$$,'question 14 still closes when its fact fails');
select is(jsonb_build_array(facts,public_facts,fact_context),'[[],[],{}]'::jsonb,'a failed fact leaves question 14 without one')
  from reclosed where label = 'failed fact';
select ok(jsonb_array_length(facts_before) = 1 and stats_after = stats_before and scores_after = scores_before and ready,
  'a failed fact leaves every other result, the standings, streaks and movement as before') from reclosed where label = 'failed fact';
create or replace function private.orientation_game_stats(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$ begin raise exception 'Local game statistics failure'; end $$;
select pg_temp.climb_game();
select lives_ok('select pg_temp.end_game()','the quiz still ends when its game statistics fail');
select is(jsonb_build_array(pg_temp.stats(),pg_temp.public_stats()),'[[],[]]'::jsonb,'the finale is stored without game statistics');
select is(pg_temp.results(),(select results from normal_finale),'podium, final top and winners match the same game without the failure');
select ok((select finalized_at is not null from private.orientation_events where id = (select event_id from game)),'the finale is marked done');

select * from finish();
rollback;
