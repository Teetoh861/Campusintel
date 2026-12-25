// The outputs and tests of the owner's calculations update of 20 Dec 2026 (calc-20dec.cjs): its migrations, the rollback lines
// every earlier test that undoes the layers beneath it runs first, its database tests, and the snapshots of earlier tests it
// changes, each by a named replacement that is checked to apply, so a test that changed elsewhere stops the build instead of
// being rewritten silently.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const config = require('./calc-20dec-config.cjs')
const { layersOf } = require('./calc-20dec.cjs')
const ROOT = path.resolve(__dirname, '../..')
const TESTS = path.join(ROOT, 'supabase/tests')
const MIGRATIONS = path.join(ROOT, 'supabase/migrations')
const quote = text => `'${String(text).replaceAll("'", "''")}'`

const latestFirst = (a, b) => a.migration < b.migration ? 1 : -1
const rollbackLine = (call, what) => `select is(${call}, 'rolled-back', ${quote(`${what} rolled back for this earlier-layer test`)});`

/** The calls that undo the update, latest first: its layers, then its bank revisions. A test of the official banks, which
 *  tests the bank revisions itself, undoes only the layers (LAYER_ROLLBACKS). Several calls share a line, so each test
 *  stays readable. */
function rollbacks(plan) {
  const group = (rows, what) => {
    const calls = rows.map(row => `private.${row.name ?? row.functionName}('rollback')`)
    if (!calls.length) return []
    const lines = []
    for (let index = 0; index < calls.length; index += 4) lines.push(calls.slice(index, index + 4).join(', '))
    return [`select is(array[${lines.join(',\n    ')}],\n  array_fill('rolled-back'::text, array[${calls.length}]), ${quote(`${what} rolled back for this earlier-layer test`)});`]
  }
  const layers = layersOf(plan).slice().sort(latestFirst)
  const banks = plan.banks.slice().sort(latestFirst)
  const layerLines = group(layers, `the calculations update of 20 Dec 2026: its ${layers.length} guide, home page and theory layers (${layers.at(-1).migration.slice(0, 14)}-${layers[0].migration.slice(0, 14)})`)
  const bankLines = group(banks, `the calculations update of 20 Dec 2026: its ${banks.length} bank revisions (${banks.at(-1).migration.slice(0, 14)}-${banks[0].migration.slice(0, 14)})`)
  return { LAYER_ROLLBACKS: layerLines.join('\n'), ROLLBACKS: [...layerLines, ...bankLines].join('\n') }
}

/** Edits a test that is among the outputs, or reads a hand-written one and adds it to them when it changes. */
const editor = outputs => (file, transform) => {
  const filename = path.isAbsolute(file) ? file : path.join(ROOT, file), existing = outputs.find(output => output[0] === filename)
  const source = existing ? existing[1] : fs.readFileSync(filename, 'utf8')
  const generated = transform(source)
  if (existing) existing[1] = generated
  else if (generated !== source) outputs.push([filename, generated])
}

/** Every earlier test that undoes the 13 Dec update's layers (update-13dec-a.cjs) or the 8 Dec handoff's undoes this one
 *  first, above them: the generated ones and the hand-written ones alike; so do the 8 Dec handoff's tests and the 13 Dec
 *  update's own, which read courses this update changes. The bank test undoes only the layers. */
function injectRollbacks(outputs, plan) {
  const b12 = require('./update-13dec-a.cjs')
  const { ROLLBACKS, LAYER_ROLLBACKS } = rollbacks(plan)
  // The students' view of the 8 Dec handoff reads the final state, this update's banks included, and rolls nothing back of it.
  const own = new Set(['update_13dec_a.test.sql', 'handoff_8dec.test.sql'])
  const names = new Set([...fs.readdirSync(TESTS).filter(name => name.endsWith('.test.sql')),
    ...outputs.filter(([file]) => file.startsWith(TESTS + path.sep)).map(([file]) => path.basename(file))])
  const injected = []
  for (const name of [...names].sort()) {
    if (name === path.basename(config.TEST) || name.startsWith('calc_20dec')) continue
    editor(outputs)(path.join(TESTS, name), source => {
      // A test that undoes the 8 Dec handoff's layers undoes this one first too: this update revises ACS317, LAG-ACS317,
      // FIN-CM305, FIN-CM315 and FIN-CM317, whose 8 Dec layers refuse a rollback over a later revision.
      const undoes = source.includes(b12.ROLLBACKS) || source.includes(b12.LAYER_ROLLBACKS) || own.has(name)
        || source.includes('-- BEGIN handoff-8dec rollback')
      if (!undoes || source.includes(LAYER_ROLLBACKS)) return source
      assert.equal(source.split('select no_plan();').length, 2, `${name}: one no_plan`)
      injected.push(name)
      return currentPins(source.replace('select no_plan();', `select no_plan();\n${name === 'official_banks.test.sql' ? LAYER_ROLLBACKS : ROLLBACKS}`),
        plan, name)
    })
  }
  return injected
}

/** A test that rolls this update back first finds each item it revises with this update's revision still current, in the
 *  history: one past the revision it read (`base`). Each line of the test about such an item reads so: a check of its
 *  current revision at that base reads one past it, and an operator draft the test writes one past that base (to show a
 *  rollback refuses it) goes one further. Part A of the 13 Dec update's own test pins its reads itself (revisedPins). */
function currentPins(source, plan, name) {
  if (name === 'update_13dec_a.test.sql') return source
  const revised = layersOf(plan).flatMap(layer => layer.items).filter(item => item.base > 0)
  const lines = source.split('\n')
  for (const item of revised) {
    const b = item.base, id = item.itemId
    for (const [index, line] of lines.entries()) {
      if (!line.includes(`'${id}'`)) continue
      // A line its generator wrote with the item's later revision already (study-guides.cjs: "id = any (array[...]) and
      // current_revision = n", from generate.cjs calc20Later) is right as it is.
      if (new RegExp(`id = any \\(array\\[[^\\]]*'${id}'[^\\]]*\\]::uuid\\[\\]\\) and current_revision = ${b + 1}\\b`).test(line)) continue
      // A line about this item alone: one that checks several reads their current revisions from its generator's map of
      // later revisions (generate.cjs, calc20Later).
      // An actor's or a test user's id ('00000000-…', '11111111-…') names no item.
      const alone = new Set((line.match(/'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'/g) ?? [])
        .filter(uuid => !/^'(\d)\1{7}-/.test(uuid))).size === 1
      lines[index] = !alone ? line : line
        // pg_temp.pointers: [published, current, approved].
        .replace(new RegExp(`(pg_temp\\.pointers\\('${id}'::uuid\\), '\\[(?:null|\\d+), )${b}(, )`), `$1${b + 1}$2`)
        .replace(new RegExp(`(?<!set )\\bcurrent_revision = ${b}(?!\\d)`, 'g'), `current_revision = ${b + 1}`)
      // The official banks test's pointers for a relinked note, as JSON: [published, approved, current]. Its generator knows
      // no later revision; the study guide tests' generators read them (generate.cjs calc20Later), in another order.
      if (name === 'official_banks.test.sql') lines[index] = lines[index].replace(new RegExp(`("${id}":\\[\\d+,\\d+,)${b}\\]`, 'g'), `$1${b + 1}]`)
      lines[index] = lines[index]
        .replace(`select item_id, ${b + 1}, jsonb_set(`, `select item_id, ${b + 2}, jsonb_set(`)
        .replace(`values ('${id}', ${b + 1}, `, `values ('${id}', ${b + 2}, `)
        .replace(`set current_revision = ${b + 1} where id = '${id}'`, `set current_revision = ${b + 2} where id = '${id}'`)
    }
  }
  return lines.join('\n')
}

/** Earlier tests that read an item this update revises again: its revision stays in the history as the item's current one
 *  once the test rolls the update back, one past what the test expected; an operator draft such a test writes goes one past
 *  that. */
function revisedPins(outputs, plan, { handoffPlan, update13A, after }) {
  const revised = new Map(layersOf(plan).flatMap(layer => layer.items).filter(item => item.base > 0).map(item => [item.itemId, item]))
  const pin = (source, from, to, where) => {
    assert.equal(source.split(from).length, 2, `${where}: "${from.slice(0, 80)}" once`)
    return source.replace(from, to)
  }
  // Part A of the 13 Dec update: each note of its own it reads after the migrations, after its rollback and applied again.
  editor(outputs)(path.join(TESTS, 'update_13dec_a.test.sql'), source => {
    const lines = source.split('\n')
    for (const item of require('./update-13dec-a.cjs').layersOf(update13A).flatMap(layer => layer.items).filter(item => revised.has(item.itemId))) {
      const reads = lines.flatMap((line, index) => line.includes(`where i.id = '${item.itemId}'), '`) ? [index] : [])
      assert.equal(reads.length, 3, `update_13dec_a: ${item.sourceKey} read after the migrations, after the rollback and applied again`)
      for (const index of reads) lines[index] = pin(lines[index], ` and i.current_revision = ${item.base + 1} and `,
        ` and i.current_revision = ${item.base + 2} and `, `update_13dec_a: ${item.sourceKey}`)
    }
    return lines.join('\n')
  })
  // The students' view of the 8 Dec handoff reads the final state: each course's bank and theory with this update's.
  editor(outputs)(path.join(TESTS, 'handoff_8dec_students.test.sql'), source => {
    for (const course of after.courses) {
      const counts = { 'reads the complete bank': course.kinds.cbt_question.length, 'the existing theory is available': course.kinds.theory_question.length }
      for (const [label, count] of Object.entries(counts)) {
        const pattern = new RegExp(`(\\('${course.courseId}'\\)[^\\n]*?|\\(array\\['${course.courseId}'\\]::uuid\\[\\]\\)\\)), (\\d+), ('[^']+ ${label}')`, 'g')
        source = source.replace(pattern, (_match, start, _old, end) => `${start}, ${count}, ${end}`)
      }
    }
    return source
  })
}

/** A pin of an earlier test, found exactly once. */
function pin(source, from, to, where) {
  // Pinned already (a rerun of the generator).
  if (to.includes(from) ? source.includes(to) : !source.includes(from) && source.includes(to)) return source
  assert.equal(source.split(from).length, 2, `${where}: "${from.slice(0, 80)}" once`)
  return source.replace(from, to)
}

/** ACC-CM201 becomes a calculation course (its exam runs 40 minutes, and Campus Bot checks its explanations), and its bank
 *  gains her questions: the earlier tests that list the calculation courses, or count its questions, read so. Each earlier
 *  test of the overviews also finds this update's revision of an overview it reads current. */
function calculationPins(outputs, plan, layers) {
  const edit = editor(outputs)
  const [layer] = config.CALCULATIONS
  const stamp = layer.migration.slice(0, 14)
  const code = require(path.join(ROOT, 'lib/data/quizzes.ts')).quizzes[layer.courses[0]].courseCode
  edit(path.join(ROOT, 'lib/campus-bot/calculation-courses.test.cjs'), source => {
    const where = 'calculation-courses'
    source = pin(source, "const LAG_PRM109 = fs.readFileSync(path.join(MIGRATIONS, '20261218102100_campus_bot_calculation_lag_prm109.sql'), 'utf8')\n",
      `const LAG_PRM109 = fs.readFileSync(path.join(MIGRATIONS, '20261218102100_campus_bot_calculation_lag_prm109.sql'), 'utf8')
// ${layer.name}, whose bank gains her calculation questions in the calculations update of 20 Dec 2026: 40 minutes.
const CALC_20DEC = fs.readFileSync(path.join(MIGRATIONS, '${layer.migration}'), 'utf8')\n`, where)
    source = pin(source, 'NEW_COURSES_13DEC, UPDATE_13DEC_A, LAG_PRM109]', 'NEW_COURSES_13DEC, UPDATE_13DEC_A, LAG_PRM109, CALC_20DEC]', where)
    source = pin(source, '  assert.equal(expected.length, 72', '  assert.equal(expected.length, 73', where)
    const codes = /assert\.deepEqual\(codes, \[([^\]]*)\]\)/.exec(source)
    assert.ok(codes, `${where}: the list by course code`)
    const listed = [...codes[1].matchAll(/'([^']+)'/g)].map(match => match[1])
    if (listed.includes(code)) return source
    const at = listed.findIndex(other => other > code)
    return pin(source, `'${listed[at - 1]}', '${listed[at]}'`, `'${listed[at - 1]}', '${code}', '${listed[at]}'`, where)
  })
  edit(path.join(TESTS, 'campus_bot_explain_ask.test.sql'), source => {
    const where = 'campus_bot_explain_ask'
    source = pin(source, "    'financial-management', 'financial-management-fin-cm313',",
      `    '${layer.courses[0]}', 'financial-management', 'financial-management-fin-cm313',`, where)
    source = pin(source, "'the calculation courses are the 72 whose exam runs 40 minutes (", "'the calculation courses are the 73 whose exam runs 40 minutes (", where)
    return pin(source, "and LAG-PRM109, LAG-BUA111''s copy, 20261218102100)');",
      `and LAG-PRM109, LAG-BUA111''s copy, 20261218102100, and ${layer.name} of the calculations update of 20 Dec 2026, ${stamp})');`, where)
  })
  // The operator editor lists every ACC-CM201 question, published or not: her additions too, which this update's rollback
  // unpublishes.
  const added = layers.later.filter(other => require('./calc-20dec-banks.cjs').owns(other) && other.code === 'ACC-CM201' && !other.copyOf)
    .reduce((sum, other) => sum + (other.add?.length ?? 0), 0)
  assert.ok(added > 0, 'ACC-CM201: her additions')
  const bank = { add: { length: added } }
  edit(path.join(TESTS, 'server_run_practice.test.sql'), source => source.replace(
    /payload \? 'correctOption'\), (\d+),\n  'the operator editor still lists every CBT question with its correct option \(150 seeded, 502 from the bank, 16 from its merged bank and the (\d+) that part A of the 13 Dec update added, unpublished here\)'\);/,
    (_match, count, partA) => `payload ? 'correctOption'), ${Number(count) + bank.add.length},\n  'the operator editor still lists every CBT question with its correct option (150 seeded, 502 from the bank, 16 from its merged bank, the ${partA} that part A of the 13 Dec update added and the ${bank.add.length} of the calculations update of 20 Dec 2026, unpublished here)');`))
  // The overview corrections' test: each overview this update revises keeps its revision as its current one.
  const overviews = layersOf(plan).flatMap(each => each.items.filter(item => item.kind === 'course_overview' && item.base > 0)
    .map(item => [each.contentKey, item.base + 1]))
  edit(path.join(TESTS, 'course_overview_revisions.test.sql'), source => pin(source,
    "  -- Current revisions retained by the 8 Dec handoff.\n  select case when p_slug = 'use-of-english' then 5\n",
    `  -- Current revisions retained by the calculations update of 20 Dec 2026, then by the 8 Dec handoff.\n  select case ${overviews
      .map(([slug, revision]) => `when p_slug = '${slug}' then ${revision}`).join('\n    ')}\n    when p_slug = 'use-of-english' then 5\n`,
    'course_overview_revisions'))
}

/** The build-time study state this update changes (lib/data/published-study.ts, as generated): ACC-CM201's bank with her
 *  additions, and her first theory on LAG-ACS209's and LAG-ACS213's copies, BUA203 and LAG-BUA210. */
function studyPins(outputs, plan) {
  const generated = outputs.find(([file]) => file.endsWith('/lib/data/published-study.ts'))
  assert.ok(generated, 'published-study.ts is generated')
  const study = new Map([...generated[1].matchAll(/^ {2}"([a-z0-9-]+)": \{ notes: (\d+), cbt: (\d+), theory: (\d+) \},$/gm)]
    .map(([, slug, notes, cbt, theory]) => [slug, { notes: Number(notes), cbt: Number(cbt), theory: Number(theory) }]))
  const row = slug => { assert.ok(study.has(slug), slug); const { notes, cbt, theory } = study.get(slug); return `{ notes: ${notes}, cbt: ${cbt}, theory: ${theory} }` }
  const withTheory = [...study.values()].filter(entry => entry.theory > 0).length
  for (const slug of ['business-statistics', 'business-mathematics']) assert.ok(study.get(slug).theory > 0, `${slug}: her theory`)
  editor(outputs)(path.join(ROOT, 'lib/courses/build-time-study.test.cjs'), source => {
    const where = 'build-time-study.test'
    source = pin(source, "  // withdrew every theory question. Her additions of 13 Dec 2026 are among the questions.\n",
      "  // withdrew every theory question. Her additions of 13 Dec 2026 and of 20 Dec 2026 are among the questions.\n", where)
    source = source.replace(/(  assert\.deepEqual\(PUBLISHED_STUDY\['financial-accounting-1'\], )\{[^}]*\}\)/, `$1${row('financial-accounting-1')})`)
    source = pin(source, "  // of 29 Nov 2026); BUA 203's copy follows LAG-ACS209's additions of 13 Dec 2026.\n",
      "  // of 29 Nov 2026); BUA 203's copy follows LAG-ACS209's additions of 13 Dec 2026. Both copies have their sources' theory of\n"
      + '  // the calculations update of 20 Dec 2026: her theory, not the theory the rule withdrew.\n', where)
    source = source.replace(/(  assert\.deepEqual\(PUBLISHED_STUDY\['business-statistics'\], )\{[^}]*\}\)/, `$1${row('business-statistics')})`)
      .replace(/(  assert\.deepEqual\(PUBLISHED_STUDY\['business-mathematics'\], )\{[^}]*\}\)/, `$1${row('business-mathematics')})`)
    source = pin(source, "    assert.deepEqual(buildTimeStudy(slug), { notes: true, cbtPractice: true, theory: false }, slug)\n  }\n  // GST 112",
      "    assert.deepEqual(buildTimeStudy(slug), { notes: true, cbtPractice: true, theory: true }, slug)\n  }\n  // GST 112", where)
    source = pin(source, "  // ACS-CM207's copy of ACS207's. The theory the owner content rule withdrew stays withdrawn.\n",
      "  // ACS-CM207's copy of ACS207's; and the courses the calculations update of 20 Dec 2026 gives their first theory. The theory\n"
      + '  // the owner content rule withdrew stays withdrawn.\n', where)
    return source.replace(/(filter\(\(\[, row\]\) => row\.theory > 0\)\.length, )\d+\)/, `$1${withTheory})`)
  })
  // The owner rule's test reads the same module: the rows of the courses this update changes, and the courses with theory.
  const courses = new Set([...layersOf(plan).map(layer => layer.contentKey),
    ...plan.banks.map(bank => bank.contentKey)])
  const note = "  // ACC-CM303, and LAG-PRM109 publishes LAG-BUA111's guide and bank as a copy.\n"
  const added = '  // The calculations update of 20 Dec 2026 adds her questions, topics and theory to the courses it changes.\n'
  editor(outputs)(path.join(ROOT, 'scripts/managed-content/owner-rule.test.cjs'), source => pin(source, note, note + added, 'owner-rule.test')
    .replace(/(  assert\.match\(module, \/"([a-z0-9-]+)": \\\{ notes: )\d+, cbt: \d+, theory: \d+( \\\},\/\))/g,
      (match, start, slug, end) => {
        if (!courses.has(slug)) return match
        const { notes, cbt, theory } = study.get(slug)
        return `${start}${notes}, cbt: ${cbt}, theory: ${theory}${end}`
      })
    .replace(/(  assert\.equal\(\(module\.match\(\/theory: \[1-9\]\/g\) \?\? \[\]\)\.length, )\d+\)/, `$1${withTheory})`))
}

/** The tests that read the site's final state read it after this update (calc-20dec.cjs publishedAfterAll): the owner
 *  rule's build-time study module, and Campus Bot's chat capacity, whose topic count names this update's new topics. */
function finalStatePins(outputs) {
  const edit = editor(outputs)
  // FIN-CM101 takes FIN101's home page with this update (D3): once the update is rolled back the overview it created stays,
  // unpublished, so the replacement test counts the course's overviews other than this update's.
  edit(path.join(TESTS, 'study_guide_replacements.test.sql'), source => pin(source,
    "  and kind = 'course_overview'), 0, 'FIN-CM101: no overview');",
    `  and kind = 'course_overview' and created_by <> '${config.GUIDE_ACTOR}'), 0, 'FIN-CM101: no overview');`,
    'study_guide_replacements'))
  edit(path.join(ROOT, 'scripts/managed-content/owner-rule.test.cjs'), source => pin(source,
    `  // After every layer: the 8 Dec handoff, then part A of the rest of the 13 Dec update (update-13dec-a.cjs).
  assert.equal(module, publishedStudyModule(require('./update-13dec-a.cjs').publishedAfterAll(layers)))\n`,
    `  // After every layer: the 8 Dec handoff, part A of the rest of the 13 Dec update (update-13dec-a.cjs), then
  // the calculations update of 20 Dec 2026 (calc-20dec.cjs) and the owner's package of 24 Dec 2026 (package-24dec.cjs).
  assert.equal(module, publishedStudyModule(require('./package-24dec.cjs').publishedAfterAll(layers)))\n`, 'owner-rule.test'))
  const copies = code => Object.entries(config.COURSE_COPIES).filter(([, source]) => source === code).map(([copy]) => copy)
  const named = Object.entries(config.ADDED_TOPICS).map(([code, files]) => {
    const numbers = files.map(file => Number(/^T(\d+)\.md$/.exec(file)[1]))
    const which = numbers.length === 1 ? `topic ${numbers[0]}` : `topics ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`
    const also = copies(code)
    return `${code}'s ${which}${also.length ? ` (and ${also.join(' and ')}'s ${also.length === 1 ? 'copy' : 'copies'})` : ''}`
  })
  // The parse test reads every guide as it stands: her new topics' lessons count too (the 13 Dec layer counts the guides as
  // they were the day before this update).
  const { SOURCE_DIR } = require('./study-guides.cjs'), { parseTopic } = require('./study-guides/parse.cjs')
  const lessonsOf = (code, file) => parseTopic(fs.readFileSync(path.join(SOURCE_DIR, code, file), 'utf8'), `${code}/${file}`).lessons.length
  const allLessons = fs.readdirSync(SOURCE_DIR).reduce((sum, code) => sum + fs.readdirSync(path.join(SOURCE_DIR, code))
    .filter(file => /^T[1-9]\d*\.md$/.test(file)).reduce((total, file) => total + lessonsOf(code, file), 0), 0)
  const newLessons = Object.entries(config.ADDED_TOPICS).map(([code, files]) => {
    const numbers = files.map(file => Number(/^T(\d+)\.md$/.exec(file)[1]))
    const which = numbers.length === 1 ? `topic ${numbers[0]}` : `topics ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`
    return [`${code}\\'s ${which} (${files.reduce((sum, file) => sum + lessonsOf(code, file), 0)})`, files.reduce((sum, file) => sum + lessonsOf(code, file), 0)]
  })
  const clause = `    + 'then the calculations update of 20 Dec 2026\\'s ${newLessons.reduce((sum, [, n]) => sum + n, 0)} in its new topics, `
    + `${newLessons.map(([text]) => text).join(' and ')}')\n`
  edit(path.join(ROOT, 'scripts/managed-content/study-guides/parse.test.cjs'), source => {
    source = source.replace(/assert\.equal\(lessons, \d+,/, `assert.equal(lessons, ${allLessons},`)
    if (source.includes(clause)) return source
    const last = /(    \+ 'then the first guides of part A of the rest of the 13 Dec update, [^\n]*?)'\)\n/
    assert.ok(last.test(source), 'parse.test: the lessons message ends with part A of the 13 Dec update')
    return source.replace(last, (_match, line) => `${line}; '\n${clause}`)
  })
  // The copy guard reads what this update publishes: every topic, home page and theory item it adds or revises.
  edit(path.join(ROOT, 'lib/student-copy/stored-content.test.cjs'), source => {
    const block = `  // The owner's calculations update of 20 Dec 2026: the topics, home pages and theory it adds or revises.
  const calc20 = require(path.join(root, 'scripts/managed-content/calc-20dec.cjs'))
  const after13A = batch12.publishedAfterAll(layers)
  const update20 = calc20.updatePlan(layers, after13A, handoffPlan)
  for (const layer of calc20.layersOf(update20)) {
    for (const row of layer.items) published.set(row.itemId, { course: layer.contentKey, kind: row.kind, sourceKey: row.sourceKey, payload: row.after })
  }
`
    // Her theory of 20 Dec 2026 names self-assessment, a class of tax assessment, as the taxation guides do.
    const anchor = "  { topic: 'business-taxation-1 note guide-topic:11 ', label: 'self-assessment', reason: 'the self-assessment return a company files' },\n"
    source = pin(source, anchor, `${anchor}  { topic: 'introduction-taxation-1 model_answer theory-answer:TAX-CM212-T039 ', label: 'self-assessment',
    reason: 'self-assessment, a class of tax assessment (the calculations update of 20 Dec 2026)' },\n`, 'stored-content')
    if (source.includes(block)) return source
    return pin(source, '  const texts = []\n', `${block}  const texts = []\n`, 'stored-content')
  })
  const anchor = "  // and the 10 of LAG-PRM109's copy of LAG-BUA111's guide.\n"
  edit(path.join(ROOT, 'lib/campus-bot/chat-memory.test.cjs'), source => source.includes('// The calculations update of 20 Dec 2026 adds')
    ? source : pin(source, anchor, `${anchor}  // The calculations update of 20 Dec 2026 adds ${config.addedTopicCount()}: ${named.join(' and ')}.\n`, 'chat-memory'))
}

/** The update's outputs, after every earlier layer's: its rollbacks first in every earlier test that undoes the layers beneath
 *  it, then its formats, its layers, ACC-CM201's Campus Bot flag, its database tests and the pinned snapshots it changes. */
function addOutputs(outputs, plan, layers, { calculationOutputs, handoffPlan, update13A, replacement, after }) {
  const sql = require('./calc-20dec-sql.cjs')
  injectRollbacks(outputs, plan)
  revisedPins(outputs, plan, { handoffPlan, update13A, after })
  outputs.push([path.join(MIGRATIONS, config.FORMATS_MIGRATION), sql.formatsSql()],
    [path.join(MIGRATIONS, config.GUARDS_MIGRATION), sql.guardsSql({ layers, handoffPlan, update13A, replacement, plan })],
    ...layersOf(plan).map(layer => [path.join(MIGRATIONS, layer.migration), sql.migrationSql(layer)]),
    ...calculationOutputs(config.BATCH),
    [path.join(ROOT, config.TEST), require('./calc-20dec-dbtest.cjs').databaseTestSql(plan, layers)])
  calculationPins(outputs, plan, layers)
  studyPins(outputs, plan)
  finalStatePins(outputs)
  // The official bank source table: every bank migration writes its rows, this update's among them.
  const sourced = outputs.filter(([file, text]) => file.includes('/supabase/migrations/')
    && text.includes('insert into private.official_bank_rows')).length
  const ours = config.bankImports().length
  editor(outputs)(path.join(TESTS, 'official_bank_rows.test.sql'), source => {
    const from = /(where part = 'bank'\)), (\d+), 'the \d+ imported banks each have a summary row, (including [^']*? and the \d+ of part A of the rest of the 13 Dec update)'/
    assert.ok(from.test(source), 'official_bank_rows: the count of imported banks')
    return source.replace(from, (_match, start, count, including) => {
      assert.equal(Number(count) + ours, sourced, `official_bank_rows: ${count} banks before this update and its ${ours}`)
      return `${start}, ${sourced}, 'the ${sourced} imported banks each have a summary row, ${including.replace(' and the ', ', the ')} and the ${ours} of the calculations update of 20 Dec 2026'`
    })
  })
}

module.exports = { addOutputs, editor, injectRollbacks, rollbacks }
