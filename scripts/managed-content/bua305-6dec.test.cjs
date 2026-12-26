const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { contentLayers } = require('./layers.cjs')
const t = require('./theory-packs.cjs')
const batch8 = require('./ins-cm201-2dec.cjs')
const batch9 = require('./bua305-6dec.cjs')
const { readGuide, guideTopicPayload } = require('./study-guides.cjs')
const { publishedStudyModule } = require('./owner-rule.cjs')
const layers = contentLayers(), banks = [...layers.plans, ...layers.copies, ...layers.later]
const theory = t.theoryPlan(banks), firstDec = t.theory1DecPlan(banks, theory)
const baseline = t.publishedWithTheory1Dec(t.publishedWithTheory(layers.after, theory), firstDec)
const before = batch8.publishedWithReplacement(baseline, batch8.replacementPlan(layers, baseline))
const plan = batch9.correctionPlan(layers, before)
const after = batch9.publishedWithCorrection(before, plan)
const MC = __dirname
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
// The owner's sentence in her guide file and in her theory file, as the brief of 6 Dec 2026 gives it.
const GUIDE_BEFORE = '- **Profit maximisation** was the primary objective of the firm in the **early 19th century**, when firms were sole proprietorships and self-financed. To maximise profit, a firm maximises revenue and minimises cost.'
const GUIDE_AFTER = '- **Profit maximisation** was **traditionally** the primary objective of the firm, when firms were sole proprietorships and self-financed. To maximise profit, a firm maximises revenue and minimises cost.'
const THEORY_BEFORE = 'was the primary objective of the firm in the early 19th century, when firms were'
const THEORY_AFTER = 'was traditionally the primary objective of the firm, when firms were'

test('her two files differ from their pinned copies by the one sentence alone, and both manifests pin every copy', () => {
  const guideNow = fs.readFileSync(path.join(MC, 'study-guides/source/BUA305/T3.md'), 'utf8')
  const guidePinned = fs.readFileSync(path.join(MC, 'study-guides/superseded-2026-12-06/BUA305/T3.md'), 'utf8')
  const now = guideNow.split('\n'), pinned = guidePinned.split('\n')
  assert.equal(now.length, pinned.length)
  assert.deepEqual(now.map((line, n) => line === pinned[n] ? null : n + 1).filter(Boolean), [30], 'line 30 alone changes')
  assert.equal(pinned[29], GUIDE_BEFORE)
  assert.equal(now[29], GUIDE_AFTER)
  const manifest = JSON.parse(fs.readFileSync(path.join(MC, 'study-guides/manifest.json'), 'utf8'))
  assert.equal(manifest.files['BUA305/T3.md'], sha256(guideNow))
  assert.deepEqual(manifest['superseded-2026-12-06'], { 'BUA305/T3.md': sha256(guidePinned) })
  const file = 'BUA305/BUA305_Theory_Questions.json'
  const theoryNow = fs.readFileSync(path.join(MC, 'theory-packs/source', file))
  const theoryPinned = fs.readFileSync(path.join(MC, 'theory-packs/superseded-2026-12-06', file))
  const text = theoryPinned.toString('utf8')
  assert.equal(text.split(THEORY_BEFORE).length, 2, 'her sentence once in her theory file')
  assert.equal(theoryNow.toString('utf8'), text.replace(THEORY_BEFORE, THEORY_AFTER), 'edited in place, its formatting kept')
  assert.equal(theoryNow.at(-1), ']'.charCodeAt(0), 'no trailing newline, as her file had none')
  const questions = JSON.parse(theoryNow.toString('utf8')), old = JSON.parse(text)
  assert.deepEqual(questions.map(entry => Object.keys(entry)), old.map(entry => Object.keys(entry)))
  const changed = old.flatMap((entry, n) => Object.keys(entry)
    .filter(key => JSON.stringify(entry[key]) !== JSON.stringify(questions[n][key])).map(key => `${entry.id}.${key}`))
  assert.deepEqual(changed, ['BUA305-T006.model_answer'])
  const row = dir => fs.readFileSync(path.join(MC, dir, 'MANIFEST.csv'), 'utf8').split('\n').find(line => line.startsWith(`${file},`))
  assert.equal(row('theory-packs/source'), `${file},BUA305,36,${theoryNow.length},${sha256(theoryNow)}`)
  assert.equal(row('theory-packs/superseded-2026-12-06'), `${file},BUA305,36,${theoryPinned.length},${sha256(theoryPinned)}`)
})

test('earlier layers read the pinned files: the guide import\'s Topic 3 and the final pack\'s T006 are as they were', () => {
  const course = before.courses.find(c => c.slug === 'financial-management')
  const note = course.kinds.note.find(n => n.sourceKey === 'guide-topic:3')
  for (const version of [true, false, '2026-11-30', '2026-12-01']) {
    const topic = readGuide('BUA305', version).topics[2]
    assert.deepEqual(guideTopicPayload(topic, null, note.payload.practice ?? []), note.payload, `${version}: the published note`)
  }
  const answer = theory.courses.find(c => c.code === 'BUA305').items.find(item => item.sourceKey === 'theory-answer:BUA305-T006')
  assert.deepEqual(answer.payload, course.kinds.model_answer.find(row => row.itemId === answer.itemId).payload)
  assert.match(answer.payload.body, /in the early 19th century/)
})

test('exactly two items publish a new revision, each the published payload with her sentence corrected: the exact diff', () => {
  const [note] = plan.guide.items, [answer] = plan.theory.items
  assert.equal(plan.guide.items.length, 1)
  assert.equal(plan.theory.items.length, 1)
  assert.deepEqual([note.sourceKey, note.kind, note.base, note.position, note.parentRevision], ['guide-topic:3', 'note', 1, 3, null])
  assert.deepEqual([answer.sourceKey, answer.kind, answer.base, answer.position, answer.beforeParent, answer.parentRevision],
    ['theory-answer:BUA305-T006', 'model_answer', 1, null, 1, 1])
  const lesson = '$.lessons[1].mustKnow[0].items[0].text'
  assert.deepEqual(batch9.payloadDiff(note.before, note.after), [
    [`${lesson}[1].text`, ' was the primary objective of the firm in the ', ' was '],
    [`${lesson}[2].text`, 'early 19th century', 'traditionally'],
    [`${lesson}[3].text`, ', when firms were sole proprietorships and self-financed. To maximise profit, a firm maximises revenue and minimises cost.',
      ' the primary objective of the firm, when firms were sole proprietorships and self-financed. To maximise profit, a firm maximises revenue and minimises cost.']])
  assert.equal(note.after.lessons[1].mustKnow[0].items[0].text[2].bold, true, 'still bold, as her markdown has it')
  const diff = batch9.payloadDiff(answer.before, answer.after)
  assert.deepEqual(diff.map(([at]) => at), ['$.body', '$.blocks[0].text[3].text'])
  const intro = 'Introduction: Profit maximisation was the primary objective of the firm in the early 19th century, when firms were sole proprietorships and self-financed; the firm maximised revenue and minimised cost.'
  assert.ok(answer.before.body.startsWith(intro))
  assert.equal(answer.after.body, answer.before.body.replace(intro,
    'Introduction: Profit maximisation was traditionally the primary objective of the firm, when firms were sole proprietorships and self-financed; the firm maximised revenue and minimised cost.'))
  assert.deepEqual(diff[1].slice(1), [
    ' was the primary objective of the firm in the early 19th century, when firms were sole proprietorships and self-financed; the firm maximised revenue and minimised cost. ',
    ' was traditionally the primary objective of the firm, when firms were sole proprietorships and self-financed; the firm maximised revenue and minimised cost. '])
  for (const item of [note, answer]) {
    assert.doesNotMatch(JSON.stringify(item.after), /early 19th century/)
    assert.match(JSON.stringify(item.after), /traditionally/)
    assert.doesNotMatch(JSON.stringify(item.before), /traditionally/)
  }
})

test('every other item of BUA305, every other course and what each course publishes stay exactly as they were', () => {
  assert.equal(after.courses.length, before.courses.length)
  const ids = new Set([...plan.guide.items, ...plan.theory.items].map(item => item.itemId))
  let changed = 0
  for (const previous of before.courses) {
    const now = after.courses.find(c => c.courseId === previous.courseId)
    if (previous.courseId !== plan.courseId) { assert.equal(now, previous, previous.slug); continue }
    for (const [kind, rows] of Object.entries(previous.kinds)) {
      assert.equal(now.kinds[kind].length, rows.length, kind)
      rows.forEach((row, n) => {
        if (!ids.has(row.itemId)) return assert.equal(now.kinds[kind][n], row, `${kind} ${row.sourceKey}`)
        changed++
        assert.deepEqual({ ...now.kinds[kind][n], revision: row.revision, payload: row.payload }, row, `${row.sourceKey}: the same identity`)
        assert.equal(now.kinds[kind][n].revision, row.revision + 1)
      })
    }
  }
  assert.equal(changed, 2)
  assert.equal(publishedStudyModule(after), publishedStudyModule(before), 'the build-time study module does not change')
})

test('the generated layer: one item each, guarded, applied once, and the earlier guards take its revision for history', () => {
  // As generate.cjs writes it: the course before the calculations update of 20 Dec 2026's banks (calc-20dec.cjs).
  const outputs = batch9.outputs({ ...plan, before: require('./calc-20dec.cjs').withoutBanks(plan.before, layers) })
  assert.deepEqual(outputs.map(([file]) => path.relative(path.resolve(MC, '../..'), file)), ['supabase/migrations/20261206100000_bua305_6dec_guide.sql',
    'supabase/migrations/20261206110000_bua305_6dec_theory.sql', 'supabase/tests/bua305_6dec.test.sql'])
  const [guide, theorySql, testSql] = outputs.map(([, text]) => text)
  for (const [sql, layer] of [[guide, batch9.GUIDE], [theorySql, batch9.THEORY]]) {
    assert.equal(sql.split(`select private.${layer.name}('apply');`).length, 2, `${layer.name}: applied once`)
    assert.match(sql, new RegExp(`revoke all on function private\\.${layer.name}\\(text\\), private\\.${layer.name}_state\\(jsonb, uuid\\)`))
    assert.doesNotMatch(sql, /\bdelete\s+from\b/i, `${layer.name}: no row is deleted`)
  }
  assert.match(guide, /create or replace function private\.study_guide_state\(/)
  assert.match(guide, new RegExp(`'${batch8.GUIDE.actor}', '${batch9.GUIDE.actor}'\\)\\)`))
  assert.match(theorySql, /create or replace function private\.theory_practice_final_pack_state\(/)
  assert.match(theorySql, new RegExp(`'${batch8.THEORY.actor}', '${batch9.THEORY.actor}'\\)`))
  assert.match(testSql, /select is\(private\.bua305_6dec_guide\('apply'\), 'unchanged'/)
  assert.match(testSql, /select is\(private\.bua305_6dec_theory\('rollback'\), 'rolled-back'/)
  // generate.cjs opens the test with the later layers' rollbacks (part A of the rest of the 13 Dec update, then the LAG-FIN343
  // update of 10 Dec 2026), as it does every earlier layer's test.
  const later = require('./update-13dec-a.cjs').ROLLBACKS + '\n' + require('./lag-fin343-10dec.cjs').ROLLBACKS
  const written = (file, text) => file.endsWith('/bua305_6dec.test.sql') ? text.replace('select no_plan();', 'select no_plan();\n' + later) : text
  // The calculations update of 20 Dec 2026 opens it with its own rollbacks first (calc-20dec-tests.cjs).
  const calc20 = /\nselect is\(array\[[^;]*?'the calculations update of 20 Dec 2026: [^']*rolled back for this earlier-layer test'\);/g
  // The owner's package of 24 Dec 2026 opens it with its own undo before that (package-24dec-tests.cjs).
  const package24 = /\n-- BEGIN package-24dec:[\s\S]*?\n-- END package-24dec(?=\n)/g
  for (const [file, text] of outputs) assert.equal(fs.readFileSync(file, 'utf8').replace(package24, '').replace(calc20, '').replace(/\n-- BEGIN handoff-8dec rollback\n[\s\S]*?-- END handoff-8dec rollback\n?/g, '\n'), written(file, text), `${path.basename(file)} is current`)
})

test('a payload that changes anything but her sentence is refused', () => {
  const [note] = plan.guide.items, [answer] = plan.theory.items
  const edit = (payload, change) => { const copy = structuredClone(payload); change(copy); return copy }
  assert.throws(() => batch9.assertOneSentence(answer.before, edit(answer.after, p => { p.body = p.body.replace('survival', 'Survival') })),
    /her sentence corrected, and nothing else|her sentence once/)
  assert.throws(() => batch9.assertOneSentence(note.before, edit(note.after, p => { p.lessons[1].mustKnow[0].items[0].text[2].bold = false })),
    /only text changes/)
  assert.throws(() => batch9.assertOneSentence(note.before, edit(note.after, p => { p.title = `${p.title}.` })), /her sentence once/)
  assert.throws(() => batch9.assertOneSentence(note.before, note.before), /her correction changes it/)
  assert.doesNotThrow(() => batch9.assertOneSentence(note.before, note.after))
})
