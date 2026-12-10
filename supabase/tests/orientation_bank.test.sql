-- Orientation question bank (20261210083000): only operators load it or create a quiz from it; a load replaces the
-- whole bank or nothing; the draw over many draws; creating is refused while an official quiz is in its lobby or live;
-- the department is set as private.orientation_set_department sets it; and a bank-made quiz is exactly what importing
-- its own pack gives.
begin;
select no_plan();

-- The boundary.
select has_table('private','orientation_bank','the bank is one private table');
select ok((select relrowsecurity from pg_class where oid = 'private.orientation_bank'::regclass),'the bank has row security');
select ok(not has_table_privilege(r,'private.orientation_bank','SELECT,INSERT,UPDATE,DELETE'),r || ' cannot read or write the bank')
  from unnest(array['anon','authenticated','service_role']) r;
select ok(has_function_privilege('authenticated',f,'EXECUTE') and not has_function_privilege('anon',f,'EXECUTE')
  and not has_function_privilege('service_role',f,'EXECUTE'),f || ' is for signed-in accounts, and checks the operator inside')
  from unnest(array['public.orientation_bank_load(jsonb)','public.orientation_bank_create(uuid)']) f;
select ok(not has_function_privilege(r,'private.orientation_bank_draw(text)','EXECUTE'),r || ' cannot call the draw')
  from unnest(array['anon','authenticated','service_role']) r;
select ok(p.prosecdef and p.proconfig = array['search_path=""'],p.oid::regprocedure::text || ' runs as its owner with an empty search path')
  from pg_proc p where p.proname in ('orientation_bank_load','orientation_bank_create','orientation_bank_draw');
select is((select count(*)::integer from pg_proc where proname like 'orientation\_bank%'),3,'three bank functions, no copies elsewhere');
select is((select count(*)::integer from private.orientation_bank),0,'the migration loads no questions');

-- An operator and a student, each with a live session and a complete profile.
create temporary table who(tag text primary key,user_id uuid not null,session_id uuid not null);
insert into who values
  ('host','ba4c0000-0000-4000-8000-000000000001','ca4c0000-0000-4000-8000-000000000001'),
  ('student','ba4c0000-0000-4000-8000-000000000002','ca4c0000-0000-4000-8000-000000000002');
insert into auth.users(id,email,email_confirmed_at) select user_id,'quiz-bank-' || tag || '@example.test',now() from who;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from who;
update public.profiles p set first_name = 'Bank',department_id = '10000000-0000-4000-8000-000000000001',
  academic_level_id = '20000000-0000-4000-8000-000000000001',academic_period_id = '30000000-0000-4000-8000-000000000001',
  selection_confirmed_at = clock_timestamp() from who w where p.id = w.user_id;
update public.profiles set role = 'operator' where id = (select user_id from who where tag = 'host');
create function pg_temp.act(p_tag text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text
    from who where tag = p_tag),true);
end $$;
create function pg_temp.department(p_key text) returns uuid language sql stable as $$ select id from public.departments where key = p_key $$;

-- A synthetic bank: 22 general questions (UNILAG 5, Lagos 4, Nigeria 4, Africa 3, World 3, Entertainment 3), 3 CampusIntell,
-- openers for Accounting (2), Finance (1) and one shared by seven departments (EHRM has none), department questions for
-- Accounting (3, plus one shared with Finance), Finance (1) and Taxation (1). Some keep their order or their first option.
create temporary table bank_rows(key text primary key,grp text not null,departments text[],correct integer not null,ord text not null);
insert into bank_rows values
  ('u1','unilag',null,0,'shuffle'),('u2','unilag',null,1,'shuffle'),('u3','unilag',null,2,'shuffle'),('u4','unilag',null,3,'shuffle'),
  ('u5','unilag',null,1,'keep'),('l1','lagos',null,0,'firstFixed'),('l2','lagos',null,2,'firstFixed'),('l3','lagos',null,3,'shuffle'),
  ('l4','lagos',null,0,'shuffle'),('n1','nigeria',null,3,'keep'),('n2','nigeria',null,0,'shuffle'),('n3','nigeria',null,1,'shuffle'),
  ('n4','nigeria',null,2,'shuffle'),('a1','africa',null,1,'firstFixed'),('a2','africa',null,2,'shuffle'),('a3','africa',null,3,'shuffle'),
  ('w1','world',null,2,'keep'),('w2','world',null,0,'shuffle'),('w3','world',null,1,'shuffle'),('e1','entertainment',null,3,'shuffle'),
  ('e2','entertainment',null,0,'shuffle'),('e3','entertainment',null,2,'shuffle'),('c1','campusintell',null,0,'shuffle'),
  ('c2','campusintell',null,3,'firstFixed'),('c3','campusintell',null,1,'shuffle'),
  ('o-acc-1','opener','{accounting}',2,'shuffle'),('o-acc-2','opener','{accounting}',0,'keep'),('o-fin','opener','{finance}',3,'shuffle'),
  ('o-msa','opener','{accounting,business-administration,actuarial-science,taxation,insurance,procurement,finance}',1,'shuffle'),
  ('d-acc-1','department','{accounting}',0,'shuffle'),('d-acc-2','department','{accounting}',1,'shuffle'),
  ('d-acc-3','department','{accounting}',3,'shuffle'),('d-shared','department','{accounting,finance}',2,'shuffle'),
  ('d-fin-1','department','{finance}',0,'shuffle'),('d-tax-1','department','{taxation}',1,'shuffle');
-- The bank file, in key order; a general order and answer place can be forced on every general question.
create function pg_temp.bank(p_where text default 'true',p_general_order text default null,p_general_correct integer default null)
returns jsonb language plpgsql as $$
declare result jsonb;
begin
  execute format($sql$select jsonb_build_object('version',1,'questions',jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key',key,'group',grp,
      'departments',to_jsonb(departments),'prompt','Local bank check ' || key || '?','options',(select jsonb_agg(jsonb_build_object(
        'text','Option ' || o || ' of ' || key,'correct',o - 1 = c) order by o) from generate_series(1,4) o),'order',ord)) order by key collate "C"))
    from (select key,grp,departments,case when general then coalesce(%L::integer,correct) else correct end as c,
      case when general then coalesce(%L,ord) else ord end as ord
      from (select *,grp in ('unilag','lagos','nigeria','africa','world','entertainment') as general from bank_rows) r where %s) x$sql$,
    p_general_correct,p_general_order,p_where) into result;
  return result;
end $$;
create function pg_temp.number(p_key text) returns integer language sql stable as $$
  select count(*)::integer from bank_rows where key collate "C" <= p_key collate "C" $$;
create function pg_temp.changed(p_key text,p_patch jsonb,p_drop text default '') returns jsonb language sql as $$
  select jsonb_set(b,'{questions}',(select jsonb_agg(case when q->>'key' = p_key then (q || p_patch) - p_drop else q end order by n)
    from jsonb_array_elements(b->'questions') with ordinality x(q,n))) from (select pg_temp.bank() b) s $$;

-- Only operators load it or create from it.
select pg_temp.act('student');
select throws_ok($$select public.orientation_bank_load(pg_temp.bank())$$,'42501','Operator authorization required','a student cannot load the bank');
select throws_ok($$select public.orientation_bank_create(pg_temp.department('accounting'))$$,'42501','Operator authorization required',
  'a student cannot create a quiz from it');
select set_config('request.jwt.claims','',true);
select throws_ok($$select public.orientation_bank_load(pg_temp.bank())$$,'42501',null,'nor can a request with no session');
select throws_ok($$select public.orientation_bank_create(pg_temp.department('accounting'))$$,'42501',null,'and nor can it create');
select is((select count(*)::integer from private.orientation_bank),0,'nothing was loaded');

-- The operator loads it: a summary of counts, no question text.
select pg_temp.act('host');
create temporary table loaded as select public.orientation_bank_load(pg_temp.bank()) as summary;
select is((select summary->'questions' from loaded),'35'::jsonb,'35 questions loaded');
select is((select summary->'groups' from loaded),'{"unilag":5,"lagos":4,"nigeria":4,"africa":3,"world":3,"entertainment":3,"campusintell":3,"opener":4,"department":6}'::jsonb,
  'counted by group');
select is((select x from loaded,jsonb_array_elements(summary->'departments') x where x->>'name' = 'Accounting'),
  '{"name":"Accounting","openers":3,"questions":4}'::jsonb,'Accounting: three openers, four department questions');
select is((select x from loaded,jsonb_array_elements(summary->'departments') x where x->>'name' = 'EHRM'),
  '{"name":"EHRM","openers":0,"questions":0}'::jsonb,'EHRM: none of either');
select is((select jsonb_array_length(summary->'departments') from loaded),(select count(*)::integer from public.departments where is_active),
  'one line per active department');
select is((select count(*)::integer from private.orientation_bank),35,'35 rows in the bank');
select is((select to_jsonb(b) from private.orientation_bank b where key = 'o-msa'),jsonb_build_object('key','o-msa','bank_group','opener',
  'departments',array['accounting','business-administration','actuarial-science','taxation','insurance','procurement','finance'],
  'prompt','Local bank check o-msa?','options','["Option 1 of o-msa","Option 2 of o-msa","Option 3 of o-msa","Option 4 of o-msa"]'::jsonb,
  'correct',1,'option_order','shuffle'),'a row keeps its group, departments, prompt, options in order, correct place and order');
create temporary table fingerprint as select md5(string_agg(to_jsonb(b)::text,'' order by key)) as value from private.orientation_bank b;

-- Every refusal names a question number at most, and leaves the bank as it was.
create temporary table cases(label text primary key,bank jsonb not null,message text not null);
insert into cases values
  ('not an object','[]','Invalid question bank'),
  ('version 2',jsonb_set(pg_temp.bank(),'{version}','2'),'Invalid question bank'),
  ('an extra field',pg_temp.bank() || '{"title":"Bank"}','Invalid question bank'),
  ('no questions',jsonb_set(pg_temp.bank(),'{questions}','[]'),'A bank has 1 to 1000 questions'),
  ('three options',pg_temp.bank() #- '{questions,0,options,3}','Question 1: four options are required'),
  ('two correct',jsonb_set(pg_temp.bank(),'{questions,0,options,0,correct}','true'),'Question 1: exactly one option must be correct'),
  ('a repeated option',jsonb_set(pg_temp.bank(),'{questions,0,options,3,text}','"Option 1 of a1"'),'Question 1: the four options must be different'),
  ('an option field',jsonb_set(pg_temp.bank(),'{questions,0,options,2,hint}','"x"'),'Question 1: check its options'),
  ('a long option',jsonb_set(pg_temp.bank(),'{questions,0,options,2,text}',to_jsonb(repeat('o',121))),'Question 1: check its options'),
  ('an opener without departments',pg_temp.changed('o-acc-1','{}','departments'),
    'Question ' || pg_temp.number('o-acc-1') || ': opener and department questions list their departments'),
  ('a general question with departments',pg_temp.changed('u1','{"departments":["accounting"]}'),
    'Question ' || pg_temp.number('u1') || ': only opener and department questions list departments'),
  ('an unknown department',pg_temp.changed('o-acc-1','{"departments":["accounting","nursing"]}'),
    'Question ' || pg_temp.number('o-acc-1') || ': unknown department key'),
  ('a department twice',pg_temp.changed('d-acc-1','{"departments":["accounting","accounting"]}'),
    'Question ' || pg_temp.number('d-acc-1') || ': check its departments'),
  ('no departments',pg_temp.changed('d-acc-1','{"departments":[]}'),'Question ' || pg_temp.number('d-acc-1') || ': check its departments'),
  ('a department number',pg_temp.changed('d-acc-1','{"departments":[1]}'),'Question ' || pg_temp.number('d-acc-1') || ': check its departments'),
  ('an unknown group',pg_temp.changed('u1','{"group":"Unilag"}'),'Question ' || pg_temp.number('u1') || ': check its group'),
  ('an unknown order',pg_temp.changed('u1','{"order":"random"}'),'Question ' || pg_temp.number('u1') || ': check its order'),
  ('a question field',pg_temp.changed('u1','{"answer":0}'),'Question ' || pg_temp.number('u1') || ': check its fields'),
  ('a control character',pg_temp.changed('u1',jsonb_build_object('prompt','Bad' || chr(7) || 'prompt')),'Question ' || pg_temp.number('u1') || ': check its prompt'),
  ('a long prompt',pg_temp.changed('u1',jsonb_build_object('prompt',repeat('p',241))),'Question ' || pg_temp.number('u1') || ': check its prompt'),
  ('an empty key',pg_temp.changed('u1','{"key":"  "}'),'Question ' || pg_temp.number('u1') || ': check its key'),
  ('a repeated key',pg_temp.changed('u2','{"key":"u1"}'),'Question ' || pg_temp.number('u2') || ': another question has the same key'),
  ('a repeated prompt',pg_temp.changed('u2','{"prompt":"LOCAL  bank check   U1?"}'),'Two questions have the same prompt'),
  ('no CampusIntell question',pg_temp.bank($w$grp <> 'campusintell'$w$),
    'A bank needs a CampusIntell question, a question in each general group and nine general questions'),
  ('no World question',pg_temp.bank($w$grp <> 'world'$w$),
    'A bank needs a CampusIntell question, a question in each general group and nine general questions'),
  ('eight general questions',pg_temp.bank($w$not general or key in ('u1','l1','n1','n2','a1','w1','e1','e2')$w$),
    'A bank needs a CampusIntell question, a question in each general group and nine general questions');
select throws_ok(format('select public.orientation_bank_load((select bank from cases where label = %L))',label),'22023',message,
  'refused: ' || label) from cases;
select is((select md5(string_agg(to_jsonb(b)::text,'' order by key)) from private.orientation_bank b),(select value from fingerprint),
  'after every refusal the bank is exactly as loaded');

-- A load replaces the whole bank: nine general questions are enough for any department, even one with no opener.
select is((public.orientation_bank_load(pg_temp.bank($w$not general or key in ('u1','u2','l1','n1','n2','a1','w1','e1','e2')$w$)))->'questions',
  '22'::jsonb,'a smaller bank replaces the whole bank');
select is((select count(*)::integer from private.orientation_bank),22,'only the new bank is left');
select is((select count(*)::integer from generate_series(1,40) n where jsonb_array_length(private.orientation_bank_draw(k)) = 10),40,
  k || ': forty full quizzes from nine general questions') from unnest(array['ehrm','taxation']) k;
select is((public.orientation_bank_load(pg_temp.bank()))->'questions','35'::jsonb,'and the full bank loads again');

-- The draw, 250 times for each of four departments: Accounting (three openers, four department questions), Finance
-- (two, two), Taxation (one, one) and EHRM (none, none).
create temporary table draws(label text,department text,run integer,n integer,key text,grp text,category text,options jsonb,correct integer,
  prompt text,departments text[],ord text,bank_options jsonb,bank_correct integer);
-- Each drawn question with its bank row as it was at that draw.
create function pg_temp.draw_many(p_label text,p_department text,p_runs integer) returns void language plpgsql as $$
declare run integer;
begin
  for run in 1..p_runs loop
    insert into draws select p_label,p_department,run,x.n,x.q->>'key',x.q->>'group',x.q->>'category',x.q->'options',(x.q->>'correct')::integer,
        b.prompt,b.departments,b.option_order,b.options,b.correct
      from jsonb_array_elements(private.orientation_bank_draw(p_department)) with ordinality x(q,n) join private.orientation_bank b on b.key = x.q->>'key';
  end loop;
end $$;
select pg_temp.draw_many('main',k,250) from unnest(array['accounting','finance','taxation','ehrm']) k;
create temporary view quizzes as select label,department,run,count(*) as size,count(distinct key) as keys,count(distinct prompt) as prompts,
    count(*) filter (where grp = 'campusintell') as campusintell,count(*) filter (where grp = 'department') as own,
    count(*) filter (where grp = 'department' and not department = any(departments)) as foreign_own,
    count(*) filter (where grp = 'opener' and n <> 1) as late_openers,
    count(distinct grp) filter (where grp in ('unilag','lagos','nigeria','africa','world','entertainment')) as general_groups,
    count(*) filter (where correct = 0) as a,count(*) filter (where correct = 1) as b,
    count(*) filter (where correct = 2) as c,count(*) filter (where correct = 3) as d
  from draws group by label,department,run;
select is((select count(*)::integer from quizzes where label = 'main'),1000,'1000 draws');
select is((select count(*)::integer from quizzes where label = 'main' and size <> 10),0,'every quiz has ten questions');
select is((select count(*)::integer from quizzes where label = 'main' and (keys <> 10 or prompts <> 10)),0,'no question twice in a quiz');
select is((select count(*)::integer from draws d where d.label = 'main' and d.n = 1 and not
    case when exists(select 1 from private.orientation_bank o where o.bank_group = 'opener' and d.department = any(o.departments))
      then d.grp = 'opener' and d.department = any(d.departments) else d.grp = 'unilag' end),0,
  'question 1 is one of the department''s openers, or a UNILAG question when it has none');
select is((select count(*)::integer from quizzes where label = 'main' and late_openers > 0),0,'no opener after question 1');
select is((select count(*)::integer from quizzes q where label = 'main' and (foreign_own > 0 or own <> least(2,(select count(*)
    from private.orientation_bank b where b.bank_group = 'department' and q.department = any(b.departments))))),0,
  'up to two of the department''s own questions, never another department''s');
select is((select array_agg(distinct own::integer order by own::integer) from quizzes where label = 'main' and department = k),array[n],
  k || ': ' || n || ' department questions in every quiz')
  from (values ('accounting',2),('finance',2),('taxation',1),('ehrm',0)) x(k,n);
select is((select count(*)::integer from quizzes where label = 'main' and campusintell <> 1),0,'one CampusIntell question in every quiz');
select is((select count(*)::integer from quizzes where label = 'main' and general_groups <> 6),0,'every general group in every quiz');
select is((select count(*)::integer from draws where label = 'main' and category <> case when grp in ('unilag','opener','department') then 'orientation'
  when grp = 'campusintell' then 'campusintell' else 'general' end),0,'UNILAG, openers and department questions are orientation; the rest general');
select is((select count(*)::integer from quizzes where label = 'main' and greatest(a,b,c,d) - least(a,b,c,d) > 1),0,
  'every quiz spreads its correct answers over A to D: each letter two or three times');
-- Random, not fixed: each department's openers and own questions all come up, so does every general question, the
-- other nine change places, and answers move between letters.
select is((select count(distinct key)::integer from draws where label = 'main' and department = k and n = 1),n,k || ': ' || n || ' different first questions')
  from (values ('accounting',3),('finance',2),('taxation',1),('ehrm',5)) x(k,n);
select is((select count(distinct key)::integer from draws where label = 'main' and department = k and grp = 'department'),n,
  k || ': all ' || n || ' own questions come up') from (values ('accounting',4),('finance',2)) x(k,n);
select is((select count(distinct key)::integer from draws where label = 'main' and department = 'accounting'
  and grp in ('unilag','lagos','nigeria','africa','world','entertainment')),22,'every general question comes up');
select is((select array_agg(distinct n order by n) from draws where label = 'main' and department = 'accounting' and grp = 'campusintell'),
  array[2,3,4,5,6,7,8,9,10],'the CampusIntell question appears at every place from 2 to 10');
select is((select count(*)::integer from (select key from draws where label = 'main' and ord = 'shuffle' group by key
  having count(*) >= 20 and count(distinct correct) < 2) x),0,'a shuffled question''s answer moves between letters');
select is((select array_agg(distinct correct order by correct) from draws where label = 'main'),array[0,1,2,3],'all four letters are used');

-- The spread under constraints: each answer takes the least-used place it may take. With every general question kept
-- with its answer at A, the other answers avoid A; with every general question's first option fixed and its answer
-- third, no general answer is at A.
select is((public.orientation_bank_load(pg_temp.bank('true','keep',0)))->'questions','35'::jsonb,'a bank whose general answers are all A, kept');
select pg_temp.draw_many('keep',k,150) from unnest(array['accounting','ehrm']) k;
select is((public.orientation_bank_load(pg_temp.bank('true','firstFixed',2)))->'questions','35'::jsonb,
  'a bank whose general questions all keep their first option at A, with the answer third');
select pg_temp.draw_many('first',k,150) from unnest(array['accounting','ehrm']) k;
select is((public.orientation_bank_load(pg_temp.bank()))->'questions','35'::jsonb,'the main bank again');
select is((select count(*)::integer from quizzes where label in ('keep','first') and size <> 10),0,'constrained banks still make full quizzes');
select is((select count(*)::integer from draws where label = 'keep' and ord = 'keep' and grp <> 'opener' and correct <> 0),0,'kept answers stay at A');
select is((select count(*)::integer from draws where label = 'keep' and ord = 'shuffle' and correct = 0),0,'so no shuffled answer goes to A');
select is((select count(*)::integer from draws where label = 'first' and ord = 'firstFixed' and bank_correct <> 0 and correct = 0),0,
  'a first option that is wrong stays wrong at A');
select is((select count(*)::integer from draws d join quizzes q using (label,department,run) where d.ord = 'shuffle'
  and (array[q.a,q.b,q.c,q.d])[d.correct + 1] > least(q.a,q.b,q.c,q.d) + 1),0,
  'in every draw, a shuffled answer sits at a letter used at most once more than the least-used letter');
select is((select count(*)::integer from draws d join quizzes q using (label,department,run) where d.ord = 'firstFixed' and d.bank_correct <> 0
  and (array[q.a,q.b,q.c,q.d])[d.correct + 1] > least(q.b,q.c,q.d) + 1),0,
  'and a firstFixed answer at a letter used at most once more than the least-used of B to D');
select is((select count(*)::integer from quizzes where label = 'first' and department = 'accounting' and a = 0),0,
  'Accounting, with its general answers kept off A: A still gets the shuffled answers');
-- Across all 1,600 draws: every question keeps its four options and its correct answer; keep and firstFixed hold.
select is((select count(*)::integer from draws where (select array_agg(x order by x) from jsonb_array_elements_text(options) x)
    <> (select array_agg(x order by x) from jsonb_array_elements_text(bank_options) x) or options->>correct <> bank_options->>bank_correct),0,
  'every question keeps its four options, and the answer marked correct is its correct one');
select is((select count(*)::integer from draws where ord = 'keep' and (options <> bank_options or correct <> bank_correct)),0,
  'keep questions keep their given order');
select is((select count(*)::integer from draws where ord = 'firstFixed' and options->0 <> bank_options->0),0,'firstFixed questions keep their first option at A');

-- Creating from the bank, as the host page does. Remember what an import leaves alone.
create temporary table untouched as select (select to_jsonb(s) from private.orientation_settings s) as settings,
  (select count(*) from private.orientation_staff) as staff;
create temporary table made as select public.orientation_bank_create(pg_temp.department('accounting')) as state;
select is((select state->>'status' from made),'ok','the host gets the new quiz''s host state');
select is((select jsonb_build_array(state->>'title',state->>'kind',state->>'phase',state->'pin',state->'prizes',state->'staff') from made),
  '["Accounting Orientation Quiz","official","draft",null,[],[]]'::jsonb,'an official draft titled for Accounting, with no PIN, prizes or staff yet');
select is((public.orientation_host_state(null))->>'eventId',(select state->>'eventId' from made),'it is now the newest quiz, the one the host page shows');
select is((select d.key from private.orientation_events e join public.departments d on d.id = e.department_id
  where e.id = (select (state->>'eventId')::uuid from made)),'accounting','the quiz is limited to Accounting');
select is((select jsonb_agg(jsonb_build_array(ordinal,spare) order by ordinal) from private.orientation_questions
  where event_id = (select (state->>'eventId')::uuid from made)),
  '[[1,false],[2,false],[3,false],[4,false],[5,false],[6,false],[7,false],[8,false],[9,false],[10,false]]'::jsonb,'ten main questions, no spares');
select ok((select b.bank_group = 'opener' and 'accounting' = any(b.departments) from private.orientation_questions q
  join private.orientation_bank b on b.prompt = q.prompt where q.event_id = (select (state->>'eventId')::uuid from made) and q.ordinal = 1),
  'question 1 is an Accounting opener');

-- Exactly what importing its own pack gives: the same event (bar its id and time), questions, PIN, prizes, staff and
-- settings, with the department set by private.orientation_set_department.
create temporary table rebuilt as select gen_random_uuid() as id,jsonb_build_object('title',e.title,'kind',e.kind,'questions',
    (select jsonb_agg(jsonb_build_object('category',q.category,'spare',q.spare,'prompt',q.prompt,'options',(select jsonb_agg(jsonb_build_object(
      'text',o.value #>> '{}','correct',o.n - 1 = q.correct) order by o.n) from jsonb_array_elements(q.options) with ordinality o(value,n))) order by q.ordinal)
      from private.orientation_questions q where q.event_id = e.id)) as pack
  from private.orientation_events e where e.id = (select (state->>'eventId')::uuid from made);
select is(public.orientation_import(id,pack),id,'its pack imports as any checked pack') from rebuilt;
select is(private.orientation_set_department((select id from rebuilt),'accounting'),'Accounting Orientation Quiz (draft): Accounting students only',
  'and EST could limit it the usual way');
select is((select to_jsonb(e) - 'id' - 'created_at' from private.orientation_events e where id = (select (state->>'eventId')::uuid from made)),
  (select to_jsonb(e) - 'id' - 'created_at' from private.orientation_events e where id = (select id from rebuilt)),
  'the bank-made event equals the imported one in every column, the import hash and department included');
select is((select jsonb_agg(to_jsonb(q) - 'id' - 'event_id' order by ordinal) from private.orientation_questions q
    where event_id = (select (state->>'eventId')::uuid from made)),
  (select jsonb_agg(to_jsonb(q) - 'id' - 'event_id' order by ordinal) from private.orientation_questions q where event_id = (select id from rebuilt)),
  'and so do its questions');
select is((select jsonb_build_array((select to_jsonb(s) from private.orientation_settings s),(select count(*) from private.orientation_staff))),
  (select jsonb_build_array(settings,staff) from untouched),'settings and staff lists are untouched');
select is((select array_agg(k order by k) from jsonb_object_keys((select state from made)) k),
  (select array_agg(k order by k) from jsonb_object_keys(public.orientation_host_state((select id from rebuilt))) k),'the host state has the same fields');
-- The usual host flow follows: prizes, then Open lobby makes a PIN.
select is((public.orientation_host_command(e,'prizes',null,null,'["Book voucher"]'::jsonb))->'prizes','["Book voucher"]'::jsonb,'prizes save')
  from (select (state->>'eventId')::uuid e from made) x;
select ok((public.orientation_host_command(e,'lobby',null))->>'pin' ~ '^[0-9]{6}$','Open lobby makes a six-digit PIN')
  from (select (state->>'eventId')::uuid e from made) x;

-- Refused while any official quiz is in its lobby or live; nothing is created then.
create temporary table counted as select count(*) as events from private.orientation_events;
select is(public.orientation_bank_create(pg_temp.department('finance')),'{"status":"quiz-open"}'::jsonb,'refused while an official lobby is open');
update private.orientation_events set phase = 'live' where id = (select (state->>'eventId')::uuid from made);
select is(public.orientation_bank_create(pg_temp.department('finance')),'{"status":"quiz-open"}'::jsonb,'and while it is live');
select is((select count(*) from private.orientation_events),(select events from counted),'nothing was created');
update private.orientation_events set phase = 'ended' where id = (select (state->>'eventId')::uuid from made);
update private.orientation_events set phase = 'lobby',pin = '640218' where id = (select id from rebuilt);
select is(public.orientation_bank_create(pg_temp.department('finance')),'{"status":"quiz-open"}'::jsonb,'any official quiz, not only the newest');
update private.orientation_events set phase = 'off' where id = (select id from rebuilt);
insert into private.orientation_events(id,title,kind,phase,import_hash,pin)
  values('da4c0000-0000-4000-8000-000000000001','Practice run','practice','live','local-bank-practice','930174');
select is((public.orientation_bank_create(pg_temp.department('finance')))->>'title','Finance Orientation Quiz',
  'a practice quiz in play, and official quizzes ended, switched off or in draft, do not stop it');
select is((public.orientation_bank_create(pg_temp.department('finance')))->>'phase','draft','another draft can follow a draft');
-- An inactive or unknown department, or no bank, makes nothing.
update public.departments set is_active = false where key = 'insurance';
select is(public.orientation_bank_create(pg_temp.department('insurance')),'{"status":"no-department"}'::jsonb,'an inactive department is refused');
select is(public.orientation_bank_create('10000000-0000-4000-8000-0000000000ff'),'{"status":"no-department"}'::jsonb,'so is an unknown one');
select is(public.orientation_bank_create(null),'{"status":"no-department"}'::jsonb,'and none');
delete from private.orientation_bank;
select is(public.orientation_bank_create(pg_temp.department('finance')),'{"status":"no-bank"}'::jsonb,'with no bank loaded nothing is made');
select is((select count(*) from private.orientation_events),(select events from counted) + 3,'only the practice quiz and the two Finance quizzes are new');
select is((public.orientation_bank_load(pg_temp.bank()))->'questions','35'::jsonb,'the bank loads again');

-- Forty more quizzes through the host path, stored as the import stores them, follow the same rules.
create temporary table more(department text,id uuid);
insert into more select k,(public.orientation_bank_create(pg_temp.department(k))->>'eventId')::uuid
  from unnest(array['accounting','finance','taxation','ehrm']) k,generate_series(1,10);
select is((select count(*)::integer from more m join private.orientation_events e using (id) where e.kind = 'official' and e.phase = 'draft'
  and e.title = (select display_name from public.departments where key = m.department) || ' Orientation Quiz'
  and e.department_id = pg_temp.department(m.department)),40,'forty official drafts, each titled and limited to its department');
select is((select count(*)::integer from (select m.id from more m join private.orientation_questions q on q.event_id = m.id
    join private.orientation_bank b on b.prompt = q.prompt group by m.id,m.department
  having count(*) <> 10 or count(distinct q.prompt) <> 10 or bool_or(q.spare)
    or count(*) filter (where b.bank_group = 'campusintell') <> 1
    or count(distinct b.bank_group) filter (where b.bank_group in ('unilag','lagos','nigeria','africa','world','entertainment')) <> 6
    or bool_or(q.category <> case when b.bank_group in ('unilag','opener','department') then 'orientation'
      when b.bank_group = 'campusintell' then 'campusintell' else 'general' end)
    or bool_or(q.options->>q.correct <> b.options->>b.correct)
    or bool_or(b.bank_group = 'opener' and q.ordinal <> 1)
    or not bool_or(q.ordinal = 1 and case when exists(select 1 from private.orientation_bank o where o.bank_group = 'opener'
      and m.department = any(o.departments)) then b.bank_group = 'opener' and m.department = any(b.departments) else b.bank_group = 'unilag' end)) x),0,
  'each has ten different questions, the right first one, one CampusIntell, every general group and correct answers');

select * from finish();
rollback;
