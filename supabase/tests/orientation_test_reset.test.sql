-- A database-owner setting permits repeatable test-site runs of either quiz kind, and defaults to no reset.
begin;
select no_plan();

select has_table('private','orientation_settings','reset configuration stays private');
select is((select count(*) from private.orientation_settings),1::bigint,'there is exactly one settings row');
select is((select reset_allowed from private.orientation_settings where id),false,'reset defaults to disabled');
select ok((select relrowsecurity from pg_class where oid = 'private.orientation_settings'::regclass),'settings retain RLS');
select ok(not exists(select 1 from pg_class c, lateral aclexplode(c.relacl) a
  where c.oid = 'private.orientation_settings'::regclass and a.grantee = 0),'PUBLIC has no settings privileges');
select ok(not has_table_privilege(role,'private.orientation_settings','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  role || ' cannot read or change the setting') from unnest(array['anon','authenticated','service_role']) role;
select throws_ok($$insert into private.orientation_settings(id) values(false)$$,'23514',null,'the settings key can only be true');
select throws_ok($$insert into private.orientation_settings default values$$,'23505',null,'a second settings row is impossible');
select throws_ok($$update private.orientation_settings set reset_allowed = null$$,'23502',null,'reset permission cannot be null');

-- Exact source-body fingerprints from 20261204100300_orientation_event_projection.sql. Undo only the
-- authorized start/opening/reset-cache changes, reset guard (with its 20261209150000 reset-after-end and
-- 20261211200000 no-reset-after-off forms), resetAllowed (with the same two forms) and ten-question pacing
-- (20261209090000: Next and End gates, last question, answer time); every other byte must still match.
select is(md5(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace((select prosrc from pg_proc where oid =
  'public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure),
  $no_off$    if e.phase = 'off' or (not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase <> 'ended') then return jsonb_build_object('status','reset-off'); end if;$no_off$,
  $after_end$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$after_end$),
  $after_end$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$after_end$,
  $new_guard$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) then return jsonb_build_object('status','reset-off'); end if;$new_guard$),
  $new_gate$      if p_action = 'next' and clock_timestamp() < r.closes_at + interval '4 seconds' then$new_gate$,
  $old_gate$      if p_action = 'next' and clock_timestamp() < r.closes_at + interval '6 seconds' then$old_gate$),
  $new_finish$      if next_number > 10 then return jsonb_build_object('status','finish'); end if;$new_finish$,
  $old_finish$      if next_number > 15 then return jsonb_build_object('status','finish'); end if;$old_finish$),
  $new_window$opening + interval '12 seconds') returning id into next_round;$new_window$,
  $old_window$opening + interval '15 seconds') returning id into next_round;$old_window$),
  $new_end$    if e.phase <> 'live' or r.number <> 10 or r.voided or clock_timestamp() < r.closes_at + interval '4 seconds' then$new_end$,
  $old_end$    if e.phase <> 'live' or r.number <> 15 or r.voided or clock_timestamp() < r.closes_at + interval '6 seconds' then$old_end$),
  $new_start$      e.starts_at := at_time + interval '5 seconds';$new_start$,
  $old_start$      e.starts_at := at_time + interval '10 seconds';$old_start$),
  $new_opening$    opening := case when p_action = 'start' then e.starts_at else greatest(at_time + interval '3 seconds', e.starts_at) end;$new_opening$,
  $old_opening$    opening := greatest(at_time,e.starts_at) + interval '4 seconds';$old_opening$),
  $new_cleanup$      big_screen = false,sound = true,finalized_at = null,department_board = null,
      podium = null,final_top = null,public_winners = null,ratings_summary = null,
      game_stats = null,public_game_stats = null where id = e.id;$new_cleanup$,
  $old_cleanup$      big_screen = false,sound = true,finalized_at = null,department_board = null where id = e.id;$old_cleanup$),
  $new_guard$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) then return jsonb_build_object('status','reset-off'); end if;$new_guard$,
  $old_guard$    if e.kind <> 'practice' then return jsonb_build_object('status','official'); end if;$old_guard$)),
  '031c586fb9ef1d6fe3b59a520317d42a','host command differs only in the reset guard, authorized start and opening offsets, reset caches and ten-question pacing');
select is(md5(replace(replace(replace((select prosrc from pg_proc where oid = 'public.orientation_host_state(uuid)'::regprocedure),
  $no_off$  state := state || jsonb_build_object('resetAllowed',state->>'phase' is distinct from 'off' and (coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' = 'ended',false)));$no_off$,
  $after_end$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' in ('ended','off'),false));$after_end$),
  $after_end$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' in ('ended','off'),false));$after_end$,
  $setting$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false));$setting$),
  $reset_line$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false));
$reset_line$,'')), '2c560d4c4d1e330c78d9cdbfb96dfb91','host state differs only by resetAllowed');

create temporary table who(tag text primary key, user_id uuid not null, session_id uuid not null, first_name text not null);
insert into who values
  ('host','e6100000-0000-4000-8000-000000000001','e6110000-0000-4000-8000-000000000001','Host'),
  ('A','e6100000-0000-4000-8000-000000000002','e6110000-0000-4000-8000-000000000002','Amara'),
  ('B','e6100000-0000-4000-8000-000000000003','e6110000-0000-4000-8000-000000000003','Tobi'),
  ('staff','e6100000-0000-4000-8000-000000000004','e6110000-0000-4000-8000-000000000004','Staff');
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'orientation-test-reset-' || lower(tag) || '@example.test',now() from who;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from who;
update public.profiles p set first_name = w.first_name,department_id = '10000000-0000-4000-8000-000000000002',
  academic_level_id = '20000000-0000-4000-8000-000000000001',academic_period_id = '30000000-0000-4000-8000-000000000001'
  from who w where p.id = w.user_id;
update public.profiles set role = 'operator' where id = (select user_id from who where tag = 'host');
create function pg_temp.act(p_tag text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',(select json_build_object('sub',user_id,'role','authenticated',
    'session_id',session_id)::text from who where tag = p_tag),true);
end $$;

-- Build a completed run with every record reset already clears, without modifying any student-path function.
create function pg_temp.make_run(p_kind text,p_phase text,p_pin text) returns uuid language plpgsql as $$
declare ev uuid := gen_random_uuid(); qu uuid; rd uuid; tally bigint; a uuid; b uuid; host uuid;
  opened timestamptz := clock_timestamp() - interval '2 minutes';
begin
  select user_id into host from who where tag = 'host';
  insert into private.orientation_events(id,title,kind,import_hash,prizes)
    values(ev,'Monday quiz rehearsal',p_kind,'test-reset-' || ev,'["Book voucher"]');
  insert into private.orientation_questions(event_id,ordinal,category,spare,prompt,options,correct)
    select ev,n,(array['orientation','general','campusintell'])[least(3,(n - 1) / 5 + 1)],n > 15,
      'Question ' || n || ': choose the first option.','["First option","Second option"]',0 from generate_series(1,18) n;
  select id into qu from private.orientation_questions where event_id = ev and ordinal = 1;
  insert into private.orientation_players(event_id,user_id,first_name,surname)
    select ev,user_id,first_name,'Okafor' from who where tag in ('A','B');
  select id into a from private.orientation_players where event_id = ev and first_name = 'Amara';
  select id into b from private.orientation_players where event_id = ev and first_name = 'Tobi';
  insert into private.orientation_rounds(event_id,question_id,number,opens_at,closes_at,participant_count,answer_count)
    values(ev,qu,1,opened,opened + interval '15 seconds',2,2) returning id into rd;
  insert into private.orientation_answers(event_id,round_id,player_id,option,accepted_at,elapsed_us)
    values(ev,rd,a,0,opened + interval '1 second',1000000),(ev,rd,b,0,opened + interval '1 second',1000000);
  insert into private.orientation_final_scores(event_id,player_id,score,time_us,position)
    values(ev,a,1,1000000,1),(ev,b,1,1000000,2);
  insert into private.orientation_winners(event_id,player_id,prize,prize_name) values(ev,a,1,'Book voucher');
  insert into private.orientation_draws(event_id,started_by,groups)
    values(ev,host,jsonb_build_array(jsonb_build_object('position',1,'candidates',jsonb_build_array(a,b),
      'places',1,'prizes',jsonb_build_array('Book voucher',null),'order',jsonb_build_array(a,b))));
  insert into private.orientation_staff(event_id,user_id,added_by) select ev,user_id,host from who where tag = 'staff';
  insert into private.orientation_tallies(event_id,round_id,players,leaders,event_stats_ready)
    values(ev,rd,2,2,true) returning id into tally;
  insert into private.orientation_tally_scores(tally_id,player_id,score,time_us,position)
    values(tally,a,1,1000000,1),(tally,b,1,1000000,1);
  insert into private.orientation_round_stats(round_id,event_id,tally_id,players,answered,right_count,counts,closed_early,moments,facts,public_facts,top)
    values(rd,ev,tally,2,2,2,'[2,0]',false,'[]','[]','[]','[]');
  insert into private.orientation_ratings(event_id,player_id,rating) values(ev,a,'loved');
  update private.orientation_events set phase = p_phase,pin = p_pin,started_at = opened - interval '10 seconds',
    starts_at = opened,current_round = rd,ended_at = opened + interval '15 seconds',frozen_prizes = prizes,
    winners_finalized = true,big_screen = true,sound = false,finalized_at = opened + interval '15 seconds',
    department_board = '[]',podium = '[]',final_top = '[]',public_winners = '[]',ratings_summary = '[]' where id = ev;
  return ev;
end $$;

-- Compare all persistent quiz rows, including caches, rather than only counts or the phase.
create function pg_temp.snapshot(p_event uuid) returns jsonb language plpgsql as $$
declare result jsonb; rows jsonb; tab text;
begin
  select jsonb_build_object('event',to_jsonb(e)) into result from private.orientation_events e where id = p_event;
  foreach tab in array array['orientation_questions','orientation_players','orientation_rounds','orientation_answers',
    'orientation_final_scores','orientation_winners','orientation_draws','orientation_staff','orientation_tallies',
    'orientation_round_stats','orientation_ratings'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),''[]''::jsonb) from private.%I x where event_id = $1',tab)
      into rows using p_event;
    result := result || jsonb_build_object(tab,rows);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.player_id),'[]'::jsonb) into rows
    from private.orientation_tally_scores s join private.orientation_tallies t on t.id = s.tally_id where t.event_id = p_event;
  return result || jsonb_build_object('orientation_tally_scores',rows);
end $$;

create temporary table runs as select kind,phase,pg_temp.make_run(kind,phase,(991000 + n)::text) as event_id
  from (select kind,phase,row_number() over(order by kind,phase) as n
    from unnest(array['official','practice']) kind cross join unnest(array['ended','off']) phase) x;
create temporary table before_reset as select event_id,pg_temp.snapshot(event_id) as state from runs;
select is(array[
    jsonb_array_length(state->'orientation_players'),jsonb_array_length(state->'orientation_answers'),
    jsonb_array_length(state->'orientation_winners'),jsonb_array_length(state->'orientation_rounds'),
    jsonb_array_length(state->'orientation_tallies'),jsonb_array_length(state->'orientation_tally_scores'),
    jsonb_array_length(state->'orientation_draws'),jsonb_array_length(state->'orientation_final_scores'),
    jsonb_array_length(state->'orientation_round_stats'),jsonb_array_length(state->'orientation_ratings')],
  array[2,2,1,1,1,2,1,2,1,1],kind || ' ' || phase || ' has a complete run to clear') from runs join before_reset using(event_id);

select pg_temp.act('host');
select is(public.orientation_host_state('e6190000-0000-4000-8000-000000000000')->'resetAllowed','false'::jsonb,
  'an empty host state also reports reset disabled');
-- Since 20261209150000 a quiz that has ended can be reset with the setting off too, and every earlier phase is still
-- refused: orientation_reset_after_end.test.sql covers that rule. Since 20261211200000 a switched-off quiz is never
-- reset, whatever the setting: orientation_no_reset_after_off.test.sql covers that rule. These runs stay intact here.
select is(public.orientation_host_state(event_id)->'resetAllowed',to_jsonb(phase = 'ended'),
  kind || ' ' || phase || ' host state ' || case when phase = 'ended' then 'offers' else 'offers no' end || ' reset with the setting off')
  from runs;

update private.orientation_settings set reset_allowed = true where id;
select is(public.orientation_host_state(event_id)->'resetAllowed',to_jsonb(phase = 'ended'),
  kind || ' ' || phase || ' host state ' || case when phase = 'ended' then 'reports reset enabled' else 'still offers no reset' end)
  from runs;
select pg_temp.act('A');
select throws_ok(format('select public.orientation_host_command(%L,''reset'',%L)',event_id,state->'event'->>'current_round'),
  '42501',null,kind || ' rejects reset by an ordinary student') from runs join before_reset using(event_id);
select pg_temp.act('staff');
select throws_ok(format('select public.orientation_host_command(%L,''reset'',%L)',event_id,state->'event'->>'current_round'),
  '42501',null,kind || ' rejects reset by prize-collection staff') from runs join before_reset using(event_id);
select is(pg_temp.snapshot(event_id),state,kind || ' ' || phase || ' is unchanged after non-operator reset attempts')
  from runs join before_reset using(event_id);
select ok(not has_function_privilege(role,'public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','EXECUTE'),
  role || ' cannot invoke a host command') from unnest(array['anon','service_role']) role;

select pg_temp.act('host');
select is(public.orientation_host_command(event_id,'reset',(state->'event'->>'current_round')::uuid)->>'phase','draft',
  kind || ' ' || phase || ' resets when the setting is on') from runs join before_reset using(event_id) where phase = 'ended';
select is(public.orientation_host_command(event_id,'reset',(state->'event'->>'current_round')::uuid),'{"status":"reset-off"}'::jsonb,
  kind || ' ' || phase || ' is refused when the setting is on') from runs join before_reset using(event_id) where phase = 'off';
create temporary table after_reset as select event_id,pg_temp.snapshot(event_id) as cleared from runs;
select is(cleared,state,kind || ' ' || phase || ' keeps its whole run')
  from runs join before_reset using(event_id) join after_reset using(event_id) where phase = 'off';
select is(cleared->'orientation_questions',state->'orientation_questions',kind || ' keeps every question')
  from runs join before_reset using(event_id) join after_reset using(event_id) where phase = 'ended';
select is(cleared->'orientation_staff',state->'orientation_staff',kind || ' keeps its staff')
  from runs join before_reset using(event_id) join after_reset using(event_id) where phase = 'ended';
select is(cleared->'event'->'prizes',state->'event'->'prizes',kind || ' keeps its prizes')
  from runs join before_reset using(event_id) join after_reset using(event_id) where phase = 'ended';
select is(cleared->'event'->'kind',state->'event'->'kind',kind || ' keeps its quiz kind')
  from runs join before_reset using(event_id) join after_reset using(event_id) where phase = 'ended';
select is(cleared - array['event','orientation_questions','orientation_staff'],jsonb_build_object(
    'orientation_players','[]'::jsonb,'orientation_rounds','[]'::jsonb,'orientation_answers','[]'::jsonb,
    'orientation_final_scores','[]'::jsonb,'orientation_winners','[]'::jsonb,'orientation_draws','[]'::jsonb,
    'orientation_tallies','[]'::jsonb,'orientation_tally_scores','[]'::jsonb,'orientation_round_stats','[]'::jsonb,
    'orientation_ratings','[]'::jsonb),kind || ' clears all players, answers, winners, rounds, tallies, draws, ratings and caches')
  from runs join after_reset using(event_id) where phase = 'ended';
select is(cleared->'event',state->'event' || jsonb_build_object('phase','draft','pin',null,'started_at',null,'starts_at',null,
    'current_round',null,'ended_at',null,'frozen_prizes',null,'winners_finalized',false,'big_screen',false,'sound',true,
    'finalized_at',null,'department_board',null,'podium',null,'final_top',null,'public_winners',null,'ratings_summary',null),
  kind || ' clears exactly the previous reset fields and display caches')
  from runs join before_reset using(event_id) join after_reset using(event_id) where phase = 'ended';

-- An absent settings row also fails closed, for the drafts reset above and for the quizzes still switched off.
delete from private.orientation_settings where id;
select is(public.orientation_host_state(event_id)->'resetAllowed','false'::jsonb,'missing settings hide reset') from runs;
select is(public.orientation_host_command(event_id,'reset',e.current_round)->>'status','reset-off','missing settings refuse reset')
  from runs join private.orientation_events e on e.id = runs.event_id;
select * from finish();
rollback;
