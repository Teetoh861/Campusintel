// The catalogue changes of part A of the owner's 13 Dec 2026 update (agreed 15 Dec 2026), generated as the 13 Dec catalogue
// migration is (new-courses-13dec-catalogue.cjs): one new catalogue course, ACC-CM303, and placements added and removed on
// four course lists, each list checked before and after. Drift is refused, never merged or renamed; no row is deleted but
// the two placements she removed, and no title, link or free flag changes.
const path = require('node:path')
const { ACC_CM303, CATALOGUE_MIGRATION } = require('./update-13dec-a-config.cjs')
const ROOT = path.resolve(__dirname, '../..')
const quote = value => `'${value.replaceAll("'", "''")}'`
const id = suffix => `50000000-0000-4000-8000-000000000${suffix}`
const LABEL = '13 Dec catalogue, part A'

/** The catalogue courses it places or removes: their identities as the catalogue has them, and the content each links to. */
const COURSES = {
  'ACC-CM303': { id: ACC_CM303.catalogueId, title: ACC_CM303.title, created: true },
  'LAG-ACS317': { id: id('166'), title: 'Statistics II', link: 'statistics-2' },
  ACC121: { id: id('094'), title: 'Introduction to Cost Accounting', link: 'introduction-cost-accounting' },
  EHR206: { id: id('061'), title: 'Occupational Safety and Health', link: null },
  HER206: { id: id('089'), title: 'Occupational Safety & Health', link: null },
  BUS254: { id: id('153'), title: 'Principles of Marketing', link: null },
}
/** Each course list it changes: the list before, and the courses it adds and removes (owner, 13 Dec 2026). */
const LISTS = [
  { key: 'accounting', department: 'accounting', level: '300-level', period: 'first-semester',
    before: ['ACC-CM301', 'ACC-CM307'], add: ['ACC-CM303', 'LAG-ACS317'], remove: [] },
  { key: 'ba200', department: 'business-administration', level: '200-level', period: 'second-semester',
    before: ['ACC-CM204', 'BUA202', 'BUA204', 'BUA216', 'BUA218', 'GST212', 'LAG-BUA222'], add: ['ACC121'], remove: [] },
  { key: 'ba300', department: 'business-administration', level: '300-level', period: 'first-semester',
    before: ['BUA303', 'BUA305', 'BUA310', 'BUA313', 'BUA319', 'BUA321', 'BUA323', 'BUS254'], add: [], remove: ['BUS254'] },
  { key: 'finance200', department: 'finance', level: '200-level', period: 'second-semester',
    before: ['ACC-CM204', 'ACS-CM208', 'FIN-CM202', 'FIN-CM204', 'FIN-CM210', 'FIN216', 'GST212', 'HER206'], add: ['EHR206'], remove: ['HER206'] },
].map(list => ({ ...list, after: [...list.before.filter(code => !list.remove.includes(code)), ...list.add].sort() }))
const PLACED = LISTS.flatMap(list => list.add.map(code => ({ code, list })))
const REMOVED = LISTS.flatMap(list => list.remove.map(code => ({ code, list })))

const codesSql = list => `(select array_agg(c.course_code order by c.course_code) from public.course_applicability a
      join public.institutional_courses c on c.id = a.institutional_course_id
      where a.department_id = v_${list.key}_department and a.academic_level_id = v_${list.key}_level
        and a.academic_period_id = v_${list.key}_period)`
const arraySql = codes => `array[${codes.map(quote).join(', ')}]::text[]`

/** The migration body, also run as a temporary function in its database test. */
function catalogueBody() {
  const existing = Object.entries(COURSES).filter(([, course]) => !course.created)
  return `declare
${LISTS.map(list => `  v_${list.key}_department uuid;\n  v_${list.key}_level uuid;\n  v_${list.key}_period uuid;`).join('\n')}
begin
${LISTS.map(list => `  select id into strict v_${list.key}_department from public.departments where key = ${quote(list.department)} and is_active;
  select id into strict v_${list.key}_level from public.academic_levels where key = ${quote(list.level)} and is_active;
  select id into strict v_${list.key}_period from public.academic_periods where key = ${quote(list.period)} and is_active;`).join('\n')}
  if exists (select 1 from public.institutional_courses where course_code in ('ACC-CM303', 'ACC303') or id = ${quote(ACC_CM303.catalogueId)}) then
    raise exception '${LABEL}: a course code or reserved UUID already exists; resolve identity conflicts explicitly';
  end if;
  if (select count(*) from public.institutional_courses where ${existing.map(([code, course]) => `(id = ${quote(course.id)} and course_code = ${quote(code)}
      and display_title = ${quote(course.title)} and repository_course_id ${course.link ? `= (select id from public.courses where content_key = ${quote(course.link)})` : 'is null'})`).join('\n      or ')})
      <> ${existing.length} then
    raise exception '${LABEL}: expected the catalogue courses it places or removes, as the catalogue has them';
  end if;
  if ${LISTS.map(list => `${codesSql(list)}\n      is distinct from ${arraySql(list.before)}`).join('\n    or ')} then
    raise exception '${LABEL}: the course lists it changes differ; review catalogue drift';
  end if;

  insert into public.institutional_courses (id, course_code, display_title, repository_course_id, is_free)
  values (${quote(ACC_CM303.catalogueId)}, 'ACC-CM303', ${quote(ACC_CM303.title)}, null, false);

  insert into public.course_applicability (institutional_course_id, department_id, academic_level_id, academic_period_id)
  values
${PLACED.map(({ code, list }) => `    (${quote(COURSES[code].id)}, v_${list.key}_department, v_${list.key}_level, v_${list.key}_period)`).join(',\n')};

  -- Removing a placement leaves the course's identity, content and history intact.
${REMOVED.map(({ code, list }) => `  delete from public.course_applicability where institutional_course_id = ${quote(COURSES[code].id)}
    and department_id = v_${list.key}_department and academic_level_id = v_${list.key}_level and academic_period_id = v_${list.key}_period;`).join('\n')}

  if ${LISTS.map(list => `${codesSql(list)}\n      is distinct from ${arraySql(list.after)}`).join('\n    or ')} then
    raise exception '${LABEL}: resulting course lists differ from the owner decision';
  end if;
end`
}

function catalogueSql() {
  return `-- supabase/migrations/${CATALOGUE_MIGRATION}
-- GENERATED by scripts/managed-content/generate.cjs. Part A of the owner's update of 13 Dec 2026 (agreed 15 Dec 2026).
-- ACC-CM303 Management Accounting is a new catalogue course on Accounting 300 Level, First Semester; its bank
-- (${ACC_CM303.bank.slice(0, 14)}) creates its course and links it here. LAG-ACS317 Statistics II also goes on Accounting 300 Level,
-- First Semester; ACC121 Introduction to Cost Accounting on Business Administration 200 Level, Second Semester, with the
-- same course and material. BUS254 comes off Business Administration 300 Level, and Finance 200 Level, Second Semester
-- shows EHR206 in place of HER206, a typo for it. Units belong to the repository courses; this catalogue has no units column.
do $$
${catalogueBody()}
$$;
`
}

/** The lists, the identities, and refusals of identity, list and course drift, from the catalogue as it was before. */
function catalogueTestSql() {
  const listSql = list => `(select array_agg(c.course_code order by c.course_code) from public.course_applicability a
  join public.institutional_courses c on c.id = a.institutional_course_id join public.departments d on d.id = a.department_id
  join public.academic_levels l on l.id = a.academic_level_id join public.academic_periods p on p.id = a.academic_period_id
  where d.key = ${quote(list.department)} and l.key = ${quote(list.level)} and p.key = ${quote(list.period)})`
  const place = ({ code, list }) => `insert into public.course_applicability select ${quote(COURSES[code].id)}, d.id, l.id, p.id from public.departments d,
  public.academic_levels l, public.academic_periods p where d.key = ${quote(list.department)} and l.key = ${quote(list.level)} and p.key = ${quote(list.period)};`
  const unplace = ({ code, list }) => `delete from public.course_applicability where institutional_course_id = ${quote(COURSES[code].id)}
  and department_id = (select id from public.departments where key = ${quote(list.department)})
  and academic_level_id = (select id from public.academic_levels where key = ${quote(list.level)})
  and academic_period_id = (select id from public.academic_periods where key = ${quote(list.period)});`
  const lines = ['-- GENERATED by scripts/managed-content/generate.cjs.', 'begin;', 'select no_plan();',
    `create function pg_temp.add_catalogue() returns void language plpgsql as $catalogue$\n${catalogueBody()}\n$catalogue$;`,
    'create function pg_temp.state() returns jsonb language sql stable as $$',
    "  select jsonb_build_object('catalogue', (select jsonb_agg(to_jsonb(c) order by id) from public.institutional_courses c),",
    "    'placements', (select jsonb_agg(to_jsonb(a) order by institutional_course_id, department_id, academic_level_id, academic_period_id) from public.course_applicability a)) $$;",
    'create temporary table snapshots as select pg_temp.state() state;',
    ...LISTS.map(list => `select is(${listSql(list)}, ${arraySql(list.after)},\n  '${list.department} ${list.level} ${list.period}: exactly the owner''s courses');`),
    `select is((select display_title || ' ' || is_free::text from public.institutional_courses where id = '${ACC_CM303.catalogueId}' and course_code = 'ACC-CM303'),`,
    `  ${quote(`${ACC_CM303.title} false`)}, 'ACC-CM303: the approved catalogue identity, a paid course');`,
    `select is((select c.content_key from public.institutional_courses i join public.courses c on c.id = i.repository_course_id where i.id = '${ACC_CM303.catalogueId}'),`,
    `  ${quote(ACC_CM303.contentKey)}, 'ACC-CM303: its bank links its course');`,
    ...['HER206', 'BUS254'].map(code => `select is((select count(*)::int from public.institutional_courses where id = '${COURSES[code].id}' and course_code = '${code}'), 1,\n  '${code}: its identity stays, only the placement goes');`),
    `select is((select count(*)::int from public.course_applicability where institutional_course_id = '${COURSES.HER206.id}'), 0, 'HER206 is on no course list');`,
    `select throws_ok($$select pg_temp.add_catalogue()$$, 'P0001', '${LABEL}: a course code or reserved UUID already exists; resolve identity conflicts explicitly', 'an existing identity is refused');`,
    "select is(pg_temp.state(), (select state from snapshots), 'refusal changes no catalogue row or placement');",
    '-- Reconstruct the exact catalogue before the migration inside this transaction; content identities and history stay put.',
    ...PLACED.map(unplace), ...REMOVED.map(place),
    `update public.institutional_courses set repository_course_id = null where id = '${ACC_CM303.catalogueId}';`,
    `delete from public.institutional_courses where id = '${ACC_CM303.catalogueId}';`,
    'create temporary table before_catalogue as select pg_temp.state() state;',
    `update public.institutional_courses set display_title = 'Drift' where id = '${COURSES.EHR206.id}';`,
    `select throws_ok($$select pg_temp.add_catalogue()$$, 'P0001', '${LABEL}: expected the catalogue courses it places or removes, as the catalogue has them', 'a course title drift is refused');`,
    `update public.institutional_courses set display_title = ${quote(COURSES.EHR206.title)} where id = '${COURSES.EHR206.id}';`,
    `insert into public.institutional_courses (id, course_code, display_title, is_free) values ('${ACC_CM303.catalogueId}', 'TEST999', 'Reserved UUID conflict', false);`,
    `select throws_ok($$select pg_temp.add_catalogue()$$, 'P0001', '${LABEL}: a course code or reserved UUID already exists; resolve identity conflicts explicitly', 'reserved UUID drift is refused');`,
    `delete from public.institutional_courses where id = '${ACC_CM303.catalogueId}';`,
    place(PLACED.find(row => row.code === 'ACC121')).replace(`'${COURSES.ACC121.id}'`, `'${COURSES.BUS254.id}'`),
    `select throws_ok($$select pg_temp.add_catalogue()$$, 'P0001', '${LABEL}: the course lists it changes differ; review catalogue drift', 'list drift is refused');`,
    unplace(PLACED.find(row => row.code === 'ACC121')).replace(`'${COURSES.ACC121.id}'`, `'${COURSES.BUS254.id}'`),
    "select is(pg_temp.state(), (select state from before_catalogue), 'all refusal probes left the original catalogue intact');",
    "select lives_ok($$select pg_temp.add_catalogue()$$, 'the exact prior catalogue accepts the change');",
    `update public.institutional_courses set repository_course_id = (select id from public.courses where content_key = ${quote(ACC_CM303.contentKey)}) where id = '${ACC_CM303.catalogueId}';`,
    `select is(pg_temp.state(), (select state from snapshots), 'after its bank links ACC-CM303, exactly one row, four placements added and two removed');`,
    'select * from finish();', 'rollback;', '']
  return lines.join('\n')
}

function outputs() {
  return [[path.join(ROOT, 'supabase/migrations', CATALOGUE_MIGRATION), catalogueSql()],
    [path.join(ROOT, 'supabase/tests/update_13dec_a_catalogue.test.sql'), catalogueTestSql()]]
}
module.exports = { COURSES, LISTS, PLACED, REMOVED, catalogueSql, outputs }
