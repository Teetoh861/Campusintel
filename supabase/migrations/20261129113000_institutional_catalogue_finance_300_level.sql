-- The owner's Finance 300 Level First Semester courses (29 Nov 2026), with the codes and titles of her Ready Materials
-- batch 5 and 6 INDEX files: the full list, she confirmed. Her order: batch 5's four, then batch 6's five. The catalogue
-- has no units, so none is recorded. Content links come later: each course's bank (20261129120000-120800) creates its
-- course and links its catalogue course here.
do $$
declare
  v_finance uuid;
  v_level uuid;
  v_period uuid;
begin
  select id into strict v_finance from public.departments where key = 'finance' and is_active;
  select id into strict v_level from public.academic_levels where key = '300-level' and is_active;
  select id into strict v_period from public.academic_periods where key = 'first-semester' and is_active;

  -- Refuse, rather than merge or rename, a code or reserved identity that already exists.
  if exists (
    select 1 from public.institutional_courses
    where course_code in ('LAG-ACS317', 'LAG-FIN321', 'LAG-FIN341', 'LAG-FIN343', 'FIN-CM303', 'FIN-CM305', 'FIN-CM313',
        'FIN-CM315', 'FIN-CM317')
       or id between '50000000-0000-4000-8000-000000000166' and '50000000-0000-4000-8000-000000000174'
  ) then
    raise exception 'A Finance 300 Level course code or reserved UUID already exists; resolve identity conflicts explicitly';
  end if;
  if exists (select 1 from public.course_applicability where department_id = v_finance and academic_level_id = v_level) then
    raise exception 'Finance already has 300 Level courses; review catalogue drift';
  end if;

  insert into public.institutional_courses (id, course_code, display_title, repository_course_id, is_free)
  values
    ('50000000-0000-4000-8000-000000000166', 'LAG-ACS317', 'Statistics II', null, false),
    ('50000000-0000-4000-8000-000000000167', 'LAG-FIN321', 'Research Methods for Finance', null, false),
    ('50000000-0000-4000-8000-000000000168', 'LAG-FIN341', 'Monetary and Fiscal Policies', null, false),
    ('50000000-0000-4000-8000-000000000169', 'LAG-FIN343', 'Econometrics for Finance', null, false),
    ('50000000-0000-4000-8000-000000000170', 'FIN-CM303', 'Principles of Finance', null, false),
    ('50000000-0000-4000-8000-000000000171', 'FIN-CM305', 'Financial Systems in Nigeria', null, false),
    ('50000000-0000-4000-8000-000000000172', 'FIN-CM313', 'Financial Management', null, false),
    ('50000000-0000-4000-8000-000000000173', 'FIN-CM315', 'Management of Financial Institutions', null, false),
    ('50000000-0000-4000-8000-000000000174', 'FIN-CM317', 'Entrepreneurship of Finance', null, false);

  -- Finance, 300 Level, First Semester: the nine courses.
  insert into public.course_applicability (institutional_course_id, department_id, academic_level_id, academic_period_id)
  select id, v_finance, v_level, v_period from public.institutional_courses
  where id between '50000000-0000-4000-8000-000000000166' and '50000000-0000-4000-8000-000000000174';

  if (select array_agg(c.course_code order by c.course_code) from public.course_applicability a
      join public.institutional_courses c on c.id = a.institutional_course_id
      where a.department_id = v_finance and a.academic_level_id = v_level and a.academic_period_id = v_period)
      is distinct from array['FIN-CM303', 'FIN-CM305', 'FIN-CM313', 'FIN-CM315', 'FIN-CM317', 'LAG-ACS317', 'LAG-FIN321',
        'LAG-FIN341', 'LAG-FIN343']::text[] then
    raise exception 'The Finance 300 Level First Semester courses are not exactly the owner''s list';
  end if;
end
$$;
