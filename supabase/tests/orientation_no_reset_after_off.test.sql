-- No reset once a quiz is switched off (20261211200000). A switched-off quiz is finished for good: the database refuses
-- its reset with 'reset-off' from the host page and the big screen, deletes nothing, and the host state offers no reset,
-- whatever the setting. With the setting off (the live site) an ended quiz still resets; with it on (the test site) the
-- lobby, the questions and the end still reset. A switched-off quiz's winners can still collect their prizes.
begin;
select no_plan();

-- Putting each changed line back gives the previous definition byte for byte.
select is(md5(replace((select prosrc from pg_proc where oid='public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure),
  $new$    if e.phase = 'off' or (not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase <> 'ended') then return jsonb_build_object('status','reset-off'); end if;$new$,
  $old$    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;$old$)),
  'b79d5fe047c094e4e341ab87f0acdd11','the host command changes only its reset guard');
select is(md5(replace((select prosrc from pg_proc where oid='public.orientation_host_state(uuid)'::regprocedure),
  $new$  state := state || jsonb_build_object('resetAllowed',state->>'phase' is distinct from 'off' and (coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' = 'ended',false)));$new$,
  $old$  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' in ('ended','off'),false));$old$)),
  '97243f6622659587006147e176969cfc','the host state changes only resetAllowed');
select ok(p.prosecdef and p.proconfig = array['search_path=""'],p.oid::regprocedure::text || ' runs as its owner with an empty search path')
  from pg_proc p where p.oid in ('public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)'::regprocedure,
    'public.orientation_host_state(uuid)'::regprocedure);
select ok(has_function_privilege('authenticated',f,'EXECUTE') and not has_function_privilege('anon',f,'EXECUTE')
  and not has_function_privilege('service_role',f,'EXECUTE'),f || ' keeps its grants')
  from unnest(array['public.orientation_host_command(uuid,text,uuid,uuid,jsonb,text)','public.orientation_host_state(uuid)']) f;
select is((select array_agg(reset_allowed) from private.orientation_settings),array[false],'the one settings row still has reset off');

create temporary table who(tag text primary key, user_id uuid not null, session_id uuid not null, first_name text not null);
insert into who values
  ('host','e8100000-0000-4000-8000-000000000001','e8110000-0000-4000-8000-000000000001','Host'),
  ('A','e8100000-0000-4000-8000-000000000002','e8110000-0000-4000-8000-000000000002','Amara'),
  ('B','e8100000-0000-4000-8000-000000000003','e8110000-0000-4000-8000-000000000003','Tobi'),
  ('staff','e8100000-0000-4000-8000-000000000004','e8110000-0000-4000-8000-000000000004','Staff');
insert into auth.users(id,email,email_confirmed_at)
  select user_id,'orientation-no-reset-after-off-' || lower(tag) || '@example.test',now() from who;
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
  select jsonb_build_object('title','No reset check ' || p_label,'kind',p_kind,'questions',jsonb_agg(jsonb_build_object(
      'category',case when n > 10 then 'general' else 'orientation' end,'spare',n > 10,
      'prompt','No reset check question ' || n || ': choose the first option.',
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
  perform pg_temp.host(ev,'staff-add',null,'orientation-no-reset-after-off-staff@example.test');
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
-- A quiz in the given phase: a draft opened to its lobby, played into question 1, or run to its end; 'off' variants are
-- switched off from there.
create function pg_temp.made(p_kind text,p_label text,p_phase text) returns uuid language plpgsql as $$
declare ev uuid := pg_temp.quiz(p_kind,p_label);
begin
  perform pg_temp.open_lobby(ev);
  if p_phase in ('live','ended','live then off','ended then off') then perform pg_temp.play_first(ev); end if;
  if p_phase in ('ended','ended then off') then perform pg_temp.finish(ev); end if;
  if p_phase like '% then off' then perform pg_temp.host(ev,'off'); end if;
  return ev;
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
-- Under the current setting, each quiz in its phase offers reset (or not) and resets (or is refused) as expected. A reset
-- is sent from the host page or, for 'screen' rows, the big screen. A refused reset changes nothing; an accepted one
-- leaves only the quiz's setup. The state is read before the snapshot: reading it may store a closed question's
-- standings, which a reset never does.
create temporary table cases(label text primary key,event_id uuid not null,phase text not null,via text not null,allowed boolean not null);
create function pg_temp.check(p_site text) returns setof text language plpgsql as $$
declare c record; before jsonb; reply jsonb;
begin
  for c in select * from cases order by label loop
    return next is(pg_temp.offered(c.event_id),to_jsonb(c.allowed),p_site || ' ' || c.label || ': the host state '
      || case when c.allowed then 'offers' else 'offers no' end || ' reset');
    before := pg_temp.snapshot(c.event_id);
    if c.allowed then
      reply := case when c.via = 'screen' then pg_temp.screen(c.event_id,'reset') else pg_temp.host(c.event_id,'reset') end;
      return next is(case when c.via = 'screen' then reply->>'status' else reply->>'phase' end,
        case when c.via = 'screen' then 'ok' else 'draft' end,p_site || ' ' || c.label || ': the ' || c.via || ' reset succeeds');
      return next ok(pg_temp.cleared(before,pg_temp.snapshot(c.event_id)),p_site || ' ' || c.label || ': only its setup stays');
    else
      return next is(pg_temp.host(c.event_id,'reset'),'{"status":"reset-off"}'::jsonb,
        p_site || ' ' || c.label || ': a reset from the host page is refused');
      return next is(pg_temp.screen(c.event_id,'reset'),'{"status":"reset-off"}'::jsonb,
        p_site || ' ' || c.label || ': a reset from the big screen is refused');
      return next is(pg_temp.snapshot(c.event_id),before,p_site || ' ' || c.label || ': nothing is deleted or changed');
    end if;
  end loop;
end $$;

-- The live site: an ended quiz still resets; a switched-off one never does, however it was switched off.
insert into cases values
  ('official ended','00000000-0000-0000-0000-000000000000','ended','host',true),
  ('official ended then off','00000000-0000-0000-0000-000000000000','ended then off','host',false),
  ('practice live then off','00000000-0000-0000-0000-000000000000','live then off','host',false),
  ('practice lobby then off','00000000-0000-0000-0000-000000000000','lobby then off','host',false);
update cases set event_id = pg_temp.made(split_part(label,' ',1),'live site ' || label,phase);
select is((select string_agg(label || ': ' || e.phase,', ' order by label) from cases join private.orientation_events e on e.id = event_id),
  'official ended: ended, official ended then off: off, practice live then off: off, practice lobby then off: off',
  'the live-site quizzes are in their phases');
create temporary table live_winner as select event_id,w.claim_code from cases
  join private.orientation_winners w using(event_id) where label = 'official ended then off';
select is((select count(*)::integer from live_winner where claim_code is not null),1,'the switched-off quiz has a winner with a prize code');
select pg_temp.check('live site');

-- Late collection: after the refused resets, the switched-off quiz's winner still collects with the same code.
select pg_temp.act('staff');
select is(public.orientation_staff_claim(event_id,claim_code,true)->>'status','ok','staff still find the winner by their prize code')
  from live_winner;
select ok(w.collected_at is not null,'the prize is marked collected after the quiz was switched off')
  from live_winner l join private.orientation_winners w on w.event_id = l.event_id and w.claim_code = l.claim_code;
select is((select phase from private.orientation_events where id = event_id),'off','collecting a prize leaves the quiz switched off')
  from live_winner;

-- The test site: the lobby, the questions and the end still reset; a switched-off quiz is refused here too.
update private.orientation_settings set reset_allowed = true where id;
delete from cases;
insert into cases values
  ('practice lobby','00000000-0000-0000-0000-000000000000','lobby','host',true),
  ('official live','00000000-0000-0000-0000-000000000000','live','screen',true),
  ('official ended','00000000-0000-0000-0000-000000000000','ended','host',true),
  ('practice ended then off','00000000-0000-0000-0000-000000000000','ended then off','host',false),
  ('official lobby then off','00000000-0000-0000-0000-000000000000','lobby then off','host',false);
update cases set event_id = pg_temp.made(split_part(label,' ',1),'test site ' || label,phase);
select is((select string_agg(label || ': ' || e.phase,', ' order by label) from cases join private.orientation_events e on e.id = event_id),
  'official ended: ended, official live: live, official lobby then off: off, practice ended then off: off, practice lobby: lobby',
  'the test-site quizzes are in their phases');
select pg_temp.check('test site');

-- Without a settings row the live rule applies: a switched-off quiz is refused and offers no reset.
delete from private.orientation_settings where id;
delete from cases;
insert into cases values ('practice ended then off','00000000-0000-0000-0000-000000000000','ended then off','host',false);
update cases set event_id = pg_temp.made(split_part(label,' ',1),'no setting ' || label,phase);
select pg_temp.check('no setting');

select * from finish();
rollback;
