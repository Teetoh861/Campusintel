// scripts/orientation/bank.test.cjs — The question bank's checks, and refusals that name only question numbers.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { validateBank, groupCounts, GROUPS } = require('./bank.cjs')
const { practiceBank } = require('./fixtures.cjs')

const problems = input => { try { validateBank(input); return [] } catch (error) { assert.ok(Array.isArray(error.problems), error.message); return error.problems } }
const changed = change => { const value = practiceBank(); change(value); return value }
const index = (value, key) => value.questions.findIndex(item => item.key === key)

test('accept the synthetic bank: every group, openers and department questions with departments, all three orders', () => {
  const value = validateBank(practiceBank())
  assert.equal(value.questions.length, 22)
  assert.deepEqual(groupCounts(value), [['unilag', 3], ['lagos', 2], ['nigeria', 2], ['africa', 2], ['world', 2], ['entertainment', 2],
    ['campusintell', 2], ['opener', 3], ['department', 4]])
  assert.deepEqual(GROUPS.slice(0, 6), ['unilag', 'lagos', 'nigeria', 'africa', 'world', 'entertainment'])
  assert.deepEqual([...new Set(value.questions.map(item => item.order))].sort(), ['firstFixed', 'keep', 'shuffle'])
  // Text is trimmed as the import trims it.
  const padded = changed(bank => { bank.questions[0].prompt = '  Padded prompt  '; bank.questions[0].key = ' unilag-1 ' })
  assert.equal(validateBank(padded).questions[0].prompt, 'Padded prompt'); assert.equal(validateBank(padded).questions[0].key, 'unilag-1')
})

test('each question: four distinct options, exactly one correct, a known group and order, and no other fields', () => {
  const cases = [
    [bank => { bank.questions[0].options.pop() }, 'Question 1: check its options.'],
    [bank => { bank.questions[0].options.push({ text: 'Fifth option', correct: false }) }, 'Question 1: check its options.'],
    [bank => { bank.questions[1].options.forEach(item => { item.correct = false }) }, 'Question 2: exactly one option must be correct.'],
    [bank => { bank.questions[1].options.forEach(item => { item.correct = true }) }, 'Question 2: exactly one option must be correct.'],
    [bank => { bank.questions[2].options[3].text = bank.questions[2].options[0].text }, 'Question 3: the four options must be different.'],
    [bank => { bank.questions[2].options[3].text = ` ${bank.questions[2].options[0].text} ` }, 'Question 3: the four options must be different.'],
    [bank => { bank.questions[3].group = 'Lagos' }, 'Question 4: check its group.'],
    [bank => { bank.questions[3].order = 'random' }, 'Question 4: check its order.'],
    [bank => { bank.questions[3].answer = 0 }, 'Question 4: check its fields.'],
    [bank => { bank.questions[3].options[0].hint = 'x' }, 'Question 4: check its options.'],
    [bank => { bank.questions[4].prompt = 'x'.repeat(241) }, 'Question 5: check its prompt.'],
    [bank => { bank.questions[4].prompt = 'bad\u0000text' }, 'Question 5: check its prompt.'],
    [bank => { bank.questions[4].prompt = '   ' }, 'Question 5: check its prompt.'],
    [bank => { bank.questions[4].options[1].text = 'y'.repeat(121) }, 'Question 5: check its options.'],
    [bank => { bank.questions[4].options[1].text = 'line\nbreak' }, 'Question 5: check its options.'],
    [bank => { bank.questions[4].key = 'k'.repeat(81) }, 'Question 5: check its key.'],
    [bank => { delete bank.questions[4].order }, 'Question 5: check its order.'],
  ]
  for (const [change, expected] of cases) assert.deepEqual(problems(changed(change)), [expected], expected)
  for (const order of ['shuffle', 'keep', 'firstFixed']) assert.equal(validateBank(changed(bank => { bank.questions[0].order = order })).questions[0].order, order)
})

test('openers and department questions list department keys; no other question does', () => {
  const opener = bank => index(bank, 'opener-acc-1'), general = bank => index(bank, 'lagos-1')
  const cases = [
    [bank => { delete bank.questions[opener(bank)].departments }, 'opener and department questions list their departments'],
    [bank => { bank.questions[index(bank, 'department-fin-1')].departments = [] }, 'check its departments'],
    [bank => { bank.questions[opener(bank)].departments = ['accounting', 'accounting'] }, 'a department is listed twice'],
    [bank => { bank.questions[opener(bank)].departments = ['Accounting'] }, 'check its departments'],
    [bank => { bank.questions[opener(bank)].departments = ['business administration'] }, 'check its departments'],
    [bank => { bank.questions[general(bank)].departments = ['accounting'] }, 'only opener and department questions list departments'],
  ]
  for (const [change, expected] of cases) {
    const value = changed(change), number = [opener(value), general(value), index(value, 'department-fin-1')]
    const found = problems(value)
    assert.equal(found.length, 1, expected); assert.match(found[0], new RegExp(`^Question (${number.map(n => n + 1).join('|')}): ${expected}\\.$`))
  }
})

test('keys are unique; prompts are unique ignoring case and spacing, so no quiz can show a question twice', () => {
  assert.deepEqual(problems(changed(bank => { bank.questions[5].key = bank.questions[2].key })), ['Question 6: has the same key as question 3.'])
  assert.deepEqual(problems(changed(bank => { bank.questions[5].key = ` ${bank.questions[2].key}` })), ['Question 6: has the same key as question 3.'])
  assert.deepEqual(problems(changed(bank => { bank.questions[9].prompt = bank.questions[4].prompt.toUpperCase().replace(/ /g, '   ') })),
    ['Question 10: has the same prompt as question 5.'])
})

test('the bank can always make a full quiz: a CampusIntell question, each general group, nine general questions', () => {
  const without = (bank, group) => { bank.questions = bank.questions.filter(item => item.group !== group) }
  assert.deepEqual(problems(changed(bank => without(bank, 'campusintell'))), ['The bank needs a CampusIntell question.'])
  for (const group of ['unilag', 'lagos', 'nigeria', 'africa', 'world', 'entertainment'])
    assert.deepEqual(problems(changed(bank => without(bank, group))).filter(line => !line.includes('nine') && !line.includes('9 questions')), [`The bank needs a question in the ${group} group.`])
  // Nine general questions are enough even when question 1 falls back to UNILAG: no openers or department questions.
  const nine = changed(bank => {
    const keep = new Set(['unilag-1', 'unilag-2', 'lagos-1', 'lagos-2', 'nigeria-1', 'africa-1', 'world-1', 'entertainment-1', 'entertainment-2', 'campusintell-1'])
    bank.questions = bank.questions.filter(item => keep.has(item.key))
  })
  assert.equal(validateBank(nine).questions.length, 10)
  nine.questions = nine.questions.filter(item => item.key !== 'entertainment-2')
  assert.deepEqual(problems(nine), ['The bank needs at least 9 questions in the six general groups.'])
  // Openers and department questions are optional for every department.
  assert.equal(validateBank(changed(bank => { bank.questions = bank.questions.filter(item => !['opener', 'department'].includes(item.group)) })).questions.length, 15)
})

test('the bank itself: version 1, only version and questions, 1 to 1000 questions', () => {
  assert.deepEqual(problems(changed(bank => { bank.version = 2 })), ['The bank needs "version": 1.'])
  assert.deepEqual(problems(changed(bank => { delete bank.version })), ['The bank needs "version": 1.'])
  assert.deepEqual(problems(changed(bank => { bank.title = 'Bank' })), ['The bank has only "version" and "questions".'])
  assert.ok(problems(changed(bank => { bank.questions = [] })).includes('The bank needs 1 to 1000 questions.'))
  const many = changed(bank => { bank.questions = Array.from({ length: 1001 }, (_, i) => ({ ...bank.questions[i % 22], key: `k${i}`, prompt: `Prompt ${i}` })) })
  assert.ok(problems(many).includes('The bank needs 1 to 1000 questions.'))
  const most = changed(bank => { bank.questions = Array.from({ length: 1000 }, (_, i) => ({ ...bank.questions[i % 22], key: `k${i}`, prompt: `Prompt ${i}` })) })
  assert.equal(validateBank(most).questions.length, 1000)
  assert.deepEqual(problems(null), ['The bank has only "version" and "questions".'])
})

test('refusals never contain a key, prompt or option, however many problems there are', () => {
  const secret = changed(bank => bank.questions.forEach((item, i) => {
    item.key = `SECRET-KEY-${i % 3}`; item.prompt = `SECRET PROMPT ${i % 3} ` + 'z'.repeat(i === 0 ? 300 : 1)
    item.options.forEach(entry => { entry.text = 'SECRET OPTION'; entry.correct = true })
    if (i === 1) item.group = 'SECRET-GROUP'
    if (i === 2) item.departments = ['SECRET-DEPARTMENT']
  }))
  const found = problems(secret)
  assert.ok(found.length > 20)
  for (const line of found) { assert.doesNotMatch(line, /SECRET|z{2}/); assert.match(line, /^(Question \d+: [a-z]|The bank )/) }
})
