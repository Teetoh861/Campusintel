// LAG-FIN343's owner update of 10 Dec 2026: five new study guide lessons (2.6, 3.5, 4.6, 5.5 and 8.6), each added to its
// topic's note with that topic's new "What you must know" line, and seven new theory questions (T036 to T042) with their
// suggested answers and rubrics. Her bank update (six questions reworded, 20 added) is an official bank revision
// (official-banks/imports.cjs). Each note gets one new revision, built from her current file by the builder that built the
// revision it publishes; every theory question already on the site is unchanged. Earlier layers keep their pinned sources
// (superseded-2026-12-10).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { readGuide, guideTopicPayload, GUIDE_ACTOR, PACK_10DEC_SUPERSEDED_DIR } = require('./study-guides.cjs')
const { parseTopic } = require('./study-guides/parse.cjs')
const { loadTheoryPacks, courseItems } = require('./theory-packs.cjs')
const batch8 = require('./ins-cm201-2dec.cjs')
const batch9 = require('./bua305-6dec.cjs')
const ROOT = path.resolve(__dirname, '../..')
const BANK = { name: 'official_bank_lag_fin343_10dec_revision', migration: '20261210210000_official_bank_lag_fin343_10dec_revision.sql' }
const GUIDE = { name: 'lag_fin343_10dec_guide', actor: '00000000-0000-4000-8000-000000000059',
  migration: '20261210210100_lag_fin343_10dec_guide.sql' }
const THEORY = { name: 'lag_fin343_10dec_theory', actor: '00000000-0000-4000-8000-000000000060',
  migration: '20261210210200_lag_fin343_10dec_theory.sql' }
const TEST = 'supabase/tests/lag_fin343_10dec.test.sql'
const CODE = 'LAG-FIN343', CONTENT_KEY = 'econometrics-finance'
// Her theory pack of the update, pinned by its folder's own MANIFEST.csv; her earlier pack stays in source/ for the final
// pack's layer.
const THEORY_DIR = path.join(__dirname, 'theory-packs/source-2026-12-10')
// The topic each new lesson is in, and the lesson's number.
const LESSONS = { 2: '2.6', 3: '3.5', 4: '4.6', 5: '5.5', 8: '8.6' }
const NEW_QUESTIONS = Array.from({ length: 7 }, (_, n) => `${CODE}-T${String(36 + n).padStart(3, '0')}`)
const THEORY_KINDS = ['theory_question', 'model_answer', 'rubric']
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Proof that a note changes by her new lesson alone: the same fields, her "What you must know" line (and the body that is
 *  its plain text) rewritten, every lesson it had kept as it was, and one lesson added after them, numbered as hers is. */
function assertNewLesson(before, after, number, where) {
  assert.deepEqual(Object.keys(after), Object.keys(before), `${where}: the same fields in the same order`)
  const changed = Object.keys(after).filter(key => !same(before[key], after[key]))
  assert.deepEqual(changed, ['body', 'mustKnow', 'lessons'], `${where}: only "What you must know" and the lessons change`)
  assert.equal(after.lessons.length, before.lessons.length + 1, `${where}: one lesson more`)
  assert.deepEqual(after.lessons.slice(0, -1), before.lessons, `${where}: every lesson it had, as it was`)
  assert.equal(after.lessons.at(-1).number, number, `${where}: her new lesson ${number}, after the others`)
}

/** The layer's items against what the site publishes before it (`before`): the five notes her update changes, each rebuilt
 *  by guideTopicPayload with the note's own practice buttons, and her seven new theory questions with their answers and
 *  rubrics, built by courseItems. Every other note rebuilds from her current files as it is published, her pinned files
 *  rebuild the five notes' published revisions, and every theory item on the site is in her new file unchanged. */
function updatePlan(layers, before) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const course = before.courses.find(c => c.slug === CONTENT_KEY)
  assert.ok(course, `${CODE}: a course on the site`)
  const guide = [...layers.guidesNow, ...layers.laterGuidesNow].find(g => g.code === CODE)
  assert.ok(guide && guide.courseId === course.courseId, `${CODE}: its guide is on its course`)
  const bank = layers.later.find(plan => plan.migration === BANK.migration)
  assert.ok(bank && bank.courseId === course.courseId && bank.functionName === BANK.name && same(bank.counts,
    { published: 168, kept: 168, revised: 6, retired: 0, added: 20, bank: 188 }), `${CODE}: her bank update is the course's last import`)
  const common = { code: CODE, courseId: course.courseId }
  // The guide: every topic as her files of 10 Dec have it (part A of her 13 Dec update, update-13dec-a.cjs, changes some).
  const { topics } = readGuide(CODE, '2026-12-10')
  assert.equal(topics.length, course.kinds.note.length, `${CODE}: a note for every topic`)
  const notes = topics.map(topic => {
    const note = course.kinds.note.find(n => n.sourceKey === `guide-topic:${topic.number}`)
    assert.ok(note && note.payload.title === topic.title && note.payload.noteType === 'guide_topic' && !('theory' in note.payload),
      `${CODE} topic ${topic.number}: its note`)
    return { topic, note, after: guideTopicPayload(topic, null, note.payload.practice ?? []) }
  })
  const changed = notes.filter(({ note, after }) => !same(note.payload, after))
  assert.deepEqual(changed.map(({ note }) => note.sourceKey), Object.keys(LESSONS).map(number => `guide-topic:${number}`),
    `${CODE}: her update changes the notes of topics ${Object.keys(LESSONS).join(', ')} alone`)
  const guideItems = changed.map(({ topic, note, after }) => {
    const file = `T${topic.number}.md`
    const pinned = parseTopic(fs.readFileSync(path.join(PACK_10DEC_SUPERSEDED_DIR, CODE, file), 'utf8'), `${CODE}/${file}`)
    assert.deepEqual(guideTopicPayload(pinned, null, note.payload.practice ?? []), note.payload,
      `${CODE} topic ${topic.number}: her pinned file builds the published note`)
    assertNewLesson(note.payload, after, LESSONS[topic.number], `${CODE} ${note.sourceKey}`)
    return { ...common, kind: 'note', itemId: note.itemId, sourceKey: note.sourceKey, parentItemId: null,
      position: note.payload.number, createdBy: GUIDE_ACTOR, base: note.revision, before: note.payload, md5: jsonbMd5(note.payload),
      after, beforeParent: null, parentRevision: null }
  })
  // Her theory: every question, answer and rubric her new file has. Those on the site are unchanged; hers are added.
  const [pack] = loadTheoryPacks(THEORY_DIR, { courses: [CODE], checklist: { [CODE]: 42 } })
  const items = courseItems(course.courseId, pack.questions)
  const published = THEORY_KINDS.flatMap(kind => course.kinds[kind])
  assert.equal(published.length, 105, `${CODE}: the site publishes her 35 theory questions`)
  for (const old of published) {
    const item = items.find(row => row.itemId === old.itemId)
    assert.ok(item && item.kind === old.kind && item.sourceKey === old.sourceKey && item.parentItemId === old.parentItemId
      && old.revision === 1 && same(item.payload, old.payload), `${CODE} ${old.sourceKey}: unchanged in her new file`)
  }
  const additions = items.filter(item => !published.some(old => old.itemId === item.itemId))
  assert.deepEqual(additions.filter(item => item.kind === 'theory_question').map(item => item.sourceKey),
    NEW_QUESTIONS.map(id => `theory:${id}`), `${CODE}: her new questions are ${NEW_QUESTIONS.join(', ')}`)
  assert.equal(additions.length, NEW_QUESTIONS.length * THEORY_KINDS.length, `${CODE}: each with its answer and rubric`)
  // The questions on the site keep their places (1 to 35); hers follow them in the order of their ids, so no question a
  // student has seen moves.
  const theoryItems = additions.map(item => ({ ...common, ...item,
    position: item.kind === 'theory_question' ? published.length / THEORY_KINDS.length + NEW_QUESTIONS.indexOf(item.sourceKey.slice('theory:'.length)) + 1 : null,
    createdBy: THEORY.actor, base: 0, after: item.payload, parentRevision: item.parentItemId ? 1 : null, beforeParent: null }))
  // Every other item of the course the layer must find at the revision it has: the course's overview and other notes for
  // the guide, the theory already on the site for the theory.
  const audited = (kinds, ours) => Object.fromEntries(kinds.flatMap(kind => course.kinds[kind])
    .filter(row => !ours.some(item => item.itemId === row.itemId)).sort((a, b) => a.itemId < b.itemId ? -1 : 1)
    .map(row => [row.itemId, row.revision]))
  return { courseId: course.courseId, bank,
    guide: { ...GUIDE, items: guideItems, audited: audited(['course_overview', 'note'], guideItems) },
    theory: { ...THEORY, items: theoryItems, audited: audited(THEORY_KINDS, theoryItems) }, before }
}

/** What the site publishes after the layer: the five notes' next revisions and her new theory items at revision one; every
 *  other item and course the same objects. */
function publishedWithUpdate(before, plan) {
  const revised = new Map(plan.guide.items.map(item => [item.itemId, item]))
  return { ...before, courses: before.courses.map(course => {
    if (course.courseId !== plan.courseId) return course
    const kinds = Object.fromEntries(Object.entries(course.kinds).map(([kind, rows]) => [kind, rows.map(row => {
      const item = revised.get(row.itemId)
      return item ? { ...row, revision: item.base + 1, payload: item.after } : row
    })]))
    for (const item of plan.theory.items) kinds[item.kind].push({ itemId: item.itemId, courseId: course.courseId, kind: item.kind,
      questionId: null, sourceKey: item.sourceKey, parentItemId: item.parentItemId, revision: 1, payload: item.after })
    for (const kind of THEORY_KINDS) kinds[kind].sort((a, b) => a.sourceKey < b.sourceKey ? -1 : a.sourceKey > b.sourceKey ? 1 : 0)
    return { ...course, kinds }
  }) }
}

/** The guides as the site publishes them after the layer: LAG-FIN343's five notes are her updated ones. */
function guidesWithUpdate(guides, plan) {
  const byId = new Map(plan.guide.items.map(item => [item.itemId, item.after]))
  return guides.map(guide => guide.courseId !== plan.courseId ? guide
    : { ...guide, notes: guide.notes.map(note => byId.has(note.itemId) ? { ...note, payload: byId.get(note.itemId) } : note) })
}

/** The layer's document, stored in the content-rule chunk convention. */
function documentSql(layer) {
  const doc = JSON.stringify({ rule: layer.name, actor: layer.actor, audited: layer.audited, items: layer.items })
  const chunks = Array.from(doc).reduce((out, char, index) => {
    const chunk = Math.floor(index / 5000); out[chunk] = (out[chunk] ?? '') + char; return out
  }, [])
  assert.ok(!doc.includes('$lag_fin343_10dec$'))
  return [`insert into private.content_rules(rule, chunks, sha256) values ('${layer.name}', ${chunks.length}, '${crypto.createHash('sha256').update(doc).digest('hex')}');`,
    ...chunks.map((text, n) => `insert into private.content_rule_chunks(rule, ordinal, chunk) values ('${layer.name}', ${n + 1}, $lag_fin343_10dec$${text}$lag_fin343_10dec$);`)].join('\n')
}

/** One layer's migration: its document, its guarded apply and rollback, the earlier guards it redefines, then apply. */
function migrationSql(layer, courseId, extraSql) {
  const functions = require('./lag-fin343-10dec-sql.cjs').functionsSql(layer, courseId, CONTENT_KEY)
  const theory = layer.name === THEORY.name
  return `-- supabase/migrations/${layer.migration}
-- GENERATED by scripts/managed-content/generate.cjs from the owner's LAG-FIN343 update of 10 Dec 2026.
-- ${theory ? `Her ${NEW_QUESTIONS.length} new theory questions (${NEW_QUESTIONS[0]} to ${NEW_QUESTIONS.at(-1)}), each with its suggested answer and rubric, are added
-- after the ${layer.audited ? Object.keys(layer.audited).length / THEORY_KINDS.length : 0} on the site, which are unchanged.` : `Her new lessons ${Object.values(LESSONS).join(', ')}: the notes of topics ${Object.keys(LESSONS).join(', ')} each publish their next revision.`}
-- Only LAG-FIN343 changes. Both directions require the expected publication state before any write: the layer's own
-- items, and every other ${theory ? 'theory item' : 'note and the overview'} of the course at the revision it has.
-- Apply ${theory ? 'adds the items at revision one' : 'appends the next revision'}; rollback ${theory ? 'unpublishes them' : 'republishes the base and keeps that revision in the history'}. No row is deleted.
${documentSql(layer)}
${functions}
${extraSql ? `${extraSql}
` : ''}revoke all on function private.${layer.name}(text), private.${layer.name}_state(jsonb, uuid)
  from public, anon, authenticated, service_role;
select private.${layer.name}('apply');
`
}

/** The earlier guards that read the notes, defined again so that this layer's revision, which its rollback leaves in the
 *  history, is taken as history: the guide import's for every note, and the final pack's for topics 4 and 5, which it
 *  revised. The theory layer revises nothing, so the final pack theory's guard stands as it is. */
function historySql() {
  const b = require('./official-banks.cjs'), g = require('./guide-final-pack.cjs')
  const { GUIDE_UPDATE_ACTOR } = require('./study-guides/updates.cjs')
  const { GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
  const { FINAL_PACK_GUIDE_ACTOR } = require('./study-guides/final-pack.cjs')
  const { PACK_1DEC_GUIDE_ACTOR } = require('./study-guides/pack-1dec.cjs')
  return [b.studyGuideStateWithLater([b.REPLACEMENT_ACTOR, b.REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR,
    FINAL_PACK_GUIDE_ACTOR, PACK_1DEC_GUIDE_ACTOR, batch8.GUIDE.actor, batch9.GUIDE.actor, GUIDE.actor]),
  g.finalPackStateWithLater([PACK_1DEC_GUIDE_ACTOR, batch8.GUIDE.actor, GUIDE.actor])].join('\n')
}

// Every earlier layer's test undoes the update first, latest first. The bank test tests the bank revision itself, so there
// only the guide and the theory are undone (LAYER_ROLLBACKS).
const LAYER_ROLLBACKS = `select is(private.${THEORY.name}('rollback'), 'rolled-back', '10 Dec LAG-FIN343 theory rolled back for this earlier-layer test');
select is(private.${GUIDE.name}('rollback'), 'rolled-back', '10 Dec LAG-FIN343 guide rolled back for this earlier-layer test');`
const ROLLBACKS = `${LAYER_ROLLBACKS}
select is(private.${BANK.name}('rollback'), 'rolled-back', '10 Dec LAG-FIN343 bank revision rolled back for this earlier-layer test');`

/** The two migrations and the database acceptance test, which covers the bank revision too. */
function outputs(plan) {
  return [[path.join(ROOT, 'supabase/migrations', GUIDE.migration), migrationSql(plan.guide, plan.courseId, historySql())],
    [path.join(ROOT, 'supabase/migrations', THEORY.migration), migrationSql(plan.theory, plan.courseId, '')],
    [path.join(ROOT, TEST), require('./lag-fin343-10dec-tests.cjs').databaseTestSql(plan)]]
}
module.exports = { BANK, GUIDE, THEORY, TEST, LESSONS, NEW_QUESTIONS, LAYER_ROLLBACKS, ROLLBACKS, assertNewLesson, updatePlan,
  publishedWithUpdate, guidesWithUpdate, outputs }
