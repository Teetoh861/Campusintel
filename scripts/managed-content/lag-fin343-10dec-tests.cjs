// Database acceptance test of the owner's LAG-FIN343 update of 10 Dec 2026 (lag-fin343-10dec.cjs): her bank revision (six
// questions reworded, 20 added), her five new lessons and her seven new theory questions. After the migrations the course
// publishes 188 practice questions, 42 theory questions and the five lessons, which Campus Bot reads; a second apply changes
// nothing; an unexpected state is refused; rollback restores what the site published before and deletes nothing; apply
// again publishes the update again without writing anything twice; nothing else on the site changes.
const crypto = require('node:crypto')
const OPERATOR = '11111111-1111-4111-8111-111111111111'

function databaseTestSql(plan) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const { BANK, LESSONS } = require('./lag-fin343-10dec.cjs')
  const quote = text => `'${text.replaceAll("'", "''")}'`
  const course = quote(plan.courseId)
  const bank = `private.${BANK.name}`, guide = `private.${plan.guide.name}`, theory = `private.${plan.theory.name}`
  const reworded = plan.bank.keep.filter(row => row.revise), added = plan.bank.add
  const notes = plan.guide.items, theoryItems = plan.theory.items
  const questions = theoryItems.filter(item => item.kind === 'theory_question')
  const ours = [...reworded.map(row => row.itemId), ...added.map(row => row.itemId), ...notes.map(item => item.itemId),
    ...theoryItems.map(item => item.itemId)]
  const ids = ours.map(quote).join(', ')
  const uuids = list => `array[${list.map(quote).join(', ')}]::uuid[]`
  const fingerprint = rows => crypto.createHash('md5').update([...rows].sort((a, b) => a.itemId < b.itemId ? -1 : 1)
    .map(row => `${row.itemId}:${row.revision}:${jsonbMd5(row.payload)}`).join(',')).digest('hex')
  // Every other item the course publishes, as the earlier layers publish it: its id, revision and payload's md5.
  const others = Object.values(plan.before.courses.find(c => c.courseId === plan.courseId).kinds).flat()
    .filter(row => !ours.includes(row.itemId))
  const lessons = notes.map(item => ({ item, lesson: item.after.lessons.at(-1) }))
  const headings = lessons.map(({ lesson }) => `${lesson.number} ${lesson.title}`)
  const published = kind => `(select count(*)::int from public.managed_content_items where course_id = ${course} and kind = '${kind}' and published_revision is not null)`
  const fingerprintSql = list => `(select md5(string_agg(i.id::text || ':' || i.published_revision || ':' || md5(r.payload::text), ',' order by i.id))
  from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision
  where i.id = any (${uuids(list)}))`
  const newLessons = `(select count(*)::int from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id
  and r.revision = i.published_revision cross join jsonb_array_elements(r.payload->'lessons') l
  where i.course_id = ${course} and i.kind = 'note' and l->>'number' = any (array[${Object.values(LESSONS).map(quote).join(', ')}]))`
  const passages = `(select count(*)::int from private.note_passages p join public.managed_content_items i on i.id = p.item_id
  and p.revision = i.published_revision where i.id = any (${uuids(notes.map(item => item.itemId))}) and p.heading = any (array[${headings.map(quote).join(', ')}]))`
  const snapshot = where => [
    `  select jsonb_build_object('items', (select md5(string_agg(to_jsonb(i)::text, ',' order by i.id)) from public.managed_content_items i${where('i.id')}),`,
    `    'revisions', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.revision)) from public.managed_content_revisions r${where('r.item_id')}),`,
    `    'reviews', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.lock_version)) from public.managed_content_reviews r${where('r.item_id')}),`,
    `    'publications', (select md5(string_agg(to_jsonb(r)::text, ',' order by r.item_id, r.lock_version)) from public.managed_content_publications r${where('r.item_id')}),`,
    `    'passages', (select md5(string_agg(to_jsonb(p)::text, ',' order by p.item_id, p.ordinal)) from private.note_passages p${where('p.item_id')})) $$;`]
  const counts = (cbt, theoryCount, lessonCount, when) => [
    `select is(${published('cbt_question')}, ${cbt}, ${quote(`${when}: LAG-FIN343 publishes ${cbt} practice questions`)});`,
    ...['theory_question', 'model_answer', 'rubric'].map(kind =>
      `select is(${published(kind)}, ${theoryCount}, ${quote(`${when}: LAG-FIN343 publishes ${theoryCount} of kind ${kind}`)});`),
    `select is(${published('note')}, 14, ${quote(`${when}: every one of the 14 notes is published`)});`,
    `select is(${newLessons}, ${lessonCount}, ${quote(`${when}: students read ${lessonCount} of the new lessons ${Object.values(LESSONS).join(', ')}`)});`,
    `select is(${passages}, ${lessonCount}, ${quote(`${when}: Campus Bot reads ${lessonCount} of the new lessons`)});`]
  const updated = when => [
    ...counts(188, 42, 5, when),
    ...notes.map(item => `select ok((select i.published_revision = ${item.base + 1} and i.approved_revision = ${item.base + 1} and i.current_revision = ${item.base + 1} and r.payload = ${quote(JSON.stringify(item.after))}::jsonb and r.authored_by = '${plan.guide.actor}' from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${item.itemId}'), ${quote(`${when}: ${item.sourceKey} publishes her lesson ${LESSONS[item.after.number]} at revision ${item.base + 1}`)});`),
    ...reworded.map(row => `select ok((select i.published_revision = ${row.revision} and i.current_revision = ${row.revision} and r.payload = ${quote(JSON.stringify(row.payload))}::jsonb from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${row.itemId}'), ${quote(`${when}: ${row.bankId} publishes her new wording at revision ${row.revision}`)});`),
    `select is(${fingerprintSql(added.map(row => row.itemId))}, '${fingerprint(added.map(row => ({ ...row, revision: 1 })))}', ${quote(`${when}: her 20 new questions are published at revision one, as her file has them`)});`,
    `select is(${fingerprintSql(theoryItems.map(item => item.itemId))}, '${fingerprint(theoryItems.map(item => ({ ...item, revision: 1, payload: item.after })))}', ${quote(`${when}: her 7 new theory questions, answers and rubrics are published at revision one`)});`,
    `select is((select array_agg(position order by position) from public.managed_content_items where course_id = ${course} and kind = 'theory_question' and published_revision is not null), array[${Array.from({ length: 42 }, (_, n) => n + 1).join(',')}], ${quote(`${when}: the 35 questions keep their places and hers follow them`)});`,
    `select is(pg_temp.others(), '${fingerprint(others)}', ${quote(`${when}: every other LAG-FIN343 item publishes what it published before the update`)});`]
  const lines = [
    '-- GENERATED by scripts/managed-content/generate.cjs: LAG-FIN343, the owner\'s update of 10 Dec 2026.',
    'begin;', 'select no_plan();',
    'create function pg_temp.others() returns text language sql stable as $$',
    `  select md5(string_agg(i.id::text || ':' || i.published_revision || ':' || md5(r.payload::text), ',' order by i.id))`,
    '  from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision',
    `  where i.course_id = ${course} and i.published_revision is not null and i.id not in (${ids}) $$;`,
    'create function pg_temp.protected_state() returns jsonb language sql stable as $$',
    ...snapshot(column => ` where ${column} not in (${ids})`),
    'create function pg_temp.full_state() returns jsonb language sql stable as $$',
    ...snapshot(() => ''),
    ...updated('after the migrations'),
    `select is((select count(*)::int from public.managed_content_items where id = any (${uuids(added.map(row => row.itemId))}) and kind = 'cbt_question' and course_id = ${course} and created_by = '${plan.bank.actor}' and question_id = any (${uuids(added.map(row => row.questionId))})), 20, 'the new questions are migration-owned, under their own ids');`,
    'create temp table baseline as select pg_temp.protected_state() protected, pg_temp.full_state() everything,',
    '  (select count(*) from public.managed_content_items) items, (select count(*) from public.managed_content_revisions) revisions;',
    `select is(${bank}('apply'), 'unchanged', 'bank apply again is unchanged');`,
    `select is(${guide}('apply'), 'unchanged', 'guide apply again is unchanged');`,
    `select is(${theory}('apply'), 'unchanged', 'theory apply again is unchanged');`,
    'select is(pg_temp.full_state(), (select everything from baseline), \'a second apply changes nothing\');',
    // Refusals: an operator draft on one of its notes or theory questions, and another note published at another revision.
    'savepoint operator_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, ${notes[0].base + 2}, jsonb_set(payload, '{title}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${notes[0].itemId}' and revision = ${notes[0].base + 1};`,
    `update public.managed_content_items set current_revision = ${notes[0].base + 2} where id = '${notes[0].itemId}';`,
    `select throws_ok($$select ${guide}('rollback')$$, 'P0001', 'LAG-FIN343 10 Dec: publication differs from the expected source', 'an operator draft of a note blocks the guide rollback');`,
    'rollback to savepoint operator_draft;',
    'savepoint theory_draft;',
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select item_id, 2, jsonb_set(payload, '{prompt}', '"Operator draft"'), '${OPERATOR}' from public.managed_content_revisions where item_id = '${questions[0].itemId}' and revision = 1;`,
    `update public.managed_content_items set current_revision = 2 where id = '${questions[0].itemId}';`,
    `select throws_ok($$select ${theory}('rollback')$$, 'P0001', 'LAG-FIN343 10 Dec: publication differs from the expected source', 'an operator draft of a new theory question blocks the theory rollback');`,
    'rollback to savepoint theory_draft;',
    'savepoint other_note;',
    'create temp table other_note on commit drop as select i.id, i.published_revision from public.managed_content_items i',
    `  where i.course_id = ${course} and i.kind = 'note' and i.published_revision is not null and i.id <> all (${uuids(notes.map(item => item.itemId))}) order by i.id limit 1;`,
    `insert into public.managed_content_revisions(item_id,revision,payload,authored_by) select r.item_id, i.current_revision + 1, r.payload, '${OPERATOR}' from public.managed_content_revisions r join public.managed_content_items i on i.id = r.item_id join other_note o on o.id = i.id and r.revision = o.published_revision;`,
    'update public.managed_content_items i set current_revision = current_revision + 1, approved_revision = current_revision + 1, published_revision = current_revision + 1 from other_note o where i.id = o.id;',
    `select throws_ok($$select ${guide}('rollback')$$, 'P0001', 'LAG-FIN343 10 Dec: the course publishes other items than the audited set', 'another note republished since blocks the guide rollback');`,
    'rollback to savepoint other_note;',
    `select is(${theory}('rollback'), 'rolled-back', 'theory rollback');`,
    `select is(${guide}('rollback'), 'rolled-back', 'guide rollback');`,
    `select is(${bank}('rollback'), 'rolled-back', 'bank rollback');`,
    ...counts(168, 35, 0, 'after rollback'),
    ...notes.map(item => `select ok((select i.published_revision = ${item.base} and i.approved_revision = ${item.base} and i.current_revision = ${item.base + 1} and r.payload = ${quote(JSON.stringify(item.before))}::jsonb from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.id = '${item.itemId}'), ${quote(`after rollback: ${item.sourceKey} publishes revision ${item.base} again, the update kept in the history`)});`),
    ...reworded.map(row => `select ok((select published_revision = ${row.from} and approved_revision = ${row.from} and current_revision = ${row.revision} from public.managed_content_items where id = '${row.itemId}'), ${quote(`after rollback: ${row.bankId} publishes revision ${row.from} again, her wording kept in the history`)});`),
    `select is((select count(*)::int from public.managed_content_items where id = any (${uuids([...added.map(row => row.itemId), ...theoryItems.map(item => item.itemId)])}) and published_revision is null), ${added.length + theoryItems.length}, 'after rollback: the new questions and theory items are unpublished and kept');`,
    `select is(pg_temp.others(), '${fingerprint(others)}', 'after rollback: every other LAG-FIN343 item still publishes what it published');`,
    'select is((select count(*) from public.managed_content_items), (select items from baseline), \'rollback deletes no items\');',
    'select is((select count(*) from public.managed_content_revisions), (select revisions from baseline), \'rollback deletes no revisions\');',
    'select is(pg_temp.protected_state(), (select protected from baseline), \'rollback changes no other item\');',
    `select is(${theory}('rollback'), 'unchanged', 'second theory rollback is unchanged');`,
    `select is(${guide}('rollback'), 'unchanged', 'second guide rollback is unchanged');`,
    `select is(${bank}('rollback'), 'unchanged', 'second bank rollback is unchanged');`,
    `select is(${bank}('apply'), 'applied', 'bank applies again');`,
    `select is(${guide}('apply'), 'applied', 'guide applies again');`,
    `select is(${theory}('apply'), 'applied', 'theory applies again');`,
    ...updated('applied again'),
    'select is((select count(*) from public.managed_content_items), (select items from baseline), \'reapply creates no item twice\');',
    'select is((select count(*) from public.managed_content_revisions), (select revisions from baseline), \'reapply writes no revision twice\');',
    'select is(pg_temp.protected_state(), (select protected from baseline), \'every other item, revision, review, publication and passage is unchanged\');',
    `select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f) from unnest(array['anon','authenticated','service_role']) r, unnest(array['${bank}(text)','${guide}(text)','${theory}(text)','${guide}_state(jsonb,uuid)','${theory}_state(jsonb,uuid)']) f;`,
    'select * from finish();', 'rollback;', '']
  return lines.join('\n')
}
module.exports = { databaseTestSql }
