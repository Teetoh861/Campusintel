-- Owner, 3 Dec 2026: Finance 200L First Semester also takes LAG-ACS213.
-- Keep its existing identity and material; LAG-BUA210 and ACS213 remain separate copies.
do $$
declare
  v_course uuid;
  v_finance uuid;
  v_level uuid;
  v_period uuid;
begin
  select c.id into strict v_course
  from public.institutional_courses c
  join public.courses r on r.id = c.repository_course_id
  where c.course_code = 'LAG-ACS213' and c.display_title = 'Mathematics for Business'
    and r.content_key = 'mathematics-business' and not c.is_free;
  select id into strict v_finance from public.departments where key = 'finance' and is_active;
  select id into strict v_level from public.academic_levels where key = '200-level' and is_active;
  select id into strict v_period from public.academic_periods where key = 'first-semester' and is_active;

  if exists (select 1 from public.course_applicability
      where institutional_course_id = v_course and department_id = v_finance) then
    raise exception 'LAG-ACS213 already applies to Finance; review catalogue drift';
  end if;

  insert into public.course_applicability
    (institutional_course_id, department_id, academic_level_id, academic_period_id)
  values (v_course, v_finance, v_level, v_period);
end
$$;
