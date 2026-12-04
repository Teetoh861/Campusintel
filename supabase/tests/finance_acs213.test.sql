-- Finance 200L First Semester uses the existing LAG-ACS213 material and access rules.
begin;
select no_plan();

create function pg_temp.u(n integer) returns uuid language sql immutable as
  $$select ('640b0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
create function pg_temp.s(n integer) returns uuid language sql immutable as
  $$select ('640c0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;
create function pg_temp.c() returns uuid language sql stable as
  $$select id from public.institutional_courses where course_code = 'LAG-ACS213'$$;
create function pg_temp.r() returns uuid language sql stable as
  $$select repository_course_id from public.institutional_courses where id = pg_temp.c()$$;

select is((select count(*)::integer from public.course_applicability a
  join public.departments d on d.id = a.department_id
  join public.academic_levels l on l.id = a.academic_level_id
  join public.academic_periods p on p.id = a.academic_period_id
  where a.institutional_course_id = pg_temp.c() and d.key = 'finance'
    and l.key = '200-level' and p.key = 'first-semester'), 1,
  'LAG-ACS213 applies to Finance 200L First Semester exactly once');
select is((select array_agg(d.key || '/' || l.key || '/' || p.key order by d.key, l.key, p.key)
  from public.course_applicability a join public.departments d on d.id = a.department_id
  join public.academic_levels l on l.id = a.academic_level_id
  join public.academic_periods p on p.id = a.academic_period_id
  where a.institutional_course_id = pg_temp.c()),
  array['actuarial-science/200-level/first-semester', 'finance/200-level/first-semester']::text[],
  'the original Actuarial offering stays and no other LAG-ACS213 offering is added');
select is((select display_title from public.institutional_courses where id = pg_temp.c()),
  'Mathematics for Business', 'Finance uses the existing course title');
select is((select content_key from public.courses where id = pg_temp.r()),
  'mathematics-business', 'Finance uses LAG-ACS213 material without a copy or a changed link');
select is((select is_free from public.institutional_courses where id = pg_temp.c()), false,
  'the existing price classification stays');

-- Give the access fixtures an active first semester, only inside this rolled-back transaction.
update private.academic_terms set resumes_on = (now() at time zone 'Africa/Lagos')::date - 7
  where session_label = '2026/2027'
    and academic_period_id = (select id from public.academic_periods where key = 'first-semester');
create function pg_temp.student(n integer, p_level text, p_grant boolean) returns void language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated',
    'finance-acs213-' || n || '@example.test', 'fixture-only', now(), '{}', '{}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.s(n), pg_temp.u(n), now(), now());
  update public.profiles set first_name = 'Ada',
    department_id = (select id from public.departments where key = 'finance'),
    academic_level_id = (select id from public.academic_levels where key = p_level),
    academic_period_id = (select id from public.academic_periods where key = 'first-semester')
  where id = pg_temp.u(n);
  if p_grant then
    insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, ai_units, created_by)
    values (pg_temp.u(n), 'early_access', now() - interval '1 hour', now() + interval '7 days',
      'uncapped', null, 'finance-acs213-test');
  end if;
end $$;
select pg_temp.student(1, '200-level', true);
select pg_temp.student(2, '200-level', false);
select pg_temp.student(3, '300-level', true);

create temporary view selected_courses with (security_invoker = true) as
select c.* from public.profiles me
join public.course_applicability a on a.department_id = me.department_id
  and a.academic_level_id = me.academic_level_id and a.academic_period_id = me.academic_period_id
join public.institutional_courses c on c.id = a.institutional_course_id
where me.id = auth.uid();
grant select on selected_courses to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(1), 'role', 'authenticated',
  'session_id', pg_temp.s(1))::text, true);
select is((select array_agg(course_code order by course_code) from selected_courses),
  array['ECO201', 'ECO203', 'ENT211', 'FIN-CM209', 'FIN-CM215', 'FIN-CM217',
    'LAG-ACS209', 'LAG-ACS213', 'LAG-FIN203']::text[], 'the saved Finance selection returns exactly nine courses');
select is(public.get_my_course_selection()->>'state', 'locked', 'the Finance selection stays locked');
select throws_ok($sql$update public.profiles set
  academic_level_id = (select id from public.academic_levels where key = '300-level') where id = auth.uid()$sql$,
  'CI423', null, 'the new course does not unlock a student selection');
select is((select reason from public.get_my_course_access(array[pg_temp.c()])), 'own-list',
  'the existing plan opens LAG-ACS213 as an ordinary course on the student list');
select is((select count(*)::integer from public.read_published_managed_content(pg_temp.r()) where kind = 'note'),
  10, 'the Finance student reads all ten existing study guide topics');
select is((select bank_size from public.published_cbt_summary(array[pg_temp.r()])),
  1284, 'the Finance student can practise the existing 1284 questions');

select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(2), 'role', 'authenticated',
  'session_id', pg_temp.s(2))::text, true);
select is((select count(*)::integer from selected_courses where id = pg_temp.c()), 1,
  'the course is also on the Finance list before a plan is active');
select is((select reason from public.get_my_course_access(array[pg_temp.c()])), 'needs-plan',
  'a student without a plan retains the existing access restriction');
select throws_ok($$select * from public.read_published_managed_content(pg_temp.r())$$, 'CI403', null,
  'adding the list row does not grant the study guide without a plan');

select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(3), 'role', 'authenticated',
  'session_id', pg_temp.s(3))::text, true);
select is((select count(*)::integer from selected_courses where id = pg_temp.c()), 0,
  'Finance 300L does not gain LAG-ACS213');
select is((select reason from public.get_my_course_access(array[pg_temp.c()])), 'outside-list',
  'a plan for another Finance level does not grant LAG-ACS213');
select throws_ok($$select * from public.read_published_managed_content(pg_temp.r())$$, 'CI403', null,
  'the study guide stays outside the Finance 300L plan');
reset role;
select * from finish();
rollback;
