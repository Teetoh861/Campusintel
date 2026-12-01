// scripts/managed-content/theory-packs.test.cjs — The owner's theory packs (final pack, 30 Nov 2026): every pack is pinned and
// matches her checklist; her text reaches the theory kinds as plain text with nothing reworded; the copies publish their
// sources' theory; the owner content rule's check allows exactly these items and refuses any other theory.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildManifest } = require('./source-manifest.cjs')
const { contentLayers } = require('./layers.cjs')
const { THEORY_ACTOR, loadTheoryPacks, publishedWithTheory, theoryPlan } = require('./theory-packs.cjs')
const { RULES, ownerSourceFailures } = require('./owner-sources.cjs')
const { blocksToPlain, plainInline } = require('./study-guides/parse.cjs')
const { loadSource } = require('./source-manifest.cjs')

const layers = contentLayers(buildManifest())
const theory = theoryPlan([...layers.plans, ...layers.copies, ...layers.later])
const after = publishedWithTheory(layers.after, theory)
const guides = [...layers.guidesNow, ...layers.guideCopiesNow, ...layers.laterGuideCopiesNow, ...layers.laterGuidesNow]
const banks = [...layers.plans, ...layers.copies, ...layers.later]

test('33 packs, pinned, as her checklist counts them, and three copies that follow their sources', () => {
  const packs = loadTheoryPacks()
  // The 30 her checklist marks "theory (new)", and BUA303's, BUA310's and BUA319's (owner, 1 Dec 2026).
  assert.equal(packs.length, 33)
  assert.equal(packs.reduce((sum, pack) => sum + pack.questions.length, 0), 1019)
  // Her FIN-CM101 folder is FIN101's (the same course); FIN-CM101 follows it as a copy.
  assert.deepEqual(packs.filter(pack => pack.folder !== pack.code).map(pack => [pack.folder, pack.code]), [['FIN-CM101', 'FIN101']])
  assert.deepEqual(theory.courses.filter(course => course.copyOf).map(course => [course.code, course.copyOf, course.items.length / 3]),
    [['FIN-CM101', 'FIN101', 24], ['FIN313', 'FIN-CM313', 34], ['ACS317', 'LAG-ACS317', 29]])
  assert.equal(theory.courses.reduce((sum, course) => sum + course.items.length, 0), (1019 + 24 + 34 + 29) * 3)
})

test('her text is plain text with nothing reworded: the formatting goes, every word stays', () => {
  const source = JSON.parse(fs.readFileSync(path.join(__dirname, 'theory-packs/source/BUA313/BUA313_Theory_Questions.json'), 'utf8'))
  const course = theory.courses.find(entry => entry.code === 'BUA313')
  const words = text => text.replace(/[*_`#|>-]/g, '').split(/\s+/).filter(Boolean)
  source.forEach((entry, index) => {
    const question = course.items.filter(item => item.kind === 'theory_question')[index]
    const of = kind => course.items.find(item => item.parentItemId === question.itemId && item.kind === kind).payload.body
    assert.equal(question.sourceKey, `theory:${entry.id}`)
    assert.equal(question.position, index + 1)
    assert.equal(question.payload.marks, entry.marks, `${entry.id}: her total marks`)
    // The tree of text is the plain text, block for block; each marking point's spans are its line.
    const answer = course.items.find(item => item.parentItemId === question.itemId && item.kind === 'model_answer').payload
    assert.equal(answer.blocks.map(block => blocksToPlain([block]).join('\n')).join('\n\n'), answer.body, `${entry.id}: answer blocks`)
    const rubric = course.items.find(item => item.parentItemId === question.itemId && item.kind === 'rubric').payload
    assert.deepEqual(rubric.points.map((spans, number) => `${number + 1}. ${plainInline(spans)}`), rubric.body.split('\n'), `${entry.id}: points`)
    assert.deepEqual(words(question.payload.prompt).filter(word => word !== '•'), words(entry.question), `${entry.id}: question`)
    assert.ok(!/\*\*/.test(question.payload.prompt) && !/\*\*/.test(of('model_answer')), `${entry.id}: no markdown left`)
    assert.deepEqual(words(of('model_answer')).filter(word => word !== '•'), words(entry.model_answer), `${entry.id}: model answer`)
    // Her marking points, numbered, one to a line: the points the theory page asks the student to rate.
    assert.deepEqual(of('rubric').split('\n'), entry.marking_points.map((point, number) => `${number + 1}. ${point.replace(/\*\*/g, '')}`),
      `${entry.id}: rubric`)
  })
})

test('the owner content rule allows her theory packs and refuses any other theory', () => {
  const courses = loadSource().courses
  assert.deepEqual(ownerSourceFailures(after, banks, guides, courses, theory), [])
  // Without the packs, every one of their items is refused; with them, a stray item is.
  assert.equal(ownerSourceFailures(after, banks, guides, courses).length, theory.courses.reduce((sum, course) => sum + course.items.length, 0))
  const course = after.courses.find(entry => entry.slug === 'innovation-management')
  const stray = { ...course.kinds.theory_question[0], itemId: '90000000-0000-4000-8000-000000000052', sourceKey: 'theory:stray' }
  const edited = { ...course.kinds.model_answer[0], payload: { body: 'Not her answer.' } }
  const state = { ...after, courses: after.courses.map(entry => entry === course ? { ...entry, kinds: { ...entry.kinds,
    theory_question: [...entry.kinds.theory_question, stray], model_answer: [edited, ...entry.kinds.model_answer.slice(1)] } } : entry) }
  assert.deepEqual(ownerSourceFailures(state, banks, guides, courses, theory), [
    `innovation-management theory_question theory:stray: ${RULES[3]}`,
    `innovation-management model_answer ${edited.sourceKey}: ${RULES[3]}`])
  assert.ok(theory.courses.every(course => course.items.every(item => /^theory(-answer|-rubric)?:/.test(item.sourceKey))))
  assert.match(THEORY_ACTOR, /^00000000-0000-4000-8000-0000000000\d{2}$/)
})
