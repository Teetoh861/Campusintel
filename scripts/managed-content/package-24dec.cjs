// scripts/managed-content/package-24dec.cjs — What each course built from the owner's package of 24 Dec 2026 publishes
// (package-24dec-config.cjs), against what the site publishes after every earlier layer. A course is one plan and one
// migration: its new items at revision one, its changed ones at their next revision, and every other item it publishes, at
// the revision it has, which the migration must find around its own. Nothing is retired: what the site has and her file does
// not is kept (package-24dec-match.cjs), and every difference her CHANGES.json does not record is listed and left as it is.
//   node scripts/managed-content/package-24dec.cjs        prints the counts and everything listed
const assert = require('node:assert/strict')
const { isDeepStrictEqual: same } = require('node:util')
const { COURSES, migrationFor, ruleName } = require('./package-24dec-config.cjs')
const { readCourse } = require('./package-24dec-import.cjs')
const { readHome, readTopic } = require('./package-24dec-layout.cjs')
const { isRecorded, matchQuestions, norm, recordsFor, takeChanges } = require('./package-24dec-match.cjs')
const { uuidV5 } = require('./source-manifest.cjs')
const { blocksToPlain, parseBlocks, parseInline, plainInline } = require('./study-guides/parse.cjs')

const KINDS = ['course_overview', 'note', 'cbt_question', 'theory_question', 'model_answer', 'rubric']
const LAW_TITLE = 'The law in this guide'

const bySourceKey = (a, b) => a.sourceKey < b.sourceKey ? -1 : a.sourceKey > b.sourceKey ? 1 : 0
const last = key => key.slice(key.lastIndexOf(':') + 1)

/** Her practice question as the site stores one. */
const bankPayload = (row, where) => {
  const { convertQuestion } = require('./official-banks.cjs')
  const options = Object.fromEntries(Object.entries(row.options).map(([letter, text]) => [letter.toLowerCase(), text]))
  assert.ok(!/^\d+\. /.test(row.topic), `${where}: a topic by its name alone`)
  return convertQuestion({ ...row, options, answer: row.answer.toLowerCase() }, where)
}

/** Her theory question as the site stores one: the question, the answer and the marking points (theory-packs.cjs). */
function theoryPayloads(row, where) {
  const plain = text => parseBlocks(text.split('\n'), where).map(block => blocksToPlain([block]).join('\n')).join('\n\n')
  const points = row.marking_points.map(point => parseInline(point.trim(), `${where} marking point`))
  return { theory_question: { prompt: plain(row.question), marks: row.marks },
    model_answer: { body: plain(row.model_answer), blocks: parseBlocks(row.model_answer.split('\n'), where) },
    rubric: { body: points.map((spans, index) => `${index + 1}. ${plainInline(spans)}`).join('\n'), points } }
}
// A record of her theory changes quotes her markdown; the site stores the answer as plain text.
const plainRecord = text => text.replace(/\*+/g, '').replace(/(^|\s)- /g, '$1• ')

const THEORY = [['theory_question', 'theory'], ['model_answer', 'theory-answer'], ['rubric', 'theory-rubric']]
const newId = (courseId, kind, sourceKey) => uuidV5(`${courseId}|${kind}|${sourceKey}`)
const questionIds = (courseId, sourceKey) => {
  const name = `${courseId}|cbt_question|${sourceKey}`
  return { itemId: uuidV5(name), questionId: uuidV5(`question:${name}`) }
}

/** One item the course publishes: a new one at revision one, or the next revision of the row it has. */
function item(kind, row, after, extra = {}) {
  const { jsonbMd5 } = require('./owner-rule.cjs')
  return { kind, itemId: row.itemId, questionId: row.questionId ?? null, sourceKey: row.sourceKey, parentItemId: row.parentItemId ?? null,
    base: row.revision ?? 0, ...(row.revision ? { md5: jsonbMd5(row.payload), before: row.payload } : {}), after, ...extra }
}

/** Her guide's topics and home page, checked against each other and against her questions' topics. */
function readGuide(course, files) {
  const { code } = course, home = readHome(files.guide[0], `${code}/T0.md`)
  const topics = files.guide.slice(1).map((source, index) => {
    const topic = readTopic(source, `${code}/T${index + 1}.md`)
    assert.equal(topic.number, index + 1, `${code}/T${index + 1}.md: its number`)
    return topic
  })
  const titles = topics.map(topic => topic.title), has = (rows, what) => assert.deepEqual([...new Set(rows.map(row => row.topic))].filter(name =>
    !titles.includes(name)), [], `${code}: ${what} name the guide's topics`)
  assert.deepEqual(home.titles, titles, `${code}: the home page lists the guide's topics`)
  has(files.bank, 'her questions'); has(files.theory, 'her theory questions'); has(files.formulas, 'her formulas')
  for (const title of titles) assert.ok(files.bank.some(row => row.topic === title), `${code} "${title}": a practice question`)
  const formulaSheet = files.formulas.map(row => ({ name: row.name, formula: row.formula, topic: titles.indexOf(row.topic) + 1 }))
  return { home, topics, titles, formulaSheet }
}

function overviewPayload(title, { home, formulaSheet }) {
  return { title, body: home.body, outcomes: home.outcomes, assessment: home.assessment, ...(formulaSheet.length ? { formulaSheet } : {}),
    ...(home.law ? { lawNote: { title: LAW_TITLE, items: home.law } } : {}) }
}
const notePayload = (topic, practice) => require('./study-guides.cjs').guideTopicPayload({ ...topic, theory: null }, null, practice)

/** Every line of text in a payload, to see what a new revision of a page no longer says. */
const textLines = value => typeof value === 'string' ? [value] : Array.isArray(value)
  ? value.length && value.every(part => part && typeof part === 'object' && typeof part.text === 'string' && !('items' in part) && !('blocks' in part))
    ? [value.map(part => part.text).join('')] : value.flatMap(textLines)
  : value && typeof value === 'object' ? Object.values(value).flatMap(textLines) : []
/** The lines a page loses that her records do not name. Her guide replaces the site's (her notes), and a page is one text, so a
 *  line cannot be kept beside hers. The build stops instead, until each has been read and the course's `reviewed` names it by
 *  its opening words (allReviewed). */
function linesGone(before, after, changes) {
  const now = new Set(textLines(after).map(norm)), all = [...now].join('\n')
  const quoted = changes.flatMap(change => [change.old].flatMap(textLines)).map(text => norm(plainRecord(text)))
  return textLines(before).map(norm).filter(line => line && !now.has(line) && !all.includes(line)
    && !quoted.some(old => old && (old.includes(line) || line.includes(old))))
}

/** Stops at a line of the site's guide that would go with no record of hers and no review, and at a review of a line that stays. */
function allReviewed(course, gone) {
  const reviewed = course.reviewed ?? []
  const open = gone.filter(({ line }) => !reviewed.some(start => line.startsWith(start)))
  assert.deepEqual(open, [], `${course.code}: lines of the site's guide would go; keep them in her file's place, or name them in the course's reviewed list`)
  for (const start of reviewed) assert.equal(gone.filter(({ line }) => line.startsWith(start)).length, 1, `${course.code}: "${start}" is reviewed and does not go`)
}

/** A new course: everything of hers, at revision one. */
function newCoursePlan(course) {
  const { slugFor } = require('./official-banks.cjs')
  const { code, contentKey, title } = course, files = readCourse(code), guide = readGuide(course, files)
  assert.equal(contentKey, slugFor(title), `${code}: its address follows its title`)
  const courseId = uuidV5(`course:${contentKey}`), create = (kind, sourceKey, after, extra) =>
    item(kind, { itemId: newId(courseId, kind, sourceKey), sourceKey }, after, extra)
  const items = [create('course_overview', 'course-overview', overviewPayload(title, guide)),
    ...guide.topics.map(topic => create('note', `guide-topic:${topic.number}`, notePayload(topic, [{ topic: topic.title, named: false }]), { position: topic.number })),
    ...files.bank.map(row => {
      const sourceKey = `bank:${code}:${row.id}`
      return item('cbt_question', { ...questionIds(courseId, sourceKey), sourceKey }, bankPayload(row, `${code} ${row.id}`))
    }),
    ...files.theory.flatMap((row, index) => newTheory(courseId, row, index + 1, code))]
  return { ...course, courseId, items, audited: {}, listed: [], linesGone: [], sections: guide.titles, notShown: guide.home.notShown }
}
function newTheory(courseId, row, position, code) {
  assert.match(row.id, new RegExp(`^${code}-T\\d{3}$`), `${code} ${row.id}: her id`)
  const payloads = theoryPayloads(row, `${code} ${row.id}`), parent = newId(courseId, 'theory_question', `theory:${row.id}`)
  return THEORY.map(([kind, prefix]) => item(kind, { itemId: newId(courseId, kind, `${prefix}:${row.id}`), sourceKey: `${prefix}:${row.id}`,
    parentItemId: kind === 'theory_question' ? null : parent }, payloads[kind],
  kind === 'theory_question' ? { position } : { parentRevision: 1 }))
}

/** A course the site has: her questions matched by text, her recorded changes taken, her new ones added; her guide and home page. */
function revisedCoursePlan(course, state) {
  const { code, contentKey } = course, files = readCourse(code), guide = readGuide(course, files), { changes } = files
  const live = state.courses.find(row => row.contentKey === contentKey)
  assert.ok(live && live.kinds.course_overview.length === 1, `${code}: a course the site publishes`)
  const { courseId, kinds } = live, items = [], listed = []
  // Practice questions.
  const bank = matchQuestions({ code, changes, live: kinds.cbt_question.map(row => ({ id: last(row.sourceKey), payload: row.payload, row })),
    hers: files.bank.map(row => ({ id: row.id, payload: bankPayload(row, `${code} ${row.id}`) })), renumbered: course.renumbered })
  for (const match of bank.matched) {
    const next = takeChanges(match, changes, { topics: course.topics })
    listed.push(...next.listed.map(entry => ({ kind: 'practice question', ...entry })))
    if (next.payload !== match.live.payload) items.push(item('cbt_question', match.live.row, next.payload, { taken: next.taken }))
  }
  listed.push(...bank.missing.map(({ id }) => ({ kind: 'practice question', id, field: 'not in her file; kept' })))
  const ever = new Set(KINDS.flatMap(kind => kinds[kind]).map(row => row.sourceKey))
  for (const { id, payload } of bank.added) {
    const sourceKey = `bank:${code}:${id}`
    assert.ok(!ever.has(sourceKey), `${code} ${id}: a new id`)
    items.push(item('cbt_question', { ...questionIds(courseId, sourceKey), sourceKey }, payload))
  }
  // Theory: each question by its text, then its answer and marking points, which follow it to a new revision.
  const answers = new Map(kinds.model_answer.map(row => [row.parentItemId, row])), rubrics = new Map(kinds.rubric.map(row => [row.parentItemId, row]))
  const payloads = new Map(files.theory.map(row => [row.id, theoryPayloads(row, `${code} ${row.id}`)]))
  const asQuestion = (id, prompt, explanation) => ({ id, payload: { prompt, options: [], explanation } })
  const theory = matchQuestions({ code: `${code} theory`, changes: changes.map(change => ({ ...change, old: typeof change.old === 'string' ? plainRecord(change.old) : change.old })),
    live: kinds.theory_question.map(row => ({ ...asQuestion(last(row.sourceKey), row.payload.prompt, answers.get(row.itemId).payload.body), row })),
    hers: files.theory.map(row => asQuestion(row.id, payloads.get(row.id).theory_question.prompt, payloads.get(row.id).model_answer.body)),
    renumbered: course.theoryRenumbered })
  for (const { hers, live: { id, row } } of theory.matched) {
    const next = payloads.get(hers.id), records = recordsFor(changes, hers.id)
    const rows = { theory_question: row, model_answer: answers.get(row.itemId), rubric: rubrics.get(row.itemId) }, taken = new Map()
    for (const [kind] of THEORY) {
      const text = payload => payload.prompt ?? payload.body
      if (same(next[kind], rows[kind].payload)) continue
      if (norm(text(next[kind])) === norm(text(rows[kind].payload)) && next[kind].marks === rows[kind].payload.marks) continue
      if (isRecorded(text(rows[kind].payload), text(next[kind]), records, plainRecord)) taken.set(kind, next[kind])
      else listed.push({ kind: kind.replace('_', ' '), id, herId: hers.id, field: 'text', live: text(rows[kind].payload), hers: text(next[kind]) })
    }
    if (!taken.size) continue
    const moved = taken.has('theory_question'), revision = row.revision + (moved ? 1 : 0)
    for (const [kind] of THEORY) {
      if (!taken.has(kind) && !moved) continue
      items.push(item(kind, rows[kind], taken.get(kind) ?? rows[kind].payload,
        kind === 'theory_question' ? {} : { beforeParent: row.revision, parentRevision: revision }))
    }
  }
  listed.push(...theory.missing.map(({ id }) => ({ kind: 'theory question', id, field: 'not in her file; kept' })))
  theory.added.map(({ id }) => files.theory.find(row => row.id === id)).sort((a, b) => a.id < b.id ? -1 : 1)
    .forEach((row, index) => items.push(...newTheory(courseId, row, kinds.theory_question.length + index + 1, code)))
  // Her guide, topic by topic, and her home page.
  const gone = []
  for (const topic of guide.topics) {
    const row = kinds.note.find(note => note.payload.number === topic.number)
    assert.ok(row && row.payload.title === topic.title && !row.payload.theory, `${code} topic ${topic.number}: the site's topic of that number and title`)
    const after = notePayload(topic, row.payload.practice ?? [])
    // The site's own page with other bold or italics is no change she made: the site's stays.
    if (same(textLines(after), textLines(row.payload))) continue
    gone.push(...linesGone(row.payload, after, changes).map(line => ({ page: `topic ${topic.number}`, line })))
    items.push(item('note', row, after))
  }
  assert.equal(kinds.note.length, guide.topics.length, `${code}: every topic of the site's guide`)
  const [overview] = kinds.course_overview
  const after = { ...overviewPayload(overview.payload.title, guide) }
  for (const key of ['formulaSheet', 'examFocus', 'outlineMap']) if (overview.payload[key] && !after[key]) after[key] = overview.payload[key]
  if (!same(textLines(after), textLines(overview.payload))) {
    gone.push(...linesGone(overview.payload, after, changes).map(line => ({ page: 'home page', line })))
    items.push(item('course_overview', overview, after))
  }
  allReviewed(course, gone)
  return { ...course, courseId, items, listed, linesGone: gone, sections: guide.titles, notShown: guide.home.notShown,
    audited: audited(live, items) }
}
const audited = (course, items) => Object.fromEntries(KINDS.flatMap(kind => course.kinds[kind]).filter(row => !items.some(entry => entry.itemId === row.itemId))
  .sort((a, b) => a.itemId < b.itemId ? -1 : 1).map(row => [row.itemId, row.revision]))

/** A copy: every item its source publishes once this package's changes are in, on a course of its own, under its own title. */
function copyPlan(course, state) {
  const { slugFor } = require('./official-banks.cjs')
  const { code, contentKey, title, copyOf } = course, source = state.courses.find(row => row.contentKey === COURSES.find(row => row.code === copyOf).contentKey)
  assert.equal(contentKey, slugFor(title), `${code}: its address follows its title`)
  const courseId = uuidV5(`course:${contentKey}`), copied = new Map()
  const ids = row => row.kind === 'cbt_question' ? questionIds(courseId, row.sourceKey) : { itemId: newId(courseId, row.kind, row.sourceKey) }
  // Its theory in the source's order, which is the order of the questions' numbers.
  const position = new Map(source.kinds.theory_question.slice().sort(bySourceKey).map((row, index) => {
    assert.equal(Number(/-T(\d{3})$/.exec(row.sourceKey)?.[1]), index + 1, `${code} ${row.sourceKey}: numbered in order`)
    return [row.itemId, index + 1]
  }))
  const items = KINDS.flatMap(kind => source.kinds[kind].map(row => {
    const own = ids(row)
    copied.set(row.itemId, own.itemId)
    const { theory: _link, ...payload } = row.payload
    return item(kind, { ...own, sourceKey: row.sourceKey, parentItemId: row.parentItemId && copied.get(row.parentItemId) },
      kind === 'course_overview' ? { ...payload, title } : payload, kind === 'note' ? { position: payload.number }
        : kind === 'theory_question' ? { position: position.get(row.itemId) } : row.parentItemId ? { parentRevision: 1 } : {})
  }))
  return { ...course, courseId, items, audited: {}, listed: [], linesGone: [], notShown: [] }
}

/** What the site publishes once one course's plan is applied. */
function withCourse(state, plan) {
  const revised = new Map(plan.items.filter(entry => entry.base).map(entry => [entry.itemId, entry]))
  const fresh = kind => plan.items.filter(entry => !entry.base && entry.kind === kind).map(entry => ({ itemId: entry.itemId, courseId: plan.courseId, kind,
    questionId: entry.questionId, sourceKey: entry.sourceKey, parentItemId: entry.parentItemId, revision: 1, payload: entry.after }))
  const next = kinds => Object.fromEntries(KINDS.map(kind => [kind, [...kinds[kind].map(row => {
    const entry = revised.get(row.itemId)
    return entry ? { ...row, revision: entry.base + 1, payload: entry.after } : row
  }), ...fresh(kind)].sort(bySourceKey)]))
  if (!plan.catalogue) {
    return { ...state, courses: state.courses.map(course => course.courseId === plan.courseId ? { ...course, kinds: next(course.kinds) } : course) }
  }
  assert.ok(!state.courses.some(course => course.courseId === plan.courseId || course.contentKey === plan.contentKey || course.slug === plan.contentKey), `${plan.code}: a course the site does not have`)
  const course = { contentKey: plan.contentKey, slug: plan.contentKey, courseId: plan.courseId, code: plan.code, title: plan.title }
  return { ...state, registry: [...state.registry, course],
    courses: [...state.courses, { ...course, bank: true, kinds: next(Object.fromEntries(KINDS.map(kind => [kind, []]))) }] }
}

/** Every course's plan, in the order of the migrations, and what the site publishes after them (`after`). */
function packagePlan(before) {
  let after = before
  const courses = COURSES.map(course => {
    const plan = course.copyOf ? copyPlan(course, after) : course.catalogue ? newCoursePlan(course) : revisedCoursePlan(course, after)
    plan.sections ??= courses0.get(course.copyOf).sections
    const { questions, theory, topics } = (course.copyOf ? COURSES.find(row => row.code === course.copyOf) : course).expected
    after = withCourse(after, plan)
    const now = after.courses.find(row => row.courseId === plan.courseId), kept = kind => plan.listed.filter(entry => entry.kind === kind && /kept$/.test(entry.field)).length
    assert.deepEqual([now.kinds.cbt_question.length, now.kinds.theory_question.length, now.kinds.note.length],
      [questions + kept('practice question'), theory + kept('theory question'), topics], `${plan.code}: her counts, and what is kept`)
    assert.equal(new Set(plan.items.map(entry => entry.itemId)).size, plan.items.length, `${plan.code}: one change an item`)
    Object.assign(plan, { rule: ruleName(course), migration: migrationFor(course) })
    courses0.set(plan.code, plan)
    return plan
  })
  return { before, after, courses }
}
const courses0 = new Map()

/** What the site publishes after every layer, this package's the last. */
function publishedAfterAll(layers) {
  return packagePlan(require('./calc-20dec.cjs').publishedAfterAll(layers)).after
}

/** Counts, and everything a person has to look at. */
function report(plan) {
  return plan.courses.map(course => {
    const count = (kind, test) => course.items.filter(entry => entry.kind === kind && test(entry)).length
    return { code: course.code, migration: course.migration, counts: Object.fromEntries(KINDS.map(kind => [kind,
      { new: count(kind, entry => !entry.base), revised: count(kind, entry => entry.base) }])), listed: course.listed, linesGone: course.linesGone, notShown: course.notShown }
  })
}

/** Whether her right option is noticeably longer than every other (the owner's measure of 28 Nov 2026). */
const longAnswers = plan => plan.courses.filter(course => !course.copyOf).map(course => [course.code, course.items.filter(entry => entry.kind === 'cbt_question' && !entry.base
  && require('./official-banks.cjs').givesAnswerAwayByLength(entry.after)).map(entry => last(entry.sourceKey))])

if (require.main === module) {
  const { contentLayers } = require('./layers.cjs')
  const plan = packagePlan(require('./calc-20dec.cjs').publishedAfterAll(contentLayers()))
  process.stdout.write(`${JSON.stringify({ courses: report(plan), longAnswers: Object.fromEntries(longAnswers(plan)) }, null, 1)}\n`)
}

module.exports = { KINDS, allReviewed, longAnswers, packagePlan, publishedAfterAll, report, textLines }
