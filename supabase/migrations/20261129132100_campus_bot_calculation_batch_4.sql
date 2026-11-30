-- supabase/migrations/20261129132100_campus_bot_calculation_batch_4.sql
-- Ready Materials batches 5 and 6 (owner, 29 Nov 2026): all 18 courses their banks created (20261129120000-121700) have
-- calculation questions, so their exams run 40 minutes, the owner's length for a bank with calculation questions
-- (scripts/managed-content/official-banks/decisions.cjs); FIN313 and ACS317 (20261129121800, 121900) have FIN-CM313's and
-- LAG-ACS317's banks. Campus Bot checks a calculation course's explanations before anyone sees them, as it does every other
-- 40-minute course's, so each becomes one exactly as public.admin_set_campus_bot_course makes a course one: the flag, and no
-- explanation kept that was never checked. BUA305's course is one already (20261129112900); the merged banks change no
-- course's flag. The team can change the flag afterwards with `campus-bot-course`.
insert into private.campus_bot_courses (course_id, calculation, updated_by)
  select id, true, 'migration:20261129132100' from public.courses
  where content_key in ('statistics-2', 'research-methods-finance', 'monetary-fiscal-policies',
    'econometrics-finance', 'principles-finance', 'financial-systems-nigeria', 'financial-management-fin-cm313',
    'management-financial-institutions', 'entrepreneurship-finance', 'management-theory',
    'production-operation-management', 'e-commerce', 'business-start-up', 'supply-chain-management',
    'differential-calculus-actuarial-science', 'mathematical-statistics-actuarial-science',
    'introductory-actuarial-finance', 'motor-insurance', 'financial-management-fin313', 'business-statistics-2')
  on conflict (course_id) do update set calculation = true, updated_at = now(), updated_by = excluded.updated_by;

delete from private.campus_bot_explanations
  where course_id in (select id from public.courses where content_key in ('statistics-2', 'research-methods-finance',
      'monetary-fiscal-policies', 'econometrics-finance', 'principles-finance', 'financial-systems-nigeria',
      'financial-management-fin-cm313', 'management-financial-institutions', 'entrepreneurship-finance',
      'management-theory', 'production-operation-management', 'e-commerce', 'business-start-up',
      'supply-chain-management', 'differential-calculus-actuarial-science',
      'mathematical-statistics-actuarial-science', 'introductory-actuarial-finance', 'motor-insurance',
      'financial-management-fin313', 'business-statistics-2'))
    and state = 'done' and outcome = 'explained' and not checked;

do $$
begin
  if (select count(*) from private.campus_bot_courses b join public.courses c on c.id = b.course_id
      where b.calculation and c.content_key in ('statistics-2', 'research-methods-finance',
        'monetary-fiscal-policies', 'econometrics-finance', 'principles-finance', 'financial-systems-nigeria',
        'financial-management-fin-cm313', 'management-financial-institutions', 'entrepreneurship-finance',
        'management-theory', 'production-operation-management', 'e-commerce', 'business-start-up',
        'supply-chain-management', 'differential-calculus-actuarial-science',
        'mathematical-statistics-actuarial-science', 'introductory-actuarial-finance', 'motor-insurance',
        'financial-management-fin313', 'business-statistics-2')) <> 20 then
    raise exception 'Ready Materials batches 5 and 6: the 20 calculation courses are not all calculation courses';
  end if;
end
$$;
