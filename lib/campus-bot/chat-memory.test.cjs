const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fitChatPrompt, promptTokenBound } = require('./model-call.ts')
const { recentTurns } = require('./ask.ts')
const { capacityReport, courseChatReport } = require('../../scripts/campus-bot/chat-capacity.cjs')

test('fitting gives up the oldest messages before any notes, then notes only with no history left', () => {
  const notes = { passages: [{ text: 'a'.repeat(400) }, { text: 'b'.repeat(400) }] }
  const turns = ['oldest '.repeat(20), 'middle '.repeat(20), 'newest '.repeat(20)]
  const build = (n, t) => ({ system: 'rules', user: n.passages.map(p => p.text).join('\n') + t.join('\n'), outputSchema: {} })
  const limits = { model: 'claude-haiku-5-5', maxInputTokens: promptTokenBound(build(notes, turns.slice(1))), maxOutputTokens: 1500 }
  const fitted = fitChatPrompt(notes, turns, build, limits)
  assert.deepEqual(fitted.turns, turns.slice(1))
  assert.deepEqual(fitted.notes, notes)
  const small = { ...limits, maxInputTokens: promptTokenBound(build({ passages: notes.passages.slice(0, 1) }, [])) }
  const clipped = fitChatPrompt(notes, turns, build, small)
  assert.deepEqual(clipped.turns, [])
  assert.deepEqual(clipped.notes.passages, notes.passages.slice(0, 1))
  assert.equal(fitChatPrompt({ passages: [{ text: 'x'.repeat(5000) }] }, turns, build, small), null)
})

test('the default allowance stays six; a server-admitted Plus or tester allowance keeps twelve', () => {
  const history = Array.from({ length: 20 }, (_, i) => ({ role: 'student', text: `Message ${i}` }))
  assert.deepEqual(recentTurns(history).map(t => t.text), history.slice(-6).map(t => t.text))
  assert.deepEqual(recentTurns(history, 12).map(t => t.text), history.slice(-12).map(t => t.text))
})

// The guide topics of the owner's package of 24 Dec 2026's new courses, a copy's among them, less those it takes off the site.
const { COURSES: PACKAGE_24DEC } = require('../../scripts/managed-content/package-24dec-config.cjs')
const PACKAGE_TOPICS = PACKAGE_24DEC.filter(course => course.catalogue)
  .reduce((sum, course) => sum + (PACKAGE_24DEC.find(row => row.code === course.copyOf) ?? course).expected.topics, 0)
  - PACKAGE_24DEC.reduce((sum, course) => sum + Object.keys((PACKAGE_24DEC.find(row => row.code === course.copyOf) ?? course).retired ?? {}).length, 0)

test('every currently published topic keeps every lesson at the owner ceiling; history yields first', () => {
  const report = capacityReport()
  // 197 topics, the 69 of Ready Materials batch 2, the 280 of batch 3's 25 guides and two guide copies (28 Nov 2026),
  // INS305's 12, the 274 of batches 5 and 6's 19 guides and two guide copies (29 Nov 2026), and on 30 Nov 2026 ECO201's 12
  // and the one more topic of FIN101's new guide and of FIN-CM101's copy; then the final pack's four new guides' 42; and on 1
  // Dec 2026 the 8 of ACS-CM207's copy of ACS207's guide; then the 46 of the 13 Dec 2026 update's four new guides:
  // PSY-CM101's 8, EHR303's 12, ACC-CM301's 13 and ACC-CM307's 13. The 8 Dec handoff adds GST112/GST212's 30,
  // and replaces GST111's 15 topics with 14.
  // Part A of the rest of the 13 Dec update adds the 20 of its two first guides, ACC-CM303's 13 and GST102's 7,
  // and the 10 of LAG-PRM109's copy of LAG-BUA111's guide.
  // The calculations update of 20 Dec 2026 adds 5: BUA305's topic 19 and FIN-CM313's topics 15 and 16 (and FIN313's copy).
  assert.equal(report.topics, 1006 + PACKAGE_TOPICS)
  assert.equal(report.chosenRead, 18000)
  assert.equal(report.written, 1500)
  assert.equal(report.haikuReservation, 25500)
  assert.deepEqual(report.notesLostAt18000, [])
  assert.ok(report.topicsWithShorterMemory.length > 0, 'the ceiling is enforced by shortening memory')
})

test('the Campus Bot page: every published topic sent whole keeps every lesson at the owner ceiling, and a typed message its passages and the course’s topics', () => {
  // Owner decisions of 14 December 2026: a follow-up, a starter or a button sends its topic whole (no topics list); a
  // typed message on no topic sends what the search finds (8 passages, 12,000 characters) and the course's topics.
  const report = courseChatReport()
  assert.equal(report.topics, 1006 + PACKAGE_TOPICS)
  assert.deepEqual(report.onTopicNotesLostAt18000, [])
  assert.deepEqual(report.typedNotesLostAt18000, [])
  // The largest topic is ACC-CM201's IAS 2 Inventories, from the calculations update of 20 Dec 2026.
  assert.deepEqual([report.largestOnTopic.course, report.largestOnTopic.noteChars], ['ACC-CM201', 24274])
  assert.ok(report.largestOnTopic.notesOnlyBound <= 18000, `${report.largestOnTopic.notesOnlyBound}`)
  assert.ok(report.onTopicWithShorterMemory > 0, 'the ceiling is enforced by shortening memory')
  assert.equal(report.typedWithShorterMemory, 0, 'a typed message keeps all twelve messages')
})
