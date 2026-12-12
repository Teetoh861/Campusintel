-- Reset after the end (20261209150000). With the setting off (the live site) the host can reset a quiz once it has
-- ended, practice and official alike, and the database refuses it in draft, the lobby and during the questions. With
-- the setting on (the test site) reset works as before. What a reset removes and keeps is unchanged. Since
-- 20261211200000 a switched-off quiz is never reset, whatever the setting: orientation_no_reset_after_off.test.sql
-- covers that rule, and the switched-off quizzes below are refused.
begin;
select no_plan();

-- Putting each changed line back gives the previous definition byte for byte. Each line, changed since by
-- 20261211200000, goes back first.
select is(md5(replace(replace((select prosrc from pg_proc where oid='public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure),
  $no_off$    if e.phase = 'off' or (not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase <> 'ended') then return jsonb_build_object('status','reset-off'); end if;$no_off$,
  $new$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$new$),
  $new$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$new$,
  $old$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) then return jsonb_build_object('status','reset-off'); end if;$old$)),
  'd4983b58478868c3b11c25f698e0d639','the host command changes only its reset guard');
select is(md5(replace(replace((select prosrc from pg_proc where oid='public.orientation_host_state(uuid)'::regprocedure),
  $no_off$  state := state || jsonb_build_object('resetAllowed',state->>'phase' is distinct from 'off' and (coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' = 'ended',false)));$no_off$,
  $new$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' in ('ended','off'),false));$new$),
  $new$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' in ('ended','off'),false));$new$,
  $old$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false));$old$)),
  'bf37f71c5228379a94c373c72d526517','the host state changes only resetAllowed');
select ok(p.prosecdef and p.proconfig = array['search_path=""'],p.oid::regprocedure::text || ' runs as its owner with an empty search path')
  from pg_proc p where p.oid in ('public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure,
    'public.orientation_host_state(uuid)'::regprocedure);
select ok(has_function_privilege('authenticated',f,'EXECUTE') and not has_function_privilege('anon',f,'EXECUTE')
  and not has_function_privilege('service_role',f,'EXECUTE'),f || ' keeps its grants')
  from unnest(array['public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','public.orientation_host_state(uuid)']) f;
select is((select array_agg(reset_allowed) from private.orientation_settings),array[false],'the one settings row still has reset off');

create temporary table who(tag text primary key, user_id uuid not null, session_id uuid not null, first_name text not null);
insert into who values
  ('host','e7100000-0000-4000-8000-000000000001','e7110000-0000-4000-8000-000000000001','Host'),
  ('A','e7100000-0000-4000-8000-000000000002','e7110000-0000-4000-8000-000000000002','Amara'),
  ('B','e7100000-0000-4000-8000-000000000003','e7110000-0000-4000-8000-000000000003','Tobi'),
  ('staff','e7100000-0000-4000-8000-000000000004','e7110000-0000-4000-8000-000000000004','Staff');
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'orientation-reset-after-end-' || lower(tag) || '@example.test',now() from who;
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
-- A host command for the quiz's current question, as the host page sends it.
create function pg_temp.host(p_event uuid,p_action text,p_prizes jsonb default null,p_email text default null) returns jsonb
language plpgsql as $$
begin
  perform pg_temp.act('host');
  return public.orientation_host_command(p_event,p_action,(select current_round from private.orientation_events where id = p_event),
    null,p_prizes,p_email);
end $$;
-- The same command from the big screen, which returns only a status.
create function pg_temp.screen(p_event uuid,p_action text) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act('host');
  return public.orientation_screen_command(p_event,p_action,(select current_round from private.orientation_events where id = p_event));
end $$;
create function pg_temp.offered(p_event uuid) returns jsonb language plpgsql as $$
begin perform pg_temp.act('host'); return public.orientation_host_state(p_event)->'resetAllowed'; end $$;
create function pg_temp.join(p_tag text,p_pin text) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act(p_tag);
  return public.orientation_join(p_pin,(select first_name from who where tag = p_tag),'Okafor');
end $$;
-- Ten main questions and one spare; the first option is always right.
create function pg_temp.pack(p_kind text,p_label text) returns jsonb language sql as $$
  select jsonb_build_object('title','Reset check ' || p_label,'kind',p_kind,'questions',jsonb_agg(jsonb_build_object(
      'category',case when n > 10 then 'general' else 'orientation' end,'spare',n > 10,
      'prompt','Reset check question ' || n || ': choose the first option.',
      'options',jsonb_build_array(jsonb_build_object('text','First option','correct',true),
        jsonb_build_object('text','Second option','correct',false))) order by n))
  from generate_series(1,11) n
$$;
-- A draft as the host sets it up: imported questions, one prize and one staff account.
create function pg_temp.quiz(p_kind text,p_label text) returns uuid language plpgsql as $$
declare ev uuid := gen_random_uuid();
begin
  perform pg_temp.act('host');
  perform public.orientation_import(ev,pg_temp.pack(p_kind,p_label));
  perform pg_temp.host(ev,'prizes','["Book voucher"]');
  perform pg_temp.host(ev,'staff-add',null,'orientation-reset-after-end-staff@example.test');
  return ev;
end $$;
create function pg_temp.open_lobby(p_event uuid) returns void language plpgsql as $$
begin
  perform pg_temp.host(p_event,'lobby');
  perform pg_temp.join(tag,(select pin from private.orientation_events where id = p_event)) from who where tag in ('A','B');
end $$;
-- Start, then open question 1 now: Amara answers it right and Tobi wrong.
create function pg_temp.play_first(p_event uuid) returns void language plpgsql as $$
declare q uuid;
begin
  perform pg_temp.host(p_event,'start');
  q := (select current_round from private.orientation_events where id = p_event);
  update private.orientation_events set starts_at = clock_timestamp() - interval '1 second' where id = p_event;
  update private.orientation_rounds set opens_at = clock_timestamp() - interval '1 second',closes_at = clock_timestamp() + interval '11 seconds'
    where id = q;
  perform pg_temp.act('A'); perform public.orientation_answer(p_event,q,0);
  perform pg_temp.act('B'); perform public.orientation_answer(p_event,q,1);
end $$;
-- The current question as if its 12 s and the 4 s Next and End gate have passed.
create function pg_temp.close_current(p_event uuid) returns void language plpgsql as $$
begin
  update private.orientation_rounds set opens_at = clock_timestamp() - interval '20 seconds',closes_at = clock_timestamp() - interval '8 seconds'
    where id = (select current_round from private.orientation_events where id = p_event);
end $$;
-- The rest of the quiz with Next, then End after question 10.
create function pg_temp.finish(p_event uuid) returns jsonb language plpgsql as $$
begin
  for n in 1..9 loop
    perform pg_temp.close_current(p_event);
    perform pg_temp.host(p_event,'next');
  end loop;
  perform pg_temp.close_current(p_event);
  return pg_temp.host(p_event,'end');
end $$;
-- Every stored record of a quiz, caches included.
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
  select coalesce(jsonb_agg(to_jsonb(s) order by s.tally_id,s.player_id),'[]'::jsonb) into rows
    from private.orientation_tally_scores s join private.orientation_tallies t on t.id = s.tally_id where t.event_id = p_event;
  return result || jsonb_build_object('orientation_tally_scores',rows);
end $$;
-- A reset quiz keeps its questions, prizes, staff and kind, and nothing of its run.
create function pg_temp.cleared(p_before jsonb,p_after jsonb) returns boolean language sql as $$
  select p_after->'orientation_questions' = p_before->'orientation_questions'
    and p_after->'orientation_staff' = p_before->'orientation_staff' and jsonb_array_length(p_after->'orientation_staff') = 1
    and p_after - array['event','orientation_questions','orientation_staff'] = jsonb_build_object(
      'orientation_players','[]'::jsonb,'orientation_rounds','[]'::jsonb,'orientation_answers','[]'::jsonb,
      'orientation_final_scores','[]'::jsonb,'orientation_winners','[]'::jsonb,'orientation_draws','[]'::jsonb,
      'orientation_tallies','[]'::jsonb,'orientation_tally_scores','[]'::jsonb,'orientation_round_stats','[]'::jsonb,
      'orientation_ratings','[]'::jsonb)
    and p_after->'event' = p_before->'event' || jsonb_build_object('phase','draft','pin',null,'started_at',null,'starts_at',null,
      'current_round',null,'ended_at',null,'frozen_prizes',null,'winners_finalized',false,'big_screen',false,'sound',true,
      'finalized_at',null,'department_board',null,'podium',null,'final_top',null,'public_winners',null,'ratings_summary',null,
      'game_stats',null,'public_game_stats',null)
$$;

-- The live site: no reset in draft, the lobby or during the questions, from the host page or the big screen.
create temporary table quiz(kind text primary key,event_id uuid not null);
insert into quiz select kind,pg_temp.quiz(kind,kind || ' run') from unnest(array['official','practice']) kind;
create temporary table refused(kind text,phase text,state jsonb,primary key(kind,phase));
-- The state is read before the snapshot: reading it may store a closed question's standings, which a reset never does.
create function pg_temp.refuse(p_phase text) returns setof text language plpgsql as $$
begin
  return query select is(pg_temp.offered(event_id),'false'::jsonb,kind || ' ' || p_phase || ': the host state offers no reset') from quiz;
  insert into refused select kind,p_phase,pg_temp.snapshot(event_id) from quiz;
  return query select is(pg_temp.host(event_id,'reset'),'{"status":"reset-off"}'::jsonb,
    kind || ' ' || p_phase || ': a reset from the host page is refused') from quiz;
  return query select is(pg_temp.screen(event_id,'reset'),'{"status":"reset-off"}'::jsonb,
    kind || ' ' || p_phase || ': a reset from the big screen is refused') from quiz;
  return query select is(pg_temp.snapshot(event_id),state,kind || ' ' || p_phase || ': nothing changes')
    from quiz join refused using(kind) where phase = p_phase;
end $$;
select is((select string_agg(e.phase,',' order by q.kind) from quiz q join private.orientation_events e on e.id = q.event_id),'draft,draft',
  'both quizzes start as drafts');
select pg_temp.refuse('draft');
select pg_temp.open_lobby(event_id) from quiz;
select is((select string_agg(q.kind || ' ' || e.phase || ' ' || (select count(*) from private.orientation_players p where p.event_id = q.event_id),
  ',' order by q.kind) from quiz q join private.orientation_events e on e.id = q.event_id),'official lobby 2,practice lobby 2',
  'two players are in each lobby');
select pg_temp.refuse('lobby');
select pg_temp.play_first(event_id) from quiz;
select is((select count(*)::integer from quiz join private.orientation_answers a using(event_id)),4,'both players answered question 1 of each quiz');
select pg_temp.refuse('live');

-- The official quiz runs to its end: one winner with a prize code, and Reset is offered.
create temporary table official as select event_id,pg_temp.finish(event_id)->>'phase' as phase from quiz where kind = 'official';
select is((select phase from official),'ended','the official quiz ends after question 10');
insert into private.orientation_ratings(event_id,player_id,rating)
  select event_id,p.id,'loved' from official join private.orientation_players p using(event_id) where p.first_name = 'Amara';
select is((select count(*)::integer from official join private.orientation_winners w using(event_id) where w.claim_code is not null),1,
  'the winner has a prize code');
select is(pg_temp.offered(event_id),'true'::jsonb,'the ended official quiz offers reset') from official;
create temporary table official_before as select event_id,pg_temp.snapshot(event_id) as state,
  (select array_agg(claim_code) from private.orientation_winners w where w.event_id = official.event_id) as codes,
  (select pin from private.orientation_events e where e.id = official.event_id) as pin from official;
-- Still only the host, and only for the current question.
select pg_temp.act('A');
select throws_ok(format('select public.orientation_host_command(%L,''reset'',%L)',event_id,state->'event'->>'current_round'),
  '42501',null,'a player cannot reset the ended quiz') from official_before;
select pg_temp.act('staff');
select throws_ok(format('select public.orientation_host_command(%L,''reset'',%L)',event_id,state->'event'->>'current_round'),
  '42501',null,'prize-collection staff cannot reset the ended quiz') from official_before;
select pg_temp.act('host');
select is(public.orientation_host_command(event_id,'reset',gen_random_uuid())->>'status','stale','a reset for another question is stale')
  from official_before;
select is(pg_temp.snapshot(event_id),state,'the ended quiz is unchanged until the host resets it') from official_before;
select is(pg_temp.host(event_id,'reset')->>'phase','draft','the host resets the ended official quiz') from official_before;
select ok(pg_temp.cleared(state,pg_temp.snapshot(event_id)),
  'players, answers, results, winners and ratings go; questions, prizes and staff stay') from official_before;
select ok(not exists(select 1 from private.orientation_winners w join official_before b on w.claim_code = any(b.codes)),
  'the prize code is gone');
select is(pg_temp.offered(event_id),'false'::jsonb,'the reset quiz is a draft that offers no reset') from official_before;
-- Opening the lobby again gives a new PIN; the old one admits nobody and reset is refused again.
select is(pg_temp.host(event_id,'lobby')->>'phase','lobby','the lobby opens again') from official_before;
select ok(e.pin ~ '^[0-9]{6}$' and e.pin is distinct from b.pin,'the lobby has a new PIN')
  from official_before b join private.orientation_events e on e.id = b.event_id;
select is(pg_temp.join('A',pin)->>'status','wrong-pin','the old PIN admits nobody') from official_before;
select is(pg_temp.join('A',e.pin)->>'phase','lobby','a player joins with the new PIN')
  from official_before b join private.orientation_events e on e.id = b.event_id;
select is(pg_temp.host(event_id,'reset'),'{"status":"reset-off"}'::jsonb,'reset is refused in the new lobby') from official_before;

-- The practice quiz is switched off during its questions. Since 20261211200000 the big screen's reset is refused.
create temporary table practice as select event_id,pg_temp.host(event_id,'off')->>'phase' as phase from quiz where kind = 'practice';
select is((select phase from practice),'off','the practice quiz is switched off during question 1');
select is(pg_temp.offered(event_id),'false'::jsonb,'the switched-off practice quiz offers no reset') from practice;
create temporary table practice_before as select event_id,pg_temp.snapshot(event_id) as state from practice;
select is(pg_temp.screen(event_id,'reset'),'{"status":"reset-off"}'::jsonb,'the big screen cannot reset the switched-off practice quiz')
  from practice;
select is(pg_temp.snapshot(event_id),state,'the switched-off practice quiz keeps its run') from practice_before;

-- A quiz switched off in its lobby has no question; since 20261211200000 its reset is refused too.
create temporary table lobby_off as select pg_temp.quiz('official','lobby off') as event_id;
select pg_temp.open_lobby(event_id) from lobby_off;
select is(pg_temp.host(event_id,'off')->>'phase','off','the official quiz is switched off in its lobby') from lobby_off;
select is(pg_temp.offered(event_id),'false'::jsonb,'the switched-off lobby offers no reset') from lobby_off;
create temporary table lobby_off_before as select event_id,pg_temp.snapshot(event_id) as state from lobby_off;
select pg_temp.act('host');
select is(public.orientation_host_command(event_id,'reset',null),'{"status":"reset-off"}'::jsonb,'its reset without a question is refused')
  from lobby_off;
select is(pg_temp.snapshot(event_id),state,'its players and setup stay') from lobby_off_before;

-- A practice quiz that ended and was switched off after prize collection: since 20261211200000 it is not reset either.
create temporary table ended_off as select pg_temp.quiz('practice','ended then off') as event_id;
select pg_temp.open_lobby(event_id) from ended_off;
select pg_temp.play_first(event_id) from ended_off;
select is(pg_temp.finish(event_id)->>'phase','ended','the practice quiz ends') from ended_off;
select is(pg_temp.host(event_id,'off')->>'phase','off','it is switched off after the end') from ended_off;
select is(pg_temp.offered(event_id),'false'::jsonb,'the switched-off ended quiz offers no reset') from ended_off;
create temporary table ended_off_before as select event_id,pg_temp.snapshot(event_id) as state from ended_off;
select is(pg_temp.host(event_id,'reset'),'{"status":"reset-off"}'::jsonb,'the switched-off ended quiz is not reset') from ended_off;
select is(pg_temp.snapshot(event_id),state,'its run and setup stay') from ended_off_before;

-- The test site: with the setting on, reset is offered in every phase and works as before.
update private.orientation_settings set reset_allowed = true where id;
create temporary table test_site(kind text primary key,event_id uuid not null);
insert into test_site select kind,pg_temp.quiz(kind,kind || ' test site') from unnest(array['official','practice']) kind;
select is(pg_temp.offered(event_id),'true'::jsonb,kind || ' draft offers reset on the test site') from test_site;
create temporary table test_draft as select event_id,pg_temp.snapshot(event_id) as state from test_site;
select is(pg_temp.host(event_id,'reset')->>'phase','draft',kind || ' draft reset returns the draft') from test_site;
select is(pg_temp.snapshot(event_id),state,'a draft reset changes nothing') from test_draft;
select pg_temp.open_lobby(event_id) from test_site;
select is(pg_temp.offered(event_id),'true'::jsonb,kind || ' lobby offers reset on the test site') from test_site;
create temporary table test_lobby as select event_id,pg_temp.snapshot(event_id) as state from test_site where kind = 'practice';
select is(pg_temp.host(event_id,'reset')->>'phase','draft','the practice lobby resets on the test site') from test_lobby;
select ok(pg_temp.cleared(state,pg_temp.snapshot(event_id)),'the practice lobby keeps only its setup') from test_lobby;
select pg_temp.play_first(event_id) from test_site where kind = 'official';
select is(pg_temp.offered(event_id),'true'::jsonb,'the live official quiz offers reset on the test site') from test_site where kind = 'official';
create temporary table test_live as select event_id,pg_temp.snapshot(event_id) as state from test_site where kind = 'official';
select is(pg_temp.screen(event_id,'reset'),'{"status":"ok"}'::jsonb,'the big screen resets the live official quiz on the test site')
  from test_live;
select ok(pg_temp.cleared(state,pg_temp.snapshot(event_id)),'the live official quiz keeps only its setup') from test_live;

-- Without a settings row the live rule applies: refused in the lobby, and since 20261211200000 once switched off too.
delete from private.orientation_settings where id;
create temporary table no_setting as select pg_temp.quiz('practice','no setting') as event_id;
select pg_temp.open_lobby(event_id) from no_setting;
select is(pg_temp.offered(event_id),'false'::jsonb,'with no settings row the lobby offers no reset') from no_setting;
select is(pg_temp.host(event_id,'reset'),'{"status":"reset-off"}'::jsonb,'with no settings row a lobby reset is refused') from no_setting;
select is(pg_temp.host(event_id,'off')->>'phase','off','the quiz is switched off') from no_setting;
select is(pg_temp.offered(event_id),'false'::jsonb,'with no settings row the switched-off quiz offers no reset') from no_setting;
select is(pg_temp.host(event_id,'reset'),'{"status":"reset-off"}'::jsonb,'with no settings row the switched-off quiz is not reset')
  from no_setting;

select * from finish();
rollback;
