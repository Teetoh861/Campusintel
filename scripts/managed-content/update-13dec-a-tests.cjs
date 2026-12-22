// Tests of part A of the rest of the owner's update of 13 Dec 2026 (update-13dec-a.cjs): its database acceptance test, the
// earlier tests that undo it first, and the snapshots of earlier tests it changes, each by a named replacement that is
// checked to apply, so a test that changed elsewhere stops the build instead of being rewritten silently.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const config = require('./update-13dec-a-config.cjs')
const ROOT = path.resolve(__dirname, '../..')
const TESTS = path.join(ROOT, 'supabase/tests')
const OPERATOR = '11111111-1111-4111-8111-111111111111'
const quote = text => `'${String(text).replaceAll("'", "''")}'`
const uuids = list => `array[${list.map(quote).join(', ')}]::uuid[]`

/** One snapshot change: `from` becomes `to`, `count` times; a test that already has `to` is left as it is. A `to` that
 *  keeps `from` in it adds text after or before it, so `from` stays once the change is made. */
/** The later update that pins some of these lines again. */
const LATER_UPDATE = 'the calculations update of 20 Dec 2026'

function pin(source, from, to, where, count = 1) {
  if (to.includes(from) ? source.includes(to) : !source.includes(from) && source.includes(to)) return source
  // A line a later update pins again (calc-20dec-tests.cjs) holds that update's text, which names it.
  if (!source.includes(from) && source.includes(LATER_UPDATE)) return source
  assert.equal(source.split(from).length - 1, count, `${where}: "${from.slice(0, 90)}" ${count} time(s)`)
  return source.replaceAll(from, to)
}

/** Edits a test that is among the outputs, or reads a hand-written one and adds it to them when it changes. */
const editor = outputs => (file, transform) => {
  const filename = path.join(ROOT, file), existing = outputs.find(output => output[0] === filename)
  const source = existing ? existing[1] : fs.readFileSync(filename, 'utf8')
  const generated = transform(source)
  if (existing) existing[1] = generated
  else if (generated !== source) outputs.push([filename, generated])
}

/** The hand-written tests that undo the layers beneath this update undo it first: those that undo the 10 Dec LAG-FIN343
 *  update, and the official bank rows test, which rolls BUA205's first bank back. That one is among the outputs already, as
 *  the module of the first PSY-CM101 and GST102 banks (psy-gst102-13dec-tests.cjs) rewrites its count. */
function handWrittenRollbacks(outputs, ROLLBACKS, generated = new Set(outputs.map(output => output[0]))) {
  // The 10 Dec layers' rollbacks, however a hand-written test words them.
  const tenDec = /private\.(lag_fin343_10dec_(theory|guide)|official_bank_lag_fin343_10dec_revision)\('rollback'\)/
  const rows = 'official_bank_rows.test.sql'
  for (const name of fs.readdirSync(TESTS).filter(file => file.endsWith('.test.sql')).sort()) {
    const filename = path.join(TESTS, name)
    // Every other test the generator wrote is generated, and undoes this update with them (update-13dec-a.cjs); a hand-written
    // test the 8 Dec handoff's rollback edited is among the outputs, and still hand-written (generate.cjs, `generated`).
    if (name !== rows && generated.has(filename)) continue
    editor(outputs)(path.relative(ROOT, filename), source => {
      if (source.includes(ROLLBACKS) || (!tenDec.test(source) && name !== rows)) return source
      assert.equal(source.split('select no_plan();').length, 2, `${name}: one no_plan`)
      return source.replace('select no_plan();', 'select no_plan();\n' + ROLLBACKS)
    })
  }
}

/** LAG-PRM109 (owner, 17 Dec 2026): LAG-BUA111's bank and guide under Procurement's code, on the course its bank copy created,
 *  which the catalogue course already on Procurement 100 Level, First Semester links. Each question and note is LAG-BUA111's
 *  as this update leaves it (a note but for its link to a withdrawn theory question), with ids of its own; a Procurement
 *  student reads it under its own code and title, and Campus Bot names it; the guide copy runs again unchanged, refuses a
 *  note edited on its own, rolls back deleting nothing and applies again. The bank copy's own import is tested with every
 *  other bank (official_banks.test.sql). It runs last, after this update's own rollback and apply have been checked. */
function lagPrm109Sql(plan) {
  const { GUIDE_ACTOR } = require('./study-guides.cjs')
  const { OFFICIAL_COURSES } = require('./official-banks/decisions.cjs')
  const { bank, guide, sourceCourseId } = plan.lagPrm109
  const copy = config.LAG_PRM109
  const id = value => `'${value}'::uuid`
  const label = text => quote(`${copy.code}: ${text}`)
  const sourceLabel = text => quote(`${copy.copyOf}: ${text}`)
  const course = id(bank.courseId), source = id(sourceCourseId), guideName = quote(guide.guide)
  const questions = bank.counts.bank, notes = guide.notes.length
  const fixture = (kind, n) => `${{ user: '13a00000', session: '13a00001', request: '13a00002' }[kind]}-0000-4000-8000-${String(n).padStart(12, '0')}`
  const claims = n => `set local request.jwt.claims = '{"sub":"${fixture('user', n)}","role":"authenticated","session_id":"${fixture('session', n)}"}';`
  const sourceTitle = OFFICIAL_COURSES[copy.copyOf].title
  return [
    '-- ---------------------------------------------------------------------------------------------------------------',
    `-- ${copy.code} (${copy.contentKey}): a copy of ${copy.copyOf} (${plan.lagBua111Guide.contentKey}), as this update leaves it.`,
    '-- ---------------------------------------------------------------------------------------------------------------',
    'create function pg_temp.copy_published(p_course uuid, p_kind text) returns table (source_key text, payload jsonb, place integer)',
    'language sql stable as $$',
    '  select i.source_key, r.payload, i.position from public.managed_content_items i',
    '  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
    '  where i.course_id = p_course and i.kind = p_kind $$;',
    "-- A first semester student at the given level of the first department (by key) that takes the course there, on the",
    "-- free month: the student's own courses and Campus Bot.",
    'create function pg_temp.copy_student(p_n integer, p_code text, p_level text) returns void language plpgsql as $$',
    'begin',
    '  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,',
    '    raw_user_meta_data, created_at, updated_at)',
    "  values ('00000000-0000-0000-0000-000000000000', ('13a00000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,",
    "    'authenticated', 'authenticated', 'part-a-copy-' || p_n || '@example.test', 'x', now(),",
    "    '{\"provider\":\"email\",\"providers\":[\"email\"]}', '{}', now(), now());",
    "  insert into auth.sessions (id, user_id, created_at, updated_at) values (('13a00001-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,",
    "    ('13a00000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid, now(), now());",
    "  update public.profiles set first_name = 'Ada', department_id = (select a.department_id from public.course_applicability a",
    '      join public.institutional_courses c on c.id = a.institutional_course_id join public.departments d on d.id = a.department_id',
    '      join public.academic_levels l on l.id = a.academic_level_id and l.key = p_level',
    "      join public.academic_periods p on p.id = a.academic_period_id and p.key = 'first-semester'",
    '      where c.course_code = p_code order by d.key limit 1),',
    '    academic_level_id = (select id from public.academic_levels where key = p_level),',
    "    academic_period_id = (select id from public.academic_periods where key = 'first-semester')",
    "    where id = ('13a00000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid;",
    '  insert into public.entitlement_grants (user_id, source, starts_at, ends_at, ai_terms, ai_units, created_by)',
    "    values (('13a00000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid, 'early_access', now() - interval '1 day',",
    "      now() + interval '20 days', 'uncapped', null, 'update-13dec-a-test');",
    'end $$;',
    "-- The course's first published note, as Ask Campus Bot opens it.",
    'create function pg_temp.copy_first_note(p_course uuid) returns uuid language sql stable as $$',
    "  select id from public.managed_content_items where course_id = p_course and kind = 'note' and published_revision is not null",
    '  order by position nulls last, created_at, id limit 1 $$;',
    'update private.campus_bot_settings set ask_enabled = true;',
    `select is((select jsonb_agg(jsonb_build_array(id, course_code, display_title)) from public.institutional_courses where repository_course_id = ${course}),`,
    `  ${quote(JSON.stringify([[copy.catalogueId, copy.code, copy.title]]))}::jsonb, ${label('its catalogue course links its course once, under its own code and title')});`,
    `select is((select array_agg(d.key || ' ' || l.key || ' ' || p.key) from public.course_applicability a`,
    '  join public.departments d on d.id = a.department_id join public.academic_levels l on l.id = a.academic_level_id',
    `  join public.academic_periods p on p.id = a.academic_period_id where a.institutional_course_id = ${id(copy.catalogueId)}),`,
    `  array['procurement ${copy.level} ${copy.semesters[0]}'], ${label('it stays on Procurement 100 Level, First Semester, and nowhere else')});`,
    `select is((select jsonb_agg(jsonb_build_array(course_code, display_title)) from public.institutional_courses where repository_course_id = ${source}),`,
    `  ${quote(JSON.stringify([[copy.copyOf, sourceTitle]]))}::jsonb, ${sourceLabel('its course is linked once, as before')});`,
    `select is(${'pg_temp.published'}(${course}, 'cbt_question'), ${questions}, ${label(`${questions} questions are published`)});`,
    `select is(pg_temp.published(${course}, 'note'), ${notes}, ${label(`${notes} notes are published`)});`,
    `select is((select count(*)::int from public.managed_content_items where course_id = ${course}`,
    "  and kind in ('theory_question', 'model_answer', 'rubric', 'course_overview') and published_revision is not null), 0,",
    `  ${label('no theory and no overview are published')});`,
    `select is((select count(*)::int from public.managed_content_items where course_id = ${course} and published_revision is null), 0,`,
    `  ${label('nothing else is on its new course')});`,
    `select is((select count(*)::int from pg_temp.copy_published(${course}, 'cbt_question') c`,
    `  join pg_temp.copy_published(${source}, 'cbt_question') s using (source_key) where c.payload = s.payload), ${questions},`,
    `  ${label(`each question is ${copy.copyOf}'s exactly, her additions of 13 Dec 2026 among them: its prompt, options, answer, explanation and topic`)});`,
    `select is(pg_temp.published(${source}, 'cbt_question'), ${questions}, ${sourceLabel(`its ${questions} questions, as before`)});`,
    `select is((select count(*)::int from pg_temp.copy_published(${course}, 'note') c`,
    `  join pg_temp.copy_published(${source}, 'note') s using (source_key)`,
    `  where c.payload = s.payload - 'theory' and c.place is not distinct from s.place), ${notes},`,
    `  ${label(`each note is ${copy.copyOf}'s as her new guide publishes it, in the same place, but for its link to a withdrawn theory question`)});`,
    `select is(pg_temp.published(${source}, 'note'), ${notes}, ${sourceLabel(`its ${notes} notes, as before`)});`,
    `select is((select count(distinct n.item_id)::int from private.note_passages n join public.managed_content_items i on i.id = n.item_id`,
    `  and n.revision = i.published_revision where i.course_id = ${course} and i.kind = 'note'), ${notes},`,
    `  ${label('Campus Bot reads every note: each has its passages')});`,
    `select is((select count(*)::int from public.managed_content_items c join public.managed_content_items s`,
    `  on s.id = c.id or s.question_id = c.question_id where c.course_id = ${course} and s.course_id = ${source}), 0,`,
    `  ${label('its questions and notes have ids of their own')});`,
    `-- A correction published on ${copy.copyOf} alone is drift, and the check above counts it.`,
    'savepoint copy_drift;',
    "update public.managed_content_revisions r set payload = jsonb_set(r.payload, '{prompt}', '\"A correction on the source alone\"')",
    `  from public.managed_content_items i where i.id = r.item_id and r.revision = i.published_revision and i.source_key = ${quote(bank.add[0].sourceKey)}`,
    `    and i.course_id = ${source};`,
    `select is((select count(*)::int from pg_temp.copy_published(${course}, 'cbt_question') c`,
    `  join pg_temp.copy_published(${source}, 'cbt_question') s using (source_key) where c.payload = s.payload), ${questions - 1},`,
    `  ${label('a question that differs from its source is not counted as a copy')});`,
    'rollback to savepoint copy_drift;',
    `-- A ${copy.code} student and a ${copy.copyOf} student.`,
    `select pg_temp.copy_student(1, ${quote(copy.code)}, ${quote(copy.level)});`,
    `select pg_temp.copy_student(2, ${quote(copy.copyOf)}, ${quote(copy.level)});`,
    'set local role authenticated;',
    claims(1),
    `select is((select count(*)::int from public.read_published_managed_content(${course}) where kind = 'note'), ${notes},`,
    `  ${label(`a Procurement student reads its ${notes} notes`)});`,
    `select is((select bank_size from public.published_cbt_summary(array[${course}])), ${questions},`,
    `  ${label(`and practises its ${questions} questions`)});`,
    claims(2),
    `select is((select count(*)::int from public.read_published_managed_content(${source}) where kind = 'note'), ${notes},`,
    `  ${sourceLabel(`a student of its department reads its ${notes} notes, as before`)});`,
    `select is((select bank_size from public.published_cbt_summary(array[${source}])), ${questions},`,
    `  ${sourceLabel(`and practises its ${questions} questions, as before`)});`,
    `select throws_ok($$select * from public.published_cbt_summary(array[${course}])$$, 'CI403', null,`,
    `  ${label(`a ${copy.copyOf} student does not read it: it is not on their list`)});`,
    'reset role;',
    `select is(public.begin_campus_bot_chat('${fixture('session', 1)}', '${fixture('request', 1)}',`,
    `  ${course}, pg_temp.copy_first_note(${course}), true) -> 'course',`,
    `  ${quote(JSON.stringify({ code: copy.code, title: copy.title }))}::jsonb, ${label('Campus Bot names this course to its student')});`,
    `select is(public.begin_campus_bot_chat('${fixture('session', 2)}', '${fixture('request', 2)}',`,
    `  ${source}, pg_temp.copy_first_note(${source}), true) -> 'course',`,
    `  ${quote(JSON.stringify({ code: copy.copyOf, title: sourceTitle }))}::jsonb, ${sourceLabel('Campus Bot names this course to its student, as before')});`,
    `-- ${copy.code}'s notes: a rerun, an edit refused, rollback and apply again.`,
    `select is(private.study_guide(${guideName}, 'apply'), 'unchanged', ${label('a rerun of the guide copy is unchanged')});`,
    'savepoint edited_copy;',
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  select id, current_revision + 1, '{"title":"Operator draft","body":"Draft"}'::jsonb, '${OPERATOR}'`,
    `  from public.managed_content_items where id = pg_temp.copy_first_note(${course});`,
    `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = pg_temp.copy_first_note(${course});`,
    `select throws_ok($$select private.study_guide(${guideName}, 'rollback')$$, 'P0001', ${quote(`Study guide ${copy.code}: the published notes, theory or overview are not the ones this import published`)},`,
    `  ${label('a copied note edited on its own is refused')});`,
    'rollback to savepoint edited_copy;',
    `select is(private.study_guide(${guideName}, 'rollback'), 'rolled-back', ${label('the guide copy rolls back')});`,
    `select is(pg_temp.published(${course}, 'note'), 0, ${label('its notes are unpublished')});`,
    `select is((select count(*)::int from public.managed_content_items where course_id = ${course} and kind = 'note'`,
    `  and created_by = '${GUIDE_ACTOR}'), ${notes}, ${label('and none is deleted')});`,
    `select is(pg_temp.published(${source}, 'note'), ${notes}, ${sourceLabel(`its ${notes} notes stay published`)});`,
    `select is(private.study_guide(${guideName}, 'rollback'), 'unchanged', ${label('a second rollback is unchanged')});`,
    `select is(private.study_guide(${guideName}, 'apply'), 'applied', ${label('apply after rollback')});`,
    `select is((select count(*)::int from pg_temp.copy_published(${course}, 'note') c`,
    `  join pg_temp.copy_published(${source}, 'note') s using (source_key)`,
    `  where c.payload = s.payload - 'theory' and c.place is not distinct from s.place), ${notes},`,
    `  ${label(`its ${notes} notes are published again, each ${copy.copyOf}'s`)});`,
    `select is((select count(*)::int from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id`,
    `  where i.course_id = ${course} and r.authored_by = '${GUIDE_ACTOR}'), ${notes}, ${label('no revision was written twice')});`,
  ]
}

/** The database acceptance test: after the migrations the six banks and BUA203 publish her new questions, LAG-FIN343 its
 *  corrections, LAG-BUA111 and LAG-FIN343 their new topics, and BUA201, BUA205 and ACC-CM303 their first theory, which
 *  Campus Bot reads; a second apply changes nothing; an unexpected state is refused; rollback restores what the site
 *  published before and deletes nothing; apply again publishes the update again without writing anything twice. */
function databaseTestSql(plan, before = plan.before) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const { layersOf } = require('./update-13dec-a.cjs')
  const layers = layersOf(plan)
  const banks = plan.banks.filter(bank => bank.v2).sort((a, b) => a.migration < b.migration ? -1 : 1)
  const revisedLayers = [plan.lagBua111Guide, plan.lagFin343Guide, plan.lagFin343Theory]
  const fn = name => `private.${name}`
  const added = banks.flatMap(bank => bank.add.map(row => ({ ...row, bank })))
  const reworded = banks.flatMap(bank => bank.keep.filter(row => row.revise).map(row => ({ ...row, bank })))
  const ours = [...added.map(row => row.itemId), ...reworded.map(row => row.itemId), ...layers.flatMap(layer => layer.items.map(item => item.itemId))]
  const oursSet = new Set(ours)
  const fingerprint = rows => crypto.createHash('md5').update([...rows].sort((a, b) => a.itemId < b.itemId ? -1 : 1)
    .map(row => `${row.itemId}:${row.revision}:${jsonbMd5(row.payload)}`).join(',')).digest('hex')
  const fingerprintSql = list => `pg_temp.fingerprint(${uuids(list)})`
  const courseIds = [...new Set([...banks.map(bank => bank.courseId), ...layers.map(layer => layer.courseId)])]
  const slugOf = courseId => before.courses.find(course => course.courseId === courseId).slug
  // Every other item each course publishes, as the earlier layers publish it.
  const others = courseId => Object.values(before.courses.find(course => course.courseId === courseId).kinds).flat()
    .filter(row => !oursSet.has(row.itemId))
  const published = (courseId, kind) => `pg_temp.published(${quote(courseId)}, '${kind}')`
  const notes = revisedLayers.flatMap(layer => layer.items.filter(item => item.kind === 'note'))
  const counts = (when, applied) => [
    ...banks.map(bank => `select is(${published(bank.courseId, 'cbt_question')}, ${applied ? bank.counts.bank : bank.counts.published}, ${quote(`${when}: ${bank.code} publishes ${applied ? bank.counts.bank : bank.counts.published} practice questions`)});`),
    ...plan.firstTheory.flatMap(layer => ['theory_question', 'model_answer', 'rubric'].map(kind =>
      `select is(${published(layer.courseId, kind)}, ${applied ? layer.questions : 0}, ${quote(`${when}: ${layer.code} publishes ${applied ? layer.questions : 0} of kind ${kind}`)});`)),
    ...['theory_question', 'model_answer', 'rubric'].map(kind =>
      `select is(${published(plan.lagFin343Theory.courseId, kind)}, ${config.LAG_FIN343.theory}, ${quote(`${when}: LAG-FIN343 publishes ${config.LAG_FIN343.theory} of kind ${kind}`)});`),
    ...[plan.lagBua111Guide, plan.lagFin343Guide].map(layer => {
      const n = before.courses.find(course => course.courseId === layer.courseId).kinds.note.length
      return `select is(${published(layer.courseId, 'note')}, ${n}, ${quote(`${when}: every one of ${layer.code}'s ${n} notes is published`)});`
    })]
  const updated = when => [
    ...counts(when, true),
    ...revisedLayers.flatMap(layer => layer.items.map(item => `select ok((select i.published_revision = ${item.base + 1} and i.approved_revision = ${item.base + 1} and i.current_revision = ${item.base + 1} and i.published_parent_revision is not distinct from ${item.parentRevision ?? 'null'} and md5(r.payload::text) = '${jsonbMd5(item.after)}' and r.authored_by = '${layer.actor}' from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${item.itemId}'), ${quote(`${when}: ${layer.code} ${item.sourceKey} publishes her text of 13 Dec at revision ${item.base + 1}`)});`)),
    ...reworded.map(row => `select ok((select i.published_revision = ${row.revision} and i.current_revision = ${row.revision} and md5(r.payload::text) = '${jsonbMd5(row.payload)}' from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${row.itemId}'), ${quote(`${when}: ${row.bankId} publishes her explanation of 13 Dec at revision ${row.revision}`)});`),
    ...banks.filter(bank => bank.add.length).map(bank => `select is(${fingerprintSql(bank.add.map(row => row.itemId))}, '${fingerprint(bank.add.map(row => ({ ...row, revision: 1 })))}', ${quote(`${when}: ${bank.code}'s ${bank.add.length} new questions are published at revision one, as her file has them`)});`),
    ...plan.firstTheory.flatMap(layer => [
      `select is(${fingerprintSql(layer.items.map(item => item.itemId))}, '${fingerprint(layer.items.map(item => ({ ...item, revision: 1, payload: item.after })))}', ${quote(`${when}: ${layer.code}'s ${layer.questions} theory questions, answers and rubrics are published at revision one`)});`,
      `select is((select array_agg(position order by position) from public.managed_content_items where course_id = '${layer.courseId}' and kind = 'theory_question' and published_revision is not null), array[${Array.from({ length: layer.questions }, (_, n) => n + 1).join(',')}], ${quote(`${when}: ${layer.code}'s questions are in her order`)});`]),
    `select is((select count(distinct p.item_id)::int from private.note_passages p join public.managed_content_items i on i.id = p.item_id and p.revision = i.published_revision where i.id = any (${uuids(notes.map(item => item.itemId))})), ${notes.length}, ${quote(`${when}: Campus Bot reads every changed topic at its new revision`)});`,
    ...courseIds.map(courseId => `select is(pg_temp.others('${courseId}'), '${fingerprint(others(courseId))}', ${quote(`${when}: every other ${slugOf(courseId)} item publishes what it published before the update`)});`)]
  const rollbackOrder = [...layers.slice().reverse().map(layer => [fn(layer.name), `${layer.code} ${layer.name.endsWith('_theory') ? 'theory' : 'guide'}`]),
    ...banks.slice().reverse().map(bank => [fn(bank.functionName), `${bank.code} bank`])]
  const applyOrder = rollbackOrder.slice().reverse()
  const snapshot = where => [
    `  select jsonb_build_object('items', (select md5(string_agg(to_jsonb(i)::text, ',' order by i.id)) from public.managed_content_items i${where('i.id')}),`,
    `    'revisions', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.revision)) from public.managed_content_revisions r${where('r.item_id')}),`,
    `    'reviews', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.lock_version)) from public.managed_content_reviews r${where('r.item_id')}),`,
    `    'publications', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.lock_version)) from public.managed_content_publications r${where('r.item_id')}),`,
    `    'passages', (select md5(string_agg(to_jsonb(p)::text, ',' order by p.item_id, p.ordinal)) from private.note_passages p${where('p.item_id')})) $$;`]
  const firstNote = plan.lagBua111Guide.items.find(item => item.kind === 'note')
  const t038 = plan.lagFin343Theory.items.find(item => item.kind === 'theory_question')
  const bua201 = plan.firstTheory[0], bua201Question = bua201.items.find(item => item.kind === 'theory_question')
  const guideLabel = plan.lagBua111Guide.label, theoryLabel = plan.lagFin343Theory.label
  const functions = [...layers.flatMap(layer => [`${fn(layer.name)}(text)`, `${fn(layer.name)}_state(jsonb,uuid)`])]
  const lines = [
    "-- GENERATED by scripts/managed-content/generate.cjs: part A of the rest of the owner's update of 13 Dec 2026.",
    'begin;', 'select no_plan();',
    'create table pg_temp.ours(id uuid primary key);',
    `insert into pg_temp.ours select unnest(${uuids(ours)});`,
    'create function pg_temp.published(p_course uuid, p_kind text) returns integer language sql stable as $$',
    '  select count(*)::int from public.managed_content_items where course_id = p_course and kind = p_kind and published_revision is not null $$;',
    'create function pg_temp.fingerprint(p_ids uuid[]) returns text language sql stable as $$',
    "  select md5(string_agg(i.id::text || ':' || i.published_revision || ':' || md5(r.payload::text), ',' order by i.id))",
    '  from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
    '  where i.id = any (p_ids) $$;',
    'create function pg_temp.others(p_course uuid) returns text language sql stable as $$',
    "  select md5(string_agg(i.id::text || ':' || i.published_revision || ':' || md5(r.payload::text), ',' order by i.id))",
    '  from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
    '  where i.course_id = p_course and i.published_revision is not null and not exists (select 1 from pg_temp.ours o where o.id = i.id) $$;',
    'create function pg_temp.protected_state() returns jsonb language sql stable as $$',
    ...snapshot(column => ` where not exists (select 1 from pg_temp.ours o where o.id = ${column})`),
    'create function pg_temp.full_state() returns jsonb language sql stable as $$',
    ...snapshot(() => ''),
    ...updated('after the migrations'),
    ...banks.filter(bank => bank.add.length).map(bank => `select is((select count(*)::int from public.managed_content_items where id = any (${uuids(bank.add.map(row => row.itemId))}) and kind = 'cbt_question' and course_id = '${bank.courseId}' and created_by = '${bank.actor}' and question_id = any (${uuids(bank.add.map(row => row.questionId))})), ${bank.add.length}, ${quote(`${bank.code}: the new questions are migration-owned, under their own ids`)});`),
    'create temp table baseline as select pg_temp.protected_state() protected, pg_temp.full_state() everything,',
    '  (select count(*) from public.managed_content_items) items, (select count(*) from public.managed_content_revisions) revisions;',
    ...applyOrder.map(([call, what]) => `select is(${call}('apply'), 'unchanged', ${quote(`${what}: apply again is unchanged`)});`),
    "select is(pg_temp.full_state(), (select everything from baseline), 'a second apply changes nothing');",
    `select throws_ok($$select ${fn(plan.lagBua111Guide.name)}('undo')$$, 'P0001', ${quote(`${guideLabel}: invalid action`)}, 'an unknown action is refused');`,
    // Refusals: an operator draft of one of its notes or theory questions, and another note published at another revision.
    'savepoint operator_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, ${firstNote.base + 2}, jsonb_set(payload, '{title}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${firstNote.itemId}' and revision = ${firstNote.base + 1};`,
    `update public.managed_content_items set current_revision = ${firstNote.base + 2} where id = '${firstNote.itemId}';`,
    `select throws_ok($$select ${fn(plan.lagBua111Guide.name)}('rollback')$$, 'P0001', ${quote(`${guideLabel}: publication differs from the expected source`)}, 'an operator draft of a note blocks the guide rollback');`,
    'rollback to savepoint operator_draft;',
    'savepoint other_note;',
    'create temp table other_note on commit drop as select i.id, i.published_revision from public.managed_content_items i',
    `  where i.course_id = '${plan.lagBua111Guide.courseId}' and i.kind = 'note' and i.published_revision is not null and i.id <> all (${uuids(plan.lagBua111Guide.items.map(item => item.itemId))}) order by i.id limit 1;`,
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select r.item_id, i.current_revision + 1, r.payload, '${OPERATOR}' from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id join other_note o on o.id = i.id and r.revision = o.published_revision;`,
    'update public.managed_content_items i set current_revision = current_revision + 1, approved_revision = current_revision + 1, published_revision = current_revision + 1 from other_note o where i.id = o.id;',
    `select throws_ok($$select ${fn(plan.lagBua111Guide.name)}('rollback')$$, 'P0001', ${quote(`${guideLabel}: the course publishes other items than the audited set`)}, 'another note republished since blocks the guide rollback');`,
    'rollback to savepoint other_note;',
    'savepoint theory_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, ${t038.base + 2}, jsonb_set(payload, '{prompt}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${t038.itemId}' and revision = ${t038.base + 1};`,
    `update public.managed_content_items set current_revision = ${t038.base + 2} where id = '${t038.itemId}';`,
    `select throws_ok($$select ${fn(plan.lagFin343Theory.name)}('rollback')$$, 'P0001', ${quote(`${theoryLabel}: publication differs from the expected source`)}, 'an operator draft of a revised theory question blocks the theory rollback');`,
    'rollback to savepoint theory_draft;',
    'savepoint first_theory_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, 2, jsonb_set(payload, '{prompt}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${bua201Question.itemId}' and revision = 1;`,
    `update public.managed_content_items set current_revision = 2 where id = '${bua201Question.itemId}';`,
    `select throws_ok($$select ${fn(bua201.name)}('rollback')$$, 'P0001', ${quote(`${bua201.label}: publication differs from the expected source`)}, 'an operator draft of a first theory question blocks its rollback');`,
    'rollback to savepoint first_theory_draft;',
    ...rollbackOrder.map(([call, what]) => `select is(${call}('rollback'), 'rolled-back', ${quote(`${what}: rollback`)});`),
    ...counts('after rollback', false),
    ...revisedLayers.flatMap(layer => layer.items.map(item => `select ok((select i.published_revision = ${item.base} and i.approved_revision = ${item.base} and i.current_revision = ${item.base + 1} and i.published_parent_revision is not distinct from ${item.beforeParent ?? 'null'} and md5(r.payload::text) = '${jsonbMd5(item.before)}' from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${item.itemId}'), ${quote(`after rollback: ${layer.code} ${item.sourceKey} publishes revision ${item.base} again, her text of 13 Dec kept in the history`)});`)),
    ...reworded.map(row => `select ok((select published_revision = ${row.from} and approved_revision = ${row.from} and current_revision = ${row.revision} from public.managed_content_items where id = '${row.itemId}'), ${quote(`after rollback: ${row.bankId} publishes revision ${row.from} again, her explanation kept in the history`)});`),
    `select is((select count(*)::int from public.managed_content_items where id = any (${uuids([...added.map(row => row.itemId), ...plan.firstTheory.flatMap(layer => layer.items.map(item => item.itemId))])}) and published_revision is null), ${added.length + plan.firstTheory.reduce((sum, layer) => sum + layer.items.length, 0)}, 'after rollback: the new questions and the first theory are unpublished and kept');`,
    ...courseIds.map(courseId => `select is(pg_temp.others('${courseId}'), '${fingerprint(others(courseId))}', ${quote(`after rollback: every other ${slugOf(courseId)} item still publishes what it published`)});`),
    "select is((select count(*) from public.managed_content_items), (select items from baseline), 'rollback deletes no items');",
    "select is((select count(*) from public.managed_content_revisions), (select revisions from baseline), 'rollback deletes no revisions');",
    "select is(pg_temp.protected_state(), (select protected from baseline), 'rollback changes no other item');",
    ...rollbackOrder.map(([call, what]) => `select is(${call}('rollback'), 'unchanged', ${quote(`${what}: a second rollback is unchanged`)});`),
    ...applyOrder.map(([call, what]) => `select is(${call}('apply'), 'applied', ${quote(`${what}: applies again`)});`),
    ...updated('applied again'),
    "select is((select count(*) from public.managed_content_items), (select items from baseline), 'reapply creates no item twice');",
    "select is((select count(*) from public.managed_content_revisions), (select revisions from baseline), 'reapply writes no revision twice');",
    "select is(pg_temp.protected_state(), (select protected from baseline), 'every other item, revision, review, publication and passage is unchanged');",
    ...lagPrm109Sql(plan),
    `select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f) from unnest(array['anon','authenticated','service_role']) r, unnest(array[${functions.map(quote).join(', ')}]) f;`,
    'select * from finish();', 'rollback;', '']
  return lines.join('\n')
}

/** The snapshots of earlier tests the update changes. Counts are computed from the layers where an earlier module does so. */
function updateOutputs(outputs, plan, layers) {
  const edit = editor(outputs)
  const { LISTS } = require('./update-13dec-a-catalogue.cjs')
  const acc = layers.later.find(bank => bank.code === config.ACC_CM303.code && bank.migration === config.ACC_CM303.bank)
  assert.ok(acc && acc.shell, 'ACC-CM303: its first bank creates its course')
  const prm = layers.later.find(bank => bank.code === config.LAG_PRM109.code && bank.migration === config.LAG_PRM109.bank)
  assert.ok(prm && prm.shell && prm.copyOf === config.LAG_PRM109.copyOf, "LAG-PRM109: its copy of LAG-BUA111's bank creates its course")
  const created = [acc, prm]
  const gst102 = layers.allGuides.find(guide => guide.code === config.GST102.code)
  assert.ok(gst102 && gst102.overview?.create, 'GST102: its first guide creates its overview')

  // The catalogue: one more identity (ACC-CM303's), two more content links (ACC-CM303's and LAG-PRM109's, on a catalogue
  // course that had none, so one fewer catalogue course is without content), four placements added and two removed.
  edit('supabase/tests/course_registry_schema.test.sql', source => {
    const where = 'course_registry_schema'
    source = pin(source, "  99,\n  'the repository content registry contains exactly ninety-nine identities: fifteen seeded, eighty-three official banks (the ACS213, FIN313, ACS317 and ACS-CM207 copies among them)",
      "  101,\n  'the repository content registry contains exactly one hundred and one identities: fifteen seeded, eighty-five official banks (the ACS213, FIN313, ACS317, ACS-CM207 and LAG-PRM109 copies among them)", where)
    source = pin(source, 'and the eighty-three official-bank identities and the study guide course are exact',
      'and the eighty-five official-bank identities and the study guide course are exact', where)
    source = pin(source, "  (select count(distinct content_key)::int from public.courses),\n  99,", "  (select count(distinct content_key)::int from public.courses),\n  101,", where)
    source = pin(source, "  (select count(*)::int from public.institutional_courses),\n  178,\n  'the catalogue retains its identities and adds four approved identities from the 13 Dec update'",
      "  (select count(*)::int from public.institutional_courses),\n  179,\n  'the catalogue retains its identities, adds four approved identities from the 13 Dec update and ACC-CM303 from part A of it'", where)
    source = pin(source, '    select count(distinct id) = 178\n      and count(distinct (course_code, display_title)) = 178',
      '    select count(distinct id) = 179\n      and count(distinct (course_code, display_title)) = 179', where)
    source = pin(source, "  98,\n  'ninety-eight confirmed catalogue-to-content links are established, eighty-three of them official banks and one a study guide course'",
      "  100,\n  'one hundred confirmed catalogue-to-content links are established, eighty-five of them official banks and one a study guide course'", where)
    source = pin(source, "  98,\n  'confirmed content links are one-to-one'", "  100,\n  'confirmed content links are one-to-one'", where)
    source = pin(source, "  80,\n  'institutional catalogue courses may exist without repository content'",
      "  79,\n  'institutional catalogue courses may exist without repository content'", where)
    source = pin(source, "'the ninety-eight confirmed content links resolve to the exact repository identities'",
      "'the one hundred confirmed content links resolve to the exact repository identities'", where)
    source = pin(source, "  295,\n  'the prior mappings remain and the 13 Dec update adds exactly six placements'",
      "  297,\n  'the prior mappings remain, the 13 Dec update adds exactly six placements, and part A of it adds four and removes two'", where)
    source = pin(source, "    'accounting=31',", "    'accounting=33',", where)
    source = pin(source, "'department totals include only the six placements authorized for the 13 Dec update'",
      "'department totals include only the placements authorized for the 13 Dec update and its part A'", where)
    source = pin(source, "  array['accounting=2', 'business-administration=8', 'ehrm=1', 'finance=9', 'insurance=10', 'taxation=5']::text[],\n  'the prior 300 Level lists remain and Accounting gains two courses, EHRM one, and Taxation three'",
      "  array['accounting=4', 'business-administration=7', 'ehrm=1', 'finance=9', 'insurance=10', 'taxation=5']::text[],\n  'the prior 300 Level lists remain, Accounting gains four courses, EHRM one and Taxation three, and Business Administration loses BUS254'", where)
    source = pin(source, "  183,\n  'the prior 178 linked mappings remain and the three new banks expose exactly five more'",
      "  187,\n  'the prior 178 linked mappings remain, the three new banks expose exactly five more, and part A adds ACC-CM303, LAG-ACS317 and ACC121 to three lists and links LAG-PRM109 on its one'", where)
    source = pin(source, "seeded sharing classifications remain exactly intact; the eighty-three official-bank identities and the study guide course are unresolved",
      "seeded sharing classifications remain exactly intact; the eighty-five official-bank identities and the study guide course are unresolved", where)
    const identity = created.map(bank => `    ${quote(bank.slug)}, ${quote(bank.courseId)}`).join(',\n')
    if (!source.includes(identity)) {
      const anchor = "  ),\n  'all fifteen seeded identities"
      assert.equal(source.split(anchor).length, 2, `${where}: registry identity snapshot anchor`)
      source = source.replace(anchor, `  ) || jsonb_build_object(\n${identity}\n${anchor}`)
    }
    for (const bank of created) {
      const link = quote(`${bank.code}=${bank.slug}`)
      if (source.includes(`    ${link},`) || source.includes(`    ${link}\n`)) continue
      const anchor = "    'ACC101=introduction-financial-accounting-1',"
      assert.ok(source.includes(anchor), `${where}: catalogue link anchor`)
      source = source.replace(anchor, `    ${link},\n${anchor}`)
      source = source.replace(/(  array\[\n)(    'ACC-CM201=financial-accounting-1',[\s\S]*?)(  \]::text\[\])/, (_match, start, body, end) =>
        start + [...body.matchAll(/'([^']+)'/g)].map(match => match[1]).sort().map(value => `    ${quote(value)}`).join(',\n') + '\n' + end)
    }
    source = source.replace(/('unknown', array\[)([\s\S]*?)(    \]::text\[\])/, (_match, start, body, end) => {
      const keys = new Set([...body.matchAll(/'([^']+)'/g)].map(match => match[1]))
      for (const bank of created) keys.add(bank.slug)
      return start + '\n' + [...keys].sort().map(key => `      ${quote(key)}`).join(',\n') + '\n' + end
    })
    return source
  })
  edit('supabase/tests/course_registry_access.test.sql', source => {
    const where = 'course_registry_access'
    source = pin(source, "  99,\n  'authenticated students can read all ninety-nine repository content identities'",
      "  101,\n  'authenticated students can read all one hundred and one repository content identities'", where)
    source = pin(source, "  (select count(*)::int from public.institutional_courses),\n  178,", "  (select count(*)::int from public.institutional_courses),\n  179,", where)
    return pin(source, "  (select count(*)::int from public.course_applicability),\n  295,", "  (select count(*)::int from public.course_applicability),\n  297,", where)
  })
  const ba300 = LISTS.find(list => list.key === 'ba300'), accounting = LISTS.find(list => list.key === 'accounting')
  const codes = list => `array[${list.map(quote).join(', ')}]::text[]`
  edit('supabase/tests/catalogue_v1_1.test.sql', source => {
    const where = 'catalogue_v1_1'
    source = pin(source, `  ${codes(ba300.before)},`, `  ${codes(ba300.after)},`, where)
    // LAG-PRM109's catalogue course (catalogue v1.1, Procurement 100 Level) now links the course its bank copy created.
    source = pin(source, "  array['PRM101=introduction-procurement-1', 'PRM201=procurement-planning-budgeting',",
      `  array['${prm.code}=${prm.slug}', 'PRM101=introduction-procurement-1', 'PRM201=procurement-planning-budgeting',`, where)
    source = pin(source, "BUA321 and BUA323, and ACS-CM207 its copy of ACS207, 1 Dec 2026)'",
      "BUA321 and BUA323, ACS-CM207 its copy of ACS207, 1 Dec 2026, and LAG-PRM109 its copy of LAG-BUA111, part A of the 13 Dec update)'", where)
    return pin(source, "  189,\n  'all six predecessor departments retain their 188 mappings, plus Finance 200L First Semester LAG-ACS213 (3 Dec 2026)'",
      "  190,\n  'all six predecessor departments retain their 188 mappings, plus Finance 200L First Semester LAG-ACS213 (3 Dec 2026) and Business Administration 200L Second Semester ACC121 (13 Dec 2026, part A); Finance 200L Second Semester shows EHR206 in place of HER206'", where)
  })
  edit('supabase/tests/bua_300l_catalogue.test.sql', source => {
    const where = 'bua_300l_catalogue'
    source = pin(source, "    'BUA323=Supply Chain Management',\n    'BUS254=Principles of Marketing'\n  ]::text[],\n  'exactly eight BUA 300L First Semester code/title pairs match the updated catalog'",
      "    'BUA323=Supply Chain Management'\n  ]::text[],\n  'exactly seven BUA 300L First Semester code/title pairs match the updated catalog: BUS254 came off it in part A of the 13 Dec update'", where)
    return pin(source, "  5,\n  'each new identity applies only to the approved BUA 300L First Semester offering'",
      "  4,\n  'each new identity applies only to the approved BUA 300L First Semester offering, and BUS254 to none since part A of the 13 Dec update'", where)
  })
  edit('supabase/tests/bua_300l_profile_selection.test.sql', source => {
    const where = 'bua_300l_profile_selection'
    assert.deepEqual([ba300.before.length, ba300.after.length], [8, 7], 'BA 300L First Semester: eight courses before part A, seven after')
    source = pin(source, "from selected_courses), 8,\n  'the saved BUA 300L First Semester profile selects exactly eight courses');",
      "from selected_courses), 7,\n  'the saved BUA 300L First Semester profile selects exactly seven courses, BUS254 off it since part A of the 13 Dec update');", where)
    source = pin(source, `  ${codes(ba300.before)},`, `  ${codes(ba300.after)},`, where)
    return pin(source, `select is((select array_agg(course_code order by course_code) from selected_courses), ${codes(accounting.before)}, 'Accounting 300L shows only the two owner-approved shared courses');`,
      `select is((select array_agg(course_code order by course_code) from selected_courses), ${codes(accounting.after)}, 'Accounting 300L shows only its owner-approved courses');`, where)
  })
  // The earlier 13 Dec catalogue test rebuilds the catalogue before it: Accounting 300 Level's two part A courses are set
  // aside first, as that catalogue had none of them.
  edit('supabase/tests/new_courses_13dec_catalogue.test.sql', source => {
    const aside = `-- Part A of the 13 Dec update (${config.CATALOGUE_MIGRATION.slice(0, 14)}) puts ACC-CM303 and LAG-ACS317 on Accounting 300 Level, First Semester;
-- they are set aside for this test of the catalogue before it.
delete from public.course_applicability where institutional_course_id in (${accounting.add.map(code => quote(require('./update-13dec-a-catalogue.cjs').COURSES[code].id)).join(', ')})
  and department_id = (select id from public.departments where key = 'accounting');`
    return source.includes(aside) ? source : source.replace('select no_plan();', `select no_plan();\n${aside}`)
  })
  edit('supabase/tests/new_courses_13dec_students.test.sql', source => pin(source,
    `select is((select array_agg(course_code order by course_code) from selected_courses), ${codes(accounting.before)}, 'accounting: the student sees only their own course list');`,
    `select is((select array_agg(course_code order by course_code) from selected_courses), ${codes(accounting.after)}, 'accounting: the student sees only their own course list');`, 'new_courses_13dec_students'))
  // GST102's guide: its course now offers study content.
  const gstStudy = gst102.notes.length + 1
  edit('supabase/tests/psy_gst102_13dec.test.sql', source => source.replace(
    /(read_published_managed_content\('c41c60ac-acf5-55d5-92c5-9dd69f45d9d4'\)\)), \d+, 'GST102: its study content is offered[^']*'/,
    `$1, ${gstStudy}, 'GST102: its study content is offered (its guide''s ${gst102.notes.length} topics and overview), and the content read withholds CBT answers'`))
  // The official bank source table: every bank migration writes its rows, the 8 Dec handoff's and part A's among them.
  // The calculations update of 20 Dec 2026 counts its own banks after these (calc-20dec-tests.cjs).
  const sourced = outputs.filter(([file, text]) => file.includes('/supabase/migrations/') && text.includes('insert into private.official_bank_rows')
    && !path.basename(file).startsWith(require('./calc-20dec-config.cjs').DAY)).length
  const ours = config.bankImports().length, handoff = require('./handoff-8dec-config.cjs').bankImports.length
  assert.equal(sourced, 163 + handoff + ours, 'the banks with source rows: 163 before the 8 Dec handoff, its own and part A\'s')
  edit('supabase/tests/official_bank_rows.test.sql', source => source.replace(
    /(where part = 'bank'\)), \d+, 'the \d+ imported banks each have a summary row, including the first PSY-CM101 and GST102 banks of 13 Dec 2026[^']*'/,
    (_match, start) => `${start}, ${sourced}, 'the ${sourced} imported banks each have a summary row, including the first PSY-CM101 and GST102 banks of 13 Dec 2026, the ${handoff} of the 8 Dec handoff and the ${ours} of part A of the rest of the 13 Dec update'`))
  // Campus Bot: ACC-CM303 is a calculation course, and the two first guides' topics are read whole.
  edit('lib/campus-bot/calculation-courses.test.cjs', source => {
    const where = 'calculation-courses'
    source = pin(source, "// 20261215111000_campus_bot_calculation_new_courses_13dec.sql, and EHR303, 30 minutes.\n",
      `// 20261215111000_campus_bot_calculation_new_courses_13dec.sql, and EHR303, 30 minutes. Part A of the rest of that update created
// ACC-CM303, 40 minutes, flagged by the generated ${config.CALCULATION.migration}, and LAG-PRM109, LAG-BUA111's
// copy (owner, 17 Dec 2026), 40 minutes as LAG-BUA111 runs, flagged by the generated ${config.CALCULATION_LAG_PRM109.migration}.\n`, where)
    source = pin(source, "const NEW_COURSES_13DEC = fs.readFileSync(path.join(MIGRATIONS, '20261215111000_campus_bot_calculation_new_courses_13dec.sql'), 'utf8')\n",
      `const NEW_COURSES_13DEC = fs.readFileSync(path.join(MIGRATIONS, '20261215111000_campus_bot_calculation_new_courses_13dec.sql'), 'utf8')
const UPDATE_13DEC_A = fs.readFileSync(path.join(MIGRATIONS, '${config.CALCULATION.migration}'), 'utf8')
const LAG_PRM109 = fs.readFileSync(path.join(MIGRATIONS, '${config.CALCULATION_LAG_PRM109.migration}'), 'utf8')\n`, where)
    source = pin(source, '[BATCH_2, BATCH_3, BATCH_4, FINAL_PACK, ACS_CM207, NEW_COURSES_13DEC]', '[BATCH_2, BATCH_3, BATCH_4, FINAL_PACK, ACS_CM207, NEW_COURSES_13DEC, UPDATE_13DEC_A, LAG_PRM109]', where)
    source = pin(source, '  assert.equal(expected.length, 70)', '  assert.equal(expected.length, 72)', where)
    source = pin(source, "'LAG-FIN341', 'LAG-FIN343', 'PRM101',", "'LAG-FIN341', 'LAG-FIN343', 'LAG-PRM109', 'PRM101',", where)
    return pin(source, "assert.deepEqual(codes, ['ACC-CM301', 'ACC-CM307', 'ACC101',", "assert.deepEqual(codes, ['ACC-CM301', 'ACC-CM303', 'ACC-CM307', 'ACC101',", where)
  })
  edit('supabase/tests/campus_bot_explain_ask.test.sql', source => {
    const where = 'campus_bot_explain_ask'
    source = pin(source, "    'management-financial-institutions', 'management-theory', 'managerial-economics',",
      `    '${config.ACC_CM303.contentKey}', 'management-financial-institutions', 'management-theory', 'managerial-economics',`, where)
    source = pin(source, "'principles-finance', 'principles-marketing', 'procurement-planning-budgeting',",
      `'principles-finance', 'principles-marketing', '${config.LAG_PRM109.contentKey}', 'procurement-planning-budgeting',`, where)
    source = pin(source, "'the calculation courses are the 70 whose exam runs 40 minutes (", "'the calculation courses are the 72 whose exam runs 40 minutes (", where)
    return pin(source, ", and ACC-CM301 and ACC-CM307 of the 13 Dec update, 20261215111000)');",
      `, ACC-CM301 and ACC-CM307 of the 13 Dec update, 20261215111000, and of part A of the rest of it ACC-CM303, ${config.CALCULATION.migration.slice(0, 14)}, and LAG-PRM109, LAG-BUA111''s copy, ${config.CALCULATION_LAG_PRM109.migration.slice(0, 14)})');`, where)
  })
  // The operator editor lists every ACC-CM201 question, published or not: her additions too, which part A's rollback unpublishes.
  const accCm201 = plan.banks.find(bank => bank.v2 && bank.code === 'ACC-CM201')
  edit('supabase/tests/server_run_practice.test.sql', source => pin(source,
    "payload ? 'correctOption'), 668,\n  'the operator editor still lists every CBT question with its correct option (150 seeded, 502 from the bank and 16 from its merged bank, unpublished here)');",
    `payload ? 'correctOption'), ${668 + accCm201.add.length},\n  'the operator editor still lists every CBT question with its correct option (150 seeded, 502 from the bank, 16 from its merged bank and the ${accCm201.add.length} that part A of the 13 Dec update added, unpublished here)');`,
    'server_run_practice'))
  // The 10 Dec LAG-FIN343 test rolls part A back first. Part A's revision of each note it revises again stays in the history
  // as that note's current revision, one past the 10 Dec one; the operator draft the test writes on one of them goes one past that.
  edit(require('./lag-fin343-10dec.cjs').TEST, source => {
    const where = 'lag_fin343_10dec'
    const notes = plan.lagFin343Guide.items.filter(item => item.kind === 'note')
    const lines = source.split('\n')
    for (const note of notes) {
      const reads = lines.flatMap((line, index) => line.includes(`where i.id = '${note.itemId}'), '`) ? [index] : [])
      assert.equal(reads.length, 3, `${where}: ${note.sourceKey} read after the migrations, after the rollback and applied again`)
      for (const index of reads) {
        lines[index] = pin(lines[index], ` and i.current_revision = ${note.base} and `, ` and i.current_revision = ${note.base + 1} and `, `${where}: ${note.sourceKey}`)
      }
    }
    source = lines.join('\n')
    const draft = notes.find(note => source.includes(`where item_id = '${note.itemId}' and revision = ${note.base};`))
    assert.ok(draft, `${where}: the operator draft is on a note part A revises`)
    source = pin(source, `select item_id, ${draft.base + 1}, jsonb_set(payload, '{title}', '"Operator draft"')`,
      `select item_id, ${draft.base + 2}, jsonb_set(payload, '{title}', '"Operator draft"')`, where)
    return pin(source, `set current_revision = ${draft.base + 1} where id = '${draft.itemId}';`, `set current_revision = ${draft.base + 2} where id = '${draft.itemId}';`, where)
  })
  const accGuide = layers.allGuides.find(guide => guide.code === config.ACC_CM303.code)
  const firstTopics = accGuide.notes.length + gst102.notes.length
  edit('lib/campus-bot/chat-memory.test.cjs', source => {
    const where = 'chat-memory'
    // The 8 Dec handoff's snapshot comes first (handoff-8dec-pins.cjs): its comment, and the count of every guide topic after
    // both updates (chat-capacity.cjs reads them all, publishedAfterAll), which includes these. The count is checked here:
    // 942 before them, the handoff's 30 new topics less GST111's one, and these.
    const copyTopics = plan.lagPrm109.guide.notes.length
    const handoff = "  // PSY-CM101's 8, EHR303's 12, ACC-CM301's 13 and ACC-CM307's 13. The 8 Dec handoff adds GST112/GST212's 30,\n"
      + "  // and replaces GST111's 15 topics with 14.\n"
    source = pin(source, handoff, `${handoff}  // Part A of the rest of the 13 Dec update adds the ${firstTopics} of its two first guides, ACC-CM303's ${
      accGuide.notes.length} and GST102's ${gst102.notes.length},\n  // and the ${copyTopics} of LAG-PRM109's copy of LAG-BUA111's guide.\n`, where)
    // The calculations update of 20 Dec 2026, the latest layer, adds its own (calc-20dec-tests.cjs names them).
    const calc20Topics = require('./calc-20dec-config.cjs').addedTopicCount()
    assert.equal(source.split(`  assert.equal(report.topics, ${942 + 30 - 1 + firstTopics + copyTopics + calc20Topics})`).length - 1, 2,
      `${where}: every guide topic after both updates (${source.match(/report\.topics, \d+/g)})`)
    return source
  })
  // The copy guard reads what part A publishes: the topics, home page and theory it revises, and the first theory.
  edit('lib/student-copy/stored-content.test.cjs', source => {
    const block = `  // Part A of the rest of the owner's update of 13 Dec 2026: the LAG-BUA111 and LAG-FIN343 topics she changed, LAG-BUA111's
  // home page and four LAG-FIN343 theory questions publish their next revision, and BUA201, BUA205 and ACC-CM303 their first
  // theory.
  const batch12 = require(path.join(root, 'scripts/managed-content/update-13dec-a.cjs'))
  const afterBatch10 = batch10.publishedWithUpdate(batch9.publishedWithCorrection(batch8.publishedWithReplacement(baseline, replacement), correction), update)
  const update13A = batch12.updatePlan(layers, batch11.publishedWithPacks(afterBatch10, [...plans, ...copies, ...later]), update)
  for (const layer of batch12.layersOf(update13A)) {
    for (const row of layer.items) published.set(row.itemId, { course: layer.slug, kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
  }
`
    if (source.includes(block)) return source
    const anchor = '  const texts = []\n'
    assert.equal(source.split(anchor).length, 2, 'stored-content: anchor')
    return source.replace(anchor, block + anchor)
  })
  // The build-time study module lists what every course publishes after part A.
  edit('scripts/managed-content/owner-rule.test.cjs', source => {
    const where = 'owner-rule.test'
    // The 8 Dec handoff's line (handoff-8dec-pins.cjs) reads its own final state; after both updates it is this update's.
    source = pin(source, `  assert.equal(module, publishedStudyModule(require('./handoff-8dec.cjs').publishedWithUpdate(
    require('./handoff-8dec.cjs').priorState(layers), require('./handoff-8dec.cjs').updatePlan(layers, require('./handoff-8dec.cjs').priorState(layers)))))\n`,
    `  // After every layer: the 8 Dec handoff, then part A of the rest of the 13 Dec update (update-13dec-a.cjs).
  assert.equal(module, publishedStudyModule(require('./update-13dec-a.cjs').publishedAfterAll(layers)))\n`, where)
    source = pin(source, '  // Dec 2026 her LAG-FIN343 update adds 20 questions and seven theory questions.\n',
      `  // Dec 2026 her LAG-FIN343 update adds 20 questions and seven theory questions. Part A of the rest of her 13 Dec update
  // adds questions to six banks and BUA203's copy, ACC-CM303, GST102's guide and the first theory of BUA201, BUA205 and
  // ACC-CM303, and LAG-PRM109 publishes LAG-BUA111's guide and bank as a copy.\n`, where)
    const bank = code => layers.later.find(plan => plan.code === code && plan.migration.startsWith(config.DAY))
    source = pin(source, '/"business-statistics": \\{ notes: 8, cbt: 899, theory: 0 \\},/', `/"business-statistics": \\{ notes: 8, cbt: ${bank('BUA203').counts.bank}, theory: 0 \\},/`, where)
    source = pin(source, '/"consumer-behaviour": \\{ notes: 8, cbt: 119, theory: 24 \\},/', `/"consumer-behaviour": \\{ notes: 8, cbt: ${bank('LAG-BUA221').counts.bank}, theory: 24 \\},/`, where)
    source = pin(source, '/"philosophy-logic-science": \\{ notes: 0, cbt: 55, theory: 0 \\},/', `/"philosophy-logic-science": \\{ notes: ${gst102.notes.length}, cbt: 55, theory: 0 \\},/`, where)
    return pin(source, '  assert.equal((module.match(/theory: [1-9]/g) ?? []).length, 58)', `  assert.equal((module.match(/theory: [1-9]/g) ?? []).length, ${58 + config.FIRST_THEORY.length})`, where)
  })
  // The landing figures: the 8 Dec handoff pins its own (handoff-8dec-pins.cjs); after both updates they are what the content
  // pipeline counts (scripts/landing/figures.cjs).
  const figures = require('../landing/figures.cjs').landingFigures()
  edit('scripts/landing/figures.test.cjs', source => pin(source,
    "{ courses: 89, questions: 30263, departments: 8 }, 'the figures after the 8 Dec handoff and GST merge'",
    `{ courses: ${figures.courses}, questions: ${figures.questions}, departments: ${figures.departments} }, 'the figures after the 8 Dec handoff and part A of the rest of the 13 Dec update'`,
    'figures.test'))
  // The upgrade checks count the catalogue after every migration. The 8 Dec handoff pins their totals for the 13 Dec new
  // courses (handoff-8dec-pins.cjs, with the same sums as here); part A's catalogue adds the courses it creates and its
  // placements less the ones it removes (update-13dec-a-catalogue.cjs).
  const catalogue = require('./update-13dec-a-catalogue.cjs')
  const identities = 174 + require('./new-courses-13dec-config.cjs').NEW_CATALOGUE.length
  const placements = 289 + require('./new-courses-13dec-catalogue.cjs').PLACEMENTS.length
  const ourIdentities = identities + Object.values(catalogue.COURSES).filter(course => course.created).length
  const ourPlacements = placements + catalogue.PLACED.length - catalogue.REMOVED.length
  for (const file of ['upgrade_success.test.sql', 'institutional_catalogue_upgrade.test.sql']) {
    edit(`supabase/upgrade-tests/${file}`, source => {
      source = pin(source, `\n  ${identities},\n`, `\n  ${ourIdentities},\n`, file)
      source = pin(source, `\n  ${placements},\n`, `\n  ${ourPlacements},\n`, file)
      if (file !== 'institutional_catalogue_upgrade.test.sql') return source
      source = pin(source, `installs ${identities} institutional catalogue identities`, `installs ${ourIdentities} institutional catalogue identities`, file)
      return pin(source, `with ${placements} confirmed catalogue rows`, `with ${ourPlacements} confirmed catalogue rows`, file)
    })
  }
  // Earlier unit tests: the BUA305 test reads its database test with part A's rollbacks first; BUA201 and BUA205 now have a
  // second committed bank, so their first imports name their batch; BUA203's copy follows LAG-ACS209's additions; and GST102's
  // topics have no theory question (her files end each topic with its recap and a practice line, which fix (a) removed).
  edit('scripts/managed-content/bua305-6dec.test.cjs', source => pin(source,
    "  // generate.cjs opens the test with the later layer's rollbacks (the LAG-FIN343 update of 10 Dec 2026), as it does every\n"
    + "  // earlier layer's test.\n  const { ROLLBACKS: later } = require('./lag-fin343-10dec.cjs')\n",
    "  // generate.cjs opens the test with the later layers' rollbacks (part A of the rest of the 13 Dec update, then the LAG-FIN343\n"
    + "  // update of 10 Dec 2026), as it does every earlier layer's test.\n"
    + "  const later = require('./update-13dec-a.cjs').ROLLBACKS + '\\n' + require('./lag-fin343-10dec.cjs').ROLLBACKS\n", 'bua305-6dec.test'))
  const copy = layers.later.find(plan => plan.code === config.BUA203.code && plan.migration === config.BUA203.migration)
  edit('scripts/managed-content/official-banks.test.cjs', source => {
    const where = 'official-banks.test'
    source = pin(source, "    // ACC-CM201 and ENT211 have later banks too (the merged bank, 29 Nov 2026; batch 2's), so the import names its batch.\n"
      + "    const batch = ['ACC-CM201', 'ENT211'].includes(code) ? { batch: 'batch-1' } : {}\n",
    "    // ACC-CM201 and ENT211 have later banks too (the merged bank, 29 Nov 2026; batch 2's), so the import names its batch; so\n"
      + "    // do BUA201 and BUA205, whose additions of 13 Dec 2026 are banks of their own.\n"
      + "    const batch = ['ACC-CM201', 'ENT211'].includes(code) ? { batch: 'batch-1' }\n"
      + "      : ['BUA201', 'BUA205'].includes(code) ? { batch: 'keep-as-is' } : {}\n", where)
    source = pin(source, "  // pack's wording (30 Nov 2026); FIN313 and ACS317 follow FIN-CM313's and LAG-ACS317's wording.\n",
      "  // pack's wording (30 Nov 2026); FIN313 and ACS317 follow FIN-CM313's and LAG-ACS317's wording; BUA203 follows LAG-ACS209's\n"
      + "  // additions of 13 Dec 2026.\n", where)
    // The 8 Dec handoff's ACS317 revision is listed first (handoff-8dec-pins.cjs), as it is imported first.
    return pin(source, "    ['FIN313', 'FIN-CM313', 168, 0, 0], ['ACS317', 'LAG-ACS317', 113, 0, 0],\n    ['ACS317', 'LAG-ACS317', 113, 0, 0]])\n",
      "    ['FIN313', 'FIN-CM313', 168, 0, 0], ['ACS317', 'LAG-ACS317', 113, 0, 0],\n    ['ACS317', 'LAG-ACS317', 113, 0, 0],\n"
      + `    ['BUA203', 'LAG-ACS209', ${copy.counts.bank}, ${copy.counts.retired}, ${copy.counts.added}]])\n`, where)
  })
  // The build-time study state of the courses part A changes: three banks' totals, and BUA201's first theory.
  const bankAfter = code => layers.later.find(plan => plan.code === code && plan.migration.startsWith(config.DAY)).counts.bank
  edit('lib/courses/build-time-study.test.cjs', source => {
    const where = 'build-time-study.test'
    source = pin(source, "  // withdrew every theory question.\n  assert.deepEqual(PUBLISHED_STUDY['financial-accounting-1'], { notes: 8, cbt: 519, theory: 0 })\n",
      "  // withdrew every theory question. Her additions of 13 Dec 2026 are among the questions.\n"
      + `  assert.deepEqual(PUBLISHED_STUDY['financial-accounting-1'], { notes: 8, cbt: ${bankAfter('ACC-CM201')}, theory: 0 })\n`, where)
    source = pin(source, "  // final pack (30 Nov 2026) her guide's 8 topics and her theory.\n"
      + "  assert.deepEqual(PUBLISHED_STUDY['consumer-behaviour'], { notes: 8, cbt: 119, theory: 24 })\n",
    "  // final pack (30 Nov 2026) her guide's 8 topics and her theory; her bank has her additions of 13 Dec 2026.\n"
      + `  assert.deepEqual(PUBLISHED_STUDY['consumer-behaviour'], { notes: 8, cbt: ${bankAfter('LAG-BUA221')}, theory: 24 })\n`, where)
    source = pin(source, "  // of 29 Nov 2026).\n  assert.deepEqual(PUBLISHED_STUDY['business-statistics'], { notes: 8, cbt: 899, theory: 0 })\n",
      "  // of 29 Nov 2026); BUA 203's copy follows LAG-ACS209's additions of 13 Dec 2026.\n"
      + `  assert.deepEqual(PUBLISHED_STUDY['business-statistics'], { notes: 8, cbt: ${bankAfter('BUA203')}, theory: 0 })\n`, where)
    return pin(source, "  assert.deepEqual(buildTimeStudy('principles-business-administration'), { notes: true, cbtPractice: true, theory: false })\n",
      "  // BUA 201 has her first theory (13 Dec 2026).\n"
      + "  assert.deepEqual(buildTimeStudy('principles-business-administration'), { notes: true, cbtPractice: true, theory: true })\n", where)
  })
  const { readGuide } = require('./study-guides.cjs')
  const lessons = code => readGuide(code).topics.reduce((sum, topic) => sum + topic.lessons.length, 0)
  edit('scripts/managed-content/study-guides/parse.test.cjs', source => {
    const where = 'parse.test'
    source = pin(source, "      assert.equal(topic.theory.nudge, topic.number, `${code}/${name}: its practice link is its own topic`)\n",
      "      // GST102's topics have no theory question, and no practice link since its approved layout fix (13 Dec 2026, part A).\n"
      + "      assert.equal(topic.theory?.nudge, code === 'GST102' ? undefined : topic.number, `${code}/${name}: its practice link is its own topic`)\n", where)
    return pin(source, "    + 'then the 10 Dec LAG-FIN343 update\\'s five new lessons')\n",
      "    + 'then the 10 Dec LAG-FIN343 update\\'s five new lessons; '\n"
      + `    + 'then the first guides of part A of the rest of the 13 Dec update, GST102\\'s ${lessons(config.GST102.code)} and ACC-CM303\\'s ${lessons(config.ACC_CM303.code)}')\n`, where)
  })
  // LAG-PRM109's guide copy is planned with this update, which it follows (update-13dec-a.cjs), not among the guide copies.
  edit('scripts/managed-content/study-guides/imports.test.cjs', source => pin(source,
    "      require('./final-pack.cjs').FINAL_PACK_GUIDE_MIGRATION, require('./pack-1dec.cjs').PACK_1DEC_GUIDE_MIGRATION].sort()],\n",
    "      require('./final-pack.cjs').FINAL_PACK_GUIDE_MIGRATION, require('./pack-1dec.cjs').PACK_1DEC_GUIDE_MIGRATION,\n"
      + "      // LAG-PRM109's copy of LAG-BUA111's guide, planned with part A of the 13 Dec update, which it follows.\n"
      + "      require('../update-13dec-a-config.cjs').LAG_PRM109.guideMigration].sort()],\n", 'study-guides/imports.test'))
  edit('scripts/managed-content/study-guides/payload.test.cjs', source => pin(source,
    '      const payload = guideTopicPayload(topic, QUESTION, [])\n',
    "      const payload = guideTopicPayload(topic, topic.theory ? QUESTION : null, []) // GST102's topics have no theory question\n", 'payload.test'))
  outputs.push([path.join(__dirname, 'update-13dec-a.test.cjs'), unitTestSource()])
}

/** A unit test of the update's sources and plans, generated with it. */
function unitTestSource() {
  return `// GENERATED by scripts/managed-content/generate.cjs: part A of the rest of the owner's update of 13 Dec 2026.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const config = require('./update-13dec-a-config.cjs')
const { NEAR, classify, normalise, ratio, skippedCsv } = require('./update-13dec-a-additions.cjs')
const { contentLayers } = require('./layers.cjs')
const layers = contentLayers()
const banks = layers.later.filter(plan => config.bankImports().some(entry => entry.migration === plan.migration))

test('the duplicate rule compares letters and digits only, and a near-copy is 90% alike', () => {
  assert.equal(normalise('  The  Firm\\u2019s   (Profit)-Margin?! '), 'the firm s profit margin')
  assert.equal(NEAR, 0.9)
  assert.ok(ratio('which of these is a fixed cost', 'which of these is a fixed costs') >= NEAR)
  assert.ok(ratio('which of these is a fixed cost', 'what is marketing') < NEAR)
  const q = (id, prompt, options, correctOption) => ({ id, payload: { prompt, options, correctOption } })
  const live = [{ ...q('L1', 'What is a market?', ['A', 'B', 'C', 'D'], 0), bankId: 'L1' }]
  const { added, skipped } = classify('X', [q('H1', 'what is a MARKET', ['B', 'A', 'D', 'C'], 1), q('H2', 'What is a markets?', ['A', 'B', 'C', 'D'], 0),
    q('H3', 'Name a price.', ['1', '2', '3', '4'], 0), q('H4', 'Name a price!', ['4', '3', '2', '1'], 3)], live)
  assert.deepEqual(skipped.map(row => [row.id, row.reason, row.matchId]), [['H1', 'live', 'L1'], ['H2', 'near', 'L1'], ['H4', 'repeat', 'H3']])
  assert.deepEqual(added.map(row => row.id), ['H3'])
})

test('each bank keeps every question it publishes and adds only her new ones, with the counts the rule gives', () => {
  for (const course of config.ADDITIONS) {
    const bank = banks.find(plan => plan.code === course.code && plan.additions)
    assert.deepEqual([bank.counts.published, bank.counts.kept, bank.counts.added, bank.counts.bank],
      [course.published, course.published, course.added, course.published + course.added], course.code)
    assert.ok(bank.keep.every(row => !row.revise && row.revision === row.from), course.code)
    const reasons = bank.skipped.reduce((sum, row) => ({ ...sum, [row.reason]: (sum[row.reason] ?? 0) + 1 }), {})
    assert.deepEqual({ live: reasons.live ?? 0, near: reasons.near ?? 0, repeat: reasons.repeat ?? 0 }, { ...config.SKIPPED[course.code], repeat: 0 }, course.code)
    assert.equal(bank.add.length + bank.skipped.length, bank.bank.questions.length, course.code)
  }
  const copy = banks.find(plan => plan.code === config.BUA203.code)
  assert.equal(copy.counts.bank, 939)
  const additions = banks.filter(plan => plan.additions)
  assert.equal(additions.reduce((sum, plan) => sum + plan.skipped.length, 0),
    Object.values(config.SKIPPED).reduce((sum, row) => sum + row.live + row.near, 0))
  assert.ok(skippedCsv(additions).startsWith('course,her id,her question,reason,matching id,matching question\\r\\n'))
})

test('LAG-FIN343 keeps every id and changes one explanation; ACC-CM303 keeps her ids, units and 40 minutes', () => {
  const fin = banks.find(plan => plan.code === config.LAG_FIN343.code)
  assert.deepEqual(fin.keep.filter(row => row.revise).map(row => row.bankId), config.LAG_FIN343.explanations)
  const acc = banks.find(plan => plan.code === config.ACC_CM303.code)
  assert.deepEqual([acc.counts.bank, acc.course.units, acc.course.examMinutes], [config.ACC_CM303.questions, config.ACC_CM303.units, config.ACC_CM303.minutes])
  assert.deepEqual(acc.bank.topics.map(topic => acc.bank.questions.filter(q => q.payload.section === topic).length), config.ACC_CM303.topicCounts)
  assert.ok(acc.bank.questions.every(q => q.id.startsWith(config.ACC_CM303.source + '-')))
})

test("GST102's guide is her copy of 14 Dec with exactly the three approved layout fixes", () => {
  const dir = path.join(__dirname, 'study-guides/source', config.GST102.code)
  for (const fix of config.GST102_FIXES) {
    const text = fs.readFileSync(path.join(dir, fix.file), 'utf8')
    assert.ok(!text.includes(fix.from), fix.fix + ' ' + fix.file)
    if (fix.to) assert.ok(text.includes(fix.to), fix.fix + ' ' + fix.file)
  }
  const guide = layers.allGuides.find(entry => entry.code === config.GST102.code)
  assert.equal(guide.notes.length, config.GST102.topics)
  assert.ok(!JSON.stringify(guide.notes).includes('NUDGE'))
})

test("LAG-PRM109 is LAG-BUA111's bank and guide as this update leaves them, on the course its catalogue course links", () => {
  const { publishedCbt } = require('./official-banks.cjs')
  const copy = banks.find(plan => plan.code === config.LAG_PRM109.code)
  const source = banks.find(plan => plan.code === config.LAG_PRM109.copyOf && plan.additions)
  assert.deepEqual([copy.copyOf, copy.slug, copy.counts, copy.copiedFrom, copy.shell.titles, copy.shell.level, copy.shell.semesters,
    copy.course.examMinutes, copy.course.units, copy.files], [config.LAG_PRM109.copyOf, config.LAG_PRM109.contentKey,
    { published: 0, kept: 0, retired: 0, added: 934, bank: 934 }, source.migration, ['Principles of Marketing'], '100-level',
    ['first-semester'], 40, undefined, ['keep-as-is/LAG-BUA111/LAG-BUA111_Platform.json', 'update-2026-12-13/LAG-BUA111/LAG-BUA111_Question_Bank.json']])
  // Each question is LAG-BUA111's as its additions leave it, her 246 new ones among them, at revision one under ids of its own.
  assert.deepEqual(publishedCbt(copy).map(row => [row.sourceKey, row.payload, row.revision]), publishedCbt(source).map(row => [row.sourceKey, row.payload, 1]))
  assert.equal(source.add.length, 246)
  const theirs = new Set(publishedCbt(source).flatMap(row => [row.itemId, row.questionId]))
  assert.ok(publishedCbt(copy).every(row => !theirs.has(row.itemId) && !theirs.has(row.questionId)))
  assert.deepEqual(copy.sections, source.sections)
  // Its guide copy follows this update's guide layers: each note is LAG-BUA111's as her new guide publishes it, but for the
  // link to a theory question LAG-BUA111 no longer publishes.
  const { publishedWithTheory, publishedWithTheory1Dec, theory1DecPlan, theoryPlan } = require('./theory-packs.cjs')
  const all = [...layers.plans, ...layers.copies, ...layers.later]
  const theory = theoryPlan(all)
  const batch8 = require('./ins-cm201-2dec.cjs'), batch9 = require('./bua305-6dec.cjs'), batch10 = require('./lag-fin343-10dec.cjs')
  const batch12 = require('./update-13dec-a.cjs')
  const baseline = publishedWithTheory1Dec(publishedWithTheory(layers.after, theory), theory1DecPlan(all, theory))
  const afterBatch8 = batch8.publishedWithReplacement(baseline, batch8.replacementPlan(layers, baseline))
  const afterBatch9 = batch9.publishedWithCorrection(afterBatch8, batch9.correctionPlan(layers, afterBatch8))
  const update10 = batch10.updatePlan(layers, afterBatch9)
  const afterBatch11 = require('./new-courses-13dec.cjs').publishedWithPacks(batch10.publishedWithUpdate(afterBatch9, update10), all)
  const plan = batch12.updatePlan(layers, afterBatch11, update10)
  const after = batch12.publishedWithUpdate(afterBatch11, plan)
  const kinds = courseId => after.courses.find(course => course.courseId === courseId).kinds
  const withoutTheory = payload => Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'theory'))
  assert.equal(kinds(source.courseId).theory_question.length, 0)
  assert.deepEqual(kinds(copy.courseId).note.map(row => [row.sourceKey, row.payload, row.revision]),
    kinds(source.courseId).note.map(row => [row.sourceKey, withoutTheory(row.payload), 1]))
  assert.equal(kinds(copy.courseId).note.length, config.LAG_PRM109.notes)
  const revised = plan.lagBua111Guide.items.filter(item => item.kind === 'note')
  assert.ok(revised.length > 0 && revised.every(item => kinds(copy.courseId).note.some(row =>
    JSON.stringify(row.payload) === JSON.stringify(withoutTheory(item.after)))), 'her changed topics are among its notes')
  assert.deepEqual([kinds(copy.courseId).cbt_question.length, kinds(copy.courseId).course_overview.length,
    kinds(copy.courseId).theory_question.length], [934, 0, 0])
  // Its bank, guide and Campus Bot flag follow every other layer of the update, within its dates.
  assert.deepEqual([plan.lagPrm109.guide.guide, plan.lagPrm109.guide.migration], [config.LAG_PRM109.guide, config.LAG_PRM109.guideMigration])
  assert.ok(['20261218101800', config.LAG_PRM109.bank, config.LAG_PRM109.guideMigration, config.CALCULATION_LAG_PRM109.migration,
    '20261219000000'].every((name, index, list) => index === 0 || list[index - 1] < name))
})
`
}

module.exports = { databaseTestSql, handWrittenRollbacks, pin, updateOutputs }
