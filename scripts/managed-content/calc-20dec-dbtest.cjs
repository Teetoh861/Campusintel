// scripts/managed-content/calc-20dec-dbtest.cjs — The database test of the owner's calculations update of 20 Dec 2026
// (supabase/tests/calc_20dec.test.sql), generated from the update's plan (calc-20dec.cjs): every course it changes
// publishes what the plan says after the migrations, a second apply changes nothing, an operator's later work blocks a
// rollback, rollback publishes what each course published before and deletes nothing, and the update applies again. Its
// formats (a formula's topic, an optional explanation, the law note) and its functions' privileges are checked too.
const crypto = require('node:crypto')
const config = require('./calc-20dec-config.cjs')

const OPERATOR = '11111111-1111-4111-8111-111111111111'
const quote = text => `'${String(text).replaceAll("'", "''")}'`
const uuids = list => `array[${list.map(quote).join(', ')}]::uuid[]`
const byMigration = (a, b) => a.migration < b.migration ? -1 : 1

function databaseTestSql(plan, layers) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const calc20 = require('./calc-20dec.cjs')
  const study = calc20.layersOf(plan)
  const banks = plan.banks.slice().sort(byMigration)
  const before = calc20.withoutBanks(plan.before, layers)
  const after = calc20.publishedWithUpdate(plan.before, plan)
  const fn = name => `private.${name}`
  const label = layer => `${layer.code} 20 Dec`
  const items = study.flatMap(layer => layer.items.map(item => ({ ...item, layer })))
  const revised = items.filter(item => item.base > 0)
  const created = items.filter(item => !item.base)
  const added = banks.flatMap(bank => bank.add.map(row => ({ ...row, bank })))
  // A question one of the bank revisions rewords, at the last revision this update writes.
  const reworded = [...new Map(banks.flatMap(bank => bank.keep.filter(row => row.revise).map(row => [row.itemId, { ...row, bank }]))).values()]
  const firstFrom = new Map()
  for (const bank of banks) for (const row of bank.keep.filter(entry => entry.revise)) if (!firstFrom.has(row.itemId)) firstFrom.set(row.itemId, row.from)
  const ours = [...new Set([...items.map(item => item.itemId), ...added.map(row => row.itemId), ...reworded.map(row => row.itemId)])]
  const oursSet = new Set(ours)
  const fingerprint = rows => crypto.createHash('md5').update([...rows].sort((a, b) => a.itemId < b.itemId ? -1 : 1)
    .map(row => `${row.itemId}:${row.revision}:${jsonbMd5(row.payload)}`).join(',')).digest('hex')
  const courseIds = [...new Set([...banks.map(bank => bank.courseId), ...study.map(layer => layer.courseId)])]
  const courseOf = (state, courseId) => state.courses.find(course => course.courseId === courseId)
  const slugOf = courseId => courseOf(before, courseId).slug
  const others = courseId => Object.values(courseOf(before, courseId).kinds).flat().filter(row => !oursSet.has(row.itemId))
  const KINDS = ['cbt_question', 'note', 'course_overview', 'theory_question', 'model_answer', 'rubric']
  const counts = (when, state) => courseIds.flatMap(courseId => KINDS.map(kind => {
    const n = (courseOf(state, courseId).kinds[kind] ?? []).length
    return `select is(pg_temp.published('${courseId}', '${kind}'), ${n}, ${quote(`${when}: ${slugOf(courseId)} publishes ${n} of kind ${kind}`)});`
  }))
  const notes = items.filter(item => item.kind === 'note')
  const updated = when => [
    ...counts(when, after),
    `select is((select count(*)::int from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
  join jsonb_to_recordset(${quote(JSON.stringify(revised.map(item => ({ id: item.itemId, revision: item.base + 1, parent: item.parentRevision, md5: jsonbMd5(item.after), actor: item.layer.actor }))))}::jsonb)
    as e(id uuid, revision int, parent int, md5 text, actor uuid) on e.id = i.id
  where i.published_revision = e.revision and i.approved_revision = e.revision and i.current_revision = e.revision
    and i.published_parent_revision is not distinct from e.parent and md5(r.payload::text) = e.md5 and r.authored_by = e.actor), ${revised.length},
  ${quote(`${when}: each of the ${revised.length} topics and home pages it revises publishes her text at the revision after its base, approved, by its layer`)});`,
    ...study.filter(layer => layer.items.some(item => !item.base)).map(layer => {
      const fresh = layer.items.filter(item => !item.base)
      return `select is(pg_temp.fingerprint(${uuids(fresh.map(item => item.itemId))}), '${fingerprint(fresh.map(item => ({ ...item, revision: 1, payload: item.after })))}', ${quote(`${when}: ${layer.code}'s ${fresh.length} new ${layer.name.endsWith('_theory') ? 'theory items' : 'study items'} publish revision one, as her files have them`)});`
    }),
    ...banks.filter(bank => bank.add.length).map(bank => `select is(pg_temp.fingerprint(${uuids(bank.add.map(row => row.itemId))}), '${fingerprint(bank.add.map(row => ({ ...row, revision: 1 })))}', ${quote(`${when}: ${bank.code}'s ${bank.add.length} new questions publish revision one, as her file has them`)});`),
    `select is(pg_temp.fingerprint(${uuids(reworded.map(row => row.itemId))}), '${fingerprint(reworded)}', ${quote(`${when}: the ${reworded.length} questions her context fix rewords publish her wording`)});`,
    `select is((select count(distinct p.item_id)::int from private.note_passages p join public.managed_content_items i on i.id = p.item_id and p.revision = i.published_revision where i.id = any (${uuids(notes.map(item => item.itemId))})), ${notes.length}, ${quote(`${when}: Campus Bot reads every changed topic at the revision it publishes`)});`,
    ...courseIds.map(courseId => `select is(pg_temp.others('${courseId}'), '${fingerprint(others(courseId))}', ${quote(`${when}: every other ${slugOf(courseId)} item publishes what it published before the update`)});`)]
  const rollbackOrder = [...study.slice().sort(byMigration).reverse().map(layer => [fn(layer.name), `${layer.code} ${layer.name.endsWith('_theory') ? 'theory' : 'guide'}`]),
    ...banks.slice().reverse().map(bank => [fn(bank.functionName), `${bank.code} bank (${bank.migration.slice(0, 14)})`])]
  const applyOrder = rollbackOrder.slice().reverse()
  // Applied again as they stand: every layer, and the last bank revision of each course (an earlier one finds the later's
  // questions published, so only the last applies unchanged).
  const lastBanks = new Set(banks.filter(bank => !banks.some(other => other.courseId === bank.courseId && other.migration > bank.migration))
    .map(bank => fn(bank.functionName)))
  const reapply = applyOrder.filter(([call]) => !call.startsWith('private.official_bank_') || lastBanks.has(call))
  // Rolled back again, likewise: every layer, and the first bank revision of each course.
  const firstBanks = new Set(banks.filter(bank => !banks.some(other => other.courseId === bank.courseId && other.migration < bank.migration))
    .map(bank => fn(bank.functionName)))
  const rerollback = rollbackOrder.filter(([call]) => !call.startsWith('private.official_bank_') || firstBanks.has(call))
  const snapshot = where => [
    `  select jsonb_build_object('items', (select md5(string_agg(to_jsonb(i)::text, ',' order by i.id)) from public.managed_content_items i${where('i.id')}),`,
    `    'revisions', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.revision)) from public.managed_content_revisions r${where('r.item_id')}),`,
    `    'reviews', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.lock_version)) from public.managed_content_reviews r${where('r.item_id')}),`,
    `    'publications', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.lock_version)) from public.managed_content_publications r${where('r.item_id')}),`,
    `    'passages', (select md5(string_agg(to_jsonb(p)::text, ',' order by p.item_id, p.ordinal)) from private.note_passages p${where('p.item_id')})) $$;`]
  // The refusals: an operator draft of a revised topic, another topic republished since, an operator draft of a new theory
  // question.
  const draftNote = revised.find(item => item.kind === 'note')
  const otherLayer = study.find(layer => !layer.name.endsWith('_theory') && courseOf(before, layer.courseId).kinds.note
    .some(row => !layer.items.some(item => item.itemId === row.itemId)))
  const theoryLayer = study.find(layer => layer.name.endsWith('_theory'))
  const theoryQuestion = theoryLayer.items.find(item => item.kind === 'theory_question')
  // The answer keys never change: every question her context fix rewords keeps its options and its answer.
  const keys = `select is((select count(*)::int from public.managed_content_revisions r
  join jsonb_to_recordset(${quote(JSON.stringify(reworded.map(row => ({ id: row.itemId, revision: row.revision, first: firstFrom.get(row.itemId) }))))}::jsonb)
    as e(id uuid, revision int, first int) on e.id = r.item_id and e.revision = r.revision
  join public.managed_content_revisions p on p.item_id = r.item_id and p.revision = e.first
  where r.payload->'options' is distinct from p.payload->'options' or r.payload->'correctOption' is distinct from p.payload->'correctOption'), 0,
  'no question her context fix rewords changes its options or its answer');`
  // ACS-CM205-131: her new wording with the site's figure (owner, 20 Dec 2026).
  const adjusted = Object.entries(config.CONTEXT_ADJUSTED).map(([id, change]) => {
    const row = reworded.find(entry => entry.bankId === id)
    return `select ok((select r.payload->>'prompt' like ${quote(`%${change.to}%`)} and r.payload->>'prompt' not like ${quote(`%${change.from}%`)} from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${row.itemId}'), ${quote(`${id}: her new wording, with the site's figure (${change.to.split(' is ')[1]})`)});`
  })
  const overview = items.find(item => item.kind === 'course_overview' && item.after.formulaSheet?.some(entry => entry.topic) && item.after.lawNote === undefined)
  const lawOverview = items.find(item => item.kind === 'course_overview' && item.after.lawNote)
  const payloadOf = item => `(select r.payload from public.managed_content_revisions r where r.item_id = '${item.itemId}' and r.revision = ${item.base + 1})`
  const formats = [
    `select lives_ok($$select private.assert_managed_payload('course_overview', ${payloadOf(overview)})$$, 'an overview whose formulas name their topics is valid');`,
    `select lives_ok($$select private.assert_managed_payload('course_overview', ${payloadOf(lawOverview)})$$, 'an overview with a law note is valid');`,
    `select lives_ok($$select private.assert_managed_payload('course_overview', jsonb_set(${payloadOf(overview)}, '{formulaSheet,0}', (${payloadOf(overview)}->'formulaSheet'->0) - 'explanation'))$$, 'a formula needs no explanation');`,
    ...[['0', 'topic 0'], ['201', 'topic 201'], ['1.5', 'a topic of 1.5'], ['"3"', 'a topic written as text']].map(([value, what]) =>
      `select throws_ok($$select private.assert_managed_payload('course_overview', jsonb_set(${payloadOf(overview)}, '{formulaSheet,0,topic}', '${value}'))$$, '22023', 'Invalid managed content', ${quote(`a formula with ${what} is refused`)});`),
    `select throws_ok($$select private.assert_managed_payload('course_overview', jsonb_set(${payloadOf(overview)}, '{formulaSheet,0,formula}', '""'))$$, '22023', 'Invalid managed content', 'a formula needs its formula');`,
    `select throws_ok($$select private.assert_managed_payload('course_overview', jsonb_set(${payloadOf(lawOverview)}, '{lawNote,items}', '[]'))$$, '22023', 'Invalid managed content', 'a law note needs a point');`,
    `select throws_ok($$select private.assert_managed_payload('course_overview', jsonb_set(${payloadOf(lawOverview)}, '{lawNote,extra}', '"x"'))$$, '22023', 'Invalid managed content', 'a law note has only a title and points');`,
    `select throws_ok($$select private.assert_managed_payload('note', jsonb_build_object('lawNote', ${payloadOf(lawOverview)}->'lawNote') || ${payloadOf(draftNote)})$$, '22023', 'Invalid managed content', 'only an overview has a law note');`]
  const functions = [...study.flatMap(layer => [`${fn(layer.name)}(text)`, `${fn(layer.name)}_state(jsonb,uuid)`]),
    'private.assert_managed_payload(text,jsonb)', 'private.assert_managed_payload_before_calc_20dec(text,jsonb)',
    'private.owner_content_rule_states(jsonb)', 'private.owner_content_rule_states_before_calc_20dec(jsonb)']
  const lines = [
    "-- GENERATED by scripts/managed-content/generate.cjs: the owner's calculations update of 20 Dec 2026 (calc-20dec-dbtest.cjs).",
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
    keys,
    ...adjusted,
    ...formats,
    ...banks.filter(bank => bank.add.length).map(bank => `select is((select count(*)::int from public.managed_content_items where id = any (${uuids(bank.add.map(row => row.itemId))}) and kind = 'cbt_question' and course_id = '${bank.courseId}' and created_by = '${bank.actor}' and question_id = any (${uuids(bank.add.map(row => row.questionId))})), ${bank.add.length}, ${quote(`${bank.code}: the new questions are migration-owned, under their own ids`)});`),
    'create temp table baseline as select pg_temp.protected_state() protected, pg_temp.full_state() everything,',
    '  (select count(*) from public.managed_content_items) items, (select count(*) from public.managed_content_revisions) revisions;',
    ...reapply.map(([call, what]) => `select is(${call}('apply'), 'unchanged', ${quote(`${what}: apply again is unchanged`)});`),
    "select is(pg_temp.full_state(), (select everything from baseline), 'a second apply changes nothing');",
    `select throws_ok($$select ${fn(draftNote.layer.name)}('undo')$$, 'P0001', ${quote(`${label(draftNote.layer)}: invalid action`)}, 'an unknown action is refused');`,
    'savepoint operator_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, ${draftNote.base + 2}, jsonb_set(payload, '{title}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${draftNote.itemId}' and revision = ${draftNote.base + 1};`,
    `update public.managed_content_items set current_revision = ${draftNote.base + 2} where id = '${draftNote.itemId}';`,
    `select throws_ok($$select ${fn(draftNote.layer.name)}('rollback')$$, 'P0001', ${quote(`${label(draftNote.layer)}: publication differs from the expected source`)}, 'an operator draft of a revised topic blocks its guide rollback');`,
    'rollback to savepoint operator_draft;',
    'savepoint other_note;',
    'create temp table other_note on commit drop as select i.id, i.published_revision from public.managed_content_items i',
    `  where i.course_id = '${otherLayer.courseId}' and i.kind = 'note' and i.published_revision is not null and i.id <> all (${uuids(otherLayer.items.map(item => item.itemId))}) order by i.id limit 1;`,
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select r.item_id, i.current_revision + 1, r.payload, '${OPERATOR}' from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id join other_note o on o.id = i.id and r.revision = o.published_revision;`,
    'update public.managed_content_items i set current_revision = current_revision + 1, approved_revision = current_revision + 1, published_revision = current_revision + 1 from other_note o where i.id = o.id;',
    `select throws_ok($$select ${fn(otherLayer.name)}('rollback')$$, 'P0001', ${quote(`${label(otherLayer)}: the course publishes other items than the audited set`)}, 'another topic republished since blocks the guide rollback');`,
    'rollback to savepoint other_note;',
    'savepoint theory_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, 2, jsonb_set(payload, '{prompt}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${theoryQuestion.itemId}' and revision = 1;`,
    `update public.managed_content_items set current_revision = 2 where id = '${theoryQuestion.itemId}';`,
    `select throws_ok($$select ${fn(theoryLayer.name)}('rollback')$$, 'P0001', ${quote(`${label(theoryLayer)}: publication differs from the expected source`)}, 'an operator draft of a new theory question blocks its rollback');`,
    'rollback to savepoint theory_draft;',
    ...rollbackOrder.map(([call, what]) => `select is(${call}('rollback'), 'rolled-back', ${quote(`${what}: rollback`)});`),
    ...counts('after rollback', before),
    `select is((select count(*)::int from public.managed_content_items i
  join jsonb_to_recordset(${quote(JSON.stringify(revised.filter(item => !item.withdrawn).map(item => ({ id: item.itemId, base: item.base, parent: item.beforeParent, md5: item.md5 }))))}::jsonb)
    as e(id uuid, base int, parent int, md5 text) on e.id = i.id
  join public.managed_content_revisions r on r.item_id = i.id and r.revision = e.base
  where i.published_revision = e.base and i.approved_revision = e.base and i.current_revision = e.base + 1
    and i.published_parent_revision is not distinct from e.parent and md5(r.payload::text) = e.md5), ${revised.filter(item => !item.withdrawn).length},
  'after rollback: each revised topic and home page publishes its base again, approved, her text kept in the history');`,
    ...revised.filter(item => item.withdrawn).map(item => `select ok((select published_revision is null and approved_revision = ${item.base} and current_revision = ${item.base + 1} from public.managed_content_items where id = '${item.itemId}'), ${quote(`after rollback: ${item.layer.code}'s home page is unpublished again, as the owner content rule left it`)});`),
    `select is((select count(*)::int from public.managed_content_items i
  join jsonb_to_recordset(${quote(JSON.stringify(reworded.map(row => ({ id: row.itemId, first: firstFrom.get(row.itemId), revision: row.revision }))))}::jsonb)
    as e(id uuid, first int, revision int) on e.id = i.id
  where i.published_revision = e.first and i.approved_revision = e.first and i.current_revision = e.revision), ${reworded.length},
  'after rollback: each reworded question publishes the revision it had again, her wording kept in the history');`,
    `select is((select count(*)::int from public.managed_content_items where id = any (${uuids([...added.map(row => row.itemId), ...created.map(item => item.itemId)])}) and published_revision is null), ${added.length + created.length}, 'after rollback: the new questions, topics, home pages and theory are unpublished and kept');`,
    ...courseIds.map(courseId => `select is(pg_temp.others('${courseId}'), '${fingerprint(others(courseId))}', ${quote(`after rollback: every other ${slugOf(courseId)} item still publishes what it published`)});`),
    "select is((select count(*) from public.managed_content_items), (select items from baseline), 'rollback deletes no items');",
    "select is((select count(*) from public.managed_content_revisions), (select revisions from baseline), 'rollback deletes no revisions');",
    "select is(pg_temp.protected_state(), (select protected from baseline), 'rollback changes no other item');",
    ...rerollback.map(([call, what]) => `select is(${call}('rollback'), 'unchanged', ${quote(`${what}: a second rollback is unchanged`)});`),
    ...applyOrder.map(([call, what]) => `select is(${call}('apply'), 'applied', ${quote(`${what}: applies again`)});`),
    ...updated('applied again'),
    "select is((select count(*) from public.managed_content_items), (select items from baseline), 'reapply creates no item twice');",
    "select is((select count(*) from public.managed_content_revisions), (select revisions from baseline), 'reapply writes no revision twice');",
    "select is(pg_temp.protected_state(), (select protected from baseline), 'every other item, revision, review, publication and passage is unchanged');",
    `select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f) from unnest(array['anon','authenticated','service_role']) r, unnest(array[${functions.map(quote).join(', ')}]) f;`,
    'select * from finish();', 'rollback;', '']
  return lines.join('\n')
}

module.exports = { databaseTestSql }
