// scripts/managed-content/study-guides/imports.test.cjs — The study guide imports as decided: which guides are imported,
// what each practice button opens, which notes a guide replaces and what it leaves published, the overview each
// course gets, the course ACC 121 needs, and migrations the Supabase CLI can take.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '../../..')
const { buildManifest } = require('../source-manifest.cjs')
const { overviewRevisions } = require('../overview-revisions.cjs')
const { buildImports } = require('../official-banks.cjs')
const { GUIDE_ACTOR, IMPORTS_MIGRATION, assessmentLines, coursesModule, guideDocument, guidePlan, guidePlans, migrationSql, readGuide } = require('../study-guides.cjs')
const { GUIDE_COPIES, GUIDE_IMPORTS, GUIDES_WAITING } = require('./imports.cjs')
const { GUIDE_UPDATE_MIGRATION } = require('./updates.cjs')
const { GUIDE_REPLACEMENTS } = require('./replacements.cjs')

const manifest = buildManifest()
// The 19 guides the owner content rule was written against (`guides`), and the nine imported after it (`laterGuides`),
// each on the banks of every layer.
const { plans, later, revisions, guides, laterGuides } = require('../layers.cjs').contentLayers(manifest)
const banks = [...plans, ...later]
const guide = code => [...guides, ...laterGuides].find(plan => plan.code === code)
const bankTopics = code => banks.find(plan => plan.code === code).bank.topics
/** One guide's buttons, topic by topic: a plain string for "Practise this topic", [names] for named buttons. */
const buttons = code => guide(code).notes.map(note => {
  const practice = note.payload.practice ?? []
  return practice.every(entry => !entry.named) && practice.length === 1 ? practice[0].topic : practice.map(entry => {
    assert.equal(entry.named, true, `${code} topic ${note.payload.number}: several buttons are all named`)
    return entry.topic
  })
})
const REPLACED = { 'ACC-CM201': 20, BUA201: 10, BUA205: 10, ENT211: 10 }
const CREATED_FOR_BANK = ['ACC101', 'ACS101', 'AMS101', 'BUA101', 'ECO101', 'FIN-CM209', 'FIN101', 'LAG-ACS209', 'LAG-ACS213',
  'LAG-BUA111', 'LAG-BUA123', 'LAG-BUA125', 'PUL101']

test('nineteen guides are imported before the owner content rule, the pilot first; none waits', () => {
  assert.equal(guides.length, 19)
  assert.equal(guides[0].code, 'GST111')
  // BUA 323 waited until its 13-topic guide came (owner, 29 Nov 2026).
  assert.deepEqual(GUIDES_WAITING, [])
  assert.deepEqual([...guides.map(plan => plan.code), ...laterGuides.map(plan => plan.code)].sort(),
    fs.readdirSync(path.join(__dirname, 'source')).sort(), 'every committed guide is imported')
  assert.deepEqual(guides.slice(1).map(plan => plan.code), ['ACC-CM201', 'ACC101', 'ACC121', 'ACS101', 'AMS101', 'BUA101', 'BUA201',
    'BUA205', 'ECO101', 'ENT211', 'FIN-CM209', 'FIN101', 'LAG-ACS209', 'LAG-ACS213', 'LAG-BUA111', 'LAG-BUA123', 'LAG-BUA125', 'PUL101'])
  assert.equal(guides.reduce((sum, plan) => sum + plan.notes.length, 0), 179, '183 topics less the four of BUA 323')
  for (const plan of guides) {
    assert.equal(plan.theory.length, plan.notes.length, `${plan.code}: one theory question for each topic`)
    plan.notes.forEach((note, index) => {
      assert.deepEqual([note.position, note.payload.number, note.sourceKey], [index + 1, index + 1, `guide-topic:${index + 1}`])
      const question = plan.theory[index]
      assert.deepEqual([question.position, question.sourceKey, question.answer.sourceKey],
        [index + 1, `guide-theory:${index + 1}`, `guide-answer:${index + 1}`], `${plan.code}: theory in topic order`)
      assert.equal(note.payload.theory.itemId, question.itemId, `${plan.code} topic ${index + 1}: the note links its own question`)
      assert.ok(question.payload.prompt.trim() && question.answer.payload.body.trim())
    })
  }
})

test('a guide imported after the owner content rule publishes no theory question and no theory link', () => {
  // The 19 guides were imported before the rule; their migrations are applied and keep their theory items.
  const { OWNER_RULE_MIGRATION } = require('../owner-rule.cjs')
  assert.ok(guides.every(plan => plan.migration < OWNER_RULE_MIGRATION && plan.theory.length === plan.notes.length))
  // The same guide, imported after the rule but before its bank's revision (29 Nov 2026): its notes as before, with no theory.
  const entry = GUIDE_IMPORTS.find(row => row.code === 'ACS101')
  const later = guidePlan({ ...entry, migration: '20261123000000_study_guide_acs101.sql' }, manifest, banks, revisions)
  const imported = guide('ACS101')
  assert.deepEqual(later.theory, [])
  assert.ok(later.notes.length > 0 && later.notes.every(note => !('theory' in note.payload)))
  assert.deepEqual(later.notes.map(note => note.payload),
    imported.notes.map(note => Object.fromEntries(Object.entries(note.payload).filter(([key]) => key !== 'theory'))))
  assert.deepEqual(guideDocument(later).theory, [])
  // BUA 323's source parses, theory sections included, and its import publishes none.
  assert.ok(readGuide('BUA323').topics.every(topic => topic.theory) && guide('BUA323').theory.length === 0)
})

test('the pilot is what it was: its document has no new key', () => {
  const pilot = guideDocument(guide('GST111'))
  assert.deepEqual(Object.keys(pilot), ['guide', 'code', 'courseId', 'actor', 'overview', 'retire', 'notes', 'theory'])
  assert.deepEqual(Object.keys(pilot.overview), ['itemId', 'before', 'after'])
  assert.deepEqual(pilot.retire, [])
  assert.equal(fs.readFileSync(path.join(root, 'supabase/migrations', guide('GST111').migration), 'utf8'), migrationSql(guide('GST111')))
})

test('a guide topic that matches one bank topic gets one "Practise this topic" button', () => {
  for (const code of ['ACC-CM201', 'ACS101', 'AMS101', 'BUA201', 'BUA205', 'ENT211', 'FIN-CM209', 'FIN101', 'LAG-ACS209', 'LAG-ACS213',
    'LAG-BUA111', 'LAG-BUA123', 'LAG-BUA125', 'PUL101', 'GST111']) {
    assert.deepEqual(buttons(code), bankTopics(code), `${code}: topic N opens bank topic N`)
  }
  // PUL 101's titles differ from the bank's, but the nine topics match one to one.
  assert.equal(guide('PUL101').notes[5].payload.title, 'Legal Reasoning')
  assert.equal(buttons('PUL101')[5], 'Legal Reasoning: Logic, Rhetoric, Principles and Standards')
})

test('ACC 101: eight guide topics open all fifteen bank topics, each once', () => {
  const [b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14, b15] = bankTopics('ACC101')
  assert.deepEqual(buttons('ACC101'), [[b1, b2, b15], [b3, b4, b5], [b7, b8], b6, b9, b10, [b11, b12, b13], b14])
  assert.deepEqual(buttons('ACC101').flat().sort(), [...bankTopics('ACC101')].sort())
  assert.deepEqual(buttons('ACC101')[0], ['Nature, scope and objectives of accounting', 'Users and qualitative characteristics', 'Branches of accounting'])
})

test('ECO 101: topics 5, 6 and 7 share one bank topic, and each names it', () => {
  const [b1, b2, b3, b4, b5, b6, b7, b8] = bankTopics('ECO101')
  assert.equal(b5, 'Demand and Supply Analysis')
  assert.deepEqual(buttons('ECO101'), [b1, b2, b3, b4, [b5], [b5], [b5], b6, b7, b8])
})

test('BUA 101: topic 7 also opens Organization and Teamwork, and topic 10 has no button', () => {
  const [b1, b2, b3, b4, b5, b6, b7, b8, b9, b10] = bankTopics('BUA101')
  assert.deepEqual([b8, b9, b10], ['Organization and Teamwork', 'Production Systems', 'Employee Motivation'])
  assert.deepEqual(buttons('BUA101'), [b1, b2, b3, b4, b5, b6, [b7, b8], b9, b10, []])
  assert.equal('practice' in guide('BUA101').notes[9].payload, false, 'topic 10 stores no practice list')
  // The second button rests on lesson 7.3, which teaches organising, structure and teams.
  assert.equal(guide('BUA101').notes[6].payload.lessons[2].title, 'The organising function: structure and teams')
})

test('ACC 121 has notes and theory questions but no practice button', () => {
  const plan = guide('ACC121')
  assert.equal(plan.notes.length, 11)
  assert.ok(plan.notes.every(note => !('practice' in note.payload)))
  assert.equal(banks.some(bank => bank.code === 'ACC121'), false, 'it has no bank')
})

test('four guides replace the notes their course publishes today; one also replaces the theory; nothing else is unpublished', () => {
  for (const plan of guides) {
    const today = manifest.items.filter(item => item.courseId === plan.courseId)
    const notes = today.filter(item => item.kind === 'note')
    const theory = today.filter(item => ['theory_question', 'model_answer', 'rubric'].includes(item.kind))
    assert.equal(notes.length, REPLACED[plan.code] ?? 0, `${plan.code}: notes replaced`)
    const replaced = plan.code === 'ACC-CM201' ? [...notes, ...theory] : notes
    assert.deepEqual(plan.retire.map(entry => entry.itemId).sort(), replaced.map(item => item.itemId).sort(), `${plan.code}: what it unpublishes`)
    assert.ok(plan.retire.every(entry => entry.revision === 1))
    // Theory the import does not replace stays published exactly as it is. Only ACC-CM201 had theory, and it is replaced.
    assert.deepEqual(plan.keep, [], `${plan.code}: nothing is kept`)
    assert.equal(theory.length > 0, plan.code === 'ACC-CM201', `${plan.code}: theory of its own`)
    const mine = new Set([...plan.notes, ...plan.theory, ...plan.theory.map(question => question.answer)].map(entry => entry.itemId))
    assert.ok(today.every(item => !mine.has(item.itemId)), `${plan.code}: no guide item reuses an existing identity`)
  }
  // ACC-CM201: ten topic notes and the ten calculator tricks go, and so do its twenty theory questions and their twenty
  // answers. The guide's eight questions replace them.
  const accounting = guide('ACC-CM201')
  const own = manifest.items.filter(item => item.courseId === accounting.courseId)
  const notes = own.filter(item => item.kind === 'note')
  assert.deepEqual([notes.filter(item => item.payload.noteType === 'topic_note').length,
    notes.filter(item => item.payload.noteType === 'calculator_trick').length], [10, 10])
  const questions = own.filter(item => item.kind === 'theory_question'), answers = own.filter(item => item.kind === 'model_answer')
  assert.deepEqual([questions.length, answers.length, own.filter(item => item.kind === 'rubric').length], [20, 20, 0])
  assert.deepEqual([accounting.retire.length, accounting.theory.length], [60, 8])
  assert.deepEqual(accounting.retired, { note: notes.map(item => item.sourceKey), theory_question: questions.map(item => item.sourceKey),
    model_answer: answers.map(item => item.sourceKey), rubric: [] })
  // The notes go first. Then each answer goes before its question, so that a rollback, which runs the list backwards,
  // republishes a question before the answer bound to it.
  const order = accounting.retire.map(entry => entry.itemId)
  assert.deepEqual(order.slice(0, 20).sort(), notes.map(item => item.itemId).sort())
  for (const answer of answers) {
    assert.ok(order.indexOf(answer.itemId) >= 20 && order.indexOf(answer.itemId) === order.indexOf(answer.parentItemId) - 1,
      `${answer.sourceKey} is unpublished just before its question`)
  }
  const byId = new Map(accounting.retire.map(entry => [entry.itemId, entry]))
  assert.ok(answers.every(answer => byId.get(answer.itemId).parentRevision === 1), 'an answer comes back bound to revision one of its question')
  assert.ok([...notes, ...questions].every(item => byId.get(item.itemId).parentRevision === null))
  // The other three replace notes only, and the document they store is unchanged by this rule.
  for (const code of ['BUA201', 'BUA205', 'ENT211']) {
    assert.deepEqual(guide(code).retired, { note: guide(code).before.note, theory_question: [], model_answer: [], rubric: [] }, code)
    assert.ok(guide(code).retire.every(entry => entry.parentRevision === null), code)
  }
  assert.equal('keep' in guideDocument(accounting), false, 'the stored document keeps nothing')
  assert.deepEqual(guides.filter(plan => plan.replacesTheory !== undefined).map(plan => [plan.code, plan.replacesTheory]), [['ACC-CM201', 20]])
})

const EXAMINABLE = 'Every topic is examinable.'
const EXAMINABLE_WITH_CALCULATOR = 'Every topic is examinable. Work through every worked example with a calculator.'
const AMS101_EXAM = 'The exam is mostly objective (CBT). Be ready for some theory questions too, where you define, list and explain.'
// The overview text of each of the 14 courses that had no overview, as decided.
const OVERVIEW_TEXTS = { ACC101: EXAMINABLE, ACC121: EXAMINABLE, ACS101: EXAMINABLE, AMS101: AMS101_EXAM, BUA101: EXAMINABLE, ECO101: EXAMINABLE,
  'FIN-CM209': EXAMINABLE, FIN101: EXAMINABLE, 'LAG-ACS209': EXAMINABLE_WITH_CALCULATOR, 'LAG-ACS213': EXAMINABLE_WITH_CALCULATOR,
  'LAG-BUA111': EXAMINABLE, 'LAG-BUA123': EXAMINABLE, 'LAG-BUA125': EXAMINABLE, PUL101: EXAMINABLE }

test('an overview gains its outcomes and how the course is assessed; a course without one gets one', () => {
  assert.deepEqual(Object.keys(OVERVIEW_TEXTS).sort(), [...CREATED_FOR_BANK, 'ACC121'].sort())
  for (const plan of guides) {
    const { overview } = plan
    // What the guide says under "How you are assessed", after the approved copy changes.
    const written = assessmentLines(plan.code, readGuide(plan.code).cover.assessment)
    assert.ok(overview.after.outcomes.length >= 7 && overview.after.assessment.length >= 1, `${plan.code}: both lists`)
    assert.doesNotMatch(JSON.stringify(overview.after), /this guide|Study Guide|How to use|Read all|By the end of this course/i, `${plan.code}: nothing about the guide`)
    if (plan.code in OVERVIEW_TEXTS) {
      // No overview today: the new one's text is the course's examinable line, which then leaves the assessment list.
      const text = OVERVIEW_TEXTS[plan.code]
      assert.equal(overview.create, true, `${plan.code}: a new overview`)
      assert.deepEqual(Object.keys(overview.after), ['title', 'body', 'outcomes', 'assessment'])
      assert.equal(overview.after.body, text, `${plan.code}: overview text`)
      assert.equal(written.filter(line => line === text).length, 1, `${plan.code}: the text is one of the guide's assessment lines`)
      assert.deepEqual(overview.after.assessment, written.filter(line => line !== text), `${plan.code}: the other assessment lines, in order`)
      assert.equal(JSON.stringify(overview.after).split(text).length - 1, 1, `${plan.code}: the line shows once`)
      assert.equal(manifest.items.some(item => item.courseId === plan.courseId), false, `${plan.code}: no repository content today`)
    } else {
      // A repository course: the corrected overview (revision two) with the two lists added and nothing else changed.
      const corrected = revisions.find(row => row.itemId === overview.itemId)
      assert.ok(corrected, `${plan.code}: its overview was corrected`)
      assert.deepEqual(overview.before, corrected.after)
      const { outcomes, assessment, ...rest } = overview.after
      assert.deepEqual(rest, overview.before, `${plan.code}: the rest of the overview is unchanged`)
      assert.deepEqual(assessment, written, `${plan.code}: every assessment line, the examinable one included`)
      assert.equal(overview.beforeRevision, 2)
    }
  }
  assert.equal(guide('ACC101').overview.after.title, 'Introduction to Financial Accounting I')
  assert.equal(guide('ACC121').overview.after.title, 'Introduction to Cost Accounting')
  // AMS 101's guide has no examinable line, so its line about the exam is the overview text.
  assert.equal(assessmentLines('AMS101', readGuide('AMS101').cover.assessment).includes(EXAMINABLE), false)
  assert.equal(guide('AMS101').overview.after.assessment.length, 3)
})

test('the assessment lines: every topic is examinable, with the calculator line for the two statistics courses', () => {
  for (const plan of guides) {
    const shown = [plan.overview.after.body, ...plan.overview.after.assessment]
    if (plan.code === 'LAG-ACS209' || plan.code === 'LAG-ACS213') assert.ok(shown.includes(EXAMINABLE_WITH_CALCULATOR), plan.code)
    else if (plan.code !== 'AMS101') assert.ok(shown.includes(EXAMINABLE), plan.code)
    assert.ok(plan.overview.after.assessment.every(line => !/\bguide\b|Read all/i.test(line)), plan.code)
  }
  // A course that already had an overview keeps its own text, and the examinable line is in its assessment list.
  for (const code of ['GST111', 'ACC-CM201', 'BUA201', 'BUA205', 'ENT211']) assert.ok(guide(code).overview.after.assessment.includes(EXAMINABLE), code)
  // FIN-CM209's line about banking rules and figures changing is dropped; its other lines stay.
  assert.doesNotMatch(JSON.stringify(guide('FIN-CM209').overview.after), /Banking rules and figures change/)
  assert.equal(guide('FIN-CM209').overview.after.assessment.length, 1)
  // LAG-ACS209 topic 3 keeps "remember this guide": there it means a rule of thumb.
  assert.match(JSON.stringify(guide('LAG-ACS209').notes[2].payload), /remember this guide/)
})

test('ACC 121 gets its course: the catalogue course for Insurance and Actuarial Science, 100 level, second semester', () => {
  const plan = guide('ACC121')
  assert.deepEqual(guideDocument(plan).course, { contentKey: 'introduction-cost-accounting', titles: ['Introduction to Cost Accounting'],
    level: '100-level', semesters: ['second-semester'] })
  assert.deepEqual(guides.filter(entry => entry.created).map(entry => entry.code), ['ACC121'], 'no other guide creates a course')
  assert.equal(manifest.courses.some(course => course.contentKey === plan.contentKey || course.slug === plan.slug), false)
  // The app lists it from the generated module, with identity only: no units, overview or description are invented.
  const module = fs.readFileSync(path.join(root, 'lib/data/study-guide-courses.ts'), 'utf8')
  assert.equal(module, coursesModule(guides))
  assert.match(module, /id: "guide-ACC121", contentKey: "introduction-cost-accounting", slug: "introduction-cost-accounting", code: "ACC121",\n {4}title: "Introduction to Cost Accounting", level: 100, semester: 2, textbooks: \[\], topics: \[\], examFocus: \[\], resources: \[\] \}/)
  assert.doesNotMatch(module, /credits|overview|tagline/)
  const { courses } = require(path.join(root, 'lib/data/courses.ts'))
  const { getQuizByCourseSlug, getQuizConfigurationByCourseSlug } = require(path.join(root, 'lib/data/quizzes.ts'))
  const listed = courses.filter(course => course.code === 'ACC121')
  assert.deepEqual(listed.map(course => [course.id, course.slug, course.title, course.level, course.semester, course.credits]),
    [['guide-ACC121', 'introduction-cost-accounting', 'Introduction to Cost Accounting', 100, 2, undefined]], 'the course list holds it once')
  assert.equal(new Set(courses.map(course => course.slug)).size, courses.length, 'no slug is listed twice')
  assert.deepEqual([getQuizByCourseSlug('introduction-cost-accounting') ?? null, getQuizConfigurationByCourseSlug('introduction-cost-accounting') ?? null],
    [null, null], 'it has no practice settings')
  // The catalogue seed offers ACC121 to both departments in the second semester of 100 level.
  const catalogue = fs.readFileSync(path.join(root, 'supabase/migrations/20260930100000_master_course_catalog_v1_1.sql'), 'utf8')
  assert.match(catalogue, /\('ACC121', 'Introduction to Cost Accounting', 'actuarial-science', '100-level', 'second-semester'\)/)
})

test('each import is its own migration, after the newest on origin, in statements the CLI takes quickly', () => {
  const directory = path.join(root, 'supabase/migrations')
  const later = guides.slice(1)
  assert.deepEqual(later.map(plan => plan.migration), [...later.map(plan => plan.migration)].sort(), 'in code order')
  for (const plan of later) {
    // After the function they use, which is after 20261112130000, the newest migration on develop.
    assert.ok(plan.migration > IMPORTS_MIGRATION && IMPORTS_MIGRATION > '20261112130000', plan.migration)
    const sql = fs.readFileSync(path.join(directory, plan.migration), 'utf8')
    assert.equal(sql, migrationSql(plan), `${plan.migration} is what the generator writes`)
    const statements = sql.split('\n').filter(line => line && !line.startsWith('--'))
    const text = JSON.stringify(guideDocument(plan))
    const chunks = statements.slice(1, -1).map(statement => /\$study_guide\$([\s\S]*)\$study_guide\$\);$/.exec(statement)[1])
    assert.equal(chunks.join(''), text, `${plan.code}: the chunks are the document`)
    assert.match(statements[0], new RegExp(`values \\('${plan.guide}', ${chunks.length}, '${crypto.createHash('sha256').update(text).digest('hex')}'\\);$`))
    assert.equal(statements.at(-1), `select private.study_guide('${plan.guide}', 'apply');`)
    for (const statement of statements) {
      assert.ok(statement.length <= 8000 && Buffer.byteLength(statement) <= 8000, `${plan.code}: a statement over 8 KB`)
    }
    assert.equal(guideDocument(plan).actor, GUIDE_ACTOR)
  }
  const names = fs.readdirSync(directory).filter(name => /_study_guide_/.test(name)).sort()
  assert.deepEqual(names, ['20261112110000_study_guide_notes.sql', '20261112120000_study_guide_gst111.sql', IMPORTS_MIGRATION,
    ...later.map(plan => plan.migration), ...[...GUIDE_COPIES.map(entry => entry.migration), ...laterGuides.map(plan => plan.migration),
      GUIDE_UPDATE_MIGRATION, ...GUIDE_REPLACEMENTS.map(entry => entry.migration),
      require('./final-pack.cjs').FINAL_PACK_GUIDE_MIGRATION, require('./pack-1dec.cjs').PACK_1DEC_GUIDE_MIGRATION,
      // LAG-PRM109's copy of LAG-BUA111's guide, planned with part A of the 13 Dec update, which it follows.
      require('../update-13dec-a-config.cjs').LAG_PRM109.guideMigration].sort()],
  'no other study guide migration exists')
  assert.deepEqual(GUIDE_IMPORTS.map(entry => entry.migration), [...guides, ...laterGuides].map(plan => plan.migration))
})

test('the copies: BUA203, LAG-BUA210, FIN-CM101, ACS213, FIN313 and ACS317 publish their sources\' notes exactly, on their own courses', () => {
  const { uuidV5 } = require('../source-manifest.cjs')
  const { OWNER_RULE_MIGRATION } = require('../owner-rule.cjs')
  const { guideCopyPlans } = require('../study-guides.cjs')
  const built = buildImports(manifest)
  // The first copies; a copy's revision (29 Nov 2026) copies no guide.
  const copies = [...built.copies, ...built.later.filter(plan => plan.copyOf && !plan.revises)]
  // ACS-CM207's copy, made after the final pack, takes ACS207's notes as they publish then (the next test).
  const plans = guideCopyPlans([...guides, ...laterGuides], copies, manifest,
    { entries: GUIDE_COPIES.filter(entry => entry.code !== 'ACS-CM207') })
  assert.deepEqual(plans.map(plan => [plan.code, plan.copyOf, plan.slug, plan.notes.length, plan.newCourse ?? false]),
    [['BUA203', 'LAG-ACS209', 'business-statistics', 8, false], ['LAG-BUA210', 'LAG-ACS213', 'business-mathematics', 10, false],
      ['FIN-CM101', 'FIN101', 'introduction-finance-fin-cm101', 7, true], ['ACS213', 'LAG-ACS213', 'mathematics-business-acs213', 10, true],
      ['FIN313', 'FIN-CM313', 'financial-management-fin313', 14, true], ['ACS317', 'LAG-ACS317', 'business-statistics-2', 10, true]])
  for (const plan of plans) {
    const source = guide(plan.copyOf)
    // Each note is its source's, in the same place, but for the link to the source's theory question, which the owner
    // content rule withdrew: a guide imported after the rule has none.
    const withoutTheory = payload => Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'theory'))
    assert.deepEqual(plan.notes.map(note => [note.sourceKey, note.position, note.payload]),
      source.notes.map(note => [note.sourceKey, note.position, withoutTheory(note.payload)]), plan.code)
    assert.ok(source.notes.every(note => 'theory' in note.payload === source.migration < OWNER_RULE_MIGRATION)
      && plan.notes.every(note => !('theory' in note.payload)))
    assert.ok(plan.notes.every(note => note.itemId === uuidV5(`${plan.courseId}|note|${note.sourceKey}`)), 'ids of its own course')
    assert.ok(plan.notes.every(note => !source.notes.some(row => row.itemId === note.itemId)))
    // Its practice buttons open its own bank copy's topics, which are the source bank's.
    const bank = copies.find(copy => copy.code === plan.code)
    assert.deepEqual(bank.bank.topics, bankTopics(plan.copyOf))
    assert.ok(plan.notes.every(note => (note.payload.practice ?? []).every(entry => bank.bank.topics.includes(entry.topic))))
    // No theory, no overview, nothing retired or kept, after the rule; the migration is what the generator writes.
    assert.deepEqual([plan.theory, plan.overview, plan.retire, plan.keep], [[], null, [], []])
    assert.ok(!('overview' in guideDocument(plan)) && plan.migration > OWNER_RULE_MIGRATION)
    assert.equal(fs.readFileSync(path.join(root, 'supabase/migrations', plan.migration), 'utf8'), migrationSql(plan))
  }
})

test('ACS-CM207 publishes ACS207\'s guide topics as ACS207 publishes them after the final pack, on its own course', () => {
  const { uuidV5 } = require('../source-manifest.cjs')
  const layers = require('../layers.cjs').contentLayers(manifest)
  const copy = layers.laterGuideCopies.find(plan => plan.code === 'ACS-CM207')
  const source = layers.laterGuidesNow.find(plan => plan.code === 'ACS207')
  assert.ok(copy && source && copy.newCourse && copy.slug === 'economics-insurance-acs-cm207' && copy.copyOf === 'ACS207')
  // Each note is ACS207's note exactly as it publishes now, in the same place: her final pack (30 Nov 2026) rewrote four of
  // its eight topics, so those four are not the notes ACS207's guide first published.
  assert.deepEqual(copy.notes.map(note => [note.sourceKey, note.position, note.payload]),
    source.notes.map(note => [note.sourceKey, note.position, note.payload]))
  const imported = guide('ACS207')
  assert.deepEqual(copy.notes.filter((note, index) => JSON.stringify(note.payload) !== JSON.stringify(imported.notes[index].payload))
    .map(note => note.position), [1, 2, 3, 6])
  assert.ok(copy.notes.every(note => note.itemId === uuidV5(`${copy.courseId}|note|${note.sourceKey}`) && !('theory' in note.payload)))
  // Its buttons open its own bank copy's topics, which are ACS207's; no theory, no overview, nothing retired or kept.
  const bank = buildImports(manifest).later.find(plan => plan.code === 'ACS-CM207')
  assert.ok(bank.courseId === copy.courseId && copy.notes.every(note => (note.payload.practice ?? [])
    .every(entry => bank.sections.includes(entry.topic))))
  assert.deepEqual([copy.theory, copy.overview, copy.retire, copy.keep], [[], null, [], []])
  assert.equal(fs.readFileSync(path.join(root, 'supabase/migrations', copy.migration), 'utf8'), migrationSql(copy))
})

test('Ready Materials batch 2: nine guides after the owner content rule, on the courses their banks created', () => {
  const { OWNER_RULE_MIGRATION } = require('../owner-rule.cjs')
  const { OVERVIEW_TEXT } = require('../study-guides.cjs')
  const directory = path.join(root, 'supabase/migrations')
  const laterGuides = require('../layers.cjs').contentLayers(manifest).laterGuides.filter(plan => plan.migration < '20261129102000')
  assert.deepEqual(laterGuides.map(plan => [plan.code, plan.slug, plan.notes.length]), [
    ['ACC-CM203', 'corporate-governance-accounting-ethics', 8], ['ACS207', 'economics-insurance', 8], ['INS-CM201', 'law-tort', 8],
    ['INS-CM203', 'life-assurance', 10], ['INS-CM205', 'insurance-broking', 6], ['LAG-EHR111', 'labour-history', 6],
    ['LAG-EHR113', 'principles-economics', 10], ['LAG-EHR213', 'international-labour-institutions', 5],
    ['TAX-CM313', 'business-law-1-mercantile-law', 8]])
  const copies = GUIDE_COPIES.map(entry => entry.migration).sort()
  for (const plan of laterGuides) {
    const bank = later.find(entry => entry.code === plan.code)
    // Its bank created the course, and it follows the rule, the copies and its bank.
    assert.ok(bank.shell && bank.courseId === plan.courseId && !plan.created, `${plan.code}: on the course its bank created`)
    assert.ok(plan.migration > OWNER_RULE_MIGRATION && plan.migration > copies.filter(name => name < '20261129').at(-1)
      && plan.migration > bank.migration, plan.code)
    // No theory question and no theory link, though the source has a theory section in every topic.
    assert.deepEqual(plan.theory, [], plan.code)
    assert.ok(readGuide(plan.code).topics.every(topic => topic.theory), `${plan.code}: its source still has its theory sections`)
    assert.ok(plan.notes.every(note => !('theory' in note.payload)), plan.code)
    // Each topic opens its bank's topic of the same number and name, with one "Practise this topic" button.
    assert.deepEqual(buttons(plan.code), plan.notes.map(note => note.payload.title), plan.code)
    assert.deepEqual(bankTopics(plan.code), plan.notes.map(note => note.payload.title), plan.code)
    // A new overview: the official title, the guide's line about the exam as its text, the outcomes and the other lines.
    const written = assessmentLines(plan.code, readGuide(plan.code).cover.assessment)
    assert.equal(plan.overview.create, true, plan.code)
    assert.equal(plan.overview.after.title, bank.course.title, plan.code)
    assert.equal(plan.overview.after.body, OVERVIEW_TEXT[plan.code], plan.code)
    assert.deepEqual(plan.overview.after.assessment, written.filter(line => line !== OVERVIEW_TEXT[plan.code]), plan.code)
    assert.deepEqual([plan.retire, plan.keep], [[], []], plan.code)
    assert.equal(fs.readFileSync(path.join(directory, plan.migration), 'utf8'), migrationSql(plan), plan.migration)
    const statements = fs.readFileSync(path.join(directory, plan.migration), 'utf8').split('\n').filter(line => line && !line.startsWith('--'))
    assert.ok(statements.every(statement => Buffer.byteLength(statement) <= 8000), `${plan.code}: statements under 8 KB`)
  }
  // AMS 101's line about the exam is the text of seven of the nine; ACS 207 and TAX 313 have their own.
  assert.equal(laterGuides.filter(plan => plan.overview.after.body === OVERVIEW_TEXT.AMS101).length, 7)
})

test('ENT211: its seven guide topics open the nine topics of its new bank, topic 7 the last three by name', () => {
  const { jsonbMd5 } = require('../owner-rule.cjs')
  const replacement = later.find(plan => plan.replaces)
  assert.equal(replacement.code, 'ENT211')
  const { relink } = replacement
  const notes = guide('ENT211').notes
  assert.deepEqual(relink.notes.map(note => note.itemId), notes.map(note => note.itemId), 'the guide\'s own notes, in topic order')
  assert.deepEqual(relink.notes.map(note => note.md5), notes.map(note => jsonbMd5(note.payload)), 'each as the guide published it')
  const topics = replacement.bank.topics
  assert.deepEqual(relink.notes.map(note => note.practice), [
    ...topics.slice(0, 6).map(topic => [{ topic, named: false }]),
    topics.slice(6).map(topic => ({ topic, named: true }))])
  // The buttons were the old bank's; nothing else in a note changes.
  assert.deepEqual(relink.notes.map(note => note.before), notes.map(note => note.payload.practice))
  assert.ok(relink.notes.every(note => note.before.every(entry => !topics.includes(entry.topic))), 'every old topic is retired')
  for (const [index, note] of relink.notes.entries()) {
    const { practice, ...rest } = note.payload
    assert.deepEqual(rest, Object.fromEntries(Object.entries(notes[index].payload).filter(([key]) => key !== 'practice')))
  }
})

test('Ready Materials batch 3 (28 Nov 2026) and INS305 (29 Nov): 26 guides after the owner content rule, each on its course\'s bank', () => {
  const { OWNER_RULE_MIGRATION } = require('../owner-rule.cjs')
  const { OVERVIEW_TEXT } = require('../study-guides.cjs')
  const directory = path.join(root, 'supabase/migrations')
  const batch = laterGuides.filter(plan => plan.migration > '20261129102000' && plan.migration < '20261129113000')
  assert.deepEqual(batch.map(plan => [plan.code, plan.notes.length]), [['AMS103', 10], ['ECO205', 13], ['EHR101', 10],
    ['EHR201', 11], ['EHR203', 11], ['EHR205', 11], ['EHR207', 10], ['FIN-CM215', 9], ['FIN-CM217', 10], ['INS101', 11],
    ['LAG-EHR210', 11], ['LAG-FIN203', 9], ['PRM101', 10], ['PRM201', 12], ['PRM203', 11], ['PRM205', 12], ['PRM207', 9],
    ['PUL-CM201', 8], ['TAX-CM211', 11], ['TAX-CM212', 11], ['TAX-CM213', 12], ['SOC101', 7], ['LAG-EHR121', 10],
    ['INS301', 12], ['INS303', 12], ['INS305', 12]])
  for (const plan of batch) {
    // On the course a bank created, before the rule (AMS103, INS101, SOC101) or in this batch; no theory, a new overview
    // whose text is the guide's line about the exam; the migration is what the generator writes.
    const bank = banks.find(entry => entry.code === plan.code && !entry.copyOf)
    assert.ok(bank.shell && bank.courseId === plan.courseId && !plan.created && plan.migration > bank.migration, plan.code)
    assert.ok(plan.migration > OWNER_RULE_MIGRATION && plan.theory.length === 0 && plan.notes.every(note => !('theory' in note.payload)))
    assert.equal(plan.overview.create, true, plan.code)
    assert.equal(plan.overview.after.body, OVERVIEW_TEXT[plan.code], plan.code)
    assert.deepEqual(plan.overview.after.assessment,
      assessmentLines(plan.code, readGuide(plan.code).cover.assessment).filter(line => line !== OVERVIEW_TEXT[plan.code]), plan.code)
    assert.equal(fs.readFileSync(path.join(directory, plan.migration), 'utf8'), migrationSql(plan), plan.migration)
  }
  // Each topic opens its bank's topic of the same number: by name, or (ECO205, LAG-EHR210) the bank's shorter name.
  for (const code of ['EHR101', 'EHR201', 'EHR203', 'EHR205', 'EHR207', 'FIN-CM215', 'FIN-CM217', 'LAG-FIN203', 'PRM101', 'PRM201',
    'PRM203', 'PRM205', 'PRM207', 'PUL-CM201', 'TAX-CM211', 'TAX-CM212', 'TAX-CM213', 'LAG-EHR121', 'INS301', 'INS303', 'INS305']) {
    assert.deepEqual(buttons(code), guide(code).notes.map(note => note.payload.title), code)
    assert.deepEqual(bankTopics(code), buttons(code), code)
  }
  for (const code of ['ECO205', 'LAG-EHR210']) assert.deepEqual(buttons(code), bankTopics(code), code)
  // AMS103, INS101 and SOC101 open their larger live banks, which the owner keeps for now (28 Nov 2026); AMS103's topic 10
  // has no bank topic, INS101's topic 5 opens two and its topics 8 and 9 share one.
  assert.deepEqual(buttons('AMS103'), [...bankTopics('AMS103'), []])
  assert.deepEqual(buttons('INS101'), ['Concept of risk and insurance', 'Scope and functions of insurance',
    'Historical development of insurance', 'Fire and marine insurance', ['Motor insurance', 'Life assurance'],
    'Liability and accident insurance', 'Group, social and pension insurance', ['Insurance contract and its principles'],
    ['Insurance contract and its principles'], 'Insurance company organisation and operation',
    'Insurance regulation and legislation in Nigeria'])
  // SOC101's 14 bank topics are lessons of its 7 guide topics; no lesson covers the bank's last topic.
  assert.deepEqual(buttons('SOC101'), [['Definition and scope of sociology', 'Emergence of sociology and founding fathers',
    'Sociology and other social sciences'], ['Status, role, society and culture', 'Culture contact, norms and values',
    'Introduction to sociological theories'], ['Social structure, institutions and groups',
    'Stratification, inequality, power and mobility'], 'Socialization and human behaviour', 'Research methods in sociology',
    'Social institutions and social change', ['Globalization and its impacts', 'Inequality, social justice, identity and diversity']])
  assert.deepEqual(bankTopics('SOC101').filter(topic => !buttons('SOC101').flat().includes(topic)),
    ['Understanding and managing social relationships'])
})

test('ENT211\'s bank revision: guide topics 2, 4, 5 and 7 each open the one topic of the same number, at revision three', () => {
  const { jsonbMd5 } = require('../owner-rule.cjs')
  const revision = later.find(plan => plan.revises && plan.code === 'ENT211')
  const replacement = later.find(plan => plan.replaces)
  const { relink } = revision
  assert.equal(relink.from, 2)
  assert.equal(relink.earlier, replacement)
  assert.deepEqual(relink.notes.map(note => note.position), [2, 4, 5, 7], 'topics 1, 3 and 6 keep their buttons')
  const byId = new Map(replacement.relink.notes.map(note => [note.itemId, note]))
  for (const note of relink.notes) {
    assert.equal(note.md5, jsonbMd5(byId.get(note.itemId).payload), 'the revision two the replacement published')
    assert.deepEqual(note.practice, [{ topic: revision.bank.topics[note.position - 1], named: false }])
    const { practice, ...rest } = note.payload
    assert.deepEqual(rest, Object.fromEntries(Object.entries(byId.get(note.itemId).payload).filter(([key]) => key !== 'practice')))
  }
  assert.deepEqual(revision.bank.topics, guide('ENT211').notes.map(note => note.payload.title), 'the guide\'s seven titles')
})

test('the guide updates (28 Nov 2026): nine overviews and the topics of three whole guides publish revision two', () => {
  const { guideUpdatePlans } = require('../guide-updates.cjs')
  const items = guideUpdatePlans([...guides, ...laterGuides])
  const count = (code, kind) => items.filter(item => item.code === code && item.kind === kind).length
  assert.deepEqual(['ACC-CM203', 'ECO101', 'INS-CM201', 'INS-CM203', 'INS-CM205', 'LAG-EHR111', 'LAG-EHR113', 'LAG-EHR213', 'PUL101']
    .map(code => [code, count(code, 'course_overview'), count(code, 'note')]), [['ACC-CM203', 1, 0], ['ECO101', 1, 10],
    ['INS-CM201', 1, 0], ['INS-CM203', 1, 0], ['INS-CM205', 1, 0], ['LAG-EHR111', 1, 6], ['LAG-EHR113', 1, 0], ['LAG-EHR213', 1, 0],
    ['PUL101', 1, 9]])
  for (const item of items) {
    if (item.kind === 'course_overview') {
      // Her new line about the exam as its text; the title is unchanged.
      assert.equal(item.after.body, 'The exam can come as multiple choice (objective/CBT), theory, or a mix of both. Your lecturer decides the format, so prepare for both.')
      assert.equal(item.after.title, item.before.title)
    } else {
      // A rebuilt topic keeps its title and buttons and links no theory question.
      assert.equal(item.after.title, item.before.title)
      assert.deepEqual(item.after.practice, item.before.practice)
      assert.ok(!('theory' in item.after))
    }
  }
  // INS-CM203's ninth outcome now names the laws.
  const lifeAssurance = items.find(item => item.code === 'INS-CM203')
  assert.match(lifeAssurance.after.outcomes[8], /Insurance Companies Act 1982/)
  assert.doesNotMatch(lifeAssurance.before.outcomes[8], /Insurance Companies Act 1982/)
})

test('Ready Materials batches 5 and 6 (29 Nov 2026): 19 guides, each on its course\'s last bank, each topic opening the bank topic of its number', () => {
  const { OWNER_RULE_MIGRATION } = require('../owner-rule.cjs')
  const { EXAM_LINE } = require('./updates.cjs')
  const directory = path.join(root, 'supabase/migrations')
  const batch = laterGuides.filter(plan => plan.migration > '20261129113000' && plan.migration < '20261130000000')
  assert.deepEqual(batch.map(plan => [plan.code, plan.notes.length]), [['LAG-ACS317', 10], ['LAG-FIN321', 14], ['LAG-FIN341', 14],
    ['LAG-FIN343', 14], ['FIN-CM303', 17], ['FIN-CM305', 15], ['FIN-CM313', 14], ['FIN-CM315', 13], ['FIN-CM317', 11],
    ['BUA303', 13], ['BUA310', 9], ['BUA319', 10], ['BUA321', 10], ['BUA305', 18], ['BUA323', 13], ['ACS-CM201', 14],
    ['ACS-CM203', 14], ['ACS-CM205', 14], ['INS307', 13]])
  for (const plan of batch) {
    // The course's last bank before the guide: its own new bank, or BUA305's revision of the bank on its course.
    const bank = banks.filter(entry => entry.code === plan.code && !entry.copyOf && entry.migration < plan.migration).at(-1)
    assert.ok(bank.courseId === plan.courseId && plan.migration > OWNER_RULE_MIGRATION && plan.theory.length === 0, plan.code)
    assert.deepEqual(plan.notes.map(note => (note.payload.practice ?? []).map(entry => [entry.topic, entry.named])),
      plan.notes.map(note => [[note.payload.title, false]]), `${plan.code}: one unnamed button, the topic's own`)
    assert.deepEqual(bank.sections ?? bank.bank.topics, plan.notes.map(note => note.payload.title), plan.code)
    assert.deepEqual([plan.overview.create, plan.overview.after.body], [true, EXAM_LINE], plan.code)
    assert.equal(fs.readFileSync(path.join(directory, plan.migration), 'utf8'), migrationSql(plan), plan.migration)
  }
  assert.equal(banks.find(entry => entry.migration === '20261129114800_official_bank_bua305_revision.sql').courseId, guide('BUA305').courseId)
  // The course shows the catalogue's title; a cover that adds the old code or a longer name is not shown (BUA305, BUA310,
  // BUA321, BUA323). BUA 323's "Every topic in this guide is examinable" loses "in this guide", as the other guides' did.
  assert.deepEqual(['BUA305', 'BUA310', 'BUA321', 'BUA323'].map(code => guide(code).overview.after.title),
    ['Financial Management', 'Production & Operation Management', 'Business Start-Up', 'Supply Chain Management'])
  assert.ok(guide('BUA323').overview.after.assessment.includes(
    'Every topic is examinable. Practise definitions, lists, differences, short calculations and Nigerian examples.'))
})

test('the merged banks (29 Nov 2026): each guide\'s buttons follow its bank\'s new topics one to one, from the revision each note publishes', () => {
  const { jsonbMd5 } = require('../owner-rule.cjs')
  const layers = require('../layers.cjs').contentLayers(manifest)
  // The revisions of 29 Nov 2026; FIN101's topic names and FIN-CM101's, which follow on 30 Nov, are tested below.
  const relinked = layers.later.filter(plan => plan.v2 && plan.migration < '20261130000000')
  const changed = Object.fromEntries(relinked.map(plan => [plan.code, (plan.relink?.notes ?? []).map(note => `${note.position}@${note.base}`)]))
  assert.deepEqual(changed, { SOC101: ['1@1', '2@1', '3@1', '4@1', '5@1', '6@1', '7@1'], 'ACC-CM201': ['1@1', '2@1', '5@1', '7@1'],
    ACC101: ['1@1', '2@1', '3@1', '4@1', '6@1', '7@1'], ACS101: ['4@1'], AMS103: ['2@1', '3@1', '5@1', '7@1', '9@1', '10@1'],
    ECO101: ['3@2', '4@2', '5@2', '6@2', '7@2', '8@2', '10@2'], ECO201: [], 'FIN-CM209': ['7@1', '14@1'], FIN101: ['2@1', '5@1'],
    'LAG-ACS209': [], INS101: ['1@1', '2@1', '3@1', '4@1', '5@1', '6@1', '7@1', '8@1', '9@1', '10@1', '11@1'], 'LAG-ACS213': ['4@1'],
    PUL101: ['1@2', '2@2', '6@2', '7@2'], BUA203: [], 'LAG-BUA210': ['4@1'], ACS213: ['4@1'], 'FIN-CM101': ['2@1', '5@1'], BUA305: [] })
  const all = [...layers.guidesNow, ...layers.laterGuidesNow, ...layers.guideCopiesNow, ...layers.laterGuideCopiesNow]
  for (const plan of relinked.filter(entry => entry.code !== 'ECO201' && entry.code !== 'BUA305')) {
    const now = all.find(entry => entry.courseId === plan.courseId)
    // Each topic opens the bank topic named as it is; FIN101's topic 5 also opens its "Financial Ratio Analysis". FIN101's
    // guide and FIN-CM101's copy publish the guide that took their place on 30 Nov 2026 (tested below).
    const expected = now.notes.map(note => note.payload.title === 'Financial Statement Analysis' && plan.sections.includes('Financial Ratio Analysis')
      ? [['Financial Statement Analysis', true], ['Financial Ratio Analysis', true]] : [[note.payload.title, false]])
    if (!now.replacedBy) {
      assert.ok(expected.flat().every(([topic]) => plan.sections.includes(topic)) && new Set(expected.flat().map(([topic]) => topic)).size
        === plan.sections.length, `${plan.code}: every topic of the bank has one button`)
      assert.deepEqual(now.notes.map(note => note.payload.practice.map(entry => [entry.topic, entry.named])), expected, plan.code)
    }
    // Each relinked note is its base revision with the new buttons, and nothing else changes.
    for (const note of plan.relink?.notes ?? []) {
      const { practice, ...rest } = note.payload
      // The md5 is the base revision's, which had the old buttons (AMS103's topic 10 had none, so no practice key).
      assert.equal(note.md5, jsonbMd5(note.before.length ? { ...rest, practice: note.before } : rest), `${plan.code} topic ${note.position}`)
      assert.deepEqual(practice, note.practice)
      assert.equal(note.revision, note.base + 1)
    }
  }
  // A guide topic whose title is its bank topic's needs no new revision (LAG-ACS209 and its BUA203 copy, eight topics each).
  assert.deepEqual(['LAG-ACS209', 'BUA203'].map(code => layers.later.find(plan => plan.v2 && plan.code === code).relink), [null, null])
})

test('the owner\'s guides of 30 Nov 2026: FIN101\'s 8 topics in place of its 7, FIN-CM101 following, and ECO201\'s first guide', () => {
  const { EXAM_LINE } = require('./updates.cjs')
  const { GUIDE_REPLACEMENT_ACTOR } = require('./replacements.cjs')
  const layers = require('../layers.cjs').contentLayers(manifest)
  const directory = path.join(root, 'supabase/migrations')
  // Her names for FIN101's topics 3, 4, 7 and 8 (official-banks/imports.cjs): the 7-topic guide's buttons follow them first.
  const names = layers.later.filter(plan => plan.topicNames
    || (plan.copyOf === 'FIN101' && layers.later.find(other => other.migration === plan.source)?.topicNames))
  assert.deepEqual(names.map(plan => [plan.code, (plan.relink?.notes ?? []).map(note => `${note.position}@${note.base}`)]),
    [['FIN101', ['3@1', '4@1', '6@1', '7@1']], ['FIN-CM101', ['3@1', '4@1', '6@1', '7@1']]])
  const herTopics = ['Overview of Finance', 'Objective of a Firm', 'Analysis of Risk in Financial Decision',
    'Foundation to Financial Mathematics', 'Financial Statement Analysis', 'Financial Ratio Analysis', 'Introduction to Financial Market',
    'Forms of a Business Firm']
  assert.deepEqual(names.map(plan => plan.sections), [herTopics, herTopics])
  assert.deepEqual(names[0].relink.notes.map(note => note.practice.map(entry => entry.topic)),
    [['Analysis of Risk in Financial Decision'], ['Foundation to Financial Mathematics'], ['Introduction to Financial Market'],
      ['Forms of a Business Firm']])
  // Then her 8-topic guide takes the 7-topic guide's place: its notes are new items, each topic opening the practice topic
  // of the same number (topic 6, Financial Ratio Analysis, its own); the 7 notes it replaces are retired at the revision
  // each publishes; the overview publishes her new line about the exam, her 8 outcomes and the rest of how it is assessed.
  const [fin, copy] = layers.replacements
  assert.deepEqual(layers.replacements.map(plan => [plan.code, plan.migration, plan.actor, plan.notes.length, plan.retire.map(row => row.revision)]), [
    ['FIN101', '20261130100200_study_guide_fin101_replacement.sql', GUIDE_REPLACEMENT_ACTOR, 8, [1, 2, 2, 2, 2, 2, 2]],
    ['FIN-CM101', '20261130100300_study_guide_fin_cm101_replacement.sql', GUIDE_REPLACEMENT_ACTOR, 8, [1, 2, 2, 2, 2, 2, 2]]])
  assert.deepEqual(fin.notes.map(note => [note.sourceKey, note.position, note.payload.title, note.payload.practice]),
    herTopics.map((title, index) => [`guide-2-topic:${index + 1}`, index + 1, title, [{ topic: title, named: false }]]))
  assert.ok(layers.replacements.every(plan => plan.theory.length === 0 && plan.notes.every(note => !('theory' in note.payload))))
  assert.deepEqual(fin.retire.map(row => row.itemId), guide('FIN101').notes.map(note => note.itemId))
  assert.deepEqual([fin.overview.before.body, fin.overview.after.title, fin.overview.after.body, fin.overview.after.outcomes.length,
    fin.overview.after.assessment], ['Every topic is examinable.', 'Introduction to Finance', EXAM_LINE, 8,
    ['Continuous assessment (tests and assignments) and a final exam.',
      'Expect calculations as well as definitions and explanations. Keep a calculator with you.',
      'You need at least 65% lecture attendance to sit the exam.']])
  // FIN-CM101's copy publishes FIN101's new notes exactly on its own course, with no overview.
  assert.deepEqual(copy.notes.map(note => [note.sourceKey, note.position, note.payload]), fin.notes.map(note => [note.sourceKey, note.position, note.payload]))
  assert.ok(copy.notes.every(note => !fin.notes.some(other => other.itemId === note.itemId)) && copy.overview === null)
  // The 7-topic guide's own import still reads the files it was written against (superseded/FIN101/), so its migration is
  // the one applied; what FIN101 publishes now is the replacement's.
  assert.deepEqual(guide('FIN101').notes.map(note => note.payload.title), ['Overview of Finance', 'Objective of a Firm',
    'Analysis of Risk in Financial Decisions', 'Foundation of Financial Mathematics', 'Financial Statement Analysis',
    'Introduction to Financial Markets', 'Forms of Business Firm'])
  assert.equal(readGuide('FIN101').topics.length, 7)
  assert.equal(readGuide('FIN101', false).topics.length, 8)
  assert.deepEqual(layers.guidesNow.find(plan => plan.code === 'FIN101').notes.map(note => note.payload.title), herTopics)
  for (const plan of layers.replacements) {
    assert.equal(fs.readFileSync(path.join(directory, plan.migration), 'utf8'), migrationSql(plan), plan.migration)
    assert.equal(guideDocument(plan).actor, GUIDE_REPLACEMENT_ACTOR)
  }
  // ECO201's first guide: its 12 topics are its bank's 12, by number and name, on the course its bank created.
  const eco = guide('ECO201')
  const ecoBank = banks.filter(plan => plan.code === 'ECO201').at(-1)
  assert.deepEqual([eco.migration, eco.notes.length, eco.theory.length, eco.overview.create], ['20261130100400_study_guide_eco201.sql', 12, 0, true])
  assert.deepEqual(eco.notes.map(note => [note.payload.title, note.payload.practice]), ecoBank.sections.map(title => [title, [{ topic: title, named: false }]]))
  assert.deepEqual([eco.overview.after.title, eco.overview.after.body, eco.overview.after.outcomes.length, eco.overview.after.assessment],
    ['Introduction to Microeconomics', EXAM_LINE, 12, ['Continuous assessment (tests and assignments): 30 marks.', 'Final exam: 70 marks.',
      'Keep a calculator with you.', 'You need at least 65% lecture attendance to sit the exam.']])
  assert.equal(fs.readFileSync(path.join(directory, eco.migration), 'utf8'), migrationSql(eco), eco.migration)
})

test('the owner\'s final pack (30 Nov 2026): four new guides, and each topic and home page she changed publishes its next revision', () => {
  const { EXAM_LINE } = require('./updates.cjs')
  const { FINAL_PACK_UPDATES } = require('./final-pack.cjs')
  const layers = require('../layers.cjs').contentLayers(manifest)
  // BUA313, LAG-EHR215 and ECO203 on the courses their banks created, each with an overview of her line about the exam; LAG-BUA221
  // on consumer-behaviour, which the owner content rule emptied: its topics are the course's notes, and it creates no overview.
  const bankOf = code => banks.filter(plan => plan.code === code).at(-1)
  for (const [code, topics] of [['BUA313', 10], ['LAG-EHR215', 13], ['ECO203', 11], ['LAG-BUA221', 8]]) {
    const plan = guide(code)
    assert.ok(plan.migration > '20261130123100' && plan.theory.length === 0 && plan.retire.length === 0, code)
    assert.deepEqual(plan.notes.map(note => [note.payload.title, note.payload.practice]),
      (bankOf(code).sections ?? bankOf(code).bank.topics).map(title => [title, [{ topic: title, named: false }]]), `${code}: each topic opens its bank topic of the same number`)
    assert.equal(plan.notes.length, topics)
    if (code === 'LAG-BUA221') assert.ok(plan.onEmptied && plan.overview === null && plan.slug === 'consumer-behaviour')
    else assert.ok(plan.overview.create && plan.overview.after.body === EXAM_LINE && plan.created === null, code)
  }
  // Her changed files: every changed topic's note and every changed home page's overview publishes the revision after the one
  // it publishes, built from her current file; 8 files change only their theory question or code formatting, which a note
  // does not show. The copies follow their sources.
  const { items, unchanged } = layers.finalPack
  assert.equal(items.length, 145)
  // Five changed home pages, and LAG-BUA221's, which publishes the overview the owner content rule withdrew (owner, 1 Dec 2026).
  assert.deepEqual([items.filter(item => item.kind === 'note' && !item.copyOf).length, items.filter(item => item.copyOf).length,
    items.filter(item => item.kind === 'course_overview').length, items.filter(item => item.withdrawn).length], [122, 17, 6, 1])
  assert.deepEqual(unchanged, ['FIN-CM215 T5.md', 'INS301 T4.md', 'INS301 T11.md', 'INS301 T12.md', 'INS305 T1.md', 'INS305 T5.md',
    'INS305 T9.md', 'TAX-CM313 T2.md'])
  const files = Object.entries(FINAL_PACK_UPDATES).flatMap(([code, names]) => names.map(name => `${code} ${name}`))
  assert.equal(files.length, 135)
  for (const item of items.filter(entry => entry.kind === 'note')) {
    assert.ok(item.after.title === item.before.title && JSON.stringify(item.after.practice) === JSON.stringify(item.before.practice)
      && !('theory' in item.after), `${item.code} ${item.sourceKey}: same title and buttons, no theory link`)
  }
  for (const item of items.filter(entry => entry.kind === 'course_overview')) {
    assert.ok(item.base === (item.withdrawn ? 2 : 1) && item.after.body === EXAM_LINE && item.after.title === item.before.title, `${item.code}: overview`)
  }
  const withdrawn = items.find(item => item.withdrawn)
  assert.deepEqual([withdrawn.code, withdrawn.after.outcomes.length > 0, withdrawn.after.assessment.length > 0], ['LAG-BUA221', true, true])
  assert.deepEqual(items.filter(item => item.base > 1).map(item => `${item.code} ${item.sourceKey}@${item.base}`).sort(),
    ['ECO101 guide-topic:7@3', 'LAG-BUA221 course-overview@2', 'PUL101 guide-topic:8@2'])
  assert.deepEqual(layers.finalPack.relinks.map(plan => plan.code), ['ECO101'])
  assert.equal(layers.finalPack.updated, true)
})

test('her pack of 1 Dec 2026: each topic she changed in 13 guides on the site publishes its next revision, nothing else', () => {
  const { PACK_1DEC_UPDATES } = require('./pack-1dec.cjs')
  const layers = require('../layers.cjs').contentLayers(manifest)
  const { items, unchanged } = layers.pack1Dec
  const files = Object.entries(PACK_1DEC_UPDATES).flatMap(([code, names]) => names.map(name => `${code} ${name}`))
  assert.equal(files.length, 78)
  // 76 notes; ACS-CM205's T9 and T14 change only what a note does not show. No home page changes, and no copy follows.
  assert.equal(items.length, 76)
  assert.ok(items.every(item => item.kind === 'note' && !item.copyOf))
  assert.deepEqual(unchanged, ['ACS-CM205 T9.md', 'ACS-CM205 T14.md'])
  assert.deepEqual(items.map(item => `${item.code} T${item.position}.md`).sort(), files.filter(file => !unchanged.includes(file)).sort())
  for (const item of items) {
    assert.ok(item.after.title === item.before.title && JSON.stringify(item.after.practice) === JSON.stringify(item.before.practice)
      && !('theory' in item.after) && JSON.stringify(item.after) !== JSON.stringify(item.before),
      `${item.code} ${item.sourceKey}: her new text, same title and buttons, no theory link`)
  }
  // Each from the revision it publishes after every earlier layer: PUL101's notes were rewritten by the 28 Nov updates, and
  // T1, T2 and T7 then relinked by its merged bank (29 Nov); LAG-FIN341's T11 and T14 were rewritten by the final pack. The
  // rest are at one.
  assert.deepEqual(items.filter(item => item.base > 1).map(item => `${item.code} ${item.sourceKey}@${item.base}`).sort(), [
    'LAG-FIN341 guide-topic:11@2', 'LAG-FIN341 guide-topic:14@2', 'PUL101 guide-topic:1@3', 'PUL101 guide-topic:2@3',
    'PUL101 guide-topic:3@2', 'PUL101 guide-topic:4@2', 'PUL101 guide-topic:5@2', 'PUL101 guide-topic:7@3', 'PUL101 guide-topic:9@2'])
  // PUL101's merged bank relinked T1, T2, T6 and T7, none of which the final pack changed, so its test reruns that relink.
  assert.deepEqual(layers.pack1Dec.relinks.map(plan => [plan.code, plan.relink.notes.map(note => note.position)]), [['PUL101', [1, 2, 6, 7]]])
  assert.deepEqual(layers.pack1Dec.rerunRelinks.map(plan => plan.code), ['PUL101'])
  assert.equal(layers.pack1Dec.updated, true)
  assert.deepEqual([...layers.pack1Dec.again.values()], [3, 3])
  // Every guide it changes whose items publish their import's revision reruns once it is rolled back.
  assert.deepEqual(layers.pack1Dec.clean.map(plan => plan.code).sort(), ['ACS-CM201', 'ACS-CM205', 'ECO205', 'EHR201', 'EHR203',
    'EHR207', 'PUL-CM201', 'TAX-CM211', 'TAX-CM212', 'TAX-CM213'])
})
