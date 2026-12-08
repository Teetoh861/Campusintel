begin;
select no_plan();

-- The override is visible only in this transaction and rolls back with the fixture.
-- It records every round that attempts selection, rather than only checking its output. (A failed selection is
-- now caught by the close, so raising here would no longer fail the test.)
create temporary table fact_calls(number integer);
create or replace function private.orientation_choose_fact(p_event uuid,p_round uuid,p_tally bigint,p_right integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into pg_temp.fact_calls select number from private.orientation_rounds where id = p_round;
  return jsonb_build_object('kind','close','score',1,'gap',0);
end $$;

create temporary table people as select n,gen_random_uuid() as user_id from generate_series(1,3) n;
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'stats-nowait-' || user_id || '@example.test',clock_timestamp() from people;
create temporary table fixture(event_id uuid,round_id uuid,tally_id bigint,number integer);
create function pg_temp.play() returns void language plpgsql as $$
declare e uuid := gen_random_uuid(); q uuid; r uuid; t bigint; n integer; opening timestamptz;
begin
  insert into private.orientation_events(id,title,kind,phase,import_hash,starts_at)
    values(e,'Local stats check','practice','live','local-stats-check',clock_timestamp()-interval '1 hour');
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select e,w.user_id,'Player ' || w.n,'Local' from people w;
  for n in 1..15 loop
    insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
      values(e,n,'orientation',false,'Local stats question ' || n,'["First","Second"]',0) returning id into q;
    opening := clock_timestamp()-make_interval(secs=>(16-n)*60);
    insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at,participant_count,answer_count)
      values(e,q,n,opening,opening+interval '15 seconds',3,0) returning id into r;
    insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
      select e,r,p.id,w.n-1,opening+interval '1 second',1000000
        from private.orientation_players p join people w on w.user_id=p.user_id where p.event_id=e and w.n<=2;
    t := private.orientation_tally(e,r);
    insert into fixture values(e,r,t,n);
  end loop;
end $$;
select pg_temp.play();

select is((select count(*) from fixture),15::bigint,'all fifteen rounds store standings and stats');
select is(jsonb_array_length(s.facts),case when f.number in (1,2,4,5,7,8,10,11,13,14) then 1 else 0 end,
    'question ' || f.number || ': fact selection only on a facts screen')
  from fixture f join private.orientation_round_stats s on s.round_id=f.round_id order by f.number;
select is((select array_agg(number order by number) from fact_calls),array[1,2,4,5,7,8,10,11,13,14],
  'only facts screens attempt fact selection, once each');
select is(s.public_facts,s.facts,'question ' || f.number || ': cached public facts match')
  from fixture f join private.orientation_round_stats s on s.round_id=f.round_id order by f.number;
select is(jsonb_build_array(s.answered,s.right_count,s.counts,s.players),
    '[2,1,[1,1],3]'::jsonb,'question ' || f.number || ': answer counts and participant snapshot unchanged')
  from fixture f join private.orientation_round_stats s on s.round_id=f.round_id order by f.number;
select is(s.moments,'["Tough one! Only 33% got it"]'::jsonb,'question ' || f.number || ': moments unchanged')
  from fixture f join private.orientation_round_stats s on s.round_id=f.round_id order by f.number;
select is(jsonb_array_length(s.top),3,'question ' || f.number || ': leaders still stored')
  from fixture f join private.orientation_round_stats s on s.round_id=f.round_id order by f.number;
select ok(t.event_stats_ready,'question ' || f.number || ': computation marked ready')
  from fixture f join private.orientation_tallies t on t.id=f.tally_id order by f.number;
select is(s.streak,f.number,'question ' || f.number || ': streak includes every correct counted answer')
  from fixture f join private.orientation_tally_scores s on s.tally_id=f.tally_id
  join private.orientation_players p on p.id=s.player_id join people w on w.user_id=p.user_id and w.n=1 order by f.number;
select results_eq(
  $$select s.player_id,s.score,s.time_us,s.position from fixture f
      join private.orientation_tally_scores s on s.tally_id=f.tally_id where f.number=15 order by s.player_id$$,
  $$select s.* from fixture f cross join lateral private.orientation_standings(f.event_id,15) s
      where f.number=15 order by s.player_id$$,
  'stored scoring, correct-answer timing and rank equal the unchanged reference computation');
select ok(not has_function_privilege('authenticated','private.orientation_stored_tally(uuid,uuid)','execute'),
  'the fallback helper stays private');

select * from finish();
rollback;
