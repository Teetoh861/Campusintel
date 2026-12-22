const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { contentLayers } = require('./layers.cjs')
const t = require('./theory-packs.cjs')
const batch8 = require('./ins-cm201-2dec.cjs')
const { parseCover, coverToMarkdown, normalizedSource, normalizedWritten, plainInline } = require('./study-guides/parse.cjs')
const layers = contentLayers(), banks = [...layers.plans, ...layers.copies, ...layers.later]
const theory = t.theoryPlan(banks), firstDec = t.theory1DecPlan(banks, theory)
const before = t.publishedWithTheory1Dec(t.publishedWithTheory(layers.after, theory), firstDec)
const replacement = batch8.replacementPlan(layers, before)
const after = batch8.publishedWithReplacement(before, replacement)
const read = (code, file = 'T0.md') => fs.readFileSync(path.join(__dirname, 'study-guides/source', code, file), 'utf8')

test('optional exam section preserves the intro and list in the exact cover round trip', () => {
  const source = read('INS-CM201'), cover = parseCover(source, 'INS-CM201/T0.md')
  assert.deepEqual(cover.examFocus.map(b => b.type), ['paragraph', 'list'])
  assert.equal(cover.examFocus[1].items.length, 4)
  assert.deepEqual(normalizedWritten(coverToMarkdown(cover)), normalizedSource(source))
  const noIntro = source.replace(/This guide is \*\*exam-focused\*\*[^\n]+\n\n/, '')
  const without = parseCover(noIntro, 'no intro')
  assert.deepEqual(without.examFocus.map(b => b.type), ['list'])
  assert.deepEqual(normalizedWritten(coverToMarkdown(without)), normalizedSource(noIntro))
})

test('the optional exam section works for any guide, with or without the separate law section', () => {
  for (const code of ['GST111', 'TAX-CM212']) {
    const original = read(code)
    assert.equal('examFocus' in parseCover(original, code), false)
    for (const intro of ['', 'Know the cases.\n\n']) {
      // The exam section comes before a law note, which the calculations update of 20 Dec 2026 adds to TAX-CM212's cover.
      const anchor = original.includes('## The law in this guide') ? '## The law in this guide' : '## How to use this guide'
      const source = original.replace(anchor, '## What to know for the exam\n\n' + intro + '- The main cases.\n- The remedies.\n\n' + anchor)
      const cover = parseCover(source, code)
      assert.deepEqual(normalizedWritten(coverToMarkdown(cover)), normalizedSource(source))
      assert.equal(cover.examFocus.at(-1).items.length, 2)
      assert.equal(Boolean(cover.lawChanges), code === 'TAX-CM212')
    }
  }
})

test('an exam section in the wrong place, without a list or with nested content is refused', () => {
  const base = read('GST111')
  assert.throws(() => parseCover(base.replace('## Course outcomes', '## What to know for the exam\n- A point\n\n## Course outcomes'), 'order'), /four sections/)
  for (const bad of ['Only a paragraph.', '- A point\n  - Nested point', '- A point\n\nAnother paragraph.']) {
    assert.throws(() => parseCover(base.replace('## How to use this guide', `## What to know for the exam\n\n${bad}\n\n## How to use this guide`), 'bad'), /exam focus/)
  }
})

test('only INS-CM201 changes, all practice and every other overview remain exact', () => {
  assert.equal(after.courses.length, 101)
  for (const previous of before.courses) {
    const now = after.courses.find(c => c.courseId === previous.courseId)
    if (previous.courseId !== replacement.courseId) assert.deepEqual(now, previous, previous.slug)
    assert.deepEqual(now.kinds.cbt_question, previous.kinds.cbt_question, `${previous.slug}: question content, answer letters and revisions`)
  }
  const course = after.courses.find(c => c.courseId === replacement.courseId)
  assert.equal(course.kinds.note.length, 8)
  assert.equal(course.kinds.course_overview.length, 1)
  const overview = course.kinds.course_overview[0].payload
  assert.deepEqual(overview.examFocus, parseCover(read('INS-CM201'), 'cover').examFocus.at(-1).items.map(i => batch8.studentLabel(plainInline(i.text))))
  assert.doesNotMatch(JSON.stringify(overview), /This guide|model answer/)
  assert.equal(overview.examFocus.filter(text => text.includes('suggested answer')).length, 1)
  assert.equal(replacement.guide.items.filter(i => i.kind === 'note').length, 8)
  for (const item of replacement.guide.items.filter(i => i.kind === 'note')) {
    assert.deepEqual(item.after.practice, item.before.practice)
    assert.equal('theory' in item.after, false)
  }
})

test('24 identities revised, seven added, no duplicate prompt, original questions retained and marks unchanged', () => {
  const old = before.courses.find(c => c.courseId === replacement.courseId)
  const current = after.courses.find(c => c.courseId === replacement.courseId)
  for (const kind of ['theory_question', 'model_answer', 'rubric']) {
    assert.equal(old.kinds[kind].length, 24)
    assert.equal(current.kinds[kind].length, 31)
    assert.ok(old.kinds[kind].every(i => current.kinds[kind].some(n => n.itemId === i.itemId && n.revision === 2)))
  }
  const questions = current.kinds.theory_question
  assert.equal(new Set(questions.map(i => i.payload.prompt)).size, 31)
  assert.ok(questions.every(i => i.payload.marks === 17.5))
  assert.equal(replacement.theory.items.filter(i => !i.base).length, 21)
  assert.equal(replacement.theory.items.filter(i => i.base).length, 72)
  assert.ok(replacement.theory.items.filter(i => i.parentItemId).every(i => i.parentRevision === (i.base ? 2 : 1)))
})
