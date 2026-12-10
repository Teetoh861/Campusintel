-- One official quiz limited to one department (the Accounting quiz, 11 Dec 2026). Join refuses other departments by
-- name and the Dashboard card never shows them the quiz; an Accounting student who fails only the level rule keeps
-- today's refusal. A quiz with no department, practice quizzes and staff behave as before. The set function's refusals.
-- orientation_poll is unchanged: orientation_new_order.test.sql pins its source.
begin;
select no_plan();

-- The copied functions differ from their sources only in the department lines (lib/orientation/quiz-department.test.cjs
-- checks both fingerprints against the earlier migrations).
select is(md5(replace((select prosrc from pg_proc where oid = 'public.orientation_join(text,text,text)'::regprocedure),
  $department$  if e.department_id is not null and e.department_id is distinct from (select department_id from public.profiles where id = u) then
    return jsonb_build_object('status','ineligible','department',(select display_name from public.departments where id = e.department_id));
  end if;
$department$,'')),'7c8fa44420f62d3e5119a49747e514e7','orientation_join adds only the department check before the level check');
select is(md5(replace(replace((select prosrc from pg_proc where oid = 'public.orientation_notice()'::regprocedure),
  $recheck$    (playable and e.phase in ('draft','lobby','live')
      and (e.department_id is null or e.department_id = (select department_id from public.profiles where id = actor))) or
$recheck$,$before$    (playable and e.phase in ('draft','lobby','live')) or
$before$),
  $choice$      and (e.department_id is null or e.department_id = (select department_id from public.profiles where id = actor))
$choice$,'')),'37a907be0a2dc632264ad33c5a0c663d',
  'orientation_notice adds only the department to the open-quiz choice and its short recheck');
select ok(has_function_privilege('authenticated','public.orientation_join(text,text,text)','EXECUTE')
  and not has_function_privilege('anon','public.orientation_join(text,text,text)','EXECUTE')
  and not has_function_privilege('service_role','public.orientation_join(text,text,text)','EXECUTE')
  and (select prosecdef from pg_proc where oid = 'public.orientation_join(text,text,text)'::regprocedure),
  'join keeps its grants and security definer');
select ok(has_function_privilege('authenticated','public.orientation_notice()','EXECUTE')
  and not has_function_privilege('anon','public.orientation_notice()','EXECUTE')
  and not has_function_privilege('service_role','public.orientation_notice()','EXECUTE')
  and (select prosecdef from pg_proc where oid = 'public.orientation_notice()'::regprocedure),
  'the notice keeps its grants and security definer');

-- The column and the set function's boundary.
select has_column('private','orientation_events','department_id','a quiz can be limited to one department');
select col_type_is('private','orientation_events','department_id','uuid','by the department''s id');
select col_is_null('private','orientation_events','department_id','the department is optional');
select col_hasnt_default('private','orientation_events','department_id','no quiz is limited unless EST sets it');
select fk_ok('private','orientation_events','department_id','public','departments','id','only a real department');
select is((select count(*)::integer from private.orientation_events where department_id is not null),0,
  'every existing quiz keeps no department');
select is((select count(*)::integer from pg_proc where proname = 'orientation_set_department'
  and pronamespace = 'private'::regnamespace),1,'one set function, in the private schema');
select is((select count(*)::integer from pg_proc where proname = 'orientation_set_department'),1,'and no copy elsewhere');
select ok(not (select prosecdef from pg_proc where oid = 'private.orientation_set_department(uuid,text)'::regprocedure),
  'it runs with the rights of its caller, the database owner in the SQL editor');
select ok(not has_function_privilege(r,'private.orientation_set_department(uuid,text)','EXECUTE'),r || ' cannot set a department')
  from unnest(array['anon','authenticated','service_role']) r;

create temporary table who(tag text primary key,user_id uuid not null,session_id uuid not null,department_key text not null,level_key text not null);
insert into who values
  ('acc100','b0de0000-0000-4000-8000-000000000001','c0de0000-0000-4000-8000-000000000001','accounting','100-level'),
  ('acc200','b0de0000-0000-4000-8000-000000000002','c0de0000-0000-4000-8000-000000000002','accounting','200-level'),
  ('acc300','b0de0000-0000-4000-8000-000000000003','c0de0000-0000-4000-8000-000000000003','accounting','300-level'),
  ('bus100','b0de0000-0000-4000-8000-000000000004','c0de0000-0000-4000-8000-000000000004','business-administration','100-level'),
  ('bus300','b0de0000-0000-4000-8000-000000000005','c0de0000-0000-4000-8000-000000000005','business-administration','300-level');
insert into auth.users(id,email,email_confirmed_at) select user_id,'quiz-department-' || tag || '@example.test',now() from who;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from who;
update public.profiles p set first_name = 'Student',
  department_id = (select d.id from public.departments d where d.key = w.department_key),
  academic_level_id = (select l.id from public.academic_levels l where l.key = w.level_key),
  academic_period_id = '30000000-0000-4000-8000-000000000001',selection_confirmed_at = clock_timestamp()
  from who w where p.id = w.user_id;

create function pg_temp.act(p_tag text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text
    from who where tag = p_tag),true);
end $$;
create function pg_temp.join(p_tag text,p_pin text) returns jsonb language plpgsql as $$ begin
  perform pg_temp.act(p_tag);
  return public.orientation_join(p_pin,'Student',p_tag);
end $$;
create function pg_temp.notice(p_tag text) returns jsonb language plpgsql as $$ begin
  delete from private.orientation_notice_checks where user_id = (select user_id from who where tag = p_tag);
  perform pg_temp.act(p_tag);
  return public.orientation_notice();
end $$;
create function pg_temp.uid(p_tag text) returns uuid language sql stable as $$ select user_id from who where tag = p_tag $$;

-- EST's statement: refusals change nothing. Quiz ...0001 is official, ...0003 is a practice quiz.
insert into private.orientation_events(id,title,kind,phase,import_hash,created_at) values
  ('d0de0000-0000-4000-8000-000000000001','Accounting quiz','official','draft','local-department-accounting',clock_timestamp()),
  ('d0de0000-0000-4000-8000-000000000003','Practice quiz','practice','draft','local-department-practice',clock_timestamp());
select throws_ok($$select private.orientation_set_department('d0de0000-0000-4000-8000-0000000000ff','accounting')$$,
  '22023','No quiz has this id','an unknown quiz is refused');
select throws_ok($$select private.orientation_set_department(null,'accounting')$$,'22023','No quiz has this id','so is a missing id');
select throws_ok($$select private.orientation_set_department('d0de0000-0000-4000-8000-000000000003','accounting')$$,
  '22023','Only an official quiz can be limited to a department','a practice quiz is refused');
select throws_ok(format('select private.orientation_set_department(%L,%L)','d0de0000-0000-4000-8000-000000000001',k),
  '22023','Unknown department key: ' || k,format('the key %L is refused',k))
  from unnest(array['marketing','Accounting','accounting ','']) k;
update private.orientation_events set phase = 'live',pin = '718201' where id = 'd0de0000-0000-4000-8000-000000000001';
select throws_ok($$select private.orientation_set_department('d0de0000-0000-4000-8000-000000000001','accounting')$$,
  '55000','Set the department while the quiz is in draft or lobby','a live quiz is refused');
update private.orientation_events set phase = 'ended' where id = 'd0de0000-0000-4000-8000-000000000001';
select throws_ok($$select private.orientation_set_department('d0de0000-0000-4000-8000-000000000001','accounting')$$,
  '55000','Set the department while the quiz is in draft or lobby','an ended quiz is refused');
update private.orientation_events set phase = 'off' where id = 'd0de0000-0000-4000-8000-000000000001';
select throws_ok($$select private.orientation_set_department('d0de0000-0000-4000-8000-000000000001',null)$$,
  '55000','Set the department while the quiz is in draft or lobby','a switched-off quiz is refused, even to clear it');
select is((select count(*)::integer from private.orientation_events where department_id is not null),0,'the refusals changed nothing');
select throws_ok($$update private.orientation_events set department_id = '10000000-0000-4000-8000-000000000001'
  where id = 'd0de0000-0000-4000-8000-000000000003'$$,'23514',null,'a practice quiz can never carry a department');
set local role authenticated;
select throws_ok($$select private.orientation_set_department('d0de0000-0000-4000-8000-000000000001',null)$$,'42501',null,
  'a signed-in account cannot call it');
reset role;

-- Draft: set, cleared with null, set again.
update private.orientation_events set phase = 'draft',pin = null where id = 'd0de0000-0000-4000-8000-000000000001';
select is(private.orientation_set_department('d0de0000-0000-4000-8000-000000000001','accounting'),
  'Accounting quiz (draft): Accounting students only','EST limits the draft quiz to Accounting');
select is((select d.key from private.orientation_events e join public.departments d on d.id = e.department_id
  where e.id = 'd0de0000-0000-4000-8000-000000000001'),'accounting','the quiz names Accounting');
select is(private.orientation_set_department('d0de0000-0000-4000-8000-000000000001',null),
  'Accounting quiz (draft): no department limit','null clears it');
select ok((select department_id is null from private.orientation_events where id = 'd0de0000-0000-4000-8000-000000000001'),
  'the quiz is for every department again');
select is(private.orientation_set_department('d0de0000-0000-4000-8000-000000000001','accounting'),
  'Accounting quiz (draft): Accounting students only','and it can be set again');

-- A draft quiz gives a short recheck only to students who could play it; staff keep theirs.
select is(pg_temp.notice('acc100'),'{"status":"none","recheckAfter":20,"staff":null}'::jsonb,
  'an Accounting student rechecks soon while the quiz is in draft');
select is(pg_temp.notice('bus100'),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  'a student of another department keeps the five-minute check');
insert into private.orientation_staff(event_id,user_id,added_by)
  values('d0de0000-0000-4000-8000-000000000001',pg_temp.uid('bus100'),pg_temp.uid('acc100'));
select is(pg_temp.notice('bus100'),'{"status":"none","recheckAfter":20,"staff":null}'::jsonb,
  'staff from another department keep the short check, as before');
delete from private.orientation_staff where event_id = 'd0de0000-0000-4000-8000-000000000001';

-- The lobby opens, as the host's Open lobby does: a PIN and the lobby phase. The department can still change there.
update private.orientation_events set phase = 'lobby',pin = '718201' where id = 'd0de0000-0000-4000-8000-000000000001';
select is(private.orientation_set_department('d0de0000-0000-4000-8000-000000000001','business-administration'),
  'Accounting quiz (lobby): Business Administration students only','the lobby can still be limited');
select is(private.orientation_set_department('d0de0000-0000-4000-8000-000000000001','accounting'),
  'Accounting quiz (lobby): Accounting students only','and set back to Accounting');

-- Only Accounting students who meet the level rule see the card and join.
select is(pg_temp.notice('acc100'),
  '{"status":"open","eventId":"d0de0000-0000-4000-8000-000000000001","title":"Accounting quiz","recheckAfter":20,"staff":null}'::jsonb,
  'an Accounting 100 level student sees the card');
select is(pg_temp.notice('acc200'),
  '{"status":"open","eventId":"d0de0000-0000-4000-8000-000000000001","title":"Accounting quiz","recheckAfter":20,"staff":null}'::jsonb,
  'and so does a 200 level student');
select is(pg_temp.notice('bus100'),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  'a student of another department gets no card');
select is(pg_temp.notice('acc300'),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  'a 300 level Accounting student gets no card, as today');
select is(pg_temp.join('bus100','718201'),'{"status":"ineligible","department":"Accounting"}'::jsonb,
  'another department is refused at join, with the department''s name');
select is(pg_temp.join('bus300','718201'),'{"status":"ineligible","department":"Accounting"}'::jsonb,
  'whatever their level');
select is(pg_temp.join('acc300','718201'),'{"status":"ineligible"}'::jsonb,
  'an Accounting student who fails only the level rule keeps today''s refusal');
select is((select count(*)::integer from private.orientation_players where event_id = 'd0de0000-0000-4000-8000-000000000001'),0,
  'no refused student becomes a player');
select is((select attempts from private.orientation_pin_attempts where user_id = pg_temp.uid('bus100')),0,
  'a refusal does not count as a wrong PIN');
select is(pg_temp.join('acc100','718201')->>'status','ok','an Accounting 100 level student joins');
select is((select department_name from private.orientation_players
  where event_id = 'd0de0000-0000-4000-8000-000000000001' and user_id = pg_temp.uid('acc100')),'Accounting',
  'and plays as Accounting, as before');
select is(pg_temp.notice('acc100'),
  '{"status":"joined","eventId":"d0de0000-0000-4000-8000-000000000001","title":"Accounting quiz","phase":"lobby","recheckAfter":20,"staff":null}'::jsonb,
  'the joined student''s card opens the quiz');
select is(pg_temp.notice('bus100'),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  'other departments still get no card');

-- With an older quiz for every department also open, each student sees the quiz they can play.
insert into private.orientation_events(id,title,kind,phase,import_hash,pin,created_at) values
  ('d0de0000-0000-4000-8000-000000000002','Orientation quiz','official','lobby','local-department-none','718202',
    clock_timestamp() - interval '1 hour');
select is(pg_temp.notice('bus100'),
  '{"status":"open","eventId":"d0de0000-0000-4000-8000-000000000002","title":"Orientation quiz","recheckAfter":20,"staff":null}'::jsonb,
  'another department sees the quiz for every department, not the newer Accounting quiz');
select is(pg_temp.notice('acc200'),
  '{"status":"open","eventId":"d0de0000-0000-4000-8000-000000000001","title":"Accounting quiz","recheckAfter":20,"staff":null}'::jsonb,
  'an Accounting student sees the newer quiz first, as today');

-- A quiz with no department is unchanged: every department joins and the level rule still refuses.
select is(pg_temp.join('bus300','718202'),'{"status":"ineligible"}'::jsonb,'a 300 level student keeps today''s refusal');
select is(pg_temp.join('bus100','718202')->>'status','ok','a student of any department joins');
select is(pg_temp.notice('bus100'),
  '{"status":"joined","eventId":"d0de0000-0000-4000-8000-000000000002","title":"Orientation quiz","phase":"lobby","recheckAfter":20,"staff":null}'::jsonb,
  'and their card opens it');

-- Staff are unchanged: staff from another department still collect prizes once the Accounting quiz has ended.
insert into private.orientation_staff(event_id,user_id,added_by)
  values('d0de0000-0000-4000-8000-000000000001',pg_temp.uid('bus300'),pg_temp.uid('acc100'));
insert into private.orientation_winners(event_id,player_id,prize,prize_name,claim_code)
  select event_id,id,1,'Book voucher','K7P3XM' from private.orientation_players
  where event_id = 'd0de0000-0000-4000-8000-000000000001' and user_id = pg_temp.uid('acc100');
update private.orientation_events set phase = 'ended',winners_finalized = true where id = 'd0de0000-0000-4000-8000-000000000001';
select is(pg_temp.notice('bus300'),
  '{"status":"none","recheckAfter":20,"staff":{"eventId":"d0de0000-0000-4000-8000-000000000001","title":"Accounting quiz"}}'::jsonb,
  'staff from another department collect the Accounting quiz''s prizes');

-- Practice quizzes are unchanged: every department and level joins, and discovery never shows them.
update private.orientation_events set phase = 'lobby',pin = '718203' where id = 'd0de0000-0000-4000-8000-000000000003';
select is(pg_temp.join('bus300','718203')->>'status','ok','a practice quiz admits every department and level');
update private.orientation_events set phase = 'off' where id = 'd0de0000-0000-4000-8000-000000000002';
select is(pg_temp.notice('acc200'),'{"status":"none","recheckAfter":300,"staff":null}'::jsonb,
  'with no official quiz open, a practice lobby never reaches the Dashboard');

select * from finish();
rollback;
