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

/** Every committed theory pack, checked byte for byte against its manifest and against her checklist. */
function loadTheoryPacks(dir = SOURCE_DIR) {
  const manifest = readCsv(path.join(dir, 'MANIFEST.csv'))
  const packs = manifest.filter(row => row.file.endsWith('_Theory_Questions.json'))
  const committed = fs.readdirSync(dir, { recursive: true }).map(String).filter(name => name.endsWith('.json')).map(name => name.split(path.sep).join('/'))
  assert.deepEqual(committed.sort(), packs.map(row => row.file).sort(), 'committed theory packs must be exactly the manifest\'s')
  assert.deepEqual(packs.map(row => row.file.split('/')[0]).sort(), [...THEORY_COURSES].sort(), 'a pack for every course her checklist marks theory (new)')
  return packs.map(row => {
    const bytes = fs.readFileSync(path.join(dir, row.file))
    assert.equal(bytes.length, Number(row.bytes), `${row.file}: size differs from MANIFEST.csv`)
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), row.sha256, `${row.file}: SHA-256 differs from MANIFEST.csv`)
    const folder = row.file.split('/')[0]
    const list = JSON.parse(bytes.toString('utf8'))
    assert.ok(Array.isArray(list) && list.length === Number(row.questions) && list.length === CHECKLIST[folder],
      `${row.file}: ${CHECKLIST[folder]} questions, as her checklist says`)
    const ids = new Set()
    const questions = list.map((entry, index) => {
      const where = `${folder} ${entry?.id}`
      assert.deepEqual(Object.keys(entry).sort(), ['id', 'marking_points', 'marks', 'model_answer', 'question', 'topic'], `${where}: fields`)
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

/** The layer: every course's items. `banks` are every bank import, whose last plan on a course names it. */
function theoryPlan(banks) {
  const packs = loadTheoryPacks()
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
create function ${STATE}(p_course jsonb, p_actor uuid) returns text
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
      and i.current_revision = 1 and i.approved_revision = 1 and r.payload = e.value->'payload' and r.authored_by = p_actor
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
function theoryTestSql(plan) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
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
    `  and published_parent_revision is null and current_revision = 1 and approved_revision = 1), ${total}, 'every item is kept, unpublished');`,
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

function theoryOutputs(plan) {
  return [[MIGRATION, theoryMigrationSql(plan)], [TEST, theoryTestSql(plan)]]
}

module.exports = { THEORY_ACTOR, THEORY_KINDS, THEORY_MIGRATION, THEORY_ROLLED_BACK, loadTheoryPacks, publishedWithTheory, theoryOutputs,
  theoryPlan }
