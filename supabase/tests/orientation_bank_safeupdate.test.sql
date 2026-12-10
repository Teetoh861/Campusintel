-- supabase/tests/orientation_bank_safeupdate.test.sql — The question bank loads, and a quiz is made from it, under
-- pg-safeupdate as the hosted API runs every request (20261210084500_orientation_bank_load_safeupdate.sql).
-- Local Supabase's postgres role cannot LOAD shared libraries: reconnect as the local bootstrap role only to load it.
\connect - supabase_admin
load 'safeupdate';
begin;
select no_plan();

create temporary table safeupdate_probe (id integer primary key);
insert into safeupdate_probe values (1);
select throws_ok($$delete from safeupdate_probe$$, '21000', 'DELETE requires a WHERE clause',
  'safeupdate is enforced in this session');

-- An operator with a live session and a complete profile, set up as in orientation_bank.test.sql.
create temporary table who(tag text primary key,user_id uuid not null,session_id uuid not null);
insert into who values ('host','ba4c0000-0000-4000-8000-000000000003','ca4c0000-0000-4000-8000-000000000003');
insert into auth.users(id,email,email_confirmed_at) select user_id,'quiz-bank-safeupdate-' || tag || '@example.test',now() from who;
insert into auth.sessions(id,user_id,created_at,updated_at) select session_id,user_id,now(),now() from who;
update public.profiles p set first_name = 'Bank',department_id = '10000000-0000-4000-8000-000000000001',
  academic_level_id = '20000000-0000-4000-8000-000000000001',academic_period_id = '30000000-0000-4000-8000-000000000001',
  selection_confirmed_at = clock_timestamp() from who w where p.id = w.user_id;
update public.profiles set role = 'operator' where id = (select user_id from who where tag = 'host');
create function pg_temp.act(p_tag text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims',(select jsonb_build_object('sub',user_id,'session_id',session_id,'role','authenticated')::text
    from who where tag = p_tag),true);
end $$;

-- Two valid banks with no question in common: nine general questions covering every general group, a CampusIntell
-- question, an Accounting opener and two Accounting questions, each keyed and worded by its load.
create temporary table bank_rows(key text primary key,grp text not null,departments text[],correct integer not null,ord text not null);
insert into bank_rows values
  ('u1','unilag',null,0,'shuffle'),('u2','unilag',null,1,'keep'),('l1','lagos',null,2,'firstFixed'),('n1','nigeria',null,3,'shuffle'),
  ('n2','nigeria',null,0,'shuffle'),('a1','africa',null,1,'shuffle'),('w1','world',null,2,'shuffle'),('e1','entertainment',null,3,'shuffle'),
  ('e2','entertainment',null,0,'shuffle'),('c1','campusintell',null,1,'shuffle'),('o-acc','opener','{accounting}',2,'shuffle'),
  ('d-acc-1','department','{accounting}',3,'shuffle'),('d-acc-2','department','{accounting}',0,'shuffle');
create temporary table banks(label text primary key,bank jsonb not null);
insert into banks select label,jsonb_build_object('version',1,'questions',jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'key',label || '-' || key,'group',grp,'departments',to_jsonb(departments),'prompt','Safeupdate check ' || label || ' ' || key || '?',
    'options',(select jsonb_agg(jsonb_build_object('text','Option ' || o || ' of ' || label || ' ' || key,'correct',o - 1 = correct) order by o)
      from generate_series(1,4) o),'order',ord)) order by key))
  from bank_rows,unnest(array['first','second']) label group by label;
-- Each load's questions as the bank stores them: key, prompt and options in order.
create function pg_temp.rows_of(p_label text) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_array(q->>'key',q->>'prompt',(select jsonb_agg(o->'text' order by n)
    from jsonb_array_elements(q->'options') with ordinality x(o,n))) order by q->>'key')
  from banks,jsonb_array_elements(bank->'questions') q where label = p_label $$;
create function pg_temp.stored() returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_array(key,prompt,options) order by key) from private.orientation_bank $$;
create temporary table chosen as select id from public.departments where key = 'accounting' and is_active;
select is((select count(*)::integer from chosen),1,'Accounting is an active department');
create temporary table outcome(step text primary key,result jsonb);
grant select on banks,chosen to authenticated;
grant insert,select on outcome to authenticated;

-- As the API calls them: the operator's own session, in the authenticated role.
select pg_temp.act('host');
set local role authenticated;
insert into outcome select 'first load',public.orientation_bank_load(bank) from banks where label = 'first';
reset role;
create temporary table after_first as select pg_temp.stored() as stored;
set local role authenticated;
insert into outcome select 'second load',public.orientation_bank_load(bank) from banks where label = 'second';
insert into outcome select 'create',public.orientation_bank_create(id) from chosen;
reset role;

select is((select result->'questions' from outcome where step = 'first load'),'13'::jsonb,'the first load succeeds under safeupdate');
select is((select stored from after_first),pg_temp.rows_of('first'),'and the bank then holds the first load''s questions');
select is((select result->'questions' from outcome where step = 'second load'),'13'::jsonb,'a second load succeeds under safeupdate');
select is(pg_temp.stored(),pg_temp.rows_of('second'),'and replaces the first: the bank holds only the second load''s questions');
select is((select result->>'status' from outcome where step = 'create'),'ok','a quiz is created from the bank under safeupdate');
select is((select d.key from private.orientation_events e join public.departments d on d.id = e.department_id
  where e.id = (select (result->>'eventId')::uuid from outcome where step = 'create')),'accounting',
  'the new quiz is limited to Accounting');
select is((select count(*)::integer from private.orientation_questions q join private.orientation_bank b on b.prompt = q.prompt
  where q.event_id = (select (result->>'eventId')::uuid from outcome where step = 'create')),10,
  'its ten questions come from the second load');

select * from finish();
rollback;
