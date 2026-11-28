// lib/student-copy/stored-content.test.cjs — The copy guard over stored study content: every overview, note (study guide
// topics included), theory question and model answer the migrations publish, checked against docs/student-copy.md rule
// 2. A word from rule 2 that is the course's own subject (a library database, AI as a technology) is allowed only as a
// reviewed exception below; any other match fails, and an exception that no longer matches anything fails too.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { BANNED } = require('./scan.cjs')

const root = path.join(__dirname, '../..')
const { contentLayers } = require(path.join(root, 'scripts/managed-content/layers.cjs'))

const STUDY_KINDS = ['course_overview', 'note', 'theory_question', 'model_answer', 'rubric']

// Reviewed: the word is what the course teaches, not a description of CampusIntell.
const REVIEWED = [
  { where: 'international-organisational-behaviour course_overview course-overview .body', label: 'AI', reason: 'AI as a future trend in the course' },
  { where: 'international-organisational-behaviour course_overview course-overview .topics[13].description', label: 'AI', reason: 'the topic title' },
  { where: 'bua218 course_overview course-overview .examFocus[10]', label: 'AI', reason: 'AI as a green-management technology' },
  // GST 111's library and search topics teach students to use library databases and the library's servers. A topic
  // entry covers every field of that topic.
  { topic: 'use-of-english note guide-topic:12 ', label: 'server', reason: 'library servers (library software)' },
  ...[13, 14, 15].map(n => ({ topic: `use-of-english note guide-topic:${n} `, label: 'database',
    reason: 'library and search databases' })),
  // The other study guides. Each word below is the subject being taught, read in its sentence.
  ...[1, 4].map(n => ({ topic: `introduction-actuarial-science note guide-topic:${n} `, label: 'database',
    reason: 'the databases an actuary keeps for pricing' })),
  { topic: 'principles-business-administration note guide-topic:6 ', label: 'AI', reason: "a case-study company's focus on AI" },
  { topic: 'principles-business-administration note guide-topic:10 ', label: 'database',
    reason: "a firm's customer database in a cyber-security example" },
  { topic: 'entrepreneurship-innovation note guide-topic:2 ', label: 'self-assessment',
    reason: "the entrepreneur's five self-assessment questions, a trait checklist the course teaches" },
  { topic: 'entrepreneurship-innovation note guide-topic:7 ', label: 'AI', reason: 'AI as a technology trend for new ventures' },
  { topic: 'elements-banking note guide-topic:5 ', label: 'database', reason: "the Central Bank's microfinance institution database" },
  { topic: 'business-statistics-1 note guide-topic:1 ', label: 'database', reason: 'business database services as a source of data' },
  { topic: 'mathematics-business note guide-topic:7 ', label: 'AI', reason: 'the matrix identity AI = IA = A' },
  { topic: 'marketing-communication note guide-topic:3 ', label: 'database', reason: 'a customer database in direct marketing' },
  { topic: 'marketing-communication note guide-topic:4 ', label: 'Early Access',
    reason: 'early access to a new product, given to opinion leaders in the two-step flow' },
  { topic: 'managerial-economics note guide-topic:3 ', label: 'AI', reason: 'AI as a technology factor in market analysis' },
  { topic: 'legal-methods-1 note guide-topic:9 ', label: 'database', reason: 'legal research databases' },
  // Ready Materials batch 2 (28 Nov 2026).
  { topic: 'life-assurance note guide-topic:10 ', label: 'database',
    reason: "a life office's customer and policy database, in the topic on information technology in life assurance" },
  { topic: 'labour-history note guide-topic:6 ', label: 'AI', reason: 'automation and AI as a change in the world of work' },
  { topic: 'international-labour-institutions note guide-topic:5 ', label: 'AI',
    reason: 'AI among the emerging issues for international labour standards' },
]

/** Every published text with where it is stored: course, kind, source key and field path. */
function storedTexts() {
  // Every guide, those imported after the owner content rule too, on the banks of every layer.
  const { manifest, revisions, allGuides: guides, later } = contentLayers()
  const slug = Object.fromEntries(manifest.courses.map(course => [course.courseId, course.slug]))
  const published = new Map()
  for (const item of manifest.items.filter(item => STUDY_KINDS.includes(item.kind))) {
    published.set(item.itemId, { course: slug[item.courseId], kind: item.kind, sourceKey: item.sourceKey, payload: item.payload })
  }
  for (const revision of revisions) published.get(revision.itemId).payload = revision.after
  for (const guide of guides) {
    // A guide revises the course's overview or, for a course without one, creates it; the notes it replaces are no
    // longer published.
    if (guide.overview.create) {
      published.set(guide.overview.itemId, { course: guide.slug, kind: 'course_overview', sourceKey: 'course-overview', payload: guide.overview.after })
    } else published.get(guide.overview.itemId).payload = guide.overview.after
    for (const retired of guide.retire) published.delete(retired.itemId)
    for (const entry of [...guide.notes, ...guide.theory, ...guide.theory.map(question => question.answer)]) {
      published.set(entry.itemId, { course: guide.slug, kind: entry.kind, sourceKey: entry.sourceKey, payload: entry.payload })
    }
  }
  // A bank replacement publishes its course's guide notes again, their buttons on the new bank's topics.
  for (const note of later.flatMap(plan => plan.relink?.notes ?? [])) published.get(note.itemId).payload = note.payload
  const texts = []
  const walk = (value, where) => {
    if (typeof value === 'string') texts.push({ where, text: value })
    else if (Array.isArray(value)) value.forEach((entry, index) => walk(entry, `${where}[${index}]`))
    else if (value && typeof value === 'object') for (const [key, entry] of Object.entries(value)) walk(entry, `${where}.${key}`)
  }
  for (const item of published.values()) walk(item.payload, `${item.course} ${item.kind} ${item.sourceKey} `)
  return { texts, guides }
}

test('no stored study text uses a word or phrase from rule 2, except reviewed subject matter', () => {
  const { texts } = storedTexts()
  assert.ok(texts.length > 1000, 'the stored texts were found')
  const hits = []
  for (const { where, text } of texts) {
    for (const banned of BANNED) {
      if (banned.pattern.test(text)) hits.push({ where: where.replace(/ \./, ' .'), label: banned.label })
    }
  }
  const covers = (entry, hit) => entry.label === hit.label
    && (entry.where !== undefined ? entry.where === hit.where : hit.where.startsWith(entry.topic))
  assert.deepEqual(hits.filter(hit => !REVIEWED.some(entry => covers(entry, hit))).map(hit => `${hit.where} [${hit.label}]`), [],
    'unreviewed matches')
  assert.deepEqual(REVIEWED.filter(entry => !hits.some(hit => covers(entry, hit))).map(entry => entry.where ?? entry.topic), [],
    'stale reviewed exceptions')
})

test('imported study guides store no talk about the guide, its arrows or its practice markers', () => {
  const { guides } = storedTexts()
  for (const guide of guides) {
    const text = JSON.stringify([guide.notes, guide.theory, guide.overview.after])
    assert.doesNotMatch(text, /\[\[NUDGE|Practise this topic|Study Guide by CampusIntell|How to use this guide/, guide.code)
    assert.doesNotMatch(JSON.stringify(guide.overview.after), /this guide/i, guide.code)
  }
})
