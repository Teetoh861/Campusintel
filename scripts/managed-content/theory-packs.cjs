// scripts/managed-content/theory-packs.cjs — The owner's theory practice (final pack, 30 Nov 2026): for each course her
// checklist marks "theory (new)", and BUA303, BUA310 and BUA319, whose theory her pack also holds (owner, 1 Dec 2026: her
// pack replaces every earlier one, and none of it is on the site), her *_Theory_Questions.json, pinned by
// theory-packs/source/MANIFEST.csv. Each question is a theory question (her question and her total marks), with its model
// answer and its rubric (her marking points, numbered), the kinds the theory page reads. Her markdown goes through the guide
// parser (study-guides/parse.cjs), so no tag, link or image can reach a payload and nothing is reworded: each text is kept
// as plain text (the `body` every reader of these kinds has) and, for a model answer and the marking points, as the guide
// topics' tree of text too (`blocks`, `points`), which the theory page renders as the notes are rendered (owner, 1 Dec
// 2026). A copy publishes its source's theory on its own course (FIN-CM101, FIN313, ACS317). One migration publishes all
// of it or none, at revision one under its own provenance marker, and a rollback unpublishes it through the same history,
// deleting nothing.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { uuidV5 } = require('./source-manifest.cjs')
const { blocksToPlain, parseBlocks, parseInline, plainInline } = require('./study-guides/parse.cjs')

const ROOT = path.resolve(__dirname, '../..')
const SOURCE_DIR = path.join(__dirname, 'theory-packs/source')
// Her file her correction of 6 Dec 2026 changed in place (bua305-6dec.cjs), as her final pack had it: the final pack's
// layer reads it from here, pinned by this folder's own MANIFEST.csv.
const SUPERSEDED_DIR = path.join(__dirname, 'theory-packs/superseded-2026-12-06')
/** A migration provenance marker, never an Auth account. */
const THEORY_ACTOR = '00000000-0000-4000-8000-000000000052'
const THEORY_MIGRATION = '20261130150000_theory_practice_final_pack.sql'
const MIGRATION = path.join(ROOT, 'supabase/migrations', THEORY_MIGRATION)
const TEST = path.join(ROOT, 'supabase/tests/theory_practice_final_pack.test.sql')
const DOC = 'theory_practice_final_pack'
const FN = `private.${DOC}`
const STATE = 'private.theory_practice_final_pack_state'
const OPERATOR = '11111111-1111-4111-8111-111111111111'
const DELIMITER = '$theory_practice$'
const CHUNK_CHARS = 5000
const STATEMENT_CHARS = 8000
const THEORY_KINDS = ['theory_question', 'model_answer', 'rubric']

/** The courses her checklist marks "theory (new)", by the code of her folder (FIN-CM101's is FIN101's, the same course), and
 *  BUA303, BUA310 and BUA319, whose theory her pack holds too (owner, 1 Dec 2026). */
const THEORY_COURSES = ['BUA305', 'BUA313', 'BUA321', 'BUA323', 'FIN-CM303', 'FIN-CM305', 'FIN-CM313', 'FIN-CM315', 'FIN-CM317',
  'INS301', 'INS303', 'INS305', 'INS307', 'LAG-ACS317', 'LAG-FIN321', 'LAG-FIN341', 'LAG-FIN343', 'ACC-CM203', 'ACS207', 'ECO201',
  'ECO203', 'FIN-CM215', 'FIN-CM217', 'INS-CM201', 'INS-CM203', 'LAG-BUA221', 'LAG-EHR215', 'LAG-FIN203', 'TAX-CM313', 'FIN-CM101',
  'BUA303', 'BUA310', 'BUA319']
/** The number of questions her checklist gives for each. */
const CHECKLIST = { BUA303: 37, BUA310: 27, BUA319: 30,
  BUA305: 36, BUA313: 28, BUA321: 30, BUA323: 39, 'FIN-CM303': 38, 'FIN-CM305': 30, 'FIN-CM313': 34, 'FIN-CM315': 31,
  'FIN-CM317': 30, INS301: 33, INS303: 36, INS305: 32, INS307: 33, 'LAG-ACS317': 29, 'LAG-FIN321': 32, 'LAG-FIN341': 39,
  'LAG-FIN343': 35, 'ACC-CM203': 24, ACS207: 24, ECO201: 33, ECO203: 33, 'FIN-CM215': 27, 'FIN-CM217': 29, 'INS-CM201': 24,
  'INS-CM203': 30, 'LAG-BUA221': 24, 'LAG-EHR215': 38, 'LAG-FIN203': 26, 'TAX-CM313': 24, 'FIN-CM101': 24 }
/** The copies that follow a source with theory (owner, 28 and 29 Nov 2026). */
const THEORY_COPIES = { 'FIN-CM101': 'FIN101', FIN313: 'FIN-CM313', ACS317: 'LAG-ACS317' }

function readCsv(file) {
  const [header, ...rows] = fs.readFileSync(file, 'utf8').trim().split('\n').map(line => line.split(','))
  return rows.map(values => Object.fromEntries(header.map((name, index) => [name, values[index]])))
}

/** Her markdown as the guide topics' tree of text (study-guides/parse.cjs), and as plain text: each block on its own lines,
 *  a blank line between blocks. */
function blocksOf(text, where) {
  assert.equal(typeof text, 'string', `${where}: text`)
  const blocks = parseBlocks(text.split('\n'), where)
  assert.ok(blocks.length > 0, `${where}: empty`)
  return { blocks, plain: blocks.map(block => blocksToPlain([block]).join('\n')).join('\n\n') }
}

/** Every committed theory pack of a source set (batch 6's by default), checked byte for byte against its manifest and
 *  against her checklist: `courses` and `checklist` are the set's. `notes` are fields she adds to a question about where it
 *  came from (her pack of 1 Dec 2026: `origin`), which are text and are not imported, as a bank question's are not.
 *  `superseded` is a folder of files a later correction changed in place (SUPERSEDED_DIR), read as they were instead. */
function loadTheoryPacks(dir = SOURCE_DIR, { courses = THEORY_COURSES, checklist = CHECKLIST, notes = [], superseded = null } = {}) {
  const CHECKLIST = checklist
  const manifest = readCsv(path.join(dir, 'MANIFEST.csv'))
  const packs = manifest.filter(row => row.file.endsWith('_Theory_Questions.json'))
  const jsonIn = folder => fs.readdirSync(folder, { recursive: true }).map(String).filter(name => name.endsWith('.json'))
    .map(name => name.split(path.sep).join('/'))
  const committed = jsonIn(dir)
  assert.deepEqual(committed.sort(), packs.map(row => row.file).sort(), 'committed theory packs must be exactly the manifest\'s')
  assert.deepEqual(packs.map(row => row.file.split('/')[0]).sort(), [...courses].sort(), 'a pack for every course her checklist marks theory (new)')
  // Each superseded file is one of these packs, pinned by its folder's manifest, and differs from the file that replaced it.
  const pinned = superseded ? readCsv(path.join(superseded, 'MANIFEST.csv')) : []
  if (superseded) {
    assert.deepEqual(jsonIn(superseded).sort(), pinned.map(row => row.file).sort(), 'superseded theory packs must be exactly its manifest\'s')
    for (const row of pinned) {
      const now = packs.find(pack => pack.file === row.file)
      assert.ok(now && now.course === row.course && now.sha256 !== row.sha256, `${row.file}: a pack a later correction changed`)
    }
  }
  return packs.map(listed => {
    const pin = pinned.find(row => row.file === listed.file)
    const row = pin ?? listed
    const bytes = fs.readFileSync(path.join(pin ? superseded : dir, row.file))
    assert.equal(bytes.length, Number(row.bytes), `${row.file}: size differs from MANIFEST.csv`)
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), row.sha256, `${row.file}: SHA-256 differs from MANIFEST.csv`)
    const folder = row.file.split('/')[0]
    const list = JSON.parse(bytes.toString('utf8'))
    assert.ok(Array.isArray(list) && list.length === Number(row.questions) && list.length === CHECKLIST[folder],
      `${row.file}: ${CHECKLIST[folder]} questions, as her checklist says`)
    const ids = new Set()
    const questions = list.map((entry, index) => {
      const where = `${folder} ${entry?.id}`
      assert.deepEqual(Object.keys(entry).filter(key => !notes.includes(key)).sort(), ['id', 'marking_points', 'marks', 'model_answer', 'question',
        'topic'], `${where}: fields`)
      assert.ok(notes.every(key => !(key in entry) || typeof entry[key] === 'string'), `${where}: her note on where it came from`)
      assert.ok(new RegExp(`^${folder}-T\\d{3}$`).test(entry.id) && !ids.has(entry.id), `${where}: a unique id of the pack`)
      ids.add(entry.id)
      assert.ok(/^[1-9]\d*\. \S/.test(entry.topic) && Number.isFinite(entry.marks) && entry.marks > 0, `${where}: topic and marks`)
      assert.ok(Array.isArray(entry.marking_points) && entry.marking_points.length > 0, `${where}: marking points`)
      // Each marking point is one line of inline text, numbered in the rubric's plain text.
      const points = entry.marking_points.map((point, number) => {
        assert.ok(typeof point === 'string' && !point.includes('\n'), `${where} point ${number + 1}: one line`)
        return parseInline(point.trim(), `${where} point ${number + 1}`)
      })
      const prompt = blocksOf(entry.question, `${where} question`).plain
      const answer = blocksOf(entry.model_answer, `${where} model answer`)
      assert.ok(prompt.length <= 20000 && answer.plain.length <= 200000, `${where}: payload limits`)
      assert.ok(entry.marks >= 0.5 && entry.marks <= 1000, `${where}: marks`)
      return { id: entry.id, position: index + 1, prompt, marks: entry.marks, answer: answer.plain, blocks: answer.blocks,
        rubric: points.map((spans, number) => `${number + 1}. ${plainInline(spans)}`).join('\n'), points }
    })
    return { folder, code: row.course, file: row.file, questions }
  })
}

/** The items one course publishes: each question at its place, its answer and rubric bound to it. */
function courseItems(courseId, questions) {
  return questions.flatMap(question => {
    const key = kind => ({ theory_question: `theory:${question.id}`, model_answer: `theory-answer:${question.id}`,
      rubric: `theory-rubric:${question.id}` })[kind]
    const id = kind => uuidV5(`${courseId}|${kind}|${key(kind)}`)
    const parent = id('theory_question')
    return [{ kind: 'theory_question', itemId: parent, sourceKey: key('theory_question'), parentItemId: null, position: question.position,
      payload: { prompt: question.prompt, marks: question.marks } },
    { kind: 'model_answer', itemId: id('model_answer'), sourceKey: key('model_answer'), parentItemId: parent, position: null,
      payload: { body: question.answer, blocks: question.blocks } },
    { kind: 'rubric', itemId: id('rubric'), sourceKey: key('rubric'), parentItemId: parent, position: null,
      payload: { body: question.rubric, points: question.points } }]
  })
}

/** The layer: every course's items. `banks` are every bank import, whose last plan on a course names it. Her files as her final
 *  pack had them: a file a later correction changed in place is read as it was (SUPERSEDED_DIR). */
function theoryPlan(banks) {
  const packs = loadTheoryPacks(SOURCE_DIR, { superseded: SUPERSEDED_DIR })
  const lastBank = code => banks.filter(plan => plan.code === code).sort((a, b) => a.migration < b.migration ? -1 : 1).at(-1)
  const courses = packs.map(pack => {
    const bank = lastBank(pack.code)
    assert.ok(bank, `${pack.code}: a course on the site`)
    return { code: pack.code, folder: pack.folder, slug: bank.slug, courseId: bank.courseId, file: pack.file,
      items: courseItems(bank.courseId, pack.questions) }
  })
  for (const [code, source] of Object.entries(THEORY_COPIES)) {
    const bank = lastBank(code), from = courses.find(course => course.code === source)
    assert.ok(bank?.copyOf === source && from, `${code}: a copy of ${source}, which has theory`)
    const questions = from.items.filter(item => item.kind === 'theory_question').map(item => {
      const id = item.sourceKey.slice('theory:'.length)
      const of = kind => from.items.find(other => other.parentItemId === item.itemId && other.kind === kind).payload
      return { id, position: item.position, prompt: item.payload.prompt, marks: item.payload.marks, answer: of('model_answer').body,
        blocks: of('model_answer').blocks, rubric: of('rubric').body, points: of('rubric').points }
    })
    courses.push({ code, copyOf: source, slug: bank.slug, courseId: bank.courseId, file: from.file, items: courseItems(bank.courseId, questions) })
  }
  assert.equal(new Set(courses.map(course => course.courseId)).size, courses.length, 'one course each')
  const ids = courses.flatMap(course => course.items.map(item => item.itemId))
  assert.equal(new Set(ids).size, ids.length, 'one id for each item')
  return { courses }
}

/** What every course publishes after every migration, with its theory published at revision one. */
function publishedWithTheory(after, plan) {
  const byCourse = new Map(plan.courses.map(course => [course.courseId, course]))
  const courses = after.courses.map(course => {
    const theory = byCourse.get(course.courseId)
    if (!theory) return course
    for (const kind of THEORY_KINDS) assert.equal(course.kinds[kind].length, 0, `${course.slug}: publishes no ${kind} before her theory`)
    const record = item => ({ itemId: item.itemId, courseId: course.courseId, kind: item.kind, questionId: null, sourceKey: item.sourceKey,
      parentItemId: item.parentItemId, revision: 1, payload: item.payload })
    const kinds = { ...course.kinds }
    for (const kind of THEORY_KINDS) {
      kinds[kind] = theory.items.filter(item => item.kind === kind).map(record)
        .sort((left, right) => left.sourceKey < right.sourceKey ? -1 : left.sourceKey > right.sourceKey ? 1 : 0)
    }
    return { ...course, kinds }
  })
  assert.ok(plan.courses.every(course => after.courses.some(row => row.courseId === course.courseId)), 'every theory course is registered')
  return { ...after, courses }
}

/** private.assert_managed_payload as 20261112110000_study_guide_notes.sql last defined it, with a theory question's total
 *  marks and a model answer's and a rubric's tree of text (the guide topics' blocks and inline spans, checked as a guide
 *  topic's are) allowed beside the text they had. Every other kind is checked exactly as before. */
function payloadCheckSql() {
  const source = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261112110000_study_guide_notes.sql'), 'utf8')
  const head = 'create or replace function private.assert_managed_payload(p_kind text, p_payload jsonb)'
  const start = source.indexOf(head)
  const end = source.indexOf('\n$$;\n', start) + '\n$$;\n'.length
  assert.ok(start >= 0 && source.indexOf(head, start + 1) < 0 && end > start, '20261112110000: one assert_managed_payload')
  const edits = [
    [`       exists (select 1 from jsonb_object_keys(p_payload) key
               where key <> all (array['prompt','examTip'])) then`,
    `       (p_payload ? 'marks' and (jsonb_typeof(p_payload->'marks') <> 'number' or
         (p_payload->>'marks')::numeric not between 0.5 and 1000)) or
       exists (select 1 from jsonb_object_keys(p_payload) key
               where key <> all (array['prompt','examTip','marks'])) then`],
    [`    if not private.valid_managed_text(p_payload, 'body', 200000) or
       (select count(*) from jsonb_object_keys(p_payload)) <> 1 then`,
    `    if not private.valid_managed_text(p_payload, 'body', 200000) or
       exists (select 1 from jsonb_object_keys(p_payload) key where key <> all (case when p_kind = 'model_answer'
         then array['body','blocks'] else array['body','points'] end)) or
       (p_payload ? 'blocks' and not private.valid_guide_blocks(p_payload->'blocks')) or
       (p_payload ? 'points' and (jsonb_typeof(p_payload->'points') <> 'array' or
         jsonb_array_length(p_payload->'points') not between 1 and 500 or
         exists (select 1 from jsonb_array_elements(p_payload->'points') point
                 where not private.valid_guide_inline(point.value)))) then`],
  ]
  let text = source.slice(start, end)
  for (const [from, to] of edits) {
    assert.equal(text.split(from).length, 2, `assert_managed_payload: "${from}" once`)
    text = text.replace(from, to)
  }
  return text
}

function documentText(plan) {
  return JSON.stringify({ rule: DOC, actor: THEORY_ACTOR, courses: plan.courses.map(course => ({ code: course.code, courseId: course.courseId,
    items: course.items.map(item => ({ kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey,
      ...(item.parentItemId ? { parentItemId: item.parentItemId } : { position: item.position }), payload: item.payload })) })) })
}

/** The state of one course's theory under a layer (`name`): 'before', 'after' or 'other', as the final pack's migration
 *  defined it. With `laterActors`, defined again so that a later layer's revision of one of its items (her pack of 1 Dec
 *  2026), which that layer's rollback leaves in the history as the item's current revision, is history, not an edit;
 *  nothing else changes. */
function courseStateSql(name, { laterActors = [] } = {}) {
  const create = laterActors.length ? 'create or replace function' : 'create function'
  const current = laterActors.length ? `(i.current_revision = 1 or exists (select 1 from public.managed_content_revisions c
        where c.item_id = i.id and c.revision = i.current_revision and c.authored_by in (${laterActors.map(actor => `'${actor}'`).join(', ')})))`
    : 'i.current_revision = 1'
  return `${create} ${name}(p_course jsonb, p_actor uuid) returns text
language plpgsql stable security invoker set search_path = '' as $state$
declare
  v_course uuid := (p_course->>'courseId')::uuid;
  v_ours uuid[];
  v_count integer := jsonb_array_length(p_course->'items');
  v_others integer;
  v_found integer;
  v_published integer;
begin
  select array_agg((e.value->>'itemId')::uuid) into v_ours from jsonb_array_elements(p_course->'items') e;
  select count(*) into v_others from public.managed_content_items
    where course_id = v_course and kind in ('theory_question', 'model_answer', 'rubric') and published_revision is not null
      and id <> all (v_ours);
  if v_others > 0 then
    return 'other';
  end if;
  -- Each item this layer has is exactly its own: its course, kind, source key, parent and revision one, approved and with
  -- nothing after it.
  select count(*), count(*) filter (where i.published_revision is not null) into v_found, v_published
    from jsonb_array_elements(p_course->'items') e
    join public.managed_content_items i on i.id = (e.value->>'itemId')::uuid
    join public.managed_content_revisions r on r.item_id = i.id and r.revision = 1
    where i.created_by = p_actor and i.course_id = v_course and i.kind = e.value->>'kind'
      and i.source_key = e.value->>'sourceKey' and i.parent_item_id is not distinct from (e.value->>'parentItemId')::uuid
      and ${current} and i.approved_revision = 1 and r.payload = e.value->'payload' and r.authored_by = p_actor
      and (i.published_revision is null or (i.published_revision = 1
        and i.published_parent_revision is not distinct from case when e.value ? 'parentItemId' then 1 end));
  if v_found <> (select count(*) from public.managed_content_items where id = any (v_ours)) then
    return 'other';
  end if;
  if v_published = 0 then
    return 'before';
  end if;
  if v_found = v_count and v_published = v_count then
    return 'after';
  end if;
  return 'other';
end;
$state$;
`
}

/** The migration: the document in the content-rule store, the state of one course, the function, and the layer applied. */
function theoryMigrationSql(plan) {
  const { documentChunks } = require('./owner-rule.cjs')
  const text = documentText(plan)
  assert.ok(!text.includes(DELIMITER), 'theory text contains the SQL delimiter')
  const chunks = []
  for (const chunk of documentChunks(text)) {
    const points = Array.from(chunk)
    for (let index = 0; index < points.length; index += CHUNK_CHARS) chunks.push(points.slice(index, index + CHUNK_CHARS).join(''))
  }
  const statements = [
    `insert into private.content_rules (rule, chunks, sha256) values ('${DOC}', ${chunks.length}, '${
      crypto.createHash('sha256').update(text, 'utf8').digest('hex')}');`,
    ...chunks.map((chunk, index) =>
      `insert into private.content_rule_chunks (rule, ordinal, chunk) values ('${DOC}', ${index + 1}, ${DELIMITER}${chunk}${DELIMITER});`),
  ]
  assert.ok(statements.every(statement => statement.length <= STATEMENT_CHARS), `a statement over ${STATEMENT_CHARS} characters`)
  const count = kind => plan.courses.reduce((sum, course) => sum + course.items.filter(item => item.kind === kind).length, 0)
  const sources = plan.courses.filter(course => !course.copyOf), copies = plan.courses.filter(course => course.copyOf)
  return `-- supabase/migrations/${THEORY_MIGRATION}
-- GENERATED by scripts/managed-content/generate.cjs from the owner's theory packs (scripts/managed-content/theory-packs/source,
-- pinned by its MANIFEST.csv). Do not edit by hand.
-- Theory practice for the ${sources.length} courses her final pack (30 Nov 2026) marks "theory (new)": ${count('theory_question')} theory questions, each with
-- her model answer and her marking points as its rubric, the kinds the theory page reads. ${copies.map(course => course.code).join(', ')} publish their
-- sources' theory (${copies.map(course => course.copyOf).join(', ')}) on their own courses. Everything is published at revision one under this layer's
-- provenance marker; a rubric and an answer are bound to their question's revision.
-- ${FN}('apply') publishes all of it or none. It refuses, changing nothing, unless every course publishes no theory
-- at all, or exactly this layer's, and does nothing when every course already publishes exactly this layer's.
-- ${FN}('rollback') unpublishes it through the same history; nothing is deleted.

-- The payload check (20261112110000), defined again so that a theory question carries her total marks, and a model answer
-- and a rubric her text as the guide topics' tree of text as well as plain text, each checked as a guide topic's is.
${payloadCheckSql()}
-- The layer's document, held in the content-rule store (20261122120000) in short chunks: the migration runner is slow on
-- long statements.
${statements.join('\n')}

-- Where one course stands: 'before' (it publishes no theory question, answer or rubric, and each of this layer's items it
-- has is this layer's own, unpublished at revision one), 'after' (it publishes exactly this layer's items, each at revision
-- one, an answer or rubric bound to its question's revision one) or 'other'.
${courseStateSql(STATE)}
create function ${FN}(p_action text)
returns text language plpgsql security invoker set search_path = '' as $theory$
declare
  v_doc jsonb := private.content_rule_source('${DOC}');
  v_actor uuid := (v_doc->>'actor')::uuid;
  v_from text;
  v_to text;
  v_stray text;
  v_course jsonb;
  v_row jsonb;
  v_item public.managed_content_items%rowtype;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then
    raise exception 'Theory practice: unknown action %', p_action;
  end if;
  v_from := case when p_action = 'apply' then 'before' else 'after' end;
  v_to := case when p_action = 'apply' then 'after' else 'before' end;
  -- Every study item of every course, locked in one order before anything is read or written.
  perform 1 from public.managed_content_items
    where course_id in (select (value->>'courseId')::uuid from jsonb_array_elements(v_doc->'courses'))
      and kind in ('theory_question', 'model_answer', 'rubric') order by id for update;
  if not exists (select 1 from jsonb_array_elements(v_doc->'courses') c where ${STATE}(c.value, v_actor) <> v_to) then
    return 'unchanged';
  end if;
  select c.value->>'code' into v_stray from jsonb_array_elements(v_doc->'courses') with ordinality c(value, n)
    where ${STATE}(c.value, v_actor) <> v_from order by c.n limit 1;
  if v_stray is not null then
    raise exception 'Theory practice %: the published theory is not the one this layer %', v_stray,
      case when p_action = 'apply' then 'replaces' else 'published' end;
  end if;

  for v_course in select value from jsonb_array_elements(v_doc->'courses') loop
    if p_action = 'apply' then
      -- Questions first, then their answers and rubrics, each bound to its question's revision one.
      for v_row in select e.value from jsonb_array_elements(v_course->'items') with ordinality e(value, n)
          order by e.value ? 'parentItemId', e.n loop
        select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
        if found then
          insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
              previous_revision, previous_parent_revision, acted_by)
            values (v_item.id, v_item.lock_version + 1, 'publish', 1, case when v_row ? 'parentItemId' then 1 end, null, null, v_actor);
          update public.managed_content_items set published_revision = 1,
            published_parent_revision = case when v_row ? 'parentItemId' then 1 end, lock_version = lock_version + 1,
            updated_at = now() where id = v_item.id;
          continue;
        end if;
        perform private.assert_managed_payload(v_row->>'kind', v_row->'payload');
        insert into public.managed_content_items (id, course_id, kind, question_id, source_key, parent_item_id,
            current_revision, approved_revision, published_revision, published_parent_revision, lock_version, created_by, position)
          values ((v_row->>'itemId')::uuid, (v_course->>'courseId')::uuid, v_row->>'kind', null, v_row->>'sourceKey',
            (v_row->>'parentItemId')::uuid, 1, 1, 1, case when v_row ? 'parentItemId' then 1 end, 3, v_actor,
            (v_row->>'position')::integer);
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values ((v_row->>'itemId')::uuid, 1, v_row->'payload', v_actor);
        insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
          values ((v_row->>'itemId')::uuid, 1, case when v_row ? 'parentItemId' then 1 end, 'approved', v_actor, 2);
        insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision, acted_by)
          values ((v_row->>'itemId')::uuid, 3, 'publish', 1, case when v_row ? 'parentItemId' then 1 end, v_actor);
      end loop;
    else
      -- Answers and rubrics first, then their questions: unpublished, never deleted.
      for v_row in select e.value from jsonb_array_elements(v_course->'items') with ordinality e(value, n)
          order by not (e.value ? 'parentItemId'), e.n loop
        select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
        insert into public.managed_content_publications (item_id, lock_version, action, previous_revision,
            previous_parent_revision, acted_by)
          values (v_item.id, v_item.lock_version + 1, 'unpublish', v_item.published_revision, v_item.published_parent_revision, v_actor);
        update public.managed_content_items set published_revision = null, published_parent_revision = null,
          lock_version = lock_version + 1, updated_at = now() where id = v_item.id;
      end loop;
    end if;
  end loop;

  if exists (select 1 from jsonb_array_elements(v_doc->'courses') c where ${STATE}(c.value, v_actor) <> v_to) then
    raise exception 'Theory practice: % did not publish the expected items', p_action;
  end if;
  return case when p_action = 'apply' then 'applied' else 'rolled-back' end;
end;
$theory$;

revoke all on function ${STATE}(jsonb, uuid), ${FN}(text) from public, anon, authenticated, service_role;
revoke all on function private.assert_managed_payload(text, jsonb) from public, anon, authenticated, service_role;

select ${FN}('apply');
`
}

const sqlText = value => `'${String(value).replaceAll("'", "''")}'`

/** Generated pgTAP: what each course publishes after the migrations (its questions in her order, each answer and rubric bound
 *  to its question, a copy's as its source's, a student reading the questions but not the answers); a rerun; a stray theory
 *  item and an edit refused with nothing changed; rollback, deleting nothing; a second rollback; and apply again, reusing
 *  what it wrote. */
function theoryTestSql(plan, { rollbacks = [], later = new Map() } = {}) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  // An item a later layer revised (her pack of 1 Dec 2026) keeps that layer's revision as its current one once that layer is
  // rolled back first.
  const laterIds = [...later.keys()]
  const currentOne = laterIds.length ? `(current_revision = 1 or id = any (array[${laterIds.map(id => `'${id}'`).join(', ')}]::uuid[]))`
    : 'current_revision = 1'
  const lines = [
    '-- supabase/tests/theory_practice_final_pack.test.sql — GENERATED by scripts/managed-content/generate.cjs; do not edit.',
    `-- The owner's theory practice (${THEORY_MIGRATION.slice(0, 14)}): what each course publishes after the migrations; a rerun`,
    '-- changes nothing; a stray theory item and an edit are refused with nothing changed; rollback unpublishes it all,',
    '-- deleting nothing; and it applies again, reusing what it wrote.',
    'begin;',
    'select no_plan();',
    '',
    'create function pg_temp.state() returns jsonb language sql as $$',
    "  select jsonb_build_object('items', (select md5(string_agg(format('%s:%s:%s:%s:%s:%s', id, current_revision, approved_revision,",
    "      published_revision, published_parent_revision, lock_version), ',' order by id)) from public.managed_content_items",
    "      where kind in ('theory_question', 'model_answer', 'rubric')),",
    "    'revisions', (select count(*) from public.managed_content_revisions),",
    "    'reviews', (select count(*) from public.managed_content_reviews),",
    "    'publications', (select count(*) from public.managed_content_publications)) $$;",
    "create function pg_temp.published(p_course uuid, p_kind text) returns integer language sql stable as $$",
    "  select count(*)::integer from public.managed_content_items where course_id = p_course and kind = p_kind",
    '    and published_revision is not null $$;',
    'create temporary table snapshots (name text primary key, state jsonb not null) on commit drop;',
    '',
    ...(rollbacks.length ? ['-- The later layers are rolled back first, latest first: the theory practice of 1 Dec 2026, which revises some of', '-- this layer\'s items.', ...rollbacks, ''] : []),
  ]
  const total = plan.courses.reduce((sum, course) => sum + course.items.length, 0)
  for (const course of plan.courses) {
    const id = `'${course.courseId}'::uuid`
    const questions = course.items.filter(item => item.kind === 'theory_question')
    const n = questions.length
    const label = text => sqlText(`${course.code}: ${text}`)
    lines.push(`-- ${course.code} (${course.slug})${course.copyOf ? `, ${course.copyOf}'s theory` : ''}: ${n} questions.`,
      `select is(array[pg_temp.published(${id}, 'theory_question'), pg_temp.published(${id}, 'model_answer'), pg_temp.published(${id}, 'rubric')],`,
      `  array[${n}, ${n}, ${n}], ${label(`${n} questions, each with its answer and rubric`)});`,
      `select is((select array_agg(source_key order by position) from public.managed_content_items where course_id = ${id}`,
      `  and kind = 'theory_question' and published_revision is not null), array[${questions.map(item => sqlText(item.sourceKey)).join(', ')}]::text[],`,
      `  ${label('in her order')});`,
      `select is((select count(*)::integer from public.managed_content_items a join public.managed_content_items q on q.id = a.parent_item_id`,
      `  where a.course_id = ${id} and a.kind in ('model_answer', 'rubric') and a.published_parent_revision = q.published_revision`,
      `  and q.published_revision = 1), ${n * 2}, ${label('each answer and rubric is bound to its question')});`,
      `select is((select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id`,
      `  and r.revision = i.published_revision where i.course_id = ${id} and ((i.kind = 'theory_question' and r.payload ? 'marks')`,
      `  or (i.kind = 'model_answer' and r.payload ? 'blocks') or (i.kind = 'rubric' and r.payload ? 'points'))), ${n * 3},`,
      `  ${label('each question has her total marks, and each answer and rubric her text as a tree of text too')});`,
      `select is((select md5(string_agg(md5(r.payload::text), '' order by i.source_key collate "C")) from public.managed_content_items i`,
      `  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.course_id = ${id}`,
      `  and i.kind in ('theory_question', 'model_answer', 'rubric')), ${sqlText(crypto.createHash('md5').update([...course.items]
        .sort((left, right) => left.sourceKey < right.sourceKey ? -1 : left.sourceKey > right.sourceKey ? 1 : 0)
        .map(item => jsonbMd5(item.payload)).join('')).digest('hex'))}, ${label('every text is hers, as the pack has it')});`)
    if (course.copyOf) {
      const source = plan.courses.find(other => other.code === course.copyOf && !other.copyOf)
      lines.push(`select is((select count(*)::integer from public.managed_content_items c join public.managed_content_revisions cr`,
        `    on cr.item_id = c.id and cr.revision = c.published_revision join public.managed_content_items s on s.source_key = c.source_key`,
        `    and s.kind = c.kind and s.course_id = '${source.courseId}' join public.managed_content_revisions sr on sr.item_id = s.id`,
        `    and sr.revision = s.published_revision where c.course_id = ${id} and c.kind in ('theory_question', 'model_answer', 'rubric')`,
        `    and cr.payload = sr.payload), ${course.items.length},`,
        `  ${label(`each item is ${course.copyOf}'s exactly, with ids of its own`)});`)
    }
  }
  const first = plan.courses[0], question = first.items[0]
  lines.push('',
    `select is((select count(*)::integer from public.managed_content_items where created_by = '${THEORY_ACTOR}'), ${total},`,
    `  'the layer created ${total} items, and nothing else');`,
    '',
    "insert into snapshots values ('applied', pg_temp.state());",
    `select is(${FN}('apply'), 'unchanged', 'a rerun is unchanged');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'applied'), 'and changes nothing');",
    'savepoint stray;',
    'insert into public.managed_content_items (id, course_id, kind, source_key, current_revision, approved_revision,',
    '    published_revision, lock_version, created_by)',
    `  values ('90000000-0000-4000-8000-000000000052', '${first.courseId}', 'theory_question', 'operator-theory', 1, 1, 1, 3, '${OPERATOR}');`,
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  values ('90000000-0000-4000-8000-000000000052', 1, '{"prompt":"An operator question"}', '${OPERATOR}');`,
    "insert into snapshots values ('stray', pg_temp.state());",
    `select throws_ok($$select ${FN}('rollback')$$, 'P0001',`,
    `  ${sqlText(`Theory practice ${first.code}: the published theory is not the one this layer published`)}, 'a stray theory question is refused by a rollback');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'stray'), 'and nothing changed');",
    'rollback to savepoint stray;',
    'savepoint edited;',
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  values ('${question.itemId}', 2, '{"prompt":"Edited"}', '${OPERATOR}');`,
    `update public.managed_content_items set current_revision = 2, lock_version = lock_version + 1 where id = '${question.itemId}';`,
    `select throws_ok($$select ${FN}('rollback')$$, 'P0001',`,
    `  ${sqlText(`Theory practice ${first.code}: the published theory is not the one this layer published`)}, 'an edited question is refused');`,
    'rollback to savepoint edited;',
    '',
    `select is(${FN}('rollback'), 'rolled-back', 'rollback runs');`,
    "select is((select count(*)::integer from public.managed_content_items where kind in ('theory_question', 'model_answer', 'rubric')",
    "  and published_revision is not null), 0, 'no theory is published anywhere once it is rolled back');",
    `select is((select count(*)::integer from public.managed_content_items where created_by = '${THEORY_ACTOR}' and published_revision is null`,
    `  and published_parent_revision is null and ${currentOne} and approved_revision = 1), ${total}, 'every item is kept, unpublished');`,
    `select is(${FN}('rollback'), 'unchanged', 'a second rollback is unchanged');`,
    `select is(${FN}('apply'), 'applied', 'apply after rollback');`,
    `select is((select count(*)::integer from public.managed_content_items where created_by = '${THEORY_ACTOR}' and published_revision = 1), ${total},`,
    "  'every item is published again');",
    `select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${THEORY_ACTOR}'), ${total},`,
    "  'no revision was written twice');",
    '',
    "select ok(not has_function_privilege(r, f, 'execute'), format('%s cannot call %s', r, f))",
    "  from unnest(array['anon', 'authenticated', 'service_role']) r,",
    `       unnest(array['${FN}(text)', '${STATE}(jsonb, uuid)']) f;`,
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** The rollback statement a test of an earlier layer runs first. */
const THEORY_ROLLED_BACK = `select is(${FN}('rollback'), 'rolled-back', 'the theory practice of 30 Nov 2026 (${
  THEORY_MIGRATION.slice(0, 14)}) rolled back for this test');`

function theoryOutputs(plan, { rollbacks = [], later = new Map() } = {}) {
  return [[MIGRATION, theoryMigrationSql(plan)], [TEST, theoryTestSql(plan, { rollbacks, later })]]
}

// ---------------------------------------------------------------------------------------------------------------------
// Her pack of 1 Dec 2026, a layer of its own after the final pack's: theory for 18 more courses, whose files are in the
// final pack's format, published at revision one; LAG-FIN341's file again, each item of which that differs from the final
// pack's publishing its next revision in place; and ACS-CM207, the same course as ACS207 (owner, 1 Dec 2026), publishing
// ACS207's theory on its own course as the copies do.
// ---------------------------------------------------------------------------------------------------------------------

const PACK_1DEC_SOURCE_DIR = path.join(__dirname, 'theory-packs/source-2026-12-01')
/** A migration provenance marker, never an Auth account. */
const PACK_1DEC_THEORY_ACTOR = '00000000-0000-4000-8000-000000000054'
const PACK_1DEC_THEORY_MIGRATION = '20261201140000_theory_practice_1dec_pack.sql'
const PACK_1DEC = { doc: 'theory_practice_1dec_pack', label: 'Theory practice of 1 Dec', delimiter: '$theory_practice_1dec$' }
const PACK_1DEC_FN = `private.${PACK_1DEC.doc}`
const PACK_1DEC_STATE = 'private.theory_practice_1dec_pack_state'
const PACK_1DEC_REVISION_STATE = 'private.theory_practice_1dec_pack_revision_state'
const PACK_1DEC_TEST = path.join(ROOT, 'supabase/tests/theory_practice_1dec_pack.test.sql')
/** The courses whose theory her pack of 1 Dec holds in the final pack's format: 15 whose files were not in her pack of 30 Nov
 *  and three her checklist marks "theory (new 1 Dec)" (ECO101, INS101, LAG-EHR210), and LAG-FIN341's file again. Her other 11
 *  new files (AMS103, EHR101, LAG-EHR111, LAG-EHR113, LAG-EHR121, PRM101, PRM201, PRM203, PRM205, PRM207, SOC101) hold no
 *  marking points and are laid out otherwise; they wait for her to send them in this format (owner, 1 Dec 2026). */
const PACK_1DEC_THEORY_COURSES = ['ECO101', 'INS101', 'PUL101', 'ACS-CM201', 'ACS-CM203', 'ACS-CM205', 'ECO205', 'EHR201', 'EHR203',
  'EHR205', 'EHR207', 'INS-CM205', 'LAG-EHR210', 'LAG-EHR213', 'PUL-CM201', 'TAX-CM211', 'TAX-CM212', 'TAX-CM213', 'LAG-FIN341']
/** The number of questions her checklist gives for each. */
const PACK_1DEC_CHECKLIST = { ECO101: 16, INS101: 33, PUL101: 33, 'ACS-CM201': 43, 'ACS-CM203': 45, 'ACS-CM205': 42, ECO205: 40,
  EHR201: 33, EHR203: 33, EHR205: 33, EHR207: 30, 'INS-CM205': 18, 'LAG-EHR210': 34, 'LAG-EHR213': 20, 'PUL-CM201': 24,
  'TAX-CM211': 33, 'TAX-CM212': 33, 'TAX-CM213': 36, 'LAG-FIN341': 39 }
/** ACS-CM207 is ACS207 (owner, 1 Dec 2026): it publishes ACS207's theory on its own course. */
const PACK_1DEC_THEORY_COPIES = { 'ACS-CM207': 'ACS207' }
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

/** The layer: the new courses' items (`courses`, a copy's among them) and the items of the final pack it revises in place
 *  (`revisions`), each from the revision it publishes (`base`), bound to its question's revision. `banks` are every bank
 *  import; `first` the final pack's theory (theoryPlan). */
function theory1DecPlan(banks, first) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const packs = loadTheoryPacks(PACK_1DEC_SOURCE_DIR, { courses: PACK_1DEC_THEORY_COURSES, checklist: PACK_1DEC_CHECKLIST,
    notes: ['origin'] })
  const lastBank = code => banks.filter(plan => plan.code === code).sort((a, b) => a.migration < b.migration ? -1 : 1).at(-1)
  const courses = [], revisions = []
  for (const pack of packs) {
    const bank = lastBank(pack.code)
    assert.ok(bank && pack.folder === pack.code, `${pack.code}: a course on the site, in her folder of its code`)
    const items = courseItems(bank.courseId, pack.questions)
    const earlier = first.courses.find(course => course.courseId === bank.courseId)
    if (!earlier) {
      courses.push({ code: pack.code, folder: pack.folder, slug: bank.slug, courseId: bank.courseId, file: pack.file, items })
      continue
    }
    // Her new file of a course whose theory the final pack published (LAG-FIN341): the same questions, one to one, in the
    // same order; an item whose text differs publishes its next revision, the rest stay as they are.
    assert.deepEqual(items.map(item => [item.kind, item.itemId, item.sourceKey, item.parentItemId, item.position]),
      earlier.items.map(item => [item.kind, item.itemId, item.sourceKey, item.parentItemId, item.position]),
      `${pack.code}: the final pack's questions, one to one, in the same order`)
    for (const item of items) {
      const before = earlier.items.find(entry => entry.itemId === item.itemId)
      if (same(item.payload, before.payload)) continue
      // A question whose own text or marks change would need its answer and rubric reviewed against it again.
      assert.notEqual(item.kind, 'theory_question', `${pack.code} ${item.sourceKey}: her question or its marks change`)
      revisions.push({ code: pack.code, courseId: bank.courseId, kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey,
        parentItemId: item.parentItemId, base: 1, parentRevision: 1, md5: jsonbMd5(before.payload), before: before.payload,
        after: item.payload })
    }
  }
  for (const [code, source] of Object.entries(PACK_1DEC_THEORY_COPIES)) {
    const bank = lastBank(code), from = first.courses.find(course => course.code === source && !course.copyOf)
    assert.ok(bank?.copyOf === source && from && !revisions.some(row => row.courseId === from.courseId),
      `${code}: a copy of ${source}, whose theory the final pack published and this layer does not revise`)
    const questions = from.items.filter(item => item.kind === 'theory_question').map(item => {
      const of = kind => from.items.find(other => other.parentItemId === item.itemId && other.kind === kind).payload
      return { id: item.sourceKey.slice('theory:'.length), position: item.position, prompt: item.payload.prompt, marks: item.payload.marks,
        answer: of('model_answer').body, blocks: of('model_answer').blocks, rubric: of('rubric').body, points: of('rubric').points }
    })
    courses.push({ code, copyOf: source, sourceCourseId: from.courseId, slug: bank.slug, courseId: bank.courseId, file: from.file,
      items: courseItems(bank.courseId, questions) })
  }
  const ids = [...first.courses, ...courses].flatMap(course => course.items.map(item => item.itemId))
  assert.equal(new Set(ids).size, ids.length, 'one id for each item')
  assert.equal(new Set(courses.map(course => course.courseId)).size, courses.length, 'one course each')
  return { courses, revisions }
}

/** What every course publishes after every migration: the new courses' theory at revision one, and each revised item at the
 *  revision after its base. */
function publishedWithTheory1Dec(after, plan) {
  const withNew = publishedWithTheory(after, { courses: plan.courses })
  const revised = new Map(plan.revisions.map(row => [row.itemId, row]))
  const courses = withNew.courses.map(course => ({ ...course, kinds: Object.fromEntries(Object.entries(course.kinds)
    .map(([kind, records]) => [kind, records.map(record => {
      const row = revised.get(record.itemId)
      if (!row) return record
      assert.ok(record.revision === row.base && same(record.payload, row.before), `${row.code} ${row.sourceKey}: published at its base`)
      return { ...record, revision: row.base + 1, payload: row.after }
    })])) }))
  const published = new Set(courses.flatMap(course => THEORY_KINDS.flatMap(kind => course.kinds[kind].map(record => record.itemId))))
  assert.ok(plan.revisions.every(row => published.has(row.itemId)), 'every revised item is published')
  return { ...withNew, courses }
}

/** The state of one item it revises: 'before' (it publishes its base, approved and bound to its question's revision, with no
 *  other edit pending; the revision after it, which a rollback leaves in the history, is not an edit), 'after' (it publishes
 *  the revision after its base, which this layer wrote, bound the same way) or 'other'. */
function revisionStateSql() {
  return `create function ${PACK_1DEC_REVISION_STATE}(p_item jsonb, p_actor uuid) returns text
language sql stable security invoker set search_path = '' as $state$
  select case
    when i.id is null or i.kind is distinct from p_item->>'kind' or i.parent_item_id is distinct from (p_item->>'parentItemId')::uuid
      or i.source_key is distinct from p_item->>'sourceKey' or r1.item_id is null
      or q.published_revision is distinct from b.parent then 'other'
    when i.published_revision = b.base and i.approved_revision = b.base and i.published_parent_revision = b.parent
      and (i.current_revision = b.base or (i.current_revision = b.base + 1 and r2.authored_by = p_actor
        and r2.payload = p_item->'after')) then 'before'
    when i.published_revision = b.base + 1 and i.approved_revision = b.base + 1 and i.current_revision = b.base + 1
      and i.published_parent_revision = b.parent and r2.authored_by = p_actor and r2.payload = p_item->'after' then 'after'
    else 'other' end
  from (select (p_item->>'base')::integer base, (p_item->>'parentRevision')::integer parent) b
  left join public.managed_content_items i on i.id = (p_item->>'itemId')::uuid
  left join public.managed_content_items q on q.id = i.parent_item_id
  left join public.managed_content_revisions r1 on r1.item_id = i.id and r1.revision = b.base and md5(r1.payload::text) = p_item->>'md5'
  left join public.managed_content_revisions r2 on r2.item_id = i.id and r2.revision = b.base + 1
$state$;
`
}

function theory1DecDocument(plan) {
  return JSON.stringify({ rule: PACK_1DEC.doc, actor: PACK_1DEC_THEORY_ACTOR,
    courses: plan.courses.map(course => ({ code: course.code, courseId: course.courseId,
      items: course.items.map(item => ({ kind: item.kind, itemId: item.itemId, sourceKey: item.sourceKey,
        ...(item.parentItemId ? { parentItemId: item.parentItemId } : { position: item.position }), payload: item.payload })) })),
    revisions: plan.revisions.map(row => ({ code: row.code, kind: row.kind, itemId: row.itemId, sourceKey: row.sourceKey,
      parentItemId: row.parentItemId, base: row.base, parentRevision: row.parentRevision, md5: row.md5, after: row.after })) })
}

/** The migration: the document in the content-rule store, the state of one new course (the final pack's, under this layer's
 *  name), the state of one revised item, the function, the final pack's course state defined again so that this layer's
 *  rolled-back revision of one of its items is history to it, and the layer applied. */
function theory1DecMigrationSql(plan) {
  const { documentChunks } = require('./owner-rule.cjs')
  const text = theory1DecDocument(plan)
  assert.ok(!text.includes(PACK_1DEC.delimiter), 'theory text contains the SQL delimiter')
  const chunks = []
  for (const chunk of documentChunks(text)) {
    const points = Array.from(chunk)
    for (let index = 0; index < points.length; index += CHUNK_CHARS) chunks.push(points.slice(index, index + CHUNK_CHARS).join(''))
  }
  const statements = [
    `insert into private.content_rules (rule, chunks, sha256) values ('${PACK_1DEC.doc}', ${chunks.length}, '${
      crypto.createHash('sha256').update(text, 'utf8').digest('hex')}');`,
    ...chunks.map((chunk, index) =>
      `insert into private.content_rule_chunks (rule, ordinal, chunk) values ('${PACK_1DEC.doc}', ${index + 1}, ${PACK_1DEC.delimiter}${chunk}${PACK_1DEC.delimiter});`),
  ]
  assert.ok(statements.every(statement => statement.length <= STATEMENT_CHARS), `a statement over ${STATEMENT_CHARS} characters`)
  const sources = plan.courses.filter(course => !course.copyOf), copies = plan.courses.filter(course => course.copyOf)
  const questions = sources.reduce((sum, course) => sum + course.items.filter(item => item.kind === 'theory_question').length, 0)
  const revised = [...new Set(plan.revisions.map(row => row.code))]
  return `-- supabase/migrations/${PACK_1DEC_THEORY_MIGRATION}
-- GENERATED by scripts/managed-content/generate.cjs from the owner's theory packs of 1 Dec 2026
-- (scripts/managed-content/theory-packs/source-2026-12-01, pinned by its MANIFEST.csv). Do not edit by hand.
-- Theory practice for ${sources.length} more courses: ${questions} theory questions, each with her model answer and her marking points as its
-- rubric, published at revision one under this layer's provenance marker, an answer and a rubric bound to their question's
-- revision. ${copies.map(course => `${course.code} publishes ${course.copyOf}'s theory on its own course, as the copies do`).join('; ')}.
-- Her new file for ${revised.join(', ')} changes ${plan.revisions.length} of the items her final pack's layer (${THEORY_MIGRATION.slice(0, 14)}) published: ${
  plan.revisions.map(row => `${row.sourceKey} (${row.kind.replace('_', ' ')})`).join(', ')}, each publishing the revision after the one it publishes, bound to
-- its question's revision as before.
-- ${PACK_1DEC_FN}('apply') publishes all of it or none. It refuses, changing nothing, unless every new course publishes no theory
-- at all, or exactly this layer's, and every revised item publishes exactly its base or this layer's revision; it does
-- nothing when all of it is already published. ${PACK_1DEC_FN}('rollback') unpublishes the new theory and publishes each
-- revised item's base again through the same history; nothing is deleted.

-- The layer's document, held in the content-rule store (20261122120000) in short chunks: the migration runner is slow on
-- long statements.
${statements.join('\n')}

-- Where one new course stands: 'before' (it publishes no theory question, answer or rubric, and each of this layer's items it
-- has is this layer's own, unpublished at revision one), 'after' (it publishes exactly this layer's items, each at revision
-- one, an answer or rubric bound to its question's revision one) or 'other'.
${courseStateSql(PACK_1DEC_STATE)}
${revisionStateSql()}
create function ${PACK_1DEC_FN}(p_action text)
returns text language plpgsql security invoker set search_path = '' as $theory$
declare
  v_doc jsonb := private.content_rule_source('${PACK_1DEC.doc}');
  v_actor uuid := (v_doc->>'actor')::uuid;
  v_from text;
  v_to text;
  v_stray text;
  v_course jsonb;
  v_row jsonb;
  v_item public.managed_content_items%rowtype;
  v_revision integer;
begin
  if p_action is null or p_action not in ('apply', 'rollback') then
    raise exception '${PACK_1DEC.label}: unknown action %', p_action;
  end if;
  v_from := case when p_action = 'apply' then 'before' else 'after' end;
  v_to := case when p_action = 'apply' then 'after' else 'before' end;
  -- Every study item of every course, locked in one order before anything is read or written.
  perform 1 from public.managed_content_items
    where (course_id in (select (value->>'courseId')::uuid from jsonb_array_elements(v_doc->'courses'))
        and kind in ('theory_question', 'model_answer', 'rubric'))
      or id in (select (value->>'itemId')::uuid from jsonb_array_elements(v_doc->'revisions'))
    order by id for update;
  if not exists (select 1 from jsonb_array_elements(v_doc->'courses') c where ${PACK_1DEC_STATE}(c.value, v_actor) <> v_to)
      and not exists (select 1 from jsonb_array_elements(v_doc->'revisions') r where ${PACK_1DEC_REVISION_STATE}(r.value, v_actor) <> v_to) then
    return 'unchanged';
  end if;
  select c.value->>'code' into v_stray from jsonb_array_elements(v_doc->'courses') with ordinality c(value, n)
    where ${PACK_1DEC_STATE}(c.value, v_actor) <> v_from order by c.n limit 1;
  if v_stray is null then
    select format('%s %s', r.value->>'code', r.value->>'sourceKey') into v_stray
      from jsonb_array_elements(v_doc->'revisions') with ordinality r(value, n)
      where ${PACK_1DEC_REVISION_STATE}(r.value, v_actor) <> v_from order by r.n limit 1;
  end if;
  if v_stray is not null then
    raise exception '${PACK_1DEC.label} %: the published theory is not the one this layer %', v_stray,
      case when p_action = 'apply' then 'replaces' else 'published' end;
  end if;

  if p_action = 'rollback' then
    -- Each revised item's base again, approved and bound to its question's revision; the revision after it stays.
    for v_row in select value from jsonb_array_elements(v_doc->'revisions') order by value->>'itemId' loop
      select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
      v_revision := (v_row->>'base')::integer;
      insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
        values (v_item.id, v_revision, (v_row->>'parentRevision')::integer, 'approved', v_actor, v_item.lock_version + 1);
      update public.managed_content_items set approved_revision = v_revision, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id returning * into v_item;
      insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
          previous_revision, previous_parent_revision, acted_by)
        values (v_item.id, v_item.lock_version + 1, 'publish', v_revision, (v_row->>'parentRevision')::integer,
          v_item.published_revision, v_item.published_parent_revision, v_actor);
      update public.managed_content_items set published_revision = v_revision,
        published_parent_revision = (v_row->>'parentRevision')::integer, lock_version = lock_version + 1, updated_at = now()
        where id = v_item.id;
    end loop;
  end if;

  for v_course in select value from jsonb_array_elements(v_doc->'courses') loop
    if p_action = 'apply' then
      -- Questions first, then their answers and rubrics, each bound to its question's revision one.
      for v_row in select e.value from jsonb_array_elements(v_course->'items') with ordinality e(value, n)
          order by e.value ? 'parentItemId', e.n loop
        select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
        if found then
          insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
              previous_revision, previous_parent_revision, acted_by)
            values (v_item.id, v_item.lock_version + 1, 'publish', 1, case when v_row ? 'parentItemId' then 1 end, null, null, v_actor);
          update public.managed_content_items set published_revision = 1,
            published_parent_revision = case when v_row ? 'parentItemId' then 1 end, lock_version = lock_version + 1,
            updated_at = now() where id = v_item.id;
          continue;
        end if;
        perform private.assert_managed_payload(v_row->>'kind', v_row->'payload');
        insert into public.managed_content_items (id, course_id, kind, question_id, source_key, parent_item_id,
            current_revision, approved_revision, published_revision, published_parent_revision, lock_version, created_by, position)
          values ((v_row->>'itemId')::uuid, (v_course->>'courseId')::uuid, v_row->>'kind', null, v_row->>'sourceKey',
            (v_row->>'parentItemId')::uuid, 1, 1, 1, case when v_row ? 'parentItemId' then 1 end, 3, v_actor,
            (v_row->>'position')::integer);
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values ((v_row->>'itemId')::uuid, 1, v_row->'payload', v_actor);
        insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
          values ((v_row->>'itemId')::uuid, 1, case when v_row ? 'parentItemId' then 1 end, 'approved', v_actor, 2);
        insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision, acted_by)
          values ((v_row->>'itemId')::uuid, 3, 'publish', 1, case when v_row ? 'parentItemId' then 1 end, v_actor);
      end loop;
    else
      -- Answers and rubrics first, then their questions: unpublished, never deleted.
      for v_row in select e.value from jsonb_array_elements(v_course->'items') with ordinality e(value, n)
          order by not (e.value ? 'parentItemId'), e.n loop
        select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
        insert into public.managed_content_publications (item_id, lock_version, action, previous_revision,
            previous_parent_revision, acted_by)
          values (v_item.id, v_item.lock_version + 1, 'unpublish', v_item.published_revision, v_item.published_parent_revision, v_actor);
        update public.managed_content_items set published_revision = null, published_parent_revision = null,
          lock_version = lock_version + 1, updated_at = now() where id = v_item.id;
      end loop;
    end if;
  end loop;

  if p_action = 'apply' then
    -- Each revised item's next revision, written once and found in the history after a rollback, bound to its question's
    -- revision as before.
    for v_row in select value from jsonb_array_elements(v_doc->'revisions') order by value->>'itemId' loop
      select * into v_item from public.managed_content_items where id = (v_row->>'itemId')::uuid;
      v_revision := (v_row->>'base')::integer;
      if v_item.current_revision = v_revision then
        perform private.assert_managed_payload(v_row->>'kind', v_row->'after');
        insert into public.managed_content_revisions (item_id, revision, payload, authored_by)
          values (v_item.id, v_revision + 1, v_row->'after', v_actor);
        update public.managed_content_items set current_revision = v_revision + 1, lock_version = lock_version + 1,
          updated_at = now() where id = v_item.id returning * into v_item;
      end if;
      v_revision := v_revision + 1;
      insert into public.managed_content_reviews (item_id, revision, parent_revision, decision, reviewed_by, lock_version)
        values (v_item.id, v_revision, (v_row->>'parentRevision')::integer, 'approved', v_actor, v_item.lock_version + 1);
      update public.managed_content_items set approved_revision = v_revision, lock_version = lock_version + 1,
        updated_at = now() where id = v_item.id returning * into v_item;
      insert into public.managed_content_publications (item_id, lock_version, action, revision, parent_revision,
          previous_revision, previous_parent_revision, acted_by)
        values (v_item.id, v_item.lock_version + 1, 'publish', v_revision, (v_row->>'parentRevision')::integer,
          v_item.published_revision, v_item.published_parent_revision, v_actor);
      update public.managed_content_items set published_revision = v_revision,
        published_parent_revision = (v_row->>'parentRevision')::integer, lock_version = lock_version + 1, updated_at = now()
        where id = v_item.id;
    end loop;
  end if;

  if exists (select 1 from jsonb_array_elements(v_doc->'courses') c where ${PACK_1DEC_STATE}(c.value, v_actor) <> v_to)
      or exists (select 1 from jsonb_array_elements(v_doc->'revisions') r where ${PACK_1DEC_REVISION_STATE}(r.value, v_actor) <> v_to) then
    raise exception '${PACK_1DEC.label}: % did not publish the expected items', p_action;
  end if;
  return case when p_action = 'apply' then 'applied' else 'rolled-back' end;
end;
$theory$;
${plan.revisions.length ? `
-- The final pack's course state (${THEORY_MIGRATION.slice(0, 14)}), defined again so that this layer's revision of one of its items, which
-- this layer's rollback leaves in the history as the item's current revision, is history to it, not an edit. Nothing else
-- in it changes.
${courseStateSql(STATE, { laterActors: [PACK_1DEC_THEORY_ACTOR] })}` : ''}
revoke all on function ${PACK_1DEC_STATE}(jsonb, uuid), ${PACK_1DEC_REVISION_STATE}(jsonb, uuid), ${PACK_1DEC_FN}(text)${
  plan.revisions.length ? `, ${STATE}(jsonb, uuid)` : ''}
  from public, anon, authenticated, service_role;

select ${PACK_1DEC_FN}('apply');
`
}

/** Generated pgTAP: what each new course publishes after the migrations (as the final pack's test checks it) and each revised
 *  item; a rerun; a stray theory item and an edit refused with nothing changed; rollback, which unpublishes the new theory
 *  and publishes each revised item's base again, deleting nothing; a second rollback; and apply again, reusing what it
 *  wrote. */
function theory1DecTestSql(plan) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const lines = [
    '-- supabase/tests/theory_practice_1dec_pack.test.sql — GENERATED by scripts/managed-content/generate.cjs; do not edit.',
    `-- The owner's theory practice of 1 Dec 2026 (${PACK_1DEC_THEORY_MIGRATION.slice(0, 14)}): what each course publishes after the migrations;`,
    '-- a rerun changes nothing; a stray theory item and an edit are refused with nothing changed; rollback unpublishes its',
    "-- new theory and publishes each item it revised at its base again, deleting nothing; and it applies again, reusing",
    '-- what it wrote.',
    'begin;',
    'select no_plan();',
    '',
    'create function pg_temp.state() returns jsonb language sql as $$',
    "  select jsonb_build_object('items', (select md5(string_agg(format('%s:%s:%s:%s:%s:%s', id, current_revision, approved_revision,",
    "      published_revision, published_parent_revision, lock_version), ',' order by id)) from public.managed_content_items",
    "      where kind in ('theory_question', 'model_answer', 'rubric')),",
    "    'revisions', (select count(*) from public.managed_content_revisions),",
    "    'reviews', (select count(*) from public.managed_content_reviews),",
    "    'publications', (select count(*) from public.managed_content_publications)) $$;",
    "create function pg_temp.published(p_course uuid, p_kind text) returns integer language sql stable as $$",
    "  select count(*)::integer from public.managed_content_items where course_id = p_course and kind = p_kind",
    '    and published_revision is not null $$;',
    'create temporary table snapshots (name text primary key, state jsonb not null) on commit drop;',
    '',
  ]
  const total = plan.courses.reduce((sum, course) => sum + course.items.length, 0)
  for (const course of plan.courses) {
    const id = `'${course.courseId}'::uuid`
    const questions = course.items.filter(item => item.kind === 'theory_question')
    const n = questions.length
    const label = text => sqlText(`${course.code}: ${text}`)
    lines.push(`-- ${course.code} (${course.slug})${course.copyOf ? `, ${course.copyOf}'s theory` : ''}: ${n} questions.`,
      `select is(array[pg_temp.published(${id}, 'theory_question'), pg_temp.published(${id}, 'model_answer'), pg_temp.published(${id}, 'rubric')],`,
      `  array[${n}, ${n}, ${n}], ${label(`${n} questions, each with its answer and rubric`)});`,
      `select is((select array_agg(source_key order by position) from public.managed_content_items where course_id = ${id}`,
      `  and kind = 'theory_question' and published_revision is not null), array[${questions.map(item => sqlText(item.sourceKey)).join(', ')}]::text[],`,
      `  ${label('in her order')});`,
      `select is((select count(*)::integer from public.managed_content_items a join public.managed_content_items q on q.id = a.parent_item_id`,
      `  where a.course_id = ${id} and a.kind in ('model_answer', 'rubric') and a.published_parent_revision = q.published_revision`,
      `  and q.published_revision = 1), ${n * 2}, ${label('each answer and rubric is bound to its question')});`,
      `select is((select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r on r.item_id = i.id`,
      `  and r.revision = i.published_revision where i.course_id = ${id} and ((i.kind = 'theory_question' and r.payload ? 'marks')`,
      `  or (i.kind = 'model_answer' and r.payload ? 'blocks') or (i.kind = 'rubric' and r.payload ? 'points'))), ${n * 3},`,
      `  ${label('each question has her total marks, and each answer and rubric her text as a tree of text too')});`,
      `select is((select md5(string_agg(md5(r.payload::text), '' order by i.source_key collate "C")) from public.managed_content_items i`,
      `  join public.managed_content_revisions r on r.item_id = i.id and r.revision = i.published_revision where i.course_id = ${id}`,
      `  and i.kind in ('theory_question', 'model_answer', 'rubric')), ${sqlText(crypto.createHash('md5').update([...course.items]
        .sort((left, right) => left.sourceKey < right.sourceKey ? -1 : left.sourceKey > right.sourceKey ? 1 : 0)
        .map(item => jsonbMd5(item.payload)).join('')).digest('hex'))}, ${label('every text is hers, as the pack has it')});`)
    if (course.copyOf) {
      lines.push(`select is((select count(*)::integer from public.managed_content_items c join public.managed_content_revisions cr`,
        `    on cr.item_id = c.id and cr.revision = c.published_revision join public.managed_content_items s on s.source_key = c.source_key`,
        `    and s.kind = c.kind and s.course_id = '${course.sourceCourseId}' join public.managed_content_revisions sr`,
        `    on sr.item_id = s.id and sr.revision = s.published_revision where c.course_id = ${id}`,
        `    and c.kind in ('theory_question', 'model_answer', 'rubric') and cr.payload = sr.payload), ${course.items.length},`,
        `  ${label(`each item is ${course.copyOf}'s exactly, with ids of its own`)});`)
    }
  }
  const ids = `array[${plan.revisions.map(row => `'${row.itemId}'`).join(', ')}]::uuid[]`
  const pointers = triple => `(select jsonb_object_agg(id::text, jsonb_build_array(published_revision, current_revision, approved_revision,
  published_parent_revision)) from public.managed_content_items where id = any (${ids})) = '${JSON.stringify(Object.fromEntries(
    plan.revisions.map(row => [row.itemId, triple(row)])))}'::jsonb`
  const texts = which => `(select count(*)::integer from public.managed_content_items i join public.managed_content_revisions r
  on r.item_id = i.id and r.revision = i.published_revision where i.id = any (${ids}) and md5(r.payload::text) = case i.id
${plan.revisions.map(row => `    when '${row.itemId}'::uuid then '${jsonbMd5(row[which])}'`).join('\n')}
  end)`
  for (const row of plan.revisions) {
    lines.push(`-- ${row.code} ${row.sourceKey}: her new ${row.kind.replace('_', ' ')}, the revision after the final pack's.`)
  }
  if (plan.revisions.length) {
    lines.push(`select ok(${pointers(row => [row.base + 1, row.base + 1, row.base + 1, row.parentRevision])},`,
      `  'each of the ${plan.revisions.length} revised items publishes the revision after its base, approved and bound to its question''s revision');`,
      `select is(${texts('after')}, ${plan.revisions.length}, 'each publishes her new text');`)
  }
  const first = plan.courses[0], question = first.items[0]
  lines.push('',
    `select is((select count(*)::integer from public.managed_content_items where created_by = '${PACK_1DEC_THEORY_ACTOR}'), ${total},`,
    `  'the layer created ${total} items, and nothing else');`,
    `select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${PACK_1DEC_THEORY_ACTOR}'), ${total + plan.revisions.length},`,
    `  'one revision for each item it created and each it revised');`,
    '',
    "insert into snapshots values ('applied', pg_temp.state());",
    `select is(${PACK_1DEC_FN}('apply'), 'unchanged', 'a rerun is unchanged');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'applied'), 'and changes nothing');",
    'savepoint stray;',
    'insert into public.managed_content_items (id, course_id, kind, source_key, current_revision, approved_revision,',
    '    published_revision, lock_version, created_by)',
    `  values ('90000000-0000-4000-8000-000000000054', '${first.courseId}', 'theory_question', 'operator-theory', 1, 1, 1, 3, '${OPERATOR}');`,
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  values ('90000000-0000-4000-8000-000000000054', 1, '{"prompt":"An operator question"}', '${OPERATOR}');`,
    "insert into snapshots values ('stray', pg_temp.state());",
    `select throws_ok($$select ${PACK_1DEC_FN}('rollback')$$, 'P0001',`,
    `  ${sqlText(`${PACK_1DEC.label} ${first.code}: the published theory is not the one this layer published`)}, 'a stray theory question is refused by a rollback');`,
    "select is(pg_temp.state(), (select state from snapshots where name = 'stray'), 'and nothing changed');",
    'rollback to savepoint stray;',
    'savepoint edited;',
    'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
    `  values ('${question.itemId}', 2, '{"prompt":"Edited"}', '${OPERATOR}');`,
    `update public.managed_content_items set current_revision = 2, lock_version = lock_version + 1 where id = '${question.itemId}';`,
    `select throws_ok($$select ${PACK_1DEC_FN}('rollback')$$, 'P0001',`,
    `  ${sqlText(`${PACK_1DEC.label} ${first.code}: the published theory is not the one this layer published`)}, 'an edited question is refused');`,
    'rollback to savepoint edited;')
  if (plan.revisions.length) {
    const row = plan.revisions[0]
    lines.push('savepoint edited_revision;',
      'insert into public.managed_content_revisions (item_id, revision, payload, authored_by)',
      `  select id, current_revision + 1, '{"body":"An operator draft"}'::jsonb, '${OPERATOR}' from public.managed_content_items where id = '${row.itemId}';`,
      `update public.managed_content_items set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = '${row.itemId}';`,
      `select throws_ok($$select ${PACK_1DEC_FN}('rollback')$$, 'P0001',`,
      `  ${sqlText(`${PACK_1DEC.label} ${row.code} ${row.sourceKey}: the published theory is not the one this layer published`)},`,
      "  'an operator draft of a revised item is refused');",
      'rollback to savepoint edited_revision;')
  }
  const own = `(select count(*)::integer from public.managed_content_items where created_by = '${PACK_1DEC_THEORY_ACTOR}'`
  lines.push('',
    `select is(${PACK_1DEC_FN}('rollback'), 'rolled-back', 'rollback runs');`,
    `select is(${own} and published_revision is not null), 0, 'none of its new theory is published once it is rolled back');`,
    `select is(${own} and published_revision is null`,
    `  and published_parent_revision is null and current_revision = 1 and approved_revision = 1), ${total}, 'every item is kept, unpublished');`,
    ...(plan.revisions.length ? [
      `select ok(${pointers(row => [row.base, row.base + 1, row.base, row.parentRevision])},`,
      "  'each revised item publishes its base again, approved and bound to its question''s revision, its revision kept in the history');",
      `select is(${texts('before')}, ${plan.revisions.length}, 'with the text it had');`] : []),
    `select is(${PACK_1DEC_FN}('rollback'), 'unchanged', 'a second rollback is unchanged');`,
    `select is(${PACK_1DEC_FN}('apply'), 'applied', 'apply after rollback');`,
    `select is(${own} and published_revision = 1), ${total}, 'every item is published again');`,
    ...(plan.revisions.length ? [`select ok(${pointers(row => [row.base + 1, row.base + 1, row.base + 1, row.parentRevision])},`,
      "  'each revised item publishes the revision after its base again');"] : []),
    `select is((select count(*)::integer from public.managed_content_revisions where authored_by = '${PACK_1DEC_THEORY_ACTOR}'), ${total + plan.revisions.length},`,
    "  'no revision was written twice');",
    '',
    "select ok(not has_function_privilege(r, f, 'execute'), format('%s cannot call %s', r, f))",
    "  from unnest(array['anon', 'authenticated', 'service_role']) r,",
    `       unnest(array['${PACK_1DEC_FN}(text)', '${PACK_1DEC_STATE}(jsonb, uuid)', '${PACK_1DEC_REVISION_STATE}(jsonb, uuid)']) f;`,
    'select * from finish();', 'rollback;', '')
  return lines.join('\n')
}

/** The rollback statement a test of an earlier layer runs first. */
const PACK_1DEC_THEORY_ROLLED_BACK = `select is(${PACK_1DEC_FN}('rollback'), 'rolled-back', 'the theory practice of 1 Dec 2026 (${
  PACK_1DEC_THEORY_MIGRATION.slice(0, 14)}) rolled back for this test');`

function theory1DecOutputs(plan) {
  return [[path.join(ROOT, 'supabase/migrations', PACK_1DEC_THEORY_MIGRATION), theory1DecMigrationSql(plan)],
    [PACK_1DEC_TEST, theory1DecTestSql(plan)]]
}

module.exports = { PACK_1DEC_THEORY_ACTOR, PACK_1DEC_THEORY_MIGRATION, PACK_1DEC_THEORY_ROLLED_BACK, THEORY_ACTOR, THEORY_KINDS,
  THEORY_MIGRATION, THEORY_ROLLED_BACK, loadTheoryPacks, publishedWithTheory, publishedWithTheory1Dec, theory1DecOutputs,
  theory1DecPlan, theoryOutputs, theoryPlan, courseItems, courseStateSql, SOURCE_DIR, SUPERSEDED_DIR }
