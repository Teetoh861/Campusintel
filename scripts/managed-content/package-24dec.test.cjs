// scripts/managed-content/package-24dec.test.cjs — The rules the owner's package of 24 Dec 2026 is imported by: a question is found by
// its text, only a change she records is taken, nothing leaves the site, and her guides change layout and no word.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { COURSES, ENGINE_MIGRATION, PACKAGE, RETIRE_MIGRATION, migrationFor } = require('./package-24dec-config.cjs')
const { SHAPES, SOURCE, decoded, readCourse, sourceFile, sourceOutputs } = require('./package-24dec-import.cjs')
const { numberedLines, readHome, readTopic, topicLayout, words } = require('./package-24dec-layout.cjs')
const { isRecorded, matchQuestions, namesId, takeChanges } = require('./package-24dec-match.cjs')
const { allReviewed, keepSiteLines, linesGone, sameCells, theoryPayloads } = require('./package-24dec.cjs')
const { courseDocument, engineSql, retireSql } = require('./package-24dec-sql.cjs')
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
  assert.throws(() => readTopic(`${TOPIC}\n### Further reading\n\n- A book.\n${nudge}`, 'T2'), /unexpected section/)
  assert.deepEqual(readTopic(`${TOPIC.replace('- One form.', '#### Two kinds\n\n- One form.')}${nudge}`, 'T2').lessons[0].mustKnow[0].text, [{ text: 'Two kinds', bold: true }])
})

// GST111 and GST212 as her files have them: every question of the quick check on one line (task 40).
const CHECKED = `## Topic 2: Listening

**What you must know**

- **Listening** is active.

### Lesson 2.1: The factors

**Must know**

- Three factors.

### Quick check

1. Define listening. 2. Name the three factors (e.g. noise)? 3. Say "why". 4. Give 2. or more reasons.

> **Practise this topic →** [[NUDGE:2]]
`
test('the questions of a quick check are a numbered list, one a line, and every word stays', () => {
  const topic = readTopic(CHECKED, 'T2'), questions = topic.recap[0].items.map(item => item.text.map(part => part.text).join(''))
  assert.deepEqual(questions, ['Define listening.', 'Name the three factors (e.g. noise)?', 'Say "why".', 'Give 2. or more reasons.'])
  assert.deepEqual([topic.format, topic.recapTitle, topic.recap[0].ordered, topic.introMore[0].type], ['sections', 'Quick check', true, 'list'])
  assert.equal(questions.map((question, index) => `${index + 1}. ${question}`).join(' '), CHECKED.split('### Quick check\n\n')[1].split('\n')[0])
  assert.deepEqual(words(topicLayout(CHECKED, 'T2').source), words(CHECKED).slice(0, words(topicLayout(CHECKED, 'T2').source).length))
  // A list that skips a number, or repeats one, is not split by guess.
  assert.deepEqual(numberedLines('1. One. 3. Three.', 'x'), ['1. One. 3. Three.'])
  assert.throws(() => numberedLines('1. One. 2. Two. 2. Again.', 'x'), /number 2 once/)
  // GST212 closes with a recap: the quick check is the section before it.
  const recap = readTopic(CHECKED.replace('\n> **Practise', '\n### One-minute recap\n\nIt is active.\n\n> **Practise'), 'T2')
  assert.deepEqual([recap.recapTitle, recap.lessons.at(-1).title, recap.lessons.at(-1).number], ['One-minute recap', 'Quick check', '2.2'])
})

test('every GST111 and GST212 topic on the site has its quick check as a list of questions', () => {
  for (const code of ['GST111', 'GST212']) {
    const course = COURSES.find(row => row.code === code), sql = fs.readFileSync(path.join(MIGRATIONS, migrationFor(course)), 'utf8')
    const doc = JSON.parse([...sql.matchAll(/\$package_24dec\$([\s\S]*?)\$package_24dec\$/g)].map(row => row[1]).join(''))
    const topics = doc.items.filter(item => item.kind === 'note').map(item => item.after)
    assert.equal(topics.length, course.expected.topics, code)
    for (const topic of topics) {
      const [list, ...rest] = topic.recapTitle === 'Quick check' ? topic.recap : topic.lessons.find(lesson => lesson.title.startsWith('Quick check')).mustKnow
      assert.ok(list.type === 'list' && list.ordered && list.items.length > 3 && !rest.length, `${code} topic ${topic.number}`)
      for (const item of list.items) assert.doesNotMatch(item.text.map(part => part.text).join(''), /[.?] \d+\. [A-Z]/, `${code} topic ${topic.number}: one question a line`)
    }
  }
})

test('a lesson or a line whose text on the site stays is the site\'s, and nothing else of hers changes', () => {
  const nudge = '\n> **Practise this topic →** [[NUDGE:2]]\n', two = TOPIC.replace('- One form.', '- One form (1971).\n- Another form.') + nudge
  const site = readTopic(two.replace('1971', '1970').replace('- Another form.', '- Another form of it.'), 'T2'), hers = readTopic(two, 'T2')
  assert.deepEqual(readTopic(two, 'T2', { 2.1: site.lessons[0] }).lessons, site.lessons)
  const kept = keepSiteLines({ code: 'X', siteLines: { 2.1: ['One form'] } }, hers, site)
  assert.deepEqual(kept.lessons[0].mustKnow[0].items.map(item => item.text[0].text), ['One form (1970).', 'Another form.'])
  assert.throws(() => keepSiteLines({ code: 'X', siteLines: { 2.1: ['Third form'] } }, hers, site), /one line on each side/)
  assert.throws(() => keepSiteLines({ code: 'X', siteLines: { 2.1: ['One form'] } }, hers, hers), /and another/)
})

test('a line that goes from a page is found, however it is spaced; a changed number or sign is another line', () => {
  const page = text => ({ body: text })
  assert.deepEqual(linesGone(page('Cost is  the price; 1. Pay it.'), page('Cost is the price, 1. Pay it.'), []), [])
  assert.deepEqual(linesGone(page('Slope = -2 at 1.5%'), page('Slope = -2 at 1.4%'), []), ['Slope = -2 at 1.5%'])
  assert.deepEqual(linesGone(page('MR = 100 - 10Q'), page('MR = 100 10Q'), []), ['MR = 100 - 10Q'])
  assert.deepEqual(linesGone(page('Set up in 1992.'), page('Set up in 1991.'), [{ old: 'in 1992', new: 'in 1991' }]), [])
})

test('options in another order are taken only where she records it, and the answer stays the same option', () => {
  const live = question('X-1', 'What is a wage?'), hers = question('X-1', 'What is a wage?', { options: ['two', 'one', 'three', 'four'], correctOption: 0 })
  const said = [{ id: 'X-1', what_changed: 'option positions swapped', old: 'answer B', new: 'answer A (same correct option text)' }]
  const swapped = [{ id: 'X-1', what_changed: 'answer', old: 'B', new: 'A' }, { id: 'X-1', what_changed: 'option A', old: 'one', new: 'two' }, { id: 'X-1', what_changed: 'option B', old: 'two', new: 'one' }]
  for (const changes of [said, swapped]) assert.deepEqual([takeChanges({ hers, live }, changes).payload.options, takeChanges({ hers, live }, changes).payload.correctOption], [['two', 'one', 'three', 'four'], 0])
  const other = question('X-1', 'What is a wage?', { options: ['two', 'one', 'three', 'four'], correctOption: 1 })
  for (const changes of [said, swapped, swapped.slice(0, 2)]) assert.equal(takeChanges({ hers: other, live }, changes).payload, live.payload, 'another option marked')
  assert.equal(takeChanges({ hers, live }, swapped.slice(0, 2)).payload, live.payload, 'half a record')
})

test('her records in their other forms: JSON text, a numbered topic, a short text inside a longer one', () => {
  const live = question('X-1', 'What is a wage?', { section: 'Pay', options: ['a', 'b', 'c', 'All of these'], correctOption: 3, explanation: 'All three pay, so "All of these" is right. a wage is pay.' })
  const hers = question('X-1', 'What is a wage?', { section: 'Labour', options: ['a', 'b', 'c', 'a, b and c'], correctOption: 3, explanation: 'All three pay, so a, b and c is right. A wage is pay.' })
  const changes = [{ id: 'X-1', what_changed: 'option D', old: 'All of these', new: 'a, b and c' }, { id: 'X-1', what_changed: 'topic', old: '2. Pay', new: 'Labour' },
    { id: 'X-1', what_changed: 'explanation', old: 'so "All of these" is right', new: 'so a, b and c is right' }, { id: 'X-1', what_changed: 'explanation', old: "sentence(s) starting with lower-case 'a'", new: "capital 'A'" }]
  const { payload, listed } = takeChanges({ hers, live }, changes)
  assert.deepEqual([payload, listed], [hers.payload, []])
  const json = [{ id: 'X-1', what_changed: 'one version', old: '{"question": "What is a wage?"}', new: '{"question": "What is a wage now?"}' }]
  assert.equal(takeChanges({ hers: question('X-1', 'What is a wage now?'), live: question('X-1', 'What is a wage?') }, json).payload.prompt, 'What is a wage now?')
  // A change she only describes is taken where the config names it, and only there.
  const reworded = { hers: question('X-1', 'What is pay?'), live: question('X-1', 'What is a wage?', { explanation: 'Why What is pay?' }) }
  assert.deepEqual(takeChanges(reworded, [], { said: name => name === 'X-1 question' }).taken, ['question'])
})

test('a theory table keeps its cells, and a sub-part indented under a paragraph is a paragraph', () => {
  assert.throws(() => sameCells('Cash | 8,000 | ', 'Cash |  | 8,000', 'x'), /the cells of this row/)
  sameCells('Cash | 8,000 | ', 'Cash | 8,000 |  ', 'x')
  const row = { id: 'X-T001', topic: 'T', question: '(a) Find the interest:\n\n  (i) simple; (ii) compound. (15 marks)', marks: 15, model_answer: 'It is ₦5.', marking_points: ['Interest found (15 marks)'] }
  assert.equal(theoryPayloads(row, 'x').theory_question.prompt, '(a) Find the interest:\n\n(i) simple; (ii) compound. (15 marks)')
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
  // The publisher learns to take a topic off the site before the first course that does.
  assert.ok(COURSES.filter(course => (COURSES.find(row => row.code === course.copyOf) ?? course).retired).every(course => migrationFor(course) > RETIRE_MIGRATION))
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

test('the publisher that takes a topic off the site is the first one, with that and nothing else', () => {
  assert.equal(fs.readFileSync(path.join(MIGRATIONS, ENGINE_MIGRATION), 'utf8'), engineSql(), 'the first one is on the site and stays')
  const retire = retireSql(), lines = sql => sql.split('\n').map(line => line.replace('create or replace function', 'create function'))
  const first = new Set(lines(engineSql())), added = lines(retire).filter(line => !line.startsWith('--') && !first.has(line))
  assert.ok(added.length > 0 && added.length < 16 && added.every(line => !/\b(delete|drop|alter|grant)\b/i.test(line)), added.join('\n'))
  assert.doesNotMatch(retire, /^create function|^revoke|^grant/m)
  const document = JSON.parse(courseDocument({ rule: 'x', courseId: 'c', contentKey: 'k', audited: {}, items: [
    { kind: 'note', itemId: 'n', sourceKey: 'guide-topic:6', base: 2, md5: 'm', before: {}, after: null, retire: true }] }))
  assert.deepEqual(document.items, [{ kind: 'note', itemId: 'n', sourceKey: 'guide-topic:6', base: 2, md5: 'm', retire: true }])
})
