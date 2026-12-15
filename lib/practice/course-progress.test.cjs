// lib/practice/course-progress.test.cjs — Your progress (approved 14 Dec 2026): the database's figures map exactly or
// not at all, bands follow UNILAG's grade bands with whole percents rounded down, a topic needs 5 answers (or all of
// a smaller topic) for a band, Revise next names the 3 lowest banded topics, and exam dates are the student's calendar's.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { BAND_MIN_ANSWERED, PROGRESS_BAND_FLOORS, PROGRESS_COPY, REVISE_NEXT_LIMIT, bandOf, courseProgressFrom, examRows,
  headerLine, notStartedTopics, percentRight, readCourseProgress, reviseNext, startedTopics, topicBand, topicFigures,
  topicLine } = require('./course-progress.ts')

const COURSE = '40000000-0000-4000-8000-000000000008'
const dbTopic = (ordinal, topic, bank_size, answered = 0, correct = 0) => ({ ordinal, topic, bank_size, answered, correct })
const topic = (name, bankSize, answered = 0, correct = 0) => ({ topic: name, bankSize, answered, correct })
const ok = overrides => ({ state: 'ok', bank: 262, answered: 128, correct: 82, excluded: false,
  topics: [dbTopic(2, 'Ratios', 40, 8, 3), dbTopic(1, 'Listening Skills', 49, 20, 15)],
  exams: [{ finished_at: '2026-12-01T09:00:00+00:00', score: 30, total: 50 },
    { finished_at: '2026-12-12T09:00:00.123456+00:00', score: 34, total: 50 }], ...overrides })

test('the report maps the database figures exactly: topics in course order, exams newest first', () => {
  assert.deepEqual(courseProgressFrom(ok()), { status: 'ok', progress: { bank: 262, answered: 128, correct: 82, excluded: false,
    topics: [topic('Listening Skills', 49, 20, 15), topic('Ratios', 40, 8, 3)],
    exams: [{ finishedAt: '2026-12-12T09:00:00.123456+00:00', score: 34, total: 50 },
      { finishedAt: '2026-12-01T09:00:00+00:00', score: 30, total: 50 }] } })
  for (const state of ['empty', 'locked', 'no-bank', 'signed-out']) {
    assert.deepEqual(courseProgressFrom({ state }), { status: state })
  }
})

test('malformed or impossible figures are no report, never a guessed percentage', () => {
  const tenExams = Array.from({ length: 10 }, (_, day) => ({ finished_at: `2026-12-${String(day + 1).padStart(2, '0')}T09:00:00+00:00`,
    score: 1, total: 2 }))
  assert.equal(courseProgressFrom(ok({ exams: tenExams })).status, 'ok', 'ten exams are the most the database returns')
  for (const bad of [null, {}, [], { state: 'ok' }, { state: 'locked', bank: 3 }, ok({ prompt: 'leak' }),
    ok({ answered: 263 }), ok({ correct: 129 }), ok({ bank: 0, answered: 0, correct: 0, topics: [] }),
    ok({ topics: [dbTopic(1, 'A', 3, 4, 0)] }), ok({ topics: [dbTopic(1, 'A', 3, 2, 3)] }),
    ok({ topics: [dbTopic(1, 'A', 3), dbTopic(2, 'A', 4)] }), ok({ topics: [dbTopic(1, 'A', 3), dbTopic(1, 'B', 4)] }),
    ok({ topics: [dbTopic(1, 'A', 300)] }), ok({ topics: [dbTopic(1, 'A', 100, 100, 0), dbTopic(2, 'B', 100, 100, 0)] }),
    ok({ topics: [{ ...dbTopic(1, 'A', 3), question: 'leak' }] }), ok({ topics: [dbTopic(1, '', 3)] }),
    ok({ exams: [{ finished_at: '2026-12-01T09:00:00+00:00', score: 51, total: 50 }] }),
    ok({ exams: [{ finished_at: 'yesterday', score: 1, total: 50 }] }),
    ok({ exams: [{ finished_at: '2026-12-01T09:00:00+00:00', score: 1, total: 0 }] }),
    ok({ exams: [...tenExams, tenExams[0]] })]) {
    assert.deepEqual(courseProgressFrom(bad), { status: 'unavailable' }, JSON.stringify(bad))
  }
})

test('bands are UNILAG’s: Strong from 70%, Average from 50%, Weak below; percents round down', () => {
  assert.deepEqual(PROGRESS_BAND_FLOORS, { strong: 70, average: 50 })
  assert.equal(percentRight(0, 0), 0)
  assert.equal(percentRight(2, 3), 66)
  assert.equal(percentRight(699, 1000), 69, '69.9% is 69%, never Strong')
  assert.deepEqual([100, 70, 69, 50, 49, 0].map(bandOf), ['Strong', 'Strong', 'Average', 'Average', 'Weak', 'Weak'])
})

test('a topic gets a band at 5 answers, or once all of a smaller topic is answered; every topic says answered X of Y', () => {
  assert.equal(BAND_MIN_ANSWERED, 5)
  assert.equal(topicBand(topic('A', 40, 4, 4)), null)
  assert.equal(topicFigures(topic('A', 40, 3, 1)), 'answered 3 of 40')
  assert.equal(topicLine(topic('A', 40, 3, 1)), 'answered 3 of 40', 'no band, no percentage, before 5 answers')
  assert.equal(topicBand(topic('A', 40, 5, 5)), 'Strong')
  assert.equal(topicLine(topic('A', 40, 8, 3)), 'Weak · 37% right · answered 8 of 40')
  assert.equal(topicFigures(topic('A', 40, 8, 3)), '37% right · answered 8 of 40')
  assert.equal(topicLine(topic('A', 40, 20, 12)), 'Average · 60% right · answered 20 of 40')
  assert.equal(topicBand(topic('Small', 3, 2, 2)), null)
  assert.equal(topicLine(topic('Small', 3, 3, 2)), 'Average · 66% right · answered 3 of 3', 'all of a smaller topic')
  assert.equal(topicBand(topic('One', 1, 1, 0)), 'Weak')
})

test('Revise next: the 3 lowest banded topics; a tie goes to the bigger topic, then the course order', () => {
  assert.equal(REVISE_NEXT_LIMIT, 3)
  const topics = [topic('Unbanded low', 40, 4, 0), topic('Strong', 20, 10, 9), topic('Weak small', 10, 10, 3),
    topic('Weak big', 60, 10, 3), topic('Average', 40, 10, 5), topic('Not started', 30), topic('Weak first', 60, 20, 6)]
  assert.deepEqual(reviseNext(topics).map(entry => entry.topic), ['Weak big', 'Weak first', 'Weak small'],
    '30% each: 60, 60 (course order), then 10 questions; topics without a band never appear')
  assert.deepEqual(reviseNext([topic('Strong', 20, 10, 9), topic('Average', 40, 10, 5)]).map(entry => entry.topic),
    ['Average', 'Strong'], 'fewer than 3 banded topics: all of them, lowest first')
  assert.deepEqual(reviseNext([topic('A', 40, 2, 0)]), [])
  assert.deepEqual(reviseNext([topic('Two thirds', 20, 9, 6), topic('Sixty-six', 90, 50, 33), topic('Sixty-seven', 100, 100, 67)])
    .map(entry => entry.topic), ['Sixty-six', 'Two thirds', 'Sixty-seven'],
  '66.7% and 66% both show as 66%: a tie, so the bigger topic comes first')
})

test('not started and started topics keep the course order', () => {
  const topics = [topic('C', 3), topic('A', 5, 1, 1), topic('B', 4)]
  assert.deepEqual(notStartedTopics(topics), ['C', 'B'])
  assert.deepEqual(startedTopics(topics).map(entry => entry.topic), ['A'])
})

test('the headline: answered of the bank and percent right; no percent before any answer', () => {
  assert.equal(headerLine({ bank: 262, answered: 128, correct: 82 }), '128 of 262 questions answered · 64% right')
  assert.equal(headerLine({ bank: 262, answered: 0, correct: 0 }), '0 of 262 questions answered')
  assert.equal(headerLine({ bank: 1, answered: 1, correct: 1 }), '1 of 1 question answered · 100% right')
})

test('exam rows read oldest first, each its whole percent and its Lagos date', () => {
  const rows = examRows([{ finishedAt: '2026-12-12T23:30:00+00:00', score: 34, total: 50 },
    { finishedAt: '2026-12-01T09:00:00+00:00', score: 2, total: 3 }])
  assert.deepEqual(rows.map(row => [row.date, row.percent]), [['1 Dec', 66], ['13 Dec', 68]],
    '23:30 UTC on 12 Dec is 13 Dec in Lagos')
  assert.equal(new Set(rows.map(row => row.key)).size, 2)
  assert.deepEqual(examRows([]), [])
})

test('the copy is the approved copy', () => {
  assert.deepEqual(PROGRESS_COPY, { title: 'Your progress', reviseNext: 'Revise next', topics: 'Topics',
    examScores: 'Exam scores', practise: 'Practise', notStarted: 'Not started', currentBank: 'Based on the current question bank',
    emptyTitle: 'No questions answered yet.', startPractice: 'Start practice', failedTitle: 'We couldn’t load your progress.' })
})

test('the read uses the verified session and the course’s sections, and fails closed', async () => {
  const calls = []
  const env = { progress: async (courseId, sections) => { calls.push([courseId, sections]); return { data: ok(), error: null } } }
  const read = await readCourseProgress('session-1', COURSE, ['Listening Skills'], env)
  assert.equal(read.status, 'ok')
  assert.deepEqual(calls, [[COURSE, ['Listening Skills']]])
  assert.deepEqual(await readCourseProgress('session-1', COURSE, [], { progress: async () => ({ data: null, error: {} }) }),
    { status: 'unavailable' })
  assert.deepEqual(await readCourseProgress('session-1', COURSE, [], { progress: async () => { throw new Error('offline') } }),
    { status: 'unavailable' })
  assert.deepEqual(await readCourseProgress('session-1', COURSE, [], { progress: async () => ({ data: { state: 'locked' }, error: null }) }),
    { status: 'locked' })
  assert.deepEqual(await readCourseProgress('session-1', COURSE, Array.from({ length: 101 }, (_, i) => `S${i}`), env),
    { status: 'unavailable' }, 'more sections than the database takes is refused before any call')
  assert.equal(calls.length, 1)
})
