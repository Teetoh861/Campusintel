-- supabase/migrations/20261129101900_campus_bot_calculation_batch_2.sql
-- Ready Materials batch 2 (owner, 28 Nov 2026): seven of the nine courses its banks created (20261129100000-100800) have
-- calculation questions, so their exams run 40 minutes, the owner's length for a bank with calculation questions
-- (scripts/managed-content/official-banks/decisions.cjs). Campus Bot checks a calculation course's explanations before
-- anyone sees them, as it does every other 40-minute course's, so each becomes one exactly as
-- public.admin_set_campus_bot_course makes a course one: the flag, and no explanation kept that was never checked.
-- ACC-CM203 and LAG-EHR213 have no calculation questions, and ENT211's new bank has none either. The team can change
-- the flag afterwards with `campus-bot-course`.
insert into private.campus_bot_courses (course_id, calculation, updated_by)
  select id, true, 'migration:20261129101900' from public.courses
  where content_key in ('economics-insurance', 'law-tort', 'life-assurance', 'insurance-broking', 'labour-history',
    'principles-economics', 'business-law-1-mercantile-law')
  on conflict (course_id) do update set calculation = true, updated_at = now(), updated_by = excluded.updated_by;

delete from private.campus_bot_explanations
  where course_id in (select id from public.courses where content_key in ('economics-insurance', 'law-tort',
      'life-assurance', 'insurance-broking', 'labour-history', 'principles-economics', 'business-law-1-mercantile-law'))
    and state = 'done' and outcome = 'explained' and not checked;

do $$
begin
  if (select count(*) from private.campus_bot_courses b join public.courses c on c.id = b.course_id
      where b.calculation and c.content_key in ('economics-insurance', 'law-tort', 'life-assurance', 'insurance-broking',
        'labour-history', 'principles-economics', 'business-law-1-mercantile-law')) <> 7 then
    raise exception 'Ready Materials batch 2: the seven calculation courses are not all calculation courses';
  end if;
end
$$;
