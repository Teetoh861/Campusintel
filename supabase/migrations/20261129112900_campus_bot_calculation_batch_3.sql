-- supabase/migrations/20261129112900_campus_bot_calculation_batch_3.sql
-- The final banks of Ready Materials batches 3 and 4 and the home-page pack (owner, 28 Nov 2026), and INS305 from her
-- follow-up pack (29 Nov 2026): 22 of the courses their banks created (20261129103100-105700 and 20261129112700) have
-- calculation questions, so their exams run 40 minutes, the owner's length for a bank with calculation questions
-- (scripts/managed-content/official-banks/decisions.cjs); FIN-CM101 and ACS213 have FIN101's and LAG-ACS213's banks.
-- Campus Bot checks a calculation course's explanations before anyone sees them, as it does every other 40-minute
-- course's, so each becomes one exactly as public.admin_set_campus_bot_course makes a course one: the flag, and no
-- explanation kept that was never checked. ECO205, LAG-EHR121, LAG-EHR210, PUL-CM201, TAX-CM211 and LAG-BUA221 have no
-- calculation questions. The team can change the flag afterwards with `campus-bot-course`.
insert into private.campus_bot_courses (course_id, calculation, updated_by)
  select id, true, 'migration:20261129112900' from public.courses
  where content_key in ('risk-management-1', 'property-pecuniary-insurance-1', 'financial-management',
    'introduction-macroeconomics', 'introduction-human-resource-management', 'human-resource-planning-administration',
    'trade-unions-employers-associations', 'industrial-organisational-behaviour', 'public-sector-human-resource-management',
    'introduction-finance-fin-cm101', 'applications-computer-finance', 'law-banking', 'financial-planning-control',
    'introduction-procurement-1', 'procurement-planning-budgeting', 'project-quality-management-procurement',
    'essentials-supply-chain-management', 'operations-management', 'introduction-taxation-1', 'business-taxation-1',
    'mathematics-business-acs213', 'liability-insurance')
  on conflict (course_id) do update set calculation = true, updated_at = now(), updated_by = excluded.updated_by;

delete from private.campus_bot_explanations
  where course_id in (select id from public.courses where content_key in ('risk-management-1',
      'property-pecuniary-insurance-1', 'financial-management', 'introduction-macroeconomics',
      'introduction-human-resource-management', 'human-resource-planning-administration',
      'trade-unions-employers-associations', 'industrial-organisational-behaviour', 'public-sector-human-resource-management',
      'introduction-finance-fin-cm101', 'applications-computer-finance', 'law-banking', 'financial-planning-control',
      'introduction-procurement-1', 'procurement-planning-budgeting', 'project-quality-management-procurement',
      'essentials-supply-chain-management', 'operations-management', 'introduction-taxation-1', 'business-taxation-1',
      'mathematics-business-acs213', 'liability-insurance'))
    and state = 'done' and outcome = 'explained' and not checked;

do $$
begin
  if (select count(*) from private.campus_bot_courses b join public.courses c on c.id = b.course_id
      where b.calculation and c.content_key in ('risk-management-1', 'property-pecuniary-insurance-1', 'financial-management',
        'introduction-macroeconomics', 'introduction-human-resource-management', 'human-resource-planning-administration',
        'trade-unions-employers-associations', 'industrial-organisational-behaviour',
        'public-sector-human-resource-management', 'introduction-finance-fin-cm101', 'applications-computer-finance',
        'law-banking', 'financial-planning-control', 'introduction-procurement-1', 'procurement-planning-budgeting',
        'project-quality-management-procurement', 'essentials-supply-chain-management', 'operations-management',
        'introduction-taxation-1', 'business-taxation-1', 'mathematics-business-acs213', 'liability-insurance')) <> 22 then
    raise exception 'Ready Materials batch 3: the 22 calculation courses are not all calculation courses';
  end if;
end
$$;
