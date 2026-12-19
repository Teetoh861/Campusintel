// scripts/managed-content/study-guides/payload.test.cjs — What an import stores from the guide text: "What you must
// know" starts with a capital letter and is otherwise the source text; the assessment lines drop the guide.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { SOURCE_DIR, assessmentLines, guideTopicPayload, readGuide } = require('../study-guides.cjs')
const { plainInline } = require('./parse.cjs')
const { GUIDE_REPLACEMENTS } = require('./replacements.cjs')

// Every guide as its import read it, and a guide that took the place of one (FIN 101, 30 Nov 2026) as its current files have it.
const replacing = GUIDE_REPLACEMENTS.filter(entry => !entry.copyOf).map(entry => entry.code)
const everyGuide = () => [...fs.readdirSync(SOURCE_DIR).sort().map(code => [code, readGuide(code)]),
  ...replacing.map(code => [code, readGuide(code, false)])]

const QUESTION = '11111111-1111-4111-8111-111111111111'

test('"What you must know" gains a capital first letter and nothing else, in all 901 topics', () => {
  let topics = 0
  for (const [code, guide] of everyGuide()) {
    for (const topic of guide.topics) {
      const source = plainInline(topic.mustKnow)
      const payload = guideTopicPayload(topic, topic.theory ? QUESTION : null, []) // GST102's topics have no theory question
      const [first, ...rest] = Array.from(source)
      assert.equal(payload.body, first.toUpperCase() + rest.join(''), `${code} topic ${topic.number}`)
      assert.equal(plainInline(payload.mustKnow), payload.body)
      assert.deepEqual(payload.mustKnow.map(span => ({ ...span, text: undefined })), topic.mustKnow.map(span => ({ ...span, text: undefined })),
        `${code} topic ${topic.number}: bold and italic are kept`)
      assert.match(payload.body, /^\p{Lu}/u)
      topics++
    }
  }
  assert.equal(topics, 901, '183 topics, Ready Materials batch 2\'s 69, batch 3\'s 263, INS305\'s 12, batches 5 and 6\'s 250 for BUA 323\'s first 4, '
    + 'and on 30 Nov 2026 ECO 201\'s 12, FIN 101\'s new 8 and the final pack\'s new guides\' 42')
})

test('the assessment lines say every topic is examinable without mentioning the guide', () => {
  const span = text => [{ text }]
  assert.deepEqual(assessmentLines('LAG-ACS209', [span('Every topic in this guide is examinable. Read all eight, and work through every worked example with a calculator.')]),
    ['Every topic is examinable. Work through every worked example with a calculator.'])
  assert.deepEqual(assessmentLines('LAG-ACS213', [span('Every topic in this guide is examinable. Read all ten, and work through every worked example with a calculator.')]),
    ['Every topic is examinable. Work through every worked example with a calculator.'])
  assert.deepEqual(assessmentLines('GST111', [span('Every topic in this guide is examinable. Read all fifteen.')]), ['Every topic is examinable.'])
  assert.throws(() => assessmentLines('GST111', [span('Use this guide every week.')]), /mentions the guide/)
  for (const [code, guide] of everyGuide()) {
    for (const line of assessmentLines(code, guide.cover.assessment)) assert.doesNotMatch(line, /\bguide\b/i, code)
  }
})
