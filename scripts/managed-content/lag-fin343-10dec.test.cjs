const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { contentLayers } = require('./layers.cjs')
const t = require('./theory-packs.cjs')
const batch8 = require('./ins-cm201-2dec.cjs')
const batch9 = require('./bua305-6dec.cjs')
const batch10 = require('./lag-fin343-10dec.cjs')
const { readGuide, guideTopicPayload } = require('./study-guides.cjs')
const { loadBanks, planImport } = require('./official-banks.cjs')
const { IMPORTS } = require('./official-banks/imports.cjs')
const layers = contentLayers(), banks = [...layers.plans, ...layers.copies, ...layers.later]
const theory = t.theoryPlan(banks), firstDec = t.theory1DecPlan(banks, theory)
const baseline = t.publishedWithTheory1Dec(t.publishedWithTheory(layers.after, theory), firstDec)
const afterBatch8 = batch8.publishedWithReplacement(baseline, batch8.replacementPlan(layers, baseline))
// The calculations update of 20 Dec 2026 revises this course's bank again; this layer is read without it, as generate.cjs does.
const before = require('./calc-20dec.cjs').withoutBanks(batch9.publishedWithCorrection(afterBatch8, batch9.correctionPlan(layers,
  afterBatch8)), layers)
const plan = batch10.updatePlan(layers, before)
const after = batch10.publishedWithUpdate(before, plan)
const MC = __dirname
const CODE = 'LAG-FIN343'
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const course = state => state.courses.find(c => c.slug === 'econometrics-finance')
// Her files of the update, as the brief of 10 Dec 2026 gives their SHA-256.
const BANK_SHA = '77367e61efab377b18a66af6d6c5640ae0a96493c0be6b2b2a6d8232465ccc18'
const THEORY_SHA = '0bf4211563864c99412dc2253b5d970dbf895feb75d1f836d5c2bb7ed5c8afa4'
const REWORDED = ['LAG-FIN343-040', 'LAG-FIN343-042', 'LAG-FIN343-077', 'LAG-FIN343-079', 'LAG-FIN343-103', 'LAG-FIN343-150']

test('her files are committed byte for byte and pinned, and the files they replace are kept for the earlier layers', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(MC, 'study-guides/manifest.json'), 'utf8'))
  const updated = Object.keys(batch10.LESSONS).map(number => `T${number}.md`)
  assert.deepEqual(Object.keys(manifest['superseded-2026-12-10']), updated.map(file => `${CODE}/${file}`))
  for (const file of updated) {
    // The calculations update of 20 Dec 2026 replaced some of them again; its superseded folder keeps them as this layer left them.
    const kept = path.join(MC, 'study-guides/superseded-2026-12-20', CODE, file), replaced = fs.existsSync(kept)
    const now = fs.readFileSync(replaced ? kept : path.join(MC, 'study-guides/source', CODE, file))
    const pinned = fs.readFileSync(path.join(MC, 'study-guides/superseded-2026-12-10', CODE, file))
    assert.equal((replaced ? manifest['superseded-2026-12-20'] : manifest.files)[`${CODE}/${file}`], sha256(now))
    assert.equal(manifest['superseded-2026-12-10'][`${CODE}/${file}`], sha256(pinned))
    // Her update rewrites line 3 ("What you must know") and adds one lesson before the recap; every other line stays.
    const nowLines = now.toString('utf8').split('\n'), pinnedLines = pinned.toString('utf8').split('\n')
    const recap = pinnedLines.indexOf('### One-minute recap')
    assert.ok(recap > 0 && nowLines.slice(0, 2).join('\n') === pinnedLines.slice(0, 2).join('\n'), `${file}: title`)
    assert.deepEqual(nowLines.slice(3, recap), pinnedLines.slice(3, recap), `${file}: every lesson it had`)
    assert.deepEqual(nowLines.slice(nowLines.length - (pinnedLines.length - recap)), pinnedLines.slice(recap), `${file}: the recap`)
  }
  const bank = fs.readFileSync(path.join(MC, 'official-banks/source/update-2026-12-10', CODE, `${CODE}_Question_Bank.json`))
  assert.equal(sha256(bank), BANK_SHA)
  const theoryFile = fs.readFileSync(path.join(MC, 'theory-packs/source-2026-12-10', CODE, `${CODE}_Theory_Questions.json`))
  assert.equal(sha256(theoryFile), THEORY_SHA)
  assert.equal(fs.readFileSync(path.join(MC, 'theory-packs/source-2026-12-10/MANIFEST.csv'), 'utf8'),
    `file,course,questions,bytes,sha256\n${CODE}/${CODE}_Theory_Questions.json,${CODE},42,${theoryFile.length},${THEORY_SHA}\n`)
  // Her earlier theory file stays where the final pack's layer reads it.
  const earlier = JSON.parse(fs.readFileSync(path.join(MC, 'theory-packs/source', CODE, `${CODE}_Theory_Questions.json`), 'utf8'))
  assert.equal(earlier.length, 35)
})

test('earlier layers read her pinned guide files, and only the five notes change', () => {
  const published = course(before).kinds.note
  // Her final pack's files and her pack of 1 Dec 2026's build what the site publishes today (the import's own files, before
  // her final pack changed topics 1, 4, 5, 6, 7 and 11, are older still).
  for (const version of ['2026-11-30', '2026-12-01']) {
    const { topics } = readGuide(CODE, version)
    for (const note of published) {
      const topic = topics[note.payload.number - 1]
      assert.deepEqual(guideTopicPayload(topic, null, note.payload.practice ?? []), note.payload, `${version} ${note.sourceKey}`)
    }
  }
  assert.deepEqual(plan.guide.items.map(item => [item.sourceKey, item.base, item.after.lessons.at(-1).number]),
    [['guide-topic:2', 1, '2.6'], ['guide-topic:3', 1, '3.5'], ['guide-topic:4', 2, '4.6'], ['guide-topic:5', 2, '5.5'],
      ['guide-topic:8', 1, '8.6']])
  assert.deepEqual(Object.keys(plan.guide.audited).length, 10, 'the overview and the nine other notes')
  const notesAfter = course(after).kinds.note
  assert.equal(notesAfter.filter(note => !published.some(old => JSON.stringify(old) === JSON.stringify(note))).length, 5)
})

test('a note that changes anything but her new lesson and its "What you must know" line is refused', () => {
  const [item] = plan.guide.items
  assert.doesNotThrow(() => batch10.assertNewLesson(item.before, item.after, '2.6', 'topic 2'))
  const retitled = { ...item.after, title: 'Another title' }
  assert.throws(() => batch10.assertNewLesson(item.before, retitled, '2.6', 'topic 2'), /only "What you must know" and the lessons change/)
  const edited = { ...item.after, lessons: [{ ...item.after.lessons[0], title: 'Edited' }, ...item.after.lessons.slice(1)] }
  assert.throws(() => batch10.assertNewLesson(item.before, edited, '2.6', 'topic 2'), /every lesson it had/)
  assert.throws(() => batch10.assertNewLesson(item.before, item.after, '2.7', 'topic 2'), /her new lesson 2.7/)
})

test('her seven theory questions are added after the 35 on the site, which are unchanged', () => {
  const questions = plan.theory.items.filter(item => item.kind === 'theory_question')
  assert.deepEqual(questions.map(item => [item.sourceKey, item.position]),
    batch10.NEW_QUESTIONS.map((id, n) => [`theory:${id}`, 36 + n]))
  assert.equal(plan.theory.items.length, 21)
  assert.ok(plan.theory.items.every(item => item.base === 0 && item.createdBy === batch10.THEORY.actor
    && item.parentRevision === (item.parentItemId ? 1 : null)))
  assert.equal(Object.keys(plan.theory.audited).length, 105)
  assert.ok(Object.values(plan.theory.audited).every(revision => revision === 1))
  const kinds = state => ['theory_question', 'model_answer', 'rubric'].map(kind => course(state).kinds[kind].length)
  assert.deepEqual(kinds(before), [35, 35, 35])
  assert.deepEqual(kinds(after), [42, 42, 42])
  // Nothing else on the site changes.
  assert.deepEqual(after.courses.filter(c => c.slug !== 'econometrics-finance'), before.courses.filter(c => c.slug !== 'econometrics-finance'))
})

test('her bank revision rewords six questions and adds 20, keeping every id, topic, option, answer and explanation', () => {
  const bank = plan.bank
  assert.deepEqual(bank.counts, { published: 168, kept: 168, revised: 6, retired: 0, added: 20, bank: 188 })
  assert.deepEqual(bank.changes, { prompt: REWORDED, options: [], explanation: [], section: [] })
  assert.deepEqual(bank.keep.filter(row => row.revise).map(row => [row.bankId, row.from, row.revision]),
    [['LAG-FIN343-040', 2, 3], ['LAG-FIN343-042', 1, 2], ['LAG-FIN343-077', 2, 3], ['LAG-FIN343-079', 1, 2],
      ['LAG-FIN343-103', 1, 2], ['LAG-FIN343-150', 1, 2]])
  assert.deepEqual(bank.add.map(row => row.sourceKey), Array.from({ length: 20 }, (_, n) => `bank:${CODE}:${CODE}-${169 + n}`))
  assert.ok(bank.add.every(row => bank.sections.includes(row.payload.section)), 'each in one of the course\'s topics')
  const previous = banks.find(other => other.migration === bank.revises)
  assert.deepEqual(bank.audited, previous.keep.map(row => ({ itemId: row.itemId, revision: row.revision })))
  assert.deepEqual(bank.sections, previous.sections ?? previous.bank.topics)
  // It defines the 30 Nov revision's function again: LAG-FIN343-040 and -077 publish that revision's wording today.
  assert.equal(bank.redefines.migration, '20261130121200_official_bank_lag_fin343_wording_revision.sql')
  // The course publishes 188 questions after it.
  assert.equal(course(after).kinds.cbt_question.length, 188)
})

test('the planner refuses an update that adds a question already on the site, or changes an unnamed field', () => {
  const entry = IMPORTS.find(row => row.migration === batch10.BANK.migration)
  const earlier = banks.filter(other => other.migration < entry.migration)
  const fileBanks = loadBanks()
  assert.doesNotThrow(() => planImport(entry, layers.manifest, fileBanks, null, earlier))
  assert.throws(() => planImport({ ...entry, added: ['LAG-FIN343-001', ...entry.added.slice(1)] }, layers.manifest, fileBanks, null, earlier),
    /a new question has an id the site has never published/)
  assert.throws(() => planImport({ ...entry, prompts: REWORDED.slice(1) }, layers.manifest, fileBanks, null, earlier),
    /the questions whose text changes/)
  assert.throws(() => planImport({ ...entry, explanations: ['LAG-FIN343-040'] }, layers.manifest, fileBanks, null, earlier),
    /the questions whose explanation changes/)
  assert.throws(() => planImport({ ...entry, added: entry.added.slice(1) }, layers.manifest, fileBanks, null, earlier),
    /in the same order/)
})
