// scripts/managed-content/campus-bot-calculation.cjs — The final pack's new 40-minute course is a calculation course for
// Campus Bot, as every course whose exam runs 40 minutes is (lib/campus-bot/calculation-courses.test.cjs): BUA313, whose bank
// has calculation questions (official-banks/decisions.cjs). It becomes one exactly as public.admin_set_campus_bot_course makes
// a course one: the flag, and no explanation kept that was never checked. LAG-EHR215 runs 30 minutes. Its own migration,
// after the bank that creates the course (20261130123000); a rollback removes the setting it wrote. ACS-CM207, ACS207's copy
// (owner, 1 Dec 2026), runs 40 minutes as ACS207 does and becomes one the same way, in a migration of its own after the bank
// copy that creates its course (20261201110000). ACC-CM301 and ACC-CM307 (the owner's update of 13 Dec 2026), whose banks
// have calculation questions, run 40 minutes and become ones the same way, in one migration after both banks that create
// their courses (20261215110400, 20261215110700); EHR303 runs 30 minutes. Part A of the rest of that update flags ACC-CM303
// and LAG-PRM109, LAG-BUA111's copy, the same way, each after the bank that creates its course (update-13dec-a-config.cjs).
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const CALCULATION_MIGRATION = '20261130123200_campus_bot_calculation_final_pack.sql'

/** Each migration: the courses it flags (by content key), its function, the words its migration and test use and, for a
 *  layer after the 10 Dec pack, the update it belongs to (see calculationOutputs). */
const LAYERS = [
  { migration: CALCULATION_MIGRATION, test: 'campus_bot_calculation_final_pack.test.sql', fn: 'private.campus_bot_calculation_final_pack',
    courses: ['innovation-management'], name: 'final pack', subject: 'BUA313',
    about: [
      "-- The owner's final pack (30 Nov 2026): BUA313's bank (20261130123000) has calculation questions, so its exam runs 40",
      "-- minutes, the owner's length for a bank with calculation questions (scripts/managed-content/official-banks/decisions.cjs).",
      "-- Campus Bot checks a calculation course's explanations before anyone sees them, as it does every other 40-minute",
      "-- course's, so it becomes one exactly as public.admin_set_campus_bot_course makes a course one: the flag, and no",
      "-- explanation kept that was never checked. LAG-EHR215's exam runs 30 minutes. The team can change the flag afterwards with",
      '-- `campus-bot-course`.'],
    lead: "BUA313, the final pack's 40-minute course," },
  { migration: '20261201110100_campus_bot_calculation_acs_cm207.sql', test: 'campus_bot_calculation_acs_cm207.test.sql',
    fn: 'private.campus_bot_calculation_acs_cm207', courses: ['economics-insurance-acs-cm207'], name: 'ACS-CM207', subject: 'ACS-CM207',
    about: [
      '-- ACS-CM207 is ACS207 under another code (owner, 1 Dec 2026). Its bank copy (20261201110000) is ACS207\'s, whose calculation',
      "-- questions make its exam run 40 minutes, the owner's length for a bank with calculation questions",
      "-- (scripts/managed-content/official-banks/decisions.cjs), as ACS207's does. Campus Bot checks a calculation course's",
      "-- explanations before anyone sees them, as it does ACS207's, so it becomes one exactly as public.admin_set_campus_bot_course",
      '-- makes a course one: the flag, and no explanation kept that was never checked. The team can change the flag afterwards',
      '-- with `campus-bot-course`.'],
    lead: "ACS-CM207, ACS207's copy, which runs 40 minutes as ACS207 does," },
  { migration: '20261215111000_campus_bot_calculation_new_courses_13dec.sql', test: 'campus_bot_calculation_new_courses_13dec.test.sql',
    fn: 'private.campus_bot_calculation_new_courses_13dec', courses: ['financial-reporting-1', 'auditing-assurance-1'],
    name: 'ACC-CM301 and ACC-CM307', subject: 'ACC-CM301 and ACC-CM307', batch: 'update-2026-12-13',
    about: [
      "-- The owner's update of 13 Dec 2026: ACC-CM301's and ACC-CM307's banks (20261215110400, 20261215110700) have calculation",
      "-- questions, so their exams run 40 minutes, the owner's length for a bank with calculation questions",
      "-- (scripts/managed-content/official-banks/decisions.cjs). Campus Bot checks a calculation course's explanations before",
      "-- anyone sees them, as it does every other 40-minute course's, so each becomes one exactly as",
      '-- public.admin_set_campus_bot_course makes a course one: the flag, and no explanation kept that was never checked.',
      "-- EHR303's exam runs 30 minutes. The team can change the flag afterwards with `campus-bot-course`."],
    lead: "ACC-CM301 and ACC-CM307, the 13 Dec update's 40-minute courses," },
  ...require('./update-13dec-a-config.cjs').CALCULATIONS,
  // ACC-CM201, whose bank gains her calculation questions in the calculations update of 20 Dec 2026.
  ...require('./calc-20dec-config.cjs').CALCULATIONS,
]

/** The words for a layer of one course or of several. */
const words = courses => courses.length > 1
  ? { setting: 'settings', exists: 'the courses exist and have', is: 'are', calculation: 'calculation courses', applies: 'they apply' }
  : { setting: 'setting', exists: 'the course exists and has', is: 'is', calculation: 'a calculation course', applies: 'it applies' }

function calculationMigrationSql(layer) {
  const FN = layer.fn, COURSES = layer.courses, BY = `migration:${layer.migration.slice(0, 14)}`, w = words(COURSES)
  const keys = COURSES.map(key => `'${key}'`).join(', ')
  return `-- supabase/migrations/${layer.migration}
-- GENERATED by scripts/managed-content/generate.cjs from scripts/managed-content/campus-bot-calculation.cjs. Do not edit by hand.
${layer.about.join('\n')}
-- ${FN}('apply') writes the ${w.setting}; it refuses, changing nothing, unless ${w.exists} no other setting, and
-- does nothing when the ${w.setting} ${w.is} already there. ${FN}('rollback') removes the ${w.setting} it wrote.

create function ${FN}(p_action text) returns text
language plpgsql security invoker set search_path = '' as $calculation$
declare
  v_courses uuid[] := (select array_agg(id) from public.courses where content_key in (${keys}));
  v_ours integer;
  v_other integer;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then
    raise exception 'Campus Bot calculation courses (${layer.name}): unknown action %', p_action;
  end if;
  if coalesce(array_length(v_courses, 1), 0) <> ${COURSES.length} then
    raise exception 'Campus Bot calculation courses (${layer.name}): a course is missing';
  end if;
  perform 1 from private.campus_bot_courses where course_id = any (v_courses) order by course_id for update;
  select count(*) filter (where calculation and updated_by = '${BY}'), count(*) filter (where not calculation or updated_by <> '${BY}')
    into v_ours, v_other from private.campus_bot_courses where course_id = any (v_courses);
  if v_other > 0 then
    raise exception 'Campus Bot calculation courses (${layer.name}): a course has a setting this migration did not write';
  end if;
  if p_action = 'apply' then
    if v_ours = ${COURSES.length} then
      return 'unchanged';
    end if;
    insert into private.campus_bot_courses (course_id, calculation, updated_by)
      select id, true, '${BY}' from public.courses
      where content_key in (${keys})
      on conflict (course_id) do update set calculation = true, updated_at = now(), updated_by = excluded.updated_by;
    delete from private.campus_bot_explanations
      where course_id = any (v_courses) and state = 'done' and outcome = 'explained' and not checked;
    return 'applied';
  end if;
  if v_ours = 0 then
    return 'unchanged';
  end if;
  delete from private.campus_bot_courses where course_id = any (v_courses);
  return 'rolled-back';
end;
$calculation$;

revoke all on function ${FN}(text) from public, anon, authenticated, service_role;

select ${FN}('apply');
`
}

function calculationTestSql(layer) {
  const FN = layer.fn, COURSES = layer.courses, w = words(COURSES)
  const flagged = `(select count(*)::integer from private.campus_bot_courses b join public.courses c on c.id = b.course_id
  where b.calculation and c.content_key in (${COURSES.map(key => `'${key}'`).join(', ')}))`
  return [
    `-- supabase/tests/${layer.test} — GENERATED by scripts/managed-content/generate.cjs; do not edit.`,
    `-- ${layer.lead} ${w.is} ${w.calculation} for Campus Bot (${layer.migration.slice(0, 14)}); a rerun changes`,
    `-- nothing; a setting someone else wrote is refused; rollback removes the ${w.setting}, and ${w.applies} again.`,
    'begin;',
    'select no_plan();',
    '',
    `select is(${flagged}, ${COURSES.length}, '${layer.subject} ${w.is} ${w.calculation}');`,
    `select is(${FN}('apply'), 'unchanged', 'a rerun is unchanged');`,
    `select is(${FN}('rollback'), 'rolled-back', 'rollback runs');`,
    `select is(${flagged}, 0, '${layer.subject} ${w.is} no longer ${w.calculation}');`,
    `select is(${FN}('rollback'), 'unchanged', 'a second rollback is unchanged');`,
    `select is(${FN}('apply'), 'applied', 'apply after rollback');`,
    `select is(${flagged}, ${COURSES.length}, '${layer.subject} ${w.is} ${w.calculation} again');`,
    'savepoint changed;',
    "update private.campus_bot_courses set calculation = false, updated_by = 'operator' where course_id = (select id from public.courses",
    `  where content_key = '${COURSES[0]}');`,
    `select throws_ok($$select ${FN}('rollback')$$, 'P0001',`,
    `  'Campus Bot calculation courses (${layer.name}): a course has a setting this migration did not write',`,
    "  'a setting the team changed is refused');",
    'rollback to savepoint changed;',
    "select ok(not has_function_privilege(r, '" + FN + "(text)', 'execute'), format('%s cannot call it', r))",
    "  from unnest(array['anon', 'authenticated', 'service_role']) r;",
    'select * from finish();', 'rollback;', '',
  ].join('\n')
}

/** The migrations and tests of one update's layers; with none named, the layers written before the 2 Dec pack, whose tests
 *  generate.cjs then opens with the later packs' rollbacks. A later layer is written after that, so its test undoes none
 *  of them, as ACS-CM207's undid none while it was the latest. */
function calculationOutputs(batch) {
  return LAYERS.filter(layer => layer.batch === batch)
    .flatMap(layer => [[path.join(ROOT, 'supabase/migrations', layer.migration), calculationMigrationSql(layer)],
      [path.join(ROOT, 'supabase/tests', layer.test), calculationTestSql(layer)]])
}

module.exports = { CALCULATION_LAYERS: LAYERS, CALCULATION_MIGRATION, calculationOutputs }
