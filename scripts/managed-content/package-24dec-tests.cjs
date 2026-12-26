// scripts/managed-content/package-24dec-tests.cjs — The outputs of the owner's package of 24 Dec 2026 (package-24dec.cjs): its migrations,
// its database tests, the app's course and topic lists, and what earlier tests need once it is there.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { ACTOR, COURSES, ENGINE_MIGRATION, PREFIX, RETIRE_MIGRATION } = require('./package-24dec-config.cjs')
const { KINDS } = require('./package-24dec.cjs')
const { courseMigrationSql, engineSql, retireSql } = require('./package-24dec-sql.cjs')
const { uuidV5 } = require('./source-manifest.cjs')

const ROOT = path.resolve(__dirname, '../..')
const TESTS = path.join(ROOT, 'supabase/tests')
const UPGRADE_TESTS = path.join(ROOT, 'supabase/upgrade-tests')
const MIGRATIONS = path.join(ROOT, 'supabase/migrations')
const quote = value => `'${String(value).replaceAll("'", "''")}'`

const BEGIN = '-- BEGIN package-24dec: this test reads the site as it was before the owner\'s package of 24 Dec 2026.'
const END = '-- END package-24dec'
/** An earlier layer's test reads the site as it was before this package: everything the package wrote is taken out inside the
 *  test's own transaction, which rolls back. It names no course, so a later course of the package changes no earlier test.
 *  Nothing like it exists outside the tests: the site's own way back is apply_package_course(rule, 'rollback'). */
const UNDO = `${BEGIN}
do $package_24dec$
declare
  package constant uuid := '${ACTOR}';
  created uuid[] := (select array_agg(c.id) from public.courses c
    where exists (select 1 from public.managed_content_items i where i.course_id = c.id and i.created_by = package)
      and not exists (select 1 from public.managed_content_items i where i.course_id = c.id and i.created_by <> package));
  touched uuid[] := (select array_agg(distinct item_id) from public.managed_content_publications where acted_by = package);
begin
  delete from public.managed_content_publications p using public.managed_content_items i
    where i.id = p.item_id and package in (p.acted_by, i.created_by);
  delete from public.managed_content_reviews r using public.managed_content_items i
    where i.id = r.item_id and package in (r.reviewed_by, i.created_by);
  update public.managed_content_items i set
      current_revision = (select max(v.revision) from public.managed_content_revisions v where v.item_id = i.id and v.authored_by <> package),
      approved_revision = (select r.revision from public.managed_content_reviews r where r.item_id = i.id and r.decision = 'approved'
        order by r.lock_version desc limit 1),
      (published_revision, published_parent_revision, lock_version) = (select p.revision, p.parent_revision, p.lock_version
        from public.managed_content_publications p where p.item_id = i.id order by p.lock_version desc limit 1)
    where i.created_by <> package and i.id = any (touched);
  delete from public.managed_content_revisions where authored_by = package;
  delete from public.managed_content_items where created_by = package and parent_item_id is not null;
  delete from public.managed_content_items where created_by = package;
  delete from private.campus_bot_courses where course_id = any (created);
  delete from public.course_applicability a using public.institutional_courses c
    where c.id = a.institutional_course_id and c.repository_course_id = any (created);
  delete from public.institutional_courses where repository_course_id = any (created);
  delete from public.courses where id = any (created);
end $package_24dec$;
${END}`

/** Earlier tests that read the catalogue, a course list or a course this package changes, and undo no layer of their own. Every
 *  test that undoes the calculations update of 20 Dec 2026 undoes this package first too, and is found by that. */
const EARLIER_TESTS = ['course_registry_access.test.sql', 'course_registry_schema.test.sql']

/** An earlier test with the undo first, under the line that opens its plan. */
function withUndo(source, name) {
  const written = new RegExp(`${BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END}\\n`)
  const bare = source.replace(written, () => '')
  const plan = bare.match(/^select (?:\* from )?(?:no_)?plan\([^)]*\);\n/gm) ?? []
  assert.equal(plan.length, 1, `${name}: one line opens its plan`)
  return bare.replace(plan[0], () => `${plan[0]}${UNDO}\n`)
}

function undoOutputs(outputs) {
  const { editor } = require('./calc-20dec-tests.cjs'), edit = editor(outputs)
  const names = new Set([...fs.readdirSync(TESTS).filter(name => name.endsWith('.test.sql')),
    ...outputs.filter(([file]) => file.startsWith(TESTS + path.sep)).map(([file]) => path.basename(file))])
  for (const name of [...names].sort()) {
    if (name.startsWith(PREFIX)) continue
    edit(path.join(TESTS, name), source => EARLIER_TESTS.includes(name)
      || source.includes('the calculations update of 20 Dec 2026: its ') || name === 'calc_20dec.test.sql' ? withUndo(source, name) : source)
  }
  for (const name of EARLIER_TESTS) assert.ok(names.has(name), `${name}: an earlier test`)
  for (const name of ['upgrade_success.test.sql', 'institutional_catalogue_upgrade.test.sql']) {
    edit(path.join(UPGRADE_TESTS, name), source => withUndo(source, name))
  }
}

/** Each course after the migrations, applied again, rolled back and applied once more; what is refused; and the package's lists. */
function databaseTestSql(plan) {
  const rows = plan.courses, state = plan.after, uuids = ids => `array[${ids.map(quote).join(', ')}]::uuid[]`
  const lines = [`-- supabase/tests/${PREFIX}.test.sql — GENERATED by scripts/managed-content/generate.cjs; do not edit.`,
    '-- The owner\'s package of 24 Dec 2026, course by course: what each migration publishes, that running it again changes nothing, that',
    '-- it rolls back to what the course published before and applies again, and everything it refuses.',
    'begin;', 'select no_plan();',
    '-- What a course publishes: every item, its revision, its parent\'s and its text.',
    'create function pg_temp.published(p_course uuid) returns text language sql stable as $$',
    "  select coalesce(md5(string_agg(i.id::text || i.published_revision || coalesce(i.published_parent_revision, 0) || md5(r.payload::text), ',' order by i.id)), 'nothing')",
    '  from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
    '  where i.course_id = p_course $$;',
    'create function pg_temp.history() returns text language sql stable as $$',
    "  select concat_ws(' ', (select count(*) from public.managed_content_items), (select count(*) from public.managed_content_revisions),",
    '    (select count(*) from public.managed_content_reviews), (select count(*) from public.managed_content_publications)) $$;',
    '-- Whether a course publishes what its document found: each revised item at its base, each new one not at all.',
    'create function pg_temp.as_before(p_rule text) returns boolean language sql stable as $$',
    "  select not exists (select 1 from jsonb_array_elements(private.content_rule_source(p_rule)->'items') e",
    "    left join public.managed_content_items i on i.id = (e.value->>'itemId')::uuid",
    "    where i.published_revision is distinct from nullif((e.value->>'base')::integer, 0)",
    "      or i.published_parent_revision is distinct from (e.value->>'beforeParent')::integer) $$;",
    'create function pg_temp.listed(p_course uuid) returns integer language sql stable as $$',
    '  select count(*)::integer from public.course_applicability a join public.institutional_courses c on c.id = a.institutional_course_id',
    '  where c.repository_course_id = p_course $$;',
    'create temporary table seen(course uuid primary key, published text, history text, items integer);', '']
  for (const course of rows) {
    const id = quote(course.courseId), label = text => quote(`${course.code}: ${text}`), call = action => `private.apply_package_course('${course.rule}', '${action}')`
    const now = state.courses.find(row => row.courseId === course.courseId).kinds
    lines.push(`-- ${course.code}`,
      `select is((select jsonb_object_agg(kind, n) from (select kind, count(*)::int n from public.managed_content_items where course_id = ${id} and published_revision is not null group by kind) k),`,
      `  ${quote(JSON.stringify(Object.fromEntries(KINDS.filter(kind => now[kind].length).map(kind => [kind, now[kind].length]))))}::jsonb, ${label('publishes every item of hers and every one it had')});`,
      `select is((select count(*)::int from public.managed_content_items a join public.managed_content_items q on q.id = a.parent_item_id where a.course_id = ${id}`,
      `  and a.published_revision is not null and a.published_parent_revision is distinct from q.published_revision), 0, ${label('every answer and rubric follows its published question')});`,
      `insert into seen values (${id}, pg_temp.published(${id}), pg_temp.history(), (select count(*) from public.managed_content_items where course_id = ${id}));`,
      `select is(${call('apply')}, 'unchanged', ${label('applied already')});`,
      `select is(pg_temp.history(), (select history from seen where course = ${id}), ${label('and nothing is written again')});`,
      `select is(${call('rollback')}, 'rolled-back', ${label('rolls back')});`,
      `select ok(pg_temp.as_before('${course.rule}'), ${label('to exactly what it published before')});`,
      `select is(${call('rollback')}, 'unchanged', ${label('a second rollback changes nothing')});`)
    if (course.catalogue) {
      lines.push(`select is(pg_temp.published(${id}), 'nothing', ${label('a new course publishes nothing once rolled back')});`,
        `select is(pg_temp.listed(${id}), 0, ${label('and is on no course list')});`,
        `select is((select count(*)::int from private.campus_bot_courses where course_id = ${id}), 0, ${label('with no Campus Bot setting')});`)
    }
    lines.push(`select is(${call('apply')}, 'applied', ${label('applies again')});`,
      `select is(pg_temp.published(${id}), (select published from seen where course = ${id}), ${label('and publishes the same')});`,
      `select is((select count(*)::int from public.managed_content_items where course_id = ${id}), (select items from seen where course = ${id}), ${label('no item twice')});`)
    const retired = course.items.filter(entry => entry.retire)
    if (retired.length) {
      lines.push(`select is((select count(*)::int from public.managed_content_items where id = any (${uuids(retired.map(entry => entry.itemId))}) and published_revision is null and approved_revision = current_revision), ${retired.length}, ${label('the topic that goes is off the site, its item and history there')});`,
        `select is((select jsonb_agg((r.payload->>'number')::int order by i.position) from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision`,
        `  where i.course_id = ${id} and i.kind = 'note'), ${quote(JSON.stringify(now.note.map((_row, index) => index + 1)))}::jsonb, ${label('the topics are numbered one after another, in the order of the page')});`,
        'savepoint retired;',
        `insert into public.managed_content_revisions(item_id, revision, payload, authored_by) select item_id, revision + 1, payload, gen_random_uuid() from public.managed_content_revisions where item_id = '${retired[0].itemId}' and revision = ${retired[0].base};`,
        `update public.managed_content_items set current_revision = current_revision + 1 where id = '${retired[0].itemId}';`,
        `select throws_ok($$select ${call('rollback')}$$, 'P0001', ${quote(`${course.rule}: publication differs from the expected source`)}, ${label('an operator\'s edit of the topic that went is not published over')});`,
        'rollback to savepoint retired;')
    }
    if (course.catalogue) {
      lines.push(`select is((select jsonb_build_array(c.id, c.course_code, c.display_title, c.is_free) from public.institutional_courses c where c.repository_course_id = ${id}),`,
        `  ${quote(JSON.stringify([course.catalogue.id, course.code, course.title, false]))}::jsonb, ${label('its catalogue row, a paid course')});`,
        `select is(pg_temp.listed(${id}), 1, ${label('on one course list')});`,
        `select is((select count(*)::int from private.campus_bot_courses where course_id = ${id} and calculation), ${course.minutes === 40 ? 1 : 0}, ${label(course.minutes === 40 ? 'a calculation course for Campus Bot' : 'not a calculation course')});`)
    }
    lines.push('')
  }
  const lists = new Map()
  for (const course of rows.filter(row => row.catalogue)) {
    const key = [course.catalogue.department, course.catalogue.level, course.catalogue.period].join(' ')
    lists.set(key, [...(lists.get(key) ?? []), course.code])
  }
  lines.push('-- The course lists the package adds to.')
  for (const [key, codes] of lists) {
    const [department, level, period] = key.split(' '), had = key === 'ehrm 300-level first-semester' ? ['EHR303'] : []
    assert.ok(had.length, `${key}: what the list had`)
    lines.push('select is((select array_agg(c.course_code order by c.course_code) from public.course_applicability a join public.institutional_courses c on c.id = a.institutional_course_id',
      '  join public.departments d on d.id = a.department_id join public.academic_levels l on l.id = a.academic_level_id join public.academic_periods p on p.id = a.academic_period_id',
      `  where d.key = ${quote(department)} and l.key = ${quote(level)} and p.key = ${quote(period)}), array[${[...had, ...codes].sort().map(quote).join(', ')}]::text[], ${quote(`${key}: exactly the owner's courses`)});`)
  }
  for (const course of rows.filter(row => row.copyOf)) {
    const source = rows.find(row => row.code === course.copyOf), kinds = (course.absent ?? []).length ? " and i.kind <> 'course_overview'" : ''
    // A source's link to its own withdrawn theory question ('theory') is not on a copy.
    lines.push(`-- ${course.code} is ${course.copyOf} under its own code.`,
      `select is((select md5(string_agg(i.kind || i.source_key || md5((r.payload - 'title' - 'theory')::text), ',' order by i.kind, i.source_key)) from public.managed_content_items i`,
      `  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.course_id = ${quote(course.courseId)}${kinds}),`,
      `  (select md5(string_agg(i.kind || i.source_key || md5((r.payload - 'title' - 'theory')::text), ',' order by i.kind, i.source_key)) from public.managed_content_items i`,
      `  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.course_id = ${quote(source.courseId)}${kinds}),`,
      `  ${quote(`${course.code}: every question, topic and answer is ${course.copyOf}'s`)});`)
  }
  // What it refuses: on a course the site had, with an item it revises, and on a new one.
  const revised = rows.find(row => row.items.some(entry => entry.kind === 'cbt_question' && entry.base)), fresh = rows.find(row => row.catalogue && !row.copyOf)
  const entry = revised.items.find(item => item.kind === 'cbt_question' && item.base), other = Object.keys(revised.audited)[0]
  const refused = (course, action, message, text) => `select throws_ok($$select private.apply_package_course('${course.rule}', ${action})$$, 'P0001', ${quote(`${course.rule}: ${message}`)}, ${quote(`${course.code}: ${text}`)});`
  lines.push('', '-- What it refuses, changing nothing.', refused(revised, "'delete'", 'invalid action', 'an unknown action'), refused(revised, 'null', 'invalid action', 'no action'),
    'savepoint edited;',
    `insert into public.managed_content_revisions(item_id, revision, payload, authored_by) select id, current_revision + 1, jsonb_set((select payload from public.managed_content_revisions where item_id = id and revision = current_revision), '{prompt}', '"An operator''s edit"'), gen_random_uuid() from public.managed_content_items where id = '${entry.itemId}';`,
    `update public.managed_content_items set current_revision = current_revision + 1 where id = '${entry.itemId}';`,
    refused(revised, "'rollback'", 'publication differs from the expected source', 'an operator\'s edit after it'), 'rollback to savepoint edited;',
    `select private.apply_package_course('${revised.rule}', 'rollback');`,
    `update public.managed_content_revisions set payload = jsonb_set(payload, '{prompt}', '"Another text"') where item_id = '${entry.itemId}' and revision = ${entry.base};`,
    refused(revised, "'apply'", 'publication differs from the expected source', 'a live question whose text is not the one it was written against'), 'rollback to savepoint edited;',
    `select private.apply_package_course('${revised.rule}', 'rollback');`,
    `update public.managed_content_items set published_revision = null, published_parent_revision = null where id = '${other}';`,
    refused(revised, "'apply'", 'the course publishes other items than the audited set', 'a course that publishes something else'), 'rollback to savepoint edited;',
    `delete from public.course_applicability where institutional_course_id = '${fresh.catalogue.id}';`,
    refused(fresh, "'apply'", 'publication differs from the expected source', 'its content published and its place on the list gone'), 'rollback to savepoint edited;',
    `update public.institutional_courses set display_title = 'Another course' where id = '${fresh.catalogue.id}';`,
    refused(fresh, "'apply'", 'the catalogue course is not this one', 'a catalogue row with another title'), 'rollback to savepoint edited;',
    "select ok(not has_function_privilege(role, 'private.apply_package_course(text, text)', 'execute') and not has_function_privilege(role, 'private.package_item_state(jsonb, uuid, uuid)', 'execute'),",
    "  role || ' cannot call the publisher') from unnest(array['anon', 'authenticated', 'service_role']) role;", '',
    '-- The undo earlier tests run first leaves the site as it was before the package.', UNDO,
    `select is((select count(*)::int from public.managed_content_items i where '${ACTOR}' in (i.created_by) or exists (select 1 from public.managed_content_revisions r where r.item_id = i.id and r.authored_by = '${ACTOR}')), 0, 'the undo: nothing of the package is left');`,
    `select is((select count(*)::int from public.courses where id = any (${uuids(rows.filter(row => row.catalogue).map(row => row.courseId))})), 0, 'the undo: no new course is left');`,
    ...rows.filter(row => !row.catalogue).flatMap(course => [
      `select is((select jsonb_object_agg(i.id::text, i.published_revision) from public.managed_content_items i where i.course_id = ${quote(course.courseId)} and i.published_revision is not null),`,
      `  ${quote(JSON.stringify(Object.fromEntries(KINDS.flatMap(kind => plan.before.courses.find(row => row.courseId === course.courseId).kinds[kind]).map(row => [row.itemId, row.revision]))))}::jsonb, ${quote(`the undo: ${course.code} publishes what it did`)});`]),
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** A student of each new course: its place on their list, everything they read, each topic's practice and the exam; and that no other
 *  student reads it. The journey new-courses-13dec-students.cjs walks, for these courses. */
function studentsTestSql(plan) {
  const courses = plan.courses.filter(course => course.catalogue), others = ['accounting', 'business-administration']
  const lines = [`-- supabase/tests/${PREFIX}_students.test.sql — GENERATED by scripts/managed-content/generate.cjs; do not edit.`,
    '-- The new courses of the owner\'s package of 24 Dec 2026, as an EHRM 300 Level student meets them.',
    'begin;', 'select no_plan();',
    'create function pg_temp.u(n integer) returns uuid language sql immutable as',
    "  $$select ('d2420000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;",
    'create function pg_temp.s(n integer) returns uuid language sql immutable as',
    "  $$select ('d2430000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid$$;",
    'create function pg_temp.student(n integer, department text, with_plan boolean) returns void language plpgsql as $$',
    'begin',
    '  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)',
    "    values ('00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', 'package-24dec-' || n || '@example.test', 'fixture-only', now(), '{}', '{}', now(), now());",
    '  insert into auth.sessions(id, user_id, created_at, updated_at) values (pg_temp.s(n), pg_temp.u(n), now(), now());',
    "  update public.profiles set first_name = 'Tola', department_id = (select id from public.departments d where d.key = student.department),",
    "    academic_level_id = (select id from public.academic_levels where key = '300-level'),",
    "    academic_period_id = (select id from public.academic_periods where key = 'first-semester') where id = pg_temp.u(n);",
    '  if with_plan then',
    '    insert into public.entitlement_grants(user_id, source, starts_at, ends_at, ai_terms, created_by)',
    "      values (pg_temp.u(n), 'manual', now() - interval '1 day', now() + interval '1 day', 'none', 'test');",
    '  end if;',
    'end $$;',
    'create function pg_temp.bank(n integer, course uuid) returns integer language plpgsql as $$',
    'declare size integer; begin',
    "  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n), 'session_id', pg_temp.s(n), 'role', 'authenticated')::text, true);",
    '  set local role authenticated;',
    '  select bank_size into size from public.published_cbt_summary(array[course]);',
    '  reset role; return size;',
    'end $$;',
    "select pg_temp.student(1, 'ehrm', true);", ...others.map((key, index) => `select pg_temp.student(${index + 2}, '${key}', true);`), "select pg_temp.student(4, 'ehrm', false);",
    'create temporary table outcome(key text primary key, result jsonb);', 'grant select, insert on outcome to service_role;', '']
  const signIn = ['set local role authenticated;', "select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(1), 'session_id', pg_temp.s(1), 'role', 'authenticated')::text, true);"]
  for (const course of courses) {
    const now = plan.after.courses.find(row => row.courseId === course.courseId).kinds, id = quote(course.courseId), topics = course.sections
    const counts = topics.map(topic => now.cbt_question.filter(row => row.payload.section === topic).length), label = text => quote(`${course.code}: ${text}`), seconds = course.minutes * 60
    lines.push(`-- ${course.code}`, `select is(pg_temp.bank(1, ${id}), ${now.cbt_question.length}, ${label('the student has every practice question')});`, ...signIn,
      `select is((select jsonb_object_agg(kind, n) from (select kind, count(*)::int n from public.read_published_managed_content(${id}) group by kind) k),`,
      `  ${quote(JSON.stringify({ course_overview: 1, note: now.note.length, theory_question: now.theory_question.length }))}::jsonb, ${label('the page has every topic and theory question, and no answer')});`,
      `select is((select jsonb_agg(payload->'practice' order by (payload->>'number')::int) from public.read_published_managed_content(${id}) where kind = 'note'),`,
      `  ${quote(JSON.stringify(topics.map(topic => [{ topic, named: false }])))}::jsonb, ${label('every topic opens its own practice')});`,
      `select is((select jsonb_agg(jsonb_build_array(topic, bank_size) order by ordinal) from public.published_cbt_topics(${id}, ${quote(JSON.stringify(topics))}::jsonb)),`,
      `  ${quote(JSON.stringify(topics.map((topic, index) => [topic, counts[index]])))}::jsonb, ${label('each practice topic has all its questions')});`, 'reset role;',
      ...[...others.map((_key, index) => index + 2), 4].map(n => `select throws_ok($$select pg_temp.bank(${n}, ${id})$$, 'CI403', null, ${label(n === 4 ? 'a student without a plan has no access' : `an ${others[n - 2]} student has no access`)});`),
      'set local role service_role;')
    const start = (key, rest) => `insert into outcome values (${quote(`${course.code}:${key}`)}, public.practice_start(pg_temp.s(1), ${quote(uuidV5(`package-24dec:${course.code}:${key}`))}, ${id}, 'new', null, ${rest}));`
    lines.push(start('topic', `10, 10800, '[]', null, null, null, 'instant', ${quote(topics.at(-1))}`),
      `select is((select jsonb_build_array(result->>'state', result->'attempt'->>'topic', jsonb_array_length(result->'attempt'->'questions')) from outcome where key = ${quote(`${course.code}:topic`)}),`,
      `  ${quote(JSON.stringify(['ready', topics.at(-1), Math.min(10, counts.at(-1))]))}::jsonb, ${label('practice opens on its last topic')});`,
      start('exam', `50, ${seconds}, '[]', 50, ${seconds}, false`),
      `select is((select jsonb_build_array(result->>'state', (result->'attempt'->>'duration_seconds')::int, jsonb_array_length(result->'attempt'->'questions')) from outcome where key = ${quote(`${course.code}:exam`)}),`,
      `  ${quote(JSON.stringify(['ready', seconds, 50]))}::jsonb, ${label(`the exam has 50 questions in ${course.minutes} minutes`)});`,
      `select is((select count(*)::int from outcome, jsonb_array_elements(result->'attempt'->'questions') q where key = ${quote(`${course.code}:exam`)} and (q ? 'correct_option' or q ? 'explanation')), 0, ${label('and gives no answer away')});`,
      'reset role;', '')
  }
  lines.push('select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** The app's lists of courses, exams and practice topics, with the package's: a new course's entry, and a changed one's topics. */
function moduleOutputs(outputs, plan, banks) {
  const { coursesModule, sectionsModule } = require('./official-banks.cjs')
  const { EXAM_QUESTIONS } = require('./official-banks/decisions.cjs')
  // A course with no practice questions (ACC121) is on none of them.
  const entries = plan.courses.filter(course => (COURSES.find(row => row.code === course.copyOf) ?? course).expected.questions).map(({ code, contentKey, sections, catalogue, title, units, minutes }) => ({ code, slug: contentKey, sections,
    ...(catalogue ? { course: { title, level: Number(catalogue.level.slice(0, 3)), semester: catalogue.period === 'second-semester' ? 2 : 1, units,
      examQuestions: EXAM_QUESTIONS, examMinutes: minutes } } : {}) }))
  for (const [name, module] of [['official-bank-sections.ts', sectionsModule], ['official-bank-courses.ts', coursesModule]]) {
    const output = outputs.find(([file]) => file === path.join(ROOT, 'lib/data', name))
    assert.equal(output?.[1], module(banks), `${name}: the earlier layers' list`)
    output[1] = module([...banks, ...entries])
  }
}

function pin(source, from, to, where) {
  if (source.includes(to)) return source
  assert.equal(source.split(from).length, 2, `${where}: "${from.slice(0, 80)}" once`)
  return source.replace(from, () => to)
}
/** The words of the copy guard that are a course's own subject, each read in its sentence: where, which word and why. */
const REVIEWED = [
  ['compensation-benefit-management course_overview course-overview ', 'graded', 'graded salary structures, which the course teaches'],
  ['compensation-benefit-management note guide-topic:10 ', 'graded', 'graded and broad-band salary structures'],
  ['compensation-benefit-management model_answer theory-answer:EHR305-T015 ', 'graded', 'the graded salary structure the question asks for'],
  ['compensation-benefit-management rubric theory-rubric:EHR305-T015 ', 'graded', 'graded against broad-band structures'],
  ['comparative-human-resource-management-employment-relations note guide-topic:11 ', 'AI', 'AI and automation in the future of work'],
  ['human-resource-information-systems note guide-topic:1 ', 'database', 'the database an HR information system is built on'],
  ['human-resource-information-systems note guide-topic:1 ', 'server', 'servers among the hardware of an HR information system'],
  ['human-resource-information-systems note guide-topic:7 ', 'database', "IPPIS, the federal government's payroll and personnel database"],
  ['human-resource-information-systems note guide-topic:8 ', 'database', 'a job database for managers'],
  ['human-resource-information-systems note guide-topic:11 ', 'graded', 'examination results as an example of assessing and developing'],
  ['human-resource-information-systems note guide-topic:12 ', 'AI', 'AI features of HR software'],
  ['human-resource-information-systems model_answer theory-answer:EHR311-T001 ', 'database', 'the database an HR information system is built on'],
  ['human-resource-information-systems model_answer theory-answer:EHR311-T002 ', 'database', 'database software among the elements of an HR information system'],
  ['human-resource-information-systems model_answer theory-answer:EHR311-T002 ', 'server', 'servers among the hardware of an HR information system'],
  ['human-resource-information-systems model_answer theory-answer:EHR311-T012 ', 'database', "IPPIS, the federal government's payroll and personnel database"],
  ['introduction-sociology-1 note guide-topic:7 ', 'unverified', 'gossip as spreading unverified information about others'],
  ['introduction-sociology-1 model_answer theory-answer:SOC101-T015 ', 'AI', 'job loss through automation and AI, a problem of technology'],
  ['entrepreneurship-innovation theory_question theory:ENT211-T004 ', 'self-assessment', "the entrepreneur's self-assessment profile the course teaches"],
  ['entrepreneurship-innovation model_answer theory-answer:ENT211-T004 ', 'self-assessment', "the entrepreneur's self-assessment profile the course teaches"],
]
function reviewed(source) {
  const open = "\n  // The owner's package of 24 Dec 2026: the words its courses teach.\n", list = /(const REVIEWED = \[\n[\s\S]*?)\n\]\n/
  assert.ok(list.test(source), 'stored-content: its reviewed list')
  return source.replace(list, (_match, start) => `${start.split(open)[0]}${open}${REVIEWED.map(([topic, label, reason]) =>
    `  { topic: ${JSON.stringify(topic)}, label: '${label}',\n    reason: ${JSON.stringify(reason)} },`).join('\n')}\n]\n`)
}
/** Earlier app tests that read the site's final state read this package's. Each number they give is written as the earlier one
 *  plus what the package's config says it adds, so a later course of the package changes no line here. */
function appPins(outputs) {
  const edit = require('./calc-20dec-tests.cjs').editor(outputs), at = file => path.join(ROOT, file)
  const config = "require('../../scripts/managed-content/package-24dec-config.cjs')"
  edit(at('lib/campus-bot/calculation-courses.test.cjs'), source => {
    const where = 'calculation-courses'
    source = pin(source, '\nfunction seeded() {', `
// The owner's package of 24 Dec 2026: a new course whose exam runs 40 minutes is flagged by its own migration's document.
const { COURSES: PACKAGE_24DEC, migrationFor } = ${config}
const PACKAGE_FLAGGED = PACKAGE_24DEC.filter(course => course.catalogue && fs.readFileSync(path.join(MIGRATIONS, migrationFor(course)), 'utf8')
  .includes('"calculation":true'))

function seeded() {`, where)
    source = pin(source, '  return [...seeded(), added[1], ...batches.flat()].sort()', '  return [...seeded(), added[1], ...batches.flat(), ...PACKAGE_FLAGGED.map(course => course.contentKey)].sort()', where)
    source = pin(source, '  assert.equal(expected.length, 73)', '  assert.equal(expected.length, 73 + PACKAGE_FLAGGED.length)', where)
    // The list the owner has is the earlier courses'; the package's are the ones its config gives 40 minutes.
    return pin(source, '  const codes = flagged().map(key => getQuizConfigurationByCourseSlug(key).courseCode).sort()\n',
      `  const codes = flagged().map(key => getQuizConfigurationByCourseSlug(key).courseCode).sort()
    .filter(code => !PACKAGE_FLAGGED.some(course => course.code === code))
  assert.deepEqual(PACKAGE_FLAGGED.map(course => course.code), PACKAGE_24DEC.filter(course => course.catalogue && course.minutes === CALCULATION_MINUTES)
    .map(course => course.code))\n`, where)
  })
  edit(at('lib/campus-bot/chat-memory.test.cjs'), source => {
    const where = 'chat-memory'
    // Its first version (PR 2) counted no topic that goes.
    source = source.replace(/\n\/\/ The guide topics of the owner's package of 24 Dec 2026's new courses[\s\S]*?(?=\ntest\('every currently published topic)/, '')
    source = pin(source, "\ntest('every currently published topic", `
// The guide topics of the owner's package of 24 Dec 2026's new courses, a copy's among them, less those it takes off the site.
const { COURSES: PACKAGE_24DEC } = ${config}
const PACKAGE_TOPICS = PACKAGE_24DEC.filter(course => course.catalogue)
  .reduce((sum, course) => sum + (PACKAGE_24DEC.find(row => row.code === course.copyOf) ?? course).expected.topics, 0)
  - PACKAGE_24DEC.reduce((sum, course) => sum + Object.keys((PACKAGE_24DEC.find(row => row.code === course.copyOf) ?? course).retired ?? {}).length, 0)

test('every currently published topic`, where)
    return source.replaceAll('  assert.equal(report.topics, 1006)', '  assert.equal(report.topics, 1006 + PACKAGE_TOPICS)')
  })
  // Every course of the site, and every one a migration created: the package's new courses among them.
  for (const [file, up, count] of [['lib/courses/build-time-study.test.cjs', '../..', '  assert.equal(Object.keys(PUBLISHED_STUDY).length, 101'],
    ['app/courses/[slug]/overview-bank-topics.test.cjs', '../../..', '  assert.equal(OFFICIAL_BANK_COURSES.length, 85'],
    ['scripts/managed-content/owner-rule.test.cjs', '../..', '  assert.equal((module.match(/^ {2}"/gm) ?? []).length, after.registry.length + 66']]) {
    edit(at(file), source => pin(source, `${count})`, `${count} + require('${up}/scripts/managed-content/package-24dec-config.cjs').COURSES.filter(course => course.catalogue).length)`, file))
  }
  edit(at('scripts/landing/figures.test.cjs'), source => {
    const where = 'figures.test'
    source = pin(source, '  const ready = readyCourses()\n', `  // The owner's package of 24 Dec 2026: what its courses publish, as the generated build-time module counts it.
  const { COURSES: PACKAGE_COURSES } = require('../managed-content/package-24dec-config.cjs')
  const { PUBLISHED_STUDY } = require('../../lib/data/published-study.ts')
  for (const { contentKey } of PACKAGE_COURSES) published.set(contentKey, PUBLISHED_STUDY[contentKey].cbt)

  const ready = readyCourses()\n`, where)
    return pin(source, '  const copied = new Set([...copies, ...later.filter(plan => plan.copyOf)].map(copy => copy.contentKey))',
      '  const copied = new Set([...copies, ...later.filter(plan => plan.copyOf), ...PACKAGE_COURSES.filter(course => course.copyOf)].map(copy => copy.contentKey))', where)
  })
  edit(at('lib/student-copy/stored-content.test.cjs'), source => {
    const where = 'stored-content'
    // Both of its tests read the same texts, and building them reads every layer: once is enough.
    source = pin(reviewed(source), '\nfunction storedTexts() {\n', `
let stored = null
function storedTexts() {
  return (stored ??= readStoredTexts())
}
function readStoredTexts() {\n`, where)
    source = source.replace(/  \/\/ The owner's package of 24 Dec 2026: every topic, home page and theory item[\s\S]*?(?=  const texts = \[\]\n)/, '')
    return pin(source, '  const texts = []\n', `  // The owner's package of 24 Dec 2026: every topic, home page and theory item it adds or revises.
  const package24 = require(path.join(root, 'scripts/managed-content/package-24dec.cjs'))
  for (const course of package24.packagePlan(calc20.publishedWithUpdate(after13A, update20)).courses) {
    for (const row of course.items.filter(entry => STUDY_KINDS.includes(entry.kind))) {
      if (row.retire) published.delete(row.itemId)
      else published.set(row.itemId, { course: course.contentKey, kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
    }
  }
  const texts = []\n`, where)
  })
}

/** Everything the package writes, after every earlier layer's outputs. `banks` are the bank imports, for the app's lists. */
function addOutputs(outputs, plan, banks) {
  undoOutputs(outputs)
  outputs.push([path.join(MIGRATIONS, ENGINE_MIGRATION), engineSql()], [path.join(MIGRATIONS, RETIRE_MIGRATION), retireSql()], ...plan.courses.map(course => [path.join(MIGRATIONS, course.migration), courseMigrationSql(course)]),
    [path.join(TESTS, `${PREFIX}.test.sql`), databaseTestSql(plan)], [path.join(TESTS, `${PREFIX}_students.test.sql`), studentsTestSql(plan)])
  moduleOutputs(outputs, plan, banks)
  appPins(outputs)
}

module.exports = { COURSES, EARLIER_TESTS, UNDO, addOutputs, databaseTestSql, studentsTestSql, withUndo }
