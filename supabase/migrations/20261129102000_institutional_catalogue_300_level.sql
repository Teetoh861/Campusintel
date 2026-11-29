-- The owner's 300 Level First Semester courses (28 Nov 2026) for Insurance and Taxation, with the codes and titles she
-- gave. Business Administration's 300 Level First Semester set (20261020100000) is unchanged. Not here yet: ACC-CM307,
-- LAG-TAX317, TAX-CM311, TAX-CM315 and TAX-CM323 (titles to follow) and Finance (list to follow).
-- ACS211 and ACS213 are catalogue courses of their own, beside LAG-ACS211 and LAG-ACS213 (EST, 28 Nov 2026); ACS213 takes
-- a copy of LAG-ACS213's materials (20261129105700). TAX-CM313 is already a catalogue course (Accounting, 200 Level) and
-- now applies to Taxation 300 Level too. The catalogue has no units, so none is recorded. Content links come later: the
-- INS301, INS303, ACS213 and INS305 banks each link their catalogue course; the rest have no materials yet.
do $$
declare
  v_insurance uuid;
  v_taxation uuid;
  v_level uuid;
  v_period uuid;
begin
  select id into strict v_insurance from public.departments where key = 'insurance' and is_active;
  select id into strict v_taxation from public.departments where key = 'taxation' and is_active;
  select id into strict v_level from public.academic_levels where key = '300-level' and is_active;
  select id into strict v_period from public.academic_periods where key = 'first-semester' and is_active;

  -- Refuse, rather than merge or rename, a code or reserved identity that already exists, and a TAX-CM313 that is not
  -- the catalogue's course.
  if exists (
    select 1 from public.institutional_courses
    where course_code in ('ACS317', 'INS301', 'INS311', 'INS303', 'INS305', 'INS307', 'FIN313', 'ACS211', 'ACS213',
        'ACS313', 'ACC-CM301')
       or id between '50000000-0000-4000-8000-000000000155' and '50000000-0000-4000-8000-000000000165'
  ) then
    raise exception 'A 300 Level course code or reserved UUID already exists; resolve identity conflicts explicitly';
  end if;
  if not exists (select 1 from public.institutional_courses where id = '50000000-0000-4000-8000-000000000021'
      and course_code = 'TAX-CM313' and display_title = 'Business Law I (Mercantile Law)') then
    raise exception 'Expected the catalogue''s TAX-CM313 Business Law I (Mercantile Law)';
  end if;
  if exists (select 1 from public.course_applicability
      where (department_id = v_insurance or department_id = v_taxation) and academic_level_id = v_level) then
    raise exception 'Insurance or Taxation already has 300 Level courses; review catalogue drift';
  end if;

  insert into public.institutional_courses (id, course_code, display_title, repository_course_id, is_free)
  values
    ('50000000-0000-4000-8000-000000000155', 'ACS317', 'Business Statistics II', null, false),
    ('50000000-0000-4000-8000-000000000156', 'INS301', 'Risk Management I', null, false),
    ('50000000-0000-4000-8000-000000000157', 'INS311', 'Insurance Products Development', null, false),
    ('50000000-0000-4000-8000-000000000158', 'INS303', 'Property & Pecuniary Insurance I', null, false),
    ('50000000-0000-4000-8000-000000000159', 'INS305', 'Liability Insurance', null, false),
    ('50000000-0000-4000-8000-000000000160', 'INS307', 'Motor Insurance', null, false),
    ('50000000-0000-4000-8000-000000000161', 'FIN313', 'Financial Management', null, false),
    ('50000000-0000-4000-8000-000000000162', 'ACS211', 'Pension Administration', null, false),
    ('50000000-0000-4000-8000-000000000163', 'ACS213', 'Mathematics of Business', null, false),
    ('50000000-0000-4000-8000-000000000164', 'ACS313', 'Research Methodology', null, false),
    ('50000000-0000-4000-8000-000000000165', 'ACC-CM301', 'Financial Reporting I', null, false);

  -- Insurance, 300 Level, First Semester: the ten courses in her order.
  insert into public.course_applicability (institutional_course_id, department_id, academic_level_id, academic_period_id)
  select id, v_insurance, v_level, v_period from public.institutional_courses
  where id between '50000000-0000-4000-8000-000000000155' and '50000000-0000-4000-8000-000000000164';

  -- Taxation, 300 Level, First Semester: ACC-CM301 and TAX-CM313.
  insert into public.course_applicability (institutional_course_id, department_id, academic_level_id, academic_period_id)
  values ('50000000-0000-4000-8000-000000000165', v_taxation, v_level, v_period),
    ('50000000-0000-4000-8000-000000000021', v_taxation, v_level, v_period);

  if (select array_agg(c.course_code order by c.course_code) from public.course_applicability a
      join public.institutional_courses c on c.id = a.institutional_course_id
      where a.department_id = v_insurance and a.academic_level_id = v_level and a.academic_period_id = v_period)
      is distinct from array['ACS211', 'ACS213', 'ACS313', 'ACS317', 'FIN313', 'INS301', 'INS303', 'INS305', 'INS307',
        'INS311']::text[]
    or (select array_agg(c.course_code order by c.course_code) from public.course_applicability a
      join public.institutional_courses c on c.id = a.institutional_course_id
      where a.department_id = v_taxation and a.academic_level_id = v_level and a.academic_period_id = v_period)
      is distinct from array['ACC-CM301', 'TAX-CM313']::text[] then
    raise exception 'The 300 Level First Semester courses for Insurance and Taxation are not exactly the owner''s list';
  end if;
end
$$;
