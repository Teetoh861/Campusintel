const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { COURSES, COPIES } = require('./handoff-8dec-config.cjs')
const { rollbackSql } = require('./handoff-8dec.cjs')
const { isParityTest } = require('./parity-files.cjs')
const ROOT = path.resolve(__dirname, '../..')

/** Keep all test/artifact changes reproducible through generate.cjs, without rewriting historical migrations. */
function updateOutputs(outputs, layers, after, plan) {
  const edit = (file, transform) => {
    const filename = path.join(ROOT, file), output = outputs.find(row => row[0] === filename)
    const source = output ? output[1] : fs.readFileSync(filename, 'utf8')
    const generated = transform(source)
    if (output) output[1] = generated
    else if (generated !== source) outputs.push([filename, generated])
  }
  const { loadBanks } = require('./official-banks.cjs'), banks = [...loadBanks().values()]
  edit('scripts/managed-content/official-banks.test.cjs', source => source
    .replace(/every committed bank matches MANIFEST.csv: \d+ banks of \d+ courses, [\d,]+ questions/, `every committed bank matches MANIFEST.csv: ${banks.length} banks of ${new Set(banks.map(b => b.code)).size} courses, ${banks.reduce((n, b) => n + b.questions.length, 0)} questions`)
    .replace(/assert.equal\(banks.size, \d+\)/, `assert.equal(banks.size, ${banks.length})`)
    .replace(/(map\(bank => bank.code\)\).size, )\d+/, `$1${new Set(banks.map(b => b.code)).size}`)
    .replace(/(reduce\(\(sum, bank\) => sum \+ bank.questions.length, 0\), )\d+/, `$1${banks.reduce((n, b) => n + b.questions.length, 0)}`)
    .replace("bankFor(banks, 'GST111')", "bankFor(banks, 'GST111', 'batch-1')")
    .replace(/(\['FIN313', 'FIN-CM313', 168, 0, 0\], \['ACS317', 'LAG-ACS317', 113, 0, 0\])(?:,\n    \[[^\n]+?\])?\]\)/,
      "$1,\n    ['ACS317', 'LAG-ACS317', 113, 0, 0]])"))
  edit('scripts/managed-content/study-guides/manifest.test.cjs', source => source.replace("fs.rmSync(path.join(copy, 'GST111', 'T15.md'))", "fs.rmSync(path.join(copy, 'GST111', 'T14.md'))"))
  const { SOURCE_DIR, readGuide } = require('./study-guides.cjs')
  const { GUIDE_REPLACEMENTS } = require('./study-guides/replacements.cjs')
  const payloadTopics = fs.readdirSync(SOURCE_DIR).reduce((sum, code) => sum + readGuide(code).topics.length, 0)
    + GUIDE_REPLACEMENTS.filter(entry => !entry.copyOf).reduce((sum, entry) => sum + readGuide(entry.code, false).topics.length, 0)
  edit('scripts/managed-content/study-guides/payload.test.cjs', source => source
    .replace(/in all \d+ topics/, `in all ${payloadTopics} topics`)
    .replace(/assert.equal\(topics, \d+,/, `assert.equal(topics, ${payloadTopics},`))
  // Parser regression fixtures continue to exercise their original authored examples after GST111's replacement.
  edit('scripts/managed-content/study-guides/parse.test.cjs', source => source.replaceAll("path.join(SOURCE, 'GST111',",
    "path.join(__dirname, 'superseded-2026-12-08', 'GST111',"))
  edit('scripts/managed-content/bua305-6dec.test.cjs', source => source.replace("assert.equal(fs.readFileSync(file, 'utf8'), written(file, text)",
    "assert.equal(fs.readFileSync(file, 'utf8').replace(/\\n-- BEGIN handoff-8dec rollback\\n[\\s\\S]*?-- END handoff-8dec rollback\\n?/g, '\\n'), written(file, text)"))
  edit('lib/courses/build-time-study.test.cjs', source => source
    .replace("['philosophy-logic-human-existence', 'bua218']", "['bua218']")
    .replace("['nigerian-peoples-and-culture', 'international-organisational-behaviour']", "['international-organisational-behaviour']")
    .replace("{ notes: 15, cbt: 650, theory: 0 }", "{ notes: 14, cbt: 1025, theory: 0 }"))
  edit('scripts/landing/figures.test.cjs', source => source
    .replace("['consumer-behaviour'])", "['consumer-behaviour', 'nigerian-peoples-and-culture', 'philosophy-logic-human-existence'])")
    .replace(/\{ courses: \d+, questions: \d+, departments: 8 \}, 'the figures after[^']*'/,
      "{ courses: 89, questions: 30263, departments: 8 }, 'the figures after the 8 Dec handoff and GST merge'"))
  const topicCount = after.courses.reduce((sum, course) => sum + course.kinds.note.filter(note => note.payload.noteType === 'guide_topic').length, 0)
  edit('lib/campus-bot/chat-memory.test.cjs', source => source
    .replace(/assert.equal\(report.topics, \d+\)/g, `assert.equal(report.topics, ${topicCount})`)
    .replace(/  \/\/ PSY-CM101's 8,[^\n]*(?:\n  \/\/ [^\n]*)*/,
      "  // PSY-CM101's 8, EHR303's 12, ACC-CM301's 13 and ACC-CM307's 13. The 8 Dec handoff adds GST112/GST212's 30,\n  // and replaces GST111's 15 topics with 14."))
  const englishTopics = require('./study-guides.cjs').readGuide('GST111', 'current').topics
  for (const file of ['lib/campus-bot/campus-bot.database.test.cjs', 'lib/tester/tester.database.test.cjs',
    'lib/quiz-attempts/instant-feedback.database.test.cjs']) {
    edit(file, source => source
      .replaceAll('Listening Skills and Note-taking', englishTopics[0].title)
      .replaceAll('Speaking Skills I: Sounds of English', englishTopics[1].title)
      .replace('an instant start names a topic; this one has 38 questions.', 'an instant start names a current guide topic.')
      .replace('Two more of its topics, for a switch (40 questions each).', 'Two more current guide topics, for a switch.'))
  }
  edit('lib/campus-bot/campus-bot.database.test.cjs', source => source.replace(
    '  const id = answer(p, attempt, 2)\n  const documentId = documentFor(p)',
    '  // Earlier cases use questions 0–3 and may leave their shared explanation pending.\n'
      + '  const id = answer(p, attempt, 4)\n  const documentId = documentFor(p)'))
  edit('lib/quiz-attempts/instant-feedback.database.test.cjs', source => {
    // The block is written whole on every run, so a change to it reaches the test.
    const begin = '// BEGIN handoff-8dec grading-field check', end = '// END handoff-8dec grading-field check\n'
    const block = `${begin}
// Authored wording can contain "explanation", so the check reads keys, not text: a key that contains correct_option or
// explanation, at any depth, is a grading field, as it was for the whole-text check this replaces.
const GRADING_FIELD = /correct_option|explanation/
const hasMarkingFields = value => value !== null && typeof value === 'object'
  && Object.entries(value).some(([key, child]) => GRADING_FIELD.test(key) || hasMarkingFields(child))
test('the open-exam check distinguishes authored wording from actual grading fields', () => {
  assert.equal(hasMarkingFields({ attempt: { questions: [{ prompt: 'An explanation describes why.', options: ['explanation', 'correct_option'] }] } }), false)
  assert.equal(hasMarkingFields({ attempt: { questions: [{ correct_option: 0 }] } }), true)
  assert.equal(hasMarkingFields({ attempt: { questions: [{ explanation: null }] } }), true)
})
test('the open-exam check finds a key that contains a grading field name, at any depth', () => {
  for (const key of ['correct_option_index', 'correct_options', 'explanations', 'has_explanation', 'explanation_html']) {
    assert.equal(hasMarkingFields({ attempt: { questions: [{ prompt: 'p', parts: [[{ [key]: 0 }]] }] } }), true, key)
  }
})
test('on keys, the open-exam check is never looser than the whole-text check it replaced', () => {
  const wholeText = result => /correct_option|explanation/.test(JSON.stringify(result))
  for (const key of ['correct_option', 'explanation', 'correct_option_index', 'has_explanation', 'prompt', 'options', 'Explanation', 'correctOption']) {
    for (const result of [{ [key]: 0 }, { attempt: { questions: [{ [key]: 0 }] } }, { attempt: [[{ [key]: null }]] }]) {
      assert.equal(hasMarkingFields(result), wholeText(result), \`\${key} in \${JSON.stringify(result)}\`)
    }
  }
})
${end}`
    const at = source.indexOf(begin), stop = at < 0 ? -1 : source.indexOf(end, at)
    assert.ok(at < 0 || stop > at, 'instant-feedback: the grading-field block has its end line')
    source = at < 0 ? source.replace('const withoutClock = text =>', `${block}const withoutClock = text =>`)
      : source.slice(0, at) + block + source.slice(stop + end.length)
    return source.replaceAll('results.filter(result => /correct_option|explanation/.test(JSON.stringify(result)))',
      'results.filter(hasMarkingFields)')
      .replace('          const next = randomUUID()\n          const result = await review.queued(',
        '          const next = randomUUID()\n          let beforeRelease\n          const result = await review.queued(')
      .replace('            } else await new Promise(resolve => setTimeout(resolve, 1200))\n          })',
        "            } else await new Promise(resolve => setTimeout(resolve, 1200))\n            beforeRelease = review.sql('select clock_timestamp()')\n          })")
      .replace('            const left = (Date.parse(result.attempt.deadline_at) - Date.parse(result.now)) / 1000\n'
        + '            assert.ok(left > 1799.5, `${label}: the full 30 minutes from when it started (${left} s)`)',
        '            const started = Date.parse(result.attempt.started_at)\n'
        + '            const duration = (Date.parse(result.attempt.deadline_at) - started) / 1000\n'
        + '            assert.equal(duration, 1800, `${label}: the full 30 minutes from its recorded start`)\n'
        + '            assert.ok(started >= Date.parse(beforeRelease), `${label}: the timer starts after the held lock is released`)\n'
        + '            assert.ok(started <= Date.parse(result.now), `${label}: the recorded start precedes the response`)')
  })
  edit('app/courses/[slug]/overview-bank-topics.test.cjs', source => {
    const marker = '// BEGIN handoff-8dec format acceptance'
    source = source.split(marker)[0].trimEnd()
    source = source.replace(/'quantitative-analysis-management', 'use-of-english',(?: 'nigerian-peoples-and-culture', 'philosophy-logic-human-existence',)*/,
      "'quantitative-analysis-management', 'use-of-english', 'nigerian-peoples-and-culture', 'philosophy-logic-human-existence',")
    return source + '\n\n' + require('./handoff-8dec-app-tests.cjs').testSource()
  })
  edit('scripts/managed-content/owner-rule.test.cjs', source => source
    .replace("assert.equal(module, publishedStudyModule(require('./new-courses-13dec.cjs').publishedWithPacks(\n    batch10.publishedWithUpdate(afterBatch9, batch10.updatePlan(layers, afterBatch9)), banks)))",
      "assert.equal(module, publishedStudyModule(require('./handoff-8dec.cjs').publishedWithUpdate(\n    require('./handoff-8dec.cjs').priorState(layers), require('./handoff-8dec.cjs').updatePlan(layers, require('./handoff-8dec.cjs').priorState(layers)))))")
    .replace(/("use-of-english": \\{ notes: )15, cbt: 650/, '$114, cbt: 1025')
    .replace(/("nigerian-peoples-and-culture": \\{ notes: )0, cbt: 0/, '$115, cbt: 163')
    .replace(/("philosophy-logic-human-existence": \\{ notes: )0, cbt: 0/, '$115, cbt: 144'))
  edit('lib/student-copy/stored-content.test.cjs', source => {
    source = source.replaceAll('FIN313|ACS317', 'ACS317')
      .replace("  { topic: 'use-of-english note guide-topic:12 ', label: 'server', reason: 'library servers (library software)' },\n", '')
      .replace('...[13, 14, 15].map', '...[13, 14].map')
      .replace("topic: 'research-methods-finance note guide-topic:1 ', label: 'not verified'", "topic: 'research-methods-finance note guide-topic:14 ', label: 'not verified'")
      .replace('...[1, 2, 6, 10].map(n => ({ topic: `research-methods-finance', '...[14, 3, 7, 4].map(n => ({ topic: `research-methods-finance')
      .replace("topic: 'management-financial-institutions note guide-topic:12 ', label: 'database'", "topic: 'management-financial-institutions note guide-topic:11 ', label: 'database'")
    if (!source.includes('// Reviewed 8 Dec GST subject matter.')) source = source.replace('const REVIEWED = [', `const REVIEWED = [
  // Reviewed 8 Dec GST subject matter.
  { where: 'use-of-english course_overview course-overview .outcomes[4]', label: 'database', reason: 'the source outcome teaches library database use' },
  { where: 'use-of-english note guide-topic:10 .lessons[2].mustKnow[0].items[4].text[1].text', label: 'graded', reason: 'gradable adjectives, modified by very and fairly' },
  { where: 'use-of-english note guide-topic:13 .lessons[2].mustKnow[0].header[2][0].text', label: 'old Notes label', reason: "the owner's academic table column, not the product feature name" },
  { where: 'use-of-english note guide-topic:9 .lessons[2].mustKnow[0].header[1][0].text', label: 'old Notes label', reason: "the owner's academic table column, not the product feature name" },`)
    const anchor = '  const texts = []'
    if (!source.includes('// Current handoff publications.')) source = source.replace(anchor,
      "  // Current handoff publications.\n  const handoff = require(path.join(root, 'scripts/managed-content/handoff-8dec.cjs'))\n"
      + '  const handoffBefore = handoff.priorState(layers)\n  const handoffPlan = handoff.updatePlan(layers, handoffBefore)\n'
      + '  const handoffAfter = handoff.publishedWithUpdate(handoffBefore, handoffPlan)\n'
      + '  const handoffCourses = new Set(handoffPlan.layers.map(layer => layer.contentKey))\n'
      + '  for (const [id, row] of published) if (handoffCourses.has(row.course)) published.delete(id)\n'
      + '  for (const course of handoffAfter.courses.filter(c => handoffCourses.has(c.slug) && !handoffPlan.layers.find(l => l.courseId === c.courseId)?.code.match(/^ACS317$/))) {\n'
      + '    for (const kind of STUDY_KINDS) for (const row of course.kinds[kind]) published.set(row.itemId,\n'
      + '      { course: course.slug, kind: row.kind, sourceKey: row.sourceKey, payload: row.payload })\n  }\n' + anchor)
    return source
  })
  for (const file of ['course_overview_revisions.test.sql', 'study_guide_gst111.test.sql']) {
    edit(`supabase/tests/${file}`, source => source.replace(
      "'study_guide_fin_cm101_replacement') order by guide;",
      "'study_guide_fin_cm101_replacement', 'study_guide_gst112', 'study_guide_gst212') order by guide;"))
  }
  edit('supabase/tests/course_overview_revisions.test.sql', source => {
    if (!source.includes('-- Current revisions retained by the 8 Dec handoff.')) source = source.replace(
      "  select case when p_slug in ('use-of-english',",
      "  -- Current revisions retained by the 8 Dec handoff.\n  select case when p_slug = 'use-of-english' then 5\n    when p_slug in ('nigerian-peoples-and-culture', 'philosophy-logic-human-existence') then 4\n    when p_slug in ('use-of-english',")
    return source
      .replace('[4, "00000000-0000-4000-8000-000000000046"]', '[5, "00000000-0000-4000-8000-000000000062"]')
      .replace('GST111 keeps the rolled-back owner content rule revision as its current one', 'GST111 keeps the rolled-back 8 Dec overview revision as its current one')
      .replace("select pg_temp.overview('use-of-english'), 5, jsonb_set", "select pg_temp.overview('use-of-english'), 6, jsonb_set")
      .replace("set current_revision = 5, lock_version = lock_version + 1\n  where id = pg_temp.overview('use-of-english')", "set current_revision = 6, lock_version = lock_version + 1\n  where id = pg_temp.overview('use-of-english')")
  })
  edit('supabase/tests/study_guide_gst111.test.sql', source => source
    .replaceAll("'[3,4,3]'::jsonb", "'[3,5,3]'::jsonb")
    .replace("select id, 2, '{\"title\":\"Operator draft\",\"body\":\"Draft\"}'", "select id, current_revision + 1, '{\"title\":\"Operator draft\",\"body\":\"Draft\"}'")
    .replace("set current_revision = 2, lock_version = lock_version + 1 where id = pg_temp.item('guide-topic:3')", "set current_revision = current_revision + 1, lock_version = lock_version + 1 where id = pg_temp.item('guide-topic:3')")
    .replace("select pg_temp.item('course-overview'), 5,", "select pg_temp.item('course-overview'), 6,")
    .replace('set current_revision = 5, approved_revision = 5, published_revision = 5,', 'set current_revision = 6, approved_revision = 6, published_revision = 6,')
    .replace("where item_id = pg_temp.item('course-overview')), 4,\n  'with no revision written twice'", "where item_id = pg_temp.item('course-overview')), 5,\n  'with no revision written twice'"))
  edit('supabase/tests/campus_bot_explain_ask.test.sql', source => source
    .replace('as select q.item_id, q.content_revision as old_revision\n',
      'as select q.item_id, q.content_revision as old_revision,\n  (select current_revision + 1 from public.managed_content_items i where i.id = q.item_id) as new_revision\n')
    .replace("select r.item_id, r.revision + 1, r.payload || '{\"explanation\":\"Corrected.\"}'", "select r.item_id, c.new_revision, r.payload || '{\"explanation\":\"Corrected.\"}'")
    .replace('set current_revision = c.old_revision + 1, published_revision = c.old_revision + 1', 'set current_revision = c.new_revision, published_revision = c.new_revision')
    .replace('(select old_revision + 1 from corrected)', '(select new_revision from corrected)'))
  // These upgrade fixtures predate the catalogue delta already in HEAD. Keep their final-state totals current.
  const catalogueCount = 174 + require('./new-courses-13dec-config.cjs').NEW_CATALOGUE.length
  const placementCount = 289 + require('./new-courses-13dec-catalogue.cjs').PLACEMENTS.length
  for (const file of ['upgrade_success.test.sql', 'institutional_catalogue_upgrade.test.sql']) {
    edit(`supabase/upgrade-tests/${file}`, source => source
      .replaceAll('\n  174,\n', `\n  ${catalogueCount},\n`).replaceAll('\n  288,\n', `\n  ${placementCount},\n`)
      .replace('installs 174 institutional catalogue identities', `installs ${catalogueCount} institutional catalogue identities`)
      .replace('with 288 confirmed catalogue rows', `with ${placementCount} confirmed catalogue rows`))
  }
  const paths = execFileSync('git', ['grep', '-l', '-i', '-E',
    [...COURSES, ...COPIES].flatMap(c => [c.code, c.contentKey]).join('|'), '--', 'supabase/tests/*.test.sql'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')
  const files = new Set([...paths, ...outputs.filter(([file]) => file.includes('/supabase/tests/')).map(([file]) => path.relative(ROOT, file))])
  for (const file of files) {
    // Part A of the rest of the 13 Dec update (20261218100000-102100) is later than the handoff: its own tests run with the
    // handoff in place, and undo none of it. So are the calculations update of 20 Dec 2026 and the owner's package of 24 Dec
    // 2026, whose tests git grep finds once they are committed.
    if (isParityTest(file) || path.basename(file).startsWith('handoff_8dec')
      || path.basename(file).startsWith('update_13dec_a') || path.basename(file).startsWith('calc_20dec')
      || path.basename(file).startsWith('package_24dec')) continue
    edit(file, source => {
      const prefix = () => rollbackSql(plan, layers, { banks: path.basename(file) !== 'official_banks.test.sql' })
      // A later layer's rollbacks open a test above this block (update-13dec-a.cjs), so a block already there is rewritten
      // where it stands; a new one opens the test.
      if ((source.match(/\n-- BEGIN handoff-8dec rollback\n/g) ?? []).length === 1 && source.includes('select no_plan();')) {
        return source.replace(/\n-- BEGIN handoff-8dec rollback\n[\s\S]*?-- END handoff-8dec rollback/, () => '\n' + prefix())
      }
      source = source.replace(/\n-- BEGIN handoff-8dec rollback\n[\s\S]*?-- END handoff-8dec rollback\n?/g, '\n')
      // Fixed-plan catalogue/access suites inspect unchanged scope metadata and need no content rollback.
      if (!source.includes('select no_plan();')) return source
      return source.replace('select no_plan();', 'select no_plan();\n' + prefix())
    })
  }
  outputs.push([path.join(__dirname, 'handoff-8dec.test.cjs'), require('./handoff-8dec-tests.cjs').unitTestSource()])
}
module.exports = { updateOutputs }

if (require.main === module) {
  const pack = require('./handoff-8dec.cjs'), layers = require('./layers.cjs').contentLayers()
  const before = pack.priorState(layers), plan = pack.updatePlan(layers, before), after = pack.publishedWithUpdate(before, plan)
  const outputs = []
  updateOutputs(outputs, layers, after, plan)
  for (const [file, content] of outputs) {
    if (process.argv[2] === '--check') assert.equal(fs.readFileSync(file, 'utf8'), content, file)
    else fs.writeFileSync(file, content)
  }
  process.stdout.write(`Updated ${outputs.length} handoff test snapshots.\n`)
}
