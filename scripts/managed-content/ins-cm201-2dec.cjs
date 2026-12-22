// INS-CM201's owner replacement of 2 Dec 2026. Earlier layers keep their pinned sources.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { readGuide, guideTopicPayload, assessmentLines, GUIDE_ACTOR } = require('./study-guides.cjs')
const { plainInline } = require('./study-guides/parse.cjs')
const { coverExamFocus } = require('./cover-exam-focus.cjs')
const { loadTheoryPacks, courseItems } = require('./theory-packs.cjs')
const ROOT = path.resolve(__dirname, '../..')
const GUIDE = { name: 'ins_cm201_2dec_guide', actor: '00000000-0000-4000-8000-000000000055',
  migration: '20261202130000_ins_cm201_2dec_guide.sql' }
const THEORY = { name: 'ins_cm201_2dec_theory', actor: '00000000-0000-4000-8000-000000000056',
  migration: '20261202140000_ins_cm201_2dec_theory.sql' }
const CODE = 'INS-CM201'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Only the student label approved by the owner changes; source bytes remain pinned verbatim. */
function studentLabel(text) { return text.replace(/\bmodel answer(s?)\b/gi, 'suggested answer$1') }

/** Build the complete replacement against the published baseline, retaining every existing identity. */
function replacementPlan(layers, before) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  const course = before.courses.find(c => c.slug === 'law-tort')
  assert.ok(course && course.kinds.theory_question.length === 24 && course.kinds.note.length === 8)
  const guide = [...layers.guidesNow, ...layers.laterGuidesNow].find(g => g.code === CODE)
  assert.ok(guide && guide.courseId === course.courseId)
  const { cover, topics } = readGuide(CODE, '2026-12-19')
  assert.equal(topics.length, 8)
  const common = { code: CODE, courseId: course.courseId }
  const record = (item, after, parentRevision = null) => ({ ...common, kind: item.kind, itemId: item.itemId,
    sourceKey: item.sourceKey, parentItemId: item.parentItemId, position: item.kind === 'note' ? item.payload.number : item.position ?? null,
    createdBy: item.kind === 'note' || item.kind === 'course_overview' ? GUIDE_ACTOR : '00000000-0000-4000-8000-000000000052',
    base: item.revision, before: item.payload, md5: jsonbMd5(item.payload), after,
    beforeParent: item.parentItemId ? 1 : null, parentRevision })
  const overview = course.kinds.course_overview[0]
  const assessed = assessmentLines(CODE, cover.assessment)
  const body = assessed[2]
  assert.match(body, /^The format is decided by the lecturer\./)
  const examFocus = coverExamFocus(cover)
  assert.equal(examFocus.length, 4)
  const guideItems = [record(overview, { title: overview.payload.title, body, outcomes: cover.outcomes.map(plainInline),
    assessment: assessed.filter(line => line !== body), examFocus })]
  for (const topic of topics) {
    const note = course.kinds.note.find(n => n.sourceKey === `guide-topic:${topic.number}`)
    assert.ok(note && note.payload.title === topic.title && !note.payload.theory)
    guideItems.push(record(note, guideTopicPayload(topic, null, note.payload.practice ?? [])))
  }
  assert.ok(guideItems.every(item => !same(item.before, item.after)), 'all nine guide payloads change')
  const packs = loadTheoryPacks(path.join(__dirname, 'theory-packs/source-2026-12-02'),
    { courses: [CODE], checklist: { [CODE]: 31 } })
  const questions = packs[0].questions
  assert.deepEqual(questions.map(q => q.id), Array.from({ length: 31 }, (_, n) => `${CODE}-T${String(n + 1).padStart(3, '0')}`))
  assert.ok(questions.every(q => q.marks === 17.5))
  const items = courseItems(course.courseId, questions)
  const previous = new Map(['theory_question', 'model_answer', 'rubric'].flatMap(k => course.kinds[k]).map(i => [i.itemId, i]))
  const revisions = [], additions = []
  for (const item of items) {
    const old = previous.get(item.itemId)
    if (old) {
      assert.equal(old.sourceKey, item.sourceKey)
      revisions.push({ ...record(old, item.payload, item.parentItemId ? 2 : null), position: item.position })
    } else additions.push({ ...common, ...item, createdBy: THEORY.actor, base: 0, after: item.payload,
      parentRevision: item.parentItemId ? 1 : null, beforeParent: null })
  }
  assert.equal(revisions.length, 72)
  assert.equal(additions.length, 21)
  assert.equal(new Set(items.map(item => item.payload.prompt).filter(Boolean)).size, 31)
  // T023, now T029, also corrects its trespasser sub-question with T8. The other 23 prompts are verbatim.
  assert.ok(course.kinds.theory_question.filter(old => old.sourceKey !== 'theory:INS-CM201-T023')
    .every(old => items.some(item => item.kind === 'theory_question' && item.payload.prompt === old.payload.prompt)),
  'the other 23 original questions occur verbatim in the replacement')
  assert.equal(revisions.filter(r => r.kind === 'theory_question' && !same(r.before, r.after)).length, 21)
  return { courseId: course.courseId, guide: { ...GUIDE, items: guideItems }, theory: { ...THEORY, items: [...revisions, ...additions] },
    expectedTheory: items, before }
}

/** Project precisely this course's new publications; the other 93 courses retain the same objects. */
function publishedWithReplacement(before, plan) {
  const revised = new Map([...plan.guide.items, ...plan.theory.items].map(i => [i.itemId, i]))
  return { ...before, courses: before.courses.map(course => {
    if (course.courseId !== plan.courseId) return course
    const kinds = Object.fromEntries(Object.entries(course.kinds).map(([kind, rows]) => [kind, rows.map(row => {
      const item = revised.get(row.itemId)
      return item ? { ...row, revision: item.base + 1, payload: item.after } : row
    })]))
    for (const item of plan.theory.items.filter(i => !i.base)) kinds[item.kind].push({ itemId: item.itemId, courseId: course.courseId,
      kind: item.kind, questionId: null, sourceKey: item.sourceKey, parentItemId: item.parentItemId,
      revision: 1, payload: item.after })
    for (const rows of Object.values(kinds)) rows.sort((a, b) => a.sourceKey < b.sourceKey ? -1 : a.sourceKey > b.sourceKey ? 1 : 0)
    return { ...course, kinds }
  }) }
}

/** Store a pinned layer document using the existing content-rule chunk convention. */
function documentSql(layer) {
  const doc = JSON.stringify({ rule: layer.name, actor: layer.actor, items: layer.items })
  const chunks = Array.from(doc).reduce((out, char, index) => {
    const chunk = Math.floor(index / 5000); out[chunk] = (out[chunk] ?? '') + char; return out
  }, [])
  assert.ok(!doc.includes('$ins_cm201_2dec$'))
  return [`insert into private.content_rules(rule, chunks, sha256) values ('${layer.name}', ${chunks.length}, '${crypto.createHash('sha256').update(doc).digest('hex')}');`,
    ...chunks.map((text, n) => `insert into private.content_rule_chunks(rule, ordinal, chunk) values ('${layer.name}', ${n + 1}, $ins_cm201_2dec$${text}$ins_cm201_2dec$);`)].join('\n')
}

/** Generate the guarded, append-only apply/rollback functions shared by this pack's two layers. */
function migrationSql(layer, courseId, extraSql = '') {
  const functions = require('./ins-cm201-2dec-sql.cjs').functionsSql(layer, courseId)
  return `-- supabase/migrations/${layer.migration}
-- GENERATED by scripts/managed-content/generate.cjs from the pinned INS-CM201 pack of 2 Dec 2026.
-- Only INS-CM201 changes. Both directions require the complete expected publication state before any write.
-- Apply appends revisions; rollback republishes the base and unpublishes additions. No row is deleted.
${documentSql(layer)}
${functions}
${extraSql}
revoke all on function private.${layer.name}(text), private.${layer.name}_state(jsonb, uuid)
  from public, anon, authenticated, service_role;
select private.${layer.name}('apply');
`
}

/** Reuse the earlier layers' history-aware guards, preserving operator-edit rejection after our rollback. */
function historySql(plan, layers, theory = false) {
  const t = require('./theory-packs.cjs')
  if (theory) return t.courseStateSql('private.theory_practice_final_pack_state',
    { laterActors: [t.PACK_1DEC_THEORY_ACTOR, THEORY.actor] })
  const b = require('./official-banks.cjs'), g = require('./guide-final-pack.cjs')
  const { GUIDE_UPDATE_ACTOR } = require('./study-guides/updates.cjs')
  const { GUIDE_REPLACEMENT_ACTOR } = require('./study-guides/replacements.cjs')
  const { FINAL_PACK_GUIDE_ACTOR } = require('./study-guides/final-pack.cjs')
  const { PACK_1DEC_GUIDE_ACTOR } = require('./study-guides/pack-1dec.cjs')
  const actors = [FINAL_PACK_GUIDE_ACTOR, PACK_1DEC_GUIDE_ACTOR, GUIDE.actor]
  const ids = new Set(plan.guide.items.map(i => i.itemId))
  const relinks = layers.later.filter(bank => bank.relink?.notes.some(n => ids.has(n.itemId)))
  return [b.studyGuideStateWithLater([b.REPLACEMENT_ACTOR, b.REVISION_ACTOR, GUIDE_UPDATE_ACTOR, GUIDE_REPLACEMENT_ACTOR, ...actors]),
    require('./guide-updates.cjs').guideUpdateStateSql([b.REVISION_ACTOR, ...actors]),
    g.finalPackStateWithLater([PACK_1DEC_GUIDE_ACTOR, GUIDE.actor]),
    ...relinks.map(bank => b.relinkNotesV2Sql(bank, { create: 'create or replace function', laterActors: actors }))].join('\n')
}

const ROLLBACKS = `select is(private.${THEORY.name}('rollback'), 'rolled-back', '2 Dec INS-CM201 theory rolled back for this earlier-layer test');
select is(private.${GUIDE.name}('rollback'), 'rolled-back', '2 Dec INS-CM201 guide rolled back for this earlier-layer test');`

/** Generated migrations and transactional database acceptance tests. */
function outputs(plan, layers) {
  return [[path.join(ROOT, 'supabase/migrations', GUIDE.migration), migrationSql(plan.guide, plan.courseId, historySql(plan, layers))],
    [path.join(ROOT, 'supabase/migrations', THEORY.migration), migrationSql(plan.theory, plan.courseId, historySql(plan, layers, true))],
    [path.join(ROOT, 'supabase/tests/ins_cm201_2dec.test.sql'), require('./ins-cm201-2dec-tests.cjs').databaseTestSql(plan)]]
}
module.exports = { GUIDE, THEORY, ROLLBACKS, replacementPlan, publishedWithReplacement, outputs, studentLabel }
