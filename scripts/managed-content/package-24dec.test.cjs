// scripts/managed-content/package-24dec.test.cjs — The rules the owner's package of 24 Dec 2026 is imported by: a question is found by
// its text, only a change she records is taken, nothing leaves the site, and her guides change layout and no word.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { COURSES, ENGINE_MIGRATION, PACKAGE, migrationFor } = require('./package-24dec-config.cjs')
const { SHAPES, SOURCE, decoded, readCourse, sourceFile, sourceOutputs } = require('./package-24dec-import.cjs')
const { readHome, readTopic, topicLayout } = require('./package-24dec-layout.cjs')
const { isRecorded, matchQuestions, namesId, takeChanges } = require('./package-24dec-match.cjs')
const { allReviewed } = require('./package-24dec.cjs')
const { UNDO, withUndo } = require('./package-24dec-tests.cjs')

const MIGRATIONS = path.resolve(__dirname, '../../supabase/migrations')
const question = (id, prompt, extra = {}) => ({ id, payload: { prompt, options: ['one', 'two', 'three', 'four'], correctOption: 1, section: 'Topic', explanation: `Why ${prompt}`, ...extra } })
const match = (live, hers, changes = [], rest = {}) => matchQuestions({ code: 'X', live, hers, changes, ...rest })

test('a question is matched by its text, whatever its id; a placeholder must match exactly one', () => {
  const live = [question('X-1', 'What is a wage?'), question('X-2', 'What is a union?')]
  assert.deepEqual(match(live, [question('LIVE-ROW-9', 'What is a  union?'), question('X-1', 'What is a wage?')]).matched.map(row => [row.hers.id, row.live.id]),
    [['LIVE-ROW-9', 'X-2'], ['X-1', 'X-1']])
  assert.throws(() => match(live, [question('LIVE-ROW-1', 'What is a strike?')]), /no live question has its text/)
  assert.throws(() => match([...live, question('X-3', 'What is a union?')], [question('LIVE-ROW-1', 'What is a union?')]), /2 live questions have this text/)
})

test('an id that is another question on the site stops the build, unless the course says which question it is', () => {
  const live = [question('X-1', 'What is a wage?'), question('X-2', 'What is a union?')]
  const other = question('X-1', 'Which law governs strikes?', { options: ['a', 'b', 'c', 'd'] })
  assert.throws(() => match(live, [other]), /X-1: this id is another question on the site/)
  assert.throws(() => match(live, [question('X-1', 'What is a union?')]), /this question is X-2 on the site, where her id is another question/)
  assert.throws(() => match(live, [question('X-7', 'What is a union?')]), /this question is X-2 on the site; say so in the course's renumbered map/)
  assert.deepEqual(match(live, [question('X-7', 'What is a union?')], [], { renumbered: { 'X-7': 'X-2' } }).matched[0].live.id, 'X-2')
})

test('a new question with an old stem is new; a live question her file leaves out is kept', () => {
  const live = [question('X-1', 'What is a wage?'), question('X-2', 'What is a union?')]
  const result = match(live, [question('X-1', 'What is a wage?'), question('X-9', 'What is a wage?', { options: ['a', 'b', 'c', 'd'] })])
  assert.deepEqual([result.added.map(row => row.id), result.missing.map(row => row.id)], [['X-9'], ['X-2']])
})

test('only what she records changes; every other difference stays as the site has it and is listed', () => {
  const live = question('X-1', 'In a firm with ₦5m of stock, what is the cost?')
  const hers = question('X-1', 'For the same firm, what is the cost?', { options: ['one', 'two only', 'three', 'four'], explanation: 'Because.' })
  const changes = [{ id: 'X-1', what_changed: 'option B', old: 'two', new: 'two only' }]
  const { payload, taken, listed } = takeChanges({ hers, live }, changes)
  assert.deepEqual([payload.prompt, payload.options, payload.explanation], [live.payload.prompt, ['one', 'two only', 'three', 'four'], live.payload.explanation])
  assert.deepEqual([taken, listed.map(row => row.field)], [['option B'], ['question', 'explanation']])
  assert.equal(takeChanges({ hers: live, live }, []).payload, live.payload, 'no change is the same payload')
})

test('no answer key changes without a record, and options in another order are listed', () => {
  const live = question('X-1', 'What is a wage?')
  const key = takeChanges({ hers: question('X-1', 'What is a wage?', { correctOption: 2 }), live }, [])
  assert.deepEqual([key.payload.correctOption, key.listed.map(row => row.field)], [1, ['answer']])
  const order = takeChanges({ hers: question('X-1', 'What is a wage?', { options: ['two', 'one', 'three', 'four'], correctOption: 0 }), live }, [])
  assert.deepEqual([order.payload, order.listed.map(row => row.field)], [live.payload, ['order of the options']])
})

test('her records: an id alone, in a list or in a range; and a text is recorded only when they give exactly hers', () => {
  assert.ok(namesId('X313-001 to X313-200', 'X313-136') && namesId('X-1, X-2', 'X-2') && namesId('LIVE-ROW-28', 'LIVE-ROW-28'))
  assert.ok(!namesId('LIVE-ROW-280', 'LIVE-ROW-28') && !namesId('X313-001 to X313-200', 'X313-201') && !namesId('Y313-001 to Y313-200', 'X313-100'))
  const records = [{ from: 'edited', to: 'wrote' }, { from: '1954', to: '1955' }]
  assert.ok(isRecorded('They edited it (1954).', 'They wrote it (1955).', records))
  assert.ok(!isRecorded('They edited it (1954).', 'They wrote it (1955), twice.', records))
})

test('a line of the site\'s guide goes only once it has been read and named', () => {
  const gone = [{ page: 'topic 1', line: 'Pay is a price: the price of labour.' }]
  assert.throws(() => allReviewed({ code: 'X' }, gone), /lines of the site's guide would go/)
  allReviewed({ code: 'X', reviewed: ['Pay is a price'] }, gone)
  assert.throws(() => allReviewed({ code: 'X', reviewed: ['Pay is a price', 'Something else'] }, gone), /is reviewed and does not go/)
})

const TOPIC = `## Topic 2: Forms of Conflict

**What you must know:** The forms.

### Lesson 2.1: What they are

**Must know**

- One form.

### One-minute recap

- Forms.
`
test('a guide file changes layout and no word', () => {
  const nudge = '\n> **Practise this topic →** [[NUDGE:2]]\n'
  assert.equal(topicLayout(TOPIC, 'T2').source, TOPIC)
  assert.deepEqual(readTopic(TOPIC + nudge, 'T2').rules, ['practice link: the site draws its own'])
  assert.deepEqual(readTopic(TOPIC.replace('**What you must know:** ', ''), 'T2').rules, ['what you must know: labelled'])
  const answer = `${TOPIC}\n### Theory practice\n\n**Question:** Explain.\n\n**Model answer (outline):** Say why.\n${nudge}`
  const read = readTopic(answer, 'T2')
  assert.deepEqual([read.rules, read.theory.answerLabel], [['theory answer: its label'], '*Answer outline:*'])
  assert.equal(readTopic(`${TOPIC}\n### Theory question\n\nExplain two forms.\n${nudge}`, 'T2').theoryPrompt, 'Explain two forms.')
  assert.throws(() => topicLayout(`${TOPIC}\n> **Practise this topic →** [[NUDGE:3]]\n`, 'T2'), /this topic's practice link/)
  assert.throws(() => readTopic(`${TOPIC}\n### Quick check\n\n1. What?\n`, 'T2'), /unexpected section/)
})

test('a home page gives the fields the site shows, and names what it does not show', () => {
  const home = readHome(`# X 1 Study Guide by CampusIntell\n\n**X**\n\n## Course outline\n\n| Topic | Title |\n|---|---|\n| 1 | One |\n\n## Course outcomes\n\n1. Explain.\n
## How you are assessed\n\n- Continuous assessment.\n- The exam can be multiple choice or theory. Every topic in this guide is examinable.\n
## The law in this guide\n\n- These laws:\n    - **Labour Act**.\n- Laws change.\n\n## How to use this guide\n\n- Read.\n`, 'T0')
  assert.deepEqual(home, { titles: ['One'], body: 'The exam can be multiple choice or theory. Every topic is examinable.', outcomes: ['Explain.'],
    assessment: ['Continuous assessment.'], law: ['These laws:', 'Labour Act.', 'Laws change.'], notShown: ['How to use this guide'] })
  assert.throws(() => readHome('# X Study Guide by CampusIntell\n\n## Something new\n\n- a\n', 'T0'), /a section of a home page/)
})

test('the package is read only while it is hers, and its files only in their shape', () => {
  assert.match(PACKAGE.sha256, /^[0-9a-f]{64}$/)
  assert.throws(() => sourceOutputs(Buffer.from('another file')), /the package is the one the config names/)
  assert.throws(() => decoded(Buffer.from([0xff, 0xfe]), 'x'), TypeError)
  assert.throws(() => decoded(Buffer.from('a\u0000b'), 'x'), /a control character/)
  assert.throws(() => decoded(Buffer.from('write to someone@example.com'), 'x'), /an address that is not CampusIntell's/)
  const row = { id: 'X-1', topic: 'T', question: 'Q', options: { A: 'a', B: 'b' }, answer: 'A', explanation: 'E' }
  SHAPES.bank([row], 'x', { questions: 1 })
  for (const bad of [{ ...row, answer: 'C' }, { ...row, script: 'x' }, { ...row, options: { B: 'b', A: 'a' } }, { ...row, options: { A: 'a', B: 'a' } }, { ...row, question: ' ' }]) {
    assert.throws(() => SHAPES.bank([bad], 'x', { questions: 1 }), assert.AssertionError)
  }
})

test('the committed files are the ones the manifest lists, and every course reads', () => {
  const listed = fs.readFileSync(path.join(SOURCE, 'MANIFEST.csv'), 'utf8').trim().split('\n').slice(1).map(line => line.split(',')[0])
  const committed = fs.readdirSync(SOURCE, { recursive: true }).map(name => String(name).split(path.sep).join('/'))
    .filter(name => name !== 'MANIFEST.csv' && fs.statSync(path.join(SOURCE, name)).isFile())
  assert.deepEqual(committed.sort(), listed.slice().sort())
  for (const file of listed) assert.ok(sourceFile(file).length > 0, file)
  for (const course of COURSES.filter(row => !row.copyOf)) {
    const { bank, theory, guide } = readCourse(course.code)
    assert.deepEqual([bank.length, theory.length, guide.length - 1], [course.expected.questions, course.expected.theory, course.expected.topics], course.code)
  }
})

test('one migration a course, after the publisher, each naming its own course and no other', () => {
  const files = COURSES.map(migrationFor)
  assert.deepEqual(files, [...new Set(files)].sort())
  assert.ok(files.every(file => file > ENGINE_MIGRATION))
  for (const course of COURSES) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, migrationFor(course)), 'utf8')
    assert.deepEqual([...sql.matchAll(/^select private\.apply_package_course\('([a-z0-9_]+)', 'apply'\);$/gm)].map(row => row[1]),
      [migrationFor(course).slice(15, -4)], course.code)
    assert.doesNotMatch(sql.replace(/\$package_24dec\$[\s\S]*?\$package_24dec\$/g, ''), /\b(?:delete from|update|truncate|drop|alter)\b(?=\s+(?:public|private|table|function))/i, course.code)
  }
})

test('an earlier test gets the undo once, under its plan', () => {
  const once = withUndo('begin;\nselect no_plan();\nselect 1;\n', 'x')
  assert.equal(once, `begin;\nselect no_plan();\n${UNDO}\nselect 1;\n`)
  assert.equal(withUndo(once, 'x'), once)
  assert.throws(() => withUndo('begin;\n', 'x'), /one line opens its plan/)
})
