// BUA305's owner correction of 6 Dec 2026: one sentence, in her Topic 3 study guide note (Lesson 3.2, "Profit maximisation")
// and in the suggested answer of her theory question BUA305-T006. Each item gets one new revision, built from her corrected
// file by the builder that built the revision it publishes. Earlier layers keep their pinned sources (superseded-2026-12-06).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { readGuide, guideTopicPayload, GUIDE_ACTOR, PACK_6DEC_SUPERSEDED_DIR } = require('./study-guides.cjs')
const { parseTopic, plainInline } = require('./study-guides/parse.cjs')
const { loadTheoryPacks, courseItems, THEORY_ACTOR, SUPERSEDED_DIR } = require('./theory-packs.cjs')
const batch8 = require('./ins-cm201-2dec.cjs')
const ROOT = path.resolve(__dirname, '../..')
const GUIDE = { name: 'bua305_6dec_guide', actor: '00000000-0000-4000-8000-000000000057',
  migration: '20261206100000_bua305_6dec_guide.sql' }
const THEORY = { name: 'bua305_6dec_theory', actor: '00000000-0000-4000-8000-000000000058',
  migration: '20261206110000_bua305_6dec_theory.sql' }
const TEST = 'supabase/tests/bua305_6dec.test.sql'
const CODE = 'BUA305', CONTENT_KEY = 'financial-management', QUESTION = `${CODE}-T006`
const NOTE_KEY = 'guide-topic:3', ANSWER_KEY = `theory-answer:${QUESTION}`
// Her sentence as students read it, before and after her correction: the only text either item changes.
const BEFORE = 'was the primary objective of the firm in the early 19th century, when firms were'
const AFTER = 'was traditionally the primary objective of the firm, when firms were'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Every leaf of two payloads that differs, by path, with both values: the exact before/after diff. */
function payloadDiff(before, after, at = '$', out = []) {
  if (same(before, after)) return out
  const objects = before && after && typeof before === 'object' && typeof after === 'object'
    && Array.isArray(before) === Array.isArray(after) && (!Array.isArray(before) || before.length === after.length)
  if (!objects) return [...out, [at, before, after]]
  const keys = Object.keys(before)
  assert.deepEqual(Object.keys(after), keys, `${at}: the same fields in the same order`)
  return keys.reduce((found, key) => payloadDiff(before[key], after[key], Array.isArray(before) ? `${at}[${key}]` : `${at}.${key}`, found), out)
}

/** Proof that two payloads differ by her one sentence alone: every changed leaf is a text, either a whole string or a span of
 *  one run of inline text whose other fields stay, and each run's plain text holds the sentence once, replaced by hers. */
function assertOneSentence(before, after, where) {
  const diff = payloadDiff(before, after)
  assert.ok(diff.length > 0, `${where}: her correction changes it`)
  const runs = new Map()
  for (const [at, from, to] of diff) {
    assert.ok(typeof from === 'string' && typeof to === 'string', `${where} ${at}: only text changes`)
    const span = /^(.*)\[\d+\]\.text$/.exec(at)
    runs.set(span ? span[1] : at, Boolean(span))
  }
  const read = (payload, at) => at.slice(1).split(/\.|\[|\]/).filter(Boolean).reduce((node, key) => node[key], payload)
  for (const [at, spans] of runs) {
    const from = read(before, at), to = read(after, at)
    if (spans) {
      assert.deepEqual(to.map(({ text, ...rest }) => rest), from.map(({ text, ...rest }) => rest), `${where} ${at}: the same spans`)
    }
    const plainFrom = spans ? plainInline(from) : from, plainTo = spans ? plainInline(to) : to
    assert.equal(plainFrom.split(BEFORE).length, 2, `${where} ${at}: her sentence once`)
    assert.equal(plainTo, plainFrom.replace(BEFORE, AFTER), `${where} ${at}: her sentence corrected, and nothing else`)
  }
  const text = JSON.stringify(after)
  assert.ok(!text.includes('early 19th century') && text.includes('traditionally'), `${where}: what students read now`)
  return diff
}

/** The layer's two items against what the site publishes before it (`before`): Topic 3's note, rebuilt by guideTopicPayload
 *  with the note's own practice links, and T006's answer, rebuilt by courseItems, each from her corrected file. Every other
 *  topic and theory item of the course rebuilds from her current files as it is published, and her pinned files rebuild the
 *  two items' published revisions: the builders are the ones that built them. */
function correctionPlan(layers, before) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const course = before.courses.find(c => c.slug === CONTENT_KEY)
  assert.ok(course, `${CODE}: a course on the site`)
  const guide = [...layers.guidesNow, ...layers.laterGuidesNow].find(g => g.code === CODE)
  assert.ok(guide && guide.courseId === course.courseId, `${CODE}: its guide is on its course`)
  const record = (item, createdBy, after, parentRevision) => ({ code: CODE, courseId: course.courseId, kind: item.kind,
    itemId: item.itemId, sourceKey: item.sourceKey, parentItemId: item.parentItemId, position: item.kind === 'note' ? item.payload.number : null,
    createdBy, base: item.revision, before: item.payload, md5: jsonbMd5(item.payload), after, beforeParent: parentRevision, parentRevision })
  // The guide: every topic as her current files have it.
  const { topics } = readGuide(CODE, '2026-12-19')
  assert.equal(topics.length, course.kinds.note.length, `${CODE}: a note for every topic`)
  const notes = topics.map(topic => {
    const note = course.kinds.note.find(n => n.sourceKey === `guide-topic:${topic.number}`)
    assert.ok(note && note.payload.title === topic.title && note.payload.noteType === 'guide_topic' && !('theory' in note.payload),
      `${CODE} topic ${topic.number}: its note`)
    return { note, after: guideTopicPayload(topic, null, note.payload.practice ?? []) }
  })
  const changedNotes = notes.filter(({ note, after }) => !same(note.payload, after))
  assert.deepEqual(changedNotes.map(({ note }) => note.sourceKey), [NOTE_KEY], `${CODE}: her correction changes Topic 3's note alone`)
  const [{ note, after: noteAfter }] = changedNotes
  const pinnedTopic = parseTopic(fs.readFileSync(path.join(PACK_6DEC_SUPERSEDED_DIR, CODE, 'T3.md'), 'utf8'), `${CODE}/T3.md`)
  assert.deepEqual(guideTopicPayload(pinnedTopic, null, note.payload.practice ?? []), note.payload,
    `${CODE} Topic 3: her pinned file builds the published note`)
  assertOneSentence(note.payload, noteAfter, `${CODE} ${NOTE_KEY}`)
  // Her theory: every question, answer and rubric as her current file has it.
  const [pack] = loadTheoryPacks().filter(p => p.code === CODE)
  const items = courseItems(course.courseId, pack.questions)
  const published = ['theory_question', 'model_answer', 'rubric'].flatMap(kind => course.kinds[kind])
  assert.equal(items.length, published.length, `${CODE}: the same theory items`)
  for (const item of items) {
    const old = published.find(row => row.itemId === item.itemId)
    assert.ok(old && old.kind === item.kind && old.sourceKey === item.sourceKey && old.parentItemId === item.parentItemId,
      `${CODE} ${item.sourceKey}: the published item`)
  }
  const changedItems = items.filter(item => !same(published.find(row => row.itemId === item.itemId).payload, item.payload))
  assert.deepEqual(changedItems.map(item => item.sourceKey), [ANSWER_KEY], `${CODE}: her correction changes T006's answer alone`)
  const [answerItem] = changedItems
  const answer = published.find(row => row.itemId === answerItem.itemId)
  const [pinnedPack] = loadTheoryPacks(SUPERSEDED_DIR, { courses: [CODE], checklist: { [CODE]: pack.questions.length } })
  assert.deepEqual(courseItems(course.courseId, pinnedPack.questions).find(item => item.itemId === answer.itemId).payload, answer.payload,
    `${ANSWER_KEY}: her pinned file builds the published answer`)
  assertOneSentence(answer.payload, answerItem.payload, `${CODE} ${ANSWER_KEY}`)
  // The answer stays bound to its question's published revision, which this layer does not change.
  const question = course.kinds.theory_question.find(row => row.itemId === answer.parentItemId)
  assert.ok(question && question.sourceKey === `theory:${QUESTION}`, `${ANSWER_KEY}: bound to its question`)
  const guideItems = [record(note, GUIDE_ACTOR, noteAfter, null)]
  const theoryItems = [record(answer, THEORY_ACTOR, answerItem.payload, question.revision)]
  return { courseId: course.courseId, guide: { ...GUIDE, items: guideItems }, theory: { ...THEORY, items: theoryItems }, before }
}

/** What the site publishes after the layer: the two items' next revisions; every other item and course the same objects. */
function publishedWithCorrection(before, plan) {
  const revised = new Map([...plan.guide.items, ...plan.theory.items].map(item => [item.itemId, item]))
  return { ...before, courses: before.courses.map(course => course.courseId !== plan.courseId ? course : { ...course,
    kinds: Object.fromEntries(Object.entries(course.kinds).map(([kind, rows]) => [kind, rows.map(row => {
      const item = revised.get(row.itemId)
      return item ? { ...row, revision: item.base + 1, payload: item.after } : row
    })])) }) }
}

/** The guides as the site publishes them after the layer: BUA305's Topic 3 note is her corrected one. */
function guidesWithCorrection(guides, plan) {
  const byId = new Map(plan.guide.items.map(item => [item.itemId, item.after]))
  return guides.map(guide => guide.courseId !== plan.courseId ? guide
    : { ...guide, notes: guide.notes.map(note => byId.has(note.itemId) ? { ...note, payload: byId.get(note.itemId) } : note) })
}

/** The layer's document, stored in the content-rule chunk convention. */
function documentSql(layer) {
  const doc = JSON.stringify({ rule: layer.name, actor: layer.actor, items: layer.items })
  const chunks = Array.from(doc).reduce((out, char, index) => {
    const chunk = Math.floor(index / 5000); out[chunk] = (out[chunk] ?? '') + char; return out
  }, [])
  assert.ok(!doc.includes('$bua305_6dec$'))
  return [`insert into private.content_rules(rule, chunks, sha256) values ('${layer.name}', ${chunks.length}, '${crypto.createHash('sha256').update(doc).digest('hex')}');`,
    ...chunks.map((text, n) => `insert into private.content_rule_chunks(rule, ordinal, chunk) values ('${layer.name}', ${n + 1}, $bua305_6dec$${text}$bua305_6dec$);`)].join('\n')
}

/** One layer's migration: its document, its guarded apply and rollback, the earlier guard it redefines, then apply. */
function migrationSql(layer, courseId, extraSql) {
  const functions = require('./bua305-6dec-sql.cjs').functionsSql(layer, courseId, CONTENT_KEY)
  return `-- supabase/migrations/${layer.migration}
-- GENERATED by scripts/managed-content/generate.cjs from the owner's BUA305 correction of 6 Dec 2026.
-- One item changes: ${layer.items.map(item => item.sourceKey).join(', ')}. Both directions require the expected publication state before any write.
-- Apply appends the next revision; rollback republishes the base and keeps that revision in the history. No row is deleted.
${documentSql(layer)}
${functions}
${extraSql}
revoke all on function private.${layer.name}(text), private.${layer.name}_state(jsonb, uuid)
  from public, anon, authenticated, service_role;
select private.${layer.name}('apply');
`
}

/** The earlier guard that reads each item, defined again so that this layer's revision, which its rollback leaves in the
 *  history, is taken as history: the guide import's for the note, the final pack theory's for the answer. */
function historySql(theory = false) {
  const t = require('./theory-packs.cjs')
  if (theory) return t.courseStateSql('private.theory_practice_final_pack_state',
    { laterActors: [t.PACK_1DEC_THEORY_ACTOR, batch8.THEORY.actor, THEORY.actor] })
  const b = require('./official-banks.cjs')
  const { GUIDE_UPDATE_ACTOR } = require('./study-guides/updates.cjs')
  const { GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
  const { FINAL_PACK_GUIDE_ACTOR } = require('./study-guides/final-pack.cjs')
  const { PACK_1DEC_GUIDE_ACTOR } = require('./study-guides/pack-1dec.cjs')
  return b.studyGuideStateWithLater([b.REPLACEMENT_ACTOR, b.REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR,
    FINAL_PACK_GUIDE_ACTOR, PACK_1DEC_GUIDE_ACTOR, batch8.GUIDE.actor, GUIDE.actor])
}

const ROLLBACKS = `select is(private.${THEORY.name}('rollback'), 'rolled-back', '6 Dec BUA305 theory rolled back for this earlier-layer test');
select is(private.${GUIDE.name}('rollback'), 'rolled-back', '6 Dec BUA305 guide rolled back for this earlier-layer test');`

/** The two migrations and the database acceptance test. */
function outputs(plan) {
  return [[path.join(ROOT, 'supabase/migrations', GUIDE.migration), migrationSql(plan.guide, plan.courseId, historySql())],
    [path.join(ROOT, 'supabase/migrations', THEORY.migration), migrationSql(plan.theory, plan.courseId, historySql(true))],
    [path.join(ROOT, TEST), require('./bua305-6dec-tests.cjs').databaseTestSql(plan)]]
}
module.exports = { AFTER, BEFORE, GUIDE, THEORY, TEST, ROLLBACKS, assertOneSentence, correctionPlan, guidesWithCorrection, outputs,
  payloadDiff, publishedWithCorrection }
