// scripts/managed-content/package-24dec.cjs — What each course built from the owner's package of 24 Dec 2026 publishes
// (package-24dec-config.cjs), against what the site publishes after every earlier layer. A course is one plan and one
// migration: its new items at revision one, its changed ones at their next revision, and every other item it publishes, at
// the revision it has, which the migration must find around its own. What the site has and her file does not is kept
// (package-24dec-match.cjs), and every difference her CHANGES.json does not record is listed and left as it is. Only a guide
// topic whose lessons another of hers now has leaves the site, and only where the config names both.
//   node scripts/managed-content/package-24dec.cjs        prints the counts and everything listed
const assert = require('node:assert/strict')
const { isDeepStrictEqual: same } = require('node:util')
const { COURSES, migrationFor, ruleName } = require('./package-24dec-config.cjs')
const { readCourse } = require('./package-24dec-import.cjs')
const { numberedLines, readHome, readTopic } = require('./package-24dec-layout.cjs')
const { PLACEHOLDER, isRecorded, matchQuestions, norm, recordsFor, takeChanges } = require('./package-24dec-match.cjs')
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
  // A sub-part she indents under a paragraph, "  (i) simple", which the parser reads as a list that is not there.
  row = { ...row, question: row.question.replace(/(?<=\n\n) +(?=\([ivx]+\) )/g, '') }
  const plain = text => parseBlocks(text.split('\n'), where).map(block => blocksToPlain([block]).join('\n')).join('\n\n')
  const points = row.marking_points.map(point => parseInline(point.trim(), `${where} marking point`))
  return { theory_question: { prompt: plain(row.question), marks: row.marks },
    model_answer: { body: plain(row.model_answer), blocks: parseBlocks(row.model_answer.split('\n'), where) },
    rubric: { body: points.map((spans, index) => `${index + 1}. ${plainInline(spans)}`).join('\n'), points } }
}
// A record of her theory changes quotes her markdown; the site stores the answer as plain text.
const plainRecord = text => text.replace(/\*+/g, '').replace(/(^|\s)- /g, '$1• ')
/** A theory text as words alone, its tables' marks out: a record can quote part of a table. */
const inWords = text => plainRecord(text).replace(/^[\s:|-]*-{3}[\s:|-]*$/gm, '').replace(/\|/g, ' ')
/** No row of a table says the same words in other cells: `inWords` would not see it. */
function sameCells(live, hers, where) {
  const cells = line => line.split('|').map(norm).join('|').replace(/\|+$/, ''), rows = text => text.split('\n').filter(line => line.includes('|'))
  const site = new Map(rows(live).map(line => [norm(inWords(line)), cells(line)]))
  for (const line of rows(hers)) assert.equal(site.get(norm(inWords(line))) ?? cells(line), cells(line), `${where}: the cells of this row`)
}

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

/** Her topic with lines of the site's in the place of hers (config.siteLines): lines the site corrected since her file was
 *  written, which she records no change to. Each is found on both sides by its opening words, and once. */
function keepSiteLines(course, topic, site) {
  const starts = Object.entries(course.siteLines ?? {}).filter(([lesson]) => Number(lesson.split('.')[0]) === topic.number)
  const inline = value => Array.isArray(value) && value.length > 0 && value.every(part => part && typeof part.text === 'string' && Object.keys(part).every(key => ['text', 'bold', 'italic'].includes(key)))
  const find = (value, start, found = []) => {
    if (inline(value)) { if (plainInline(value).startsWith(start)) found.push(value) }
    else if (value && typeof value === 'object') Object.values(value).forEach(part => find(part, start, found))
    return found
  }
  const next = structuredClone(topic)
  for (const [number, lines] of starts) for (const line of lines) {
    const [start, hers = start] = [line].flat(), lesson = rows => rows.lessons.find(entry => entry.number === number), where = `${course.code} ${number} "${start}"`
    const theirs = find(lesson(next), hers), ours = find(lesson(site), start)
    assert.ok(theirs.length === 1 && ours.length === 1 && !same(plainInline(theirs[0]), plainInline(ours[0])), `${where}: one line on each side, and another`)
    theirs[0].splice(0, theirs[0].length, ...structuredClone(ours[0]))
  }
  return next
}
/** The site's topic that one of hers revises, by the site's number of it. */
const siteTopic = (course, live, number) => live?.kinds.note.find(row => row.payload.number === (course.from?.[number] ?? number))

/** Her guide's topics and home page, checked against each other and against her questions' topics. On the site a topic can have
 *  practice under another name than its title, or under two names, or none; those stay as they are. `practice` is every name a
 *  topic's questions have, in the guide's order. */
function readGuide(course, files, live) {
  const { code } = course, home = readHome(files.guide[0], `${code}/T0.md`), names = [], hers = []
  const topics = files.guide.slice(1).map((source, index) => {
    const number = index + 1, row = siteTopic(course, live, number)
    const kept = (course.siteLessons ?? []).filter(lesson => Number(lesson.split('.')[0]) === number)
      .map(lesson => [lesson, row.payload.lessons.find(entry => entry.number === lesson)])
    const topic = readTopic(source, `${code}/T${number}.md`, Object.fromEntries(kept)), title = course.titles?.[number] ?? topic.title
    assert.equal(topic.number, number, `${code}/T${number}.md: its number`)
    assert.ok(!course.titles?.[number] || (title !== topic.title && row.payload.title === title), `${code} topic ${number}: the site's name, which hers is not`)
    hers.push(topic.title)
    names.push(row ? (row.payload.practice ?? []).map(button => button.topic) : [title])
    return { ...(row ? keepSiteLines(course, topic, row.payload) : topic), title }
  })
  const titles = topics.map(topic => topic.title), practice = names.flat()
  const has = (rows, what, extra = []) => assert.deepEqual([...new Set(rows.map(row => row.topic))].filter(name =>
    !titles.includes(name) && !practice.includes(name) && !extra.includes(name)), [], `${code}: ${what} name the guide's topics`)
  // Her home page can list a topic by a shorter name. The site's home page lists them by their own.
  if (live) assert.equal(home.titles.length, hers.length, `${code}: the home page lists the guide's topics`)
  else assert.deepEqual(home.titles, hers, `${code}: the home page lists the guide's topics`)
  has(files.bank, 'her questions', files.bank.length ? [] : titles); has(files.theory, 'her theory questions'); has(files.formulas, 'her formulas', course.formulaTopics)
  if (files.bank.length) assert.deepEqual(practice.filter(name => !files.bank.some(row => row.topic === name)), [], `${code}: a practice question for every topic that has practice`)
  const formulaSheet = files.formulas.map(row => {
    const topic = [titles.indexOf(row.topic), names.findIndex(list => list.includes(row.topic)), (course.formulaTopics ?? []).indexOf(row.topic)].find(index => index >= 0)
    return { name: row.name, formula: row.formula, topic: topic + 1 }
  })
  return { home, topics, titles, practice, formulaSheet }
}

function overviewPayload(title, { home, formulaSheet }) {
  return { title, body: home.body, outcomes: home.outcomes, ...(home.assessment ? { assessment: home.assessment } : {}), ...(formulaSheet.length ? { formulaSheet } : {}),
    ...(home.law ? { lawNote: { title: LAW_TITLE, items: home.law } } : {}) }
}
/** `link` is the link the site's topic has to a theory question the owner content rule took off the site (22 Nov 2026). It opens
 *  nothing while that question is off, so it stays as it is. */
const notePayload = (topic, practice, link) => require('./study-guides.cjs').guideTopicPayload({ ...topic, theory: link ? { question: link.question } : null },
  link?.itemId ?? null, practice)

/** Every line of text in a payload, to see what a new revision of a page no longer says. */
const textLines = value => typeof value === 'string' ? [value] : Array.isArray(value)
  ? value.length && value.every(part => part && typeof part === 'object' && typeof part.text === 'string' && !('items' in part) && !('blocks' in part))
    ? [value.map(part => part.text).join('')] : value.flatMap(textLines)
  : value && typeof value === 'object' ? Object.values(value).flatMap(textLines) : []
const ADDED = '(nothing: add this)'
// A list marker, or a number the site once had in a title ("2. Hellenistic period").
const unmarked = text => text.replace(/^(?:[-•] |\d+\. )/, '')
/** The lines a page loses that her records do not name. Her guide replaces the site's (her notes), and a page is one text, so a
 *  line cannot be kept beside hers. The build stops instead, until each has been read and the course's `reviewed` names it by
 *  its opening words (allReviewed). Spaces, capitals, punctuation and list numbers are not a line's words, a minus sign is; a list
 *  the site has on one line is read as its items; and a record that quotes part of a line changes that part. */
function linesGone(before, after, changes, label) {
  const read = text => unmarked(norm(text.replace(/\*+/g, '')))
  const close = text => text.toLowerCase().replace(/(?<= )-(?= )/g, '−').replace(/(?<!\d)\.|\.(?!\d)|[^\p{L}\p{N}\p{S}.−%]/gu, '')
  const records = changes.flatMap(change => {
    const from = [change.old].flatMap(textLines).map(read), to = [change.new].flatMap(textLines).map(read)
    return from.map((old, index) => ({ from: old, to: from.length === to.length ? to[index] : null }))
  }).filter(({ from }) => from)
  // Sentences she adds inside a line: the line is there still, around them.
  const added = records.filter(({ from, to }) => to && from === ADDED).map(({ to }) => close(to))
  const all = textLines(after).map(line => close(read(line))).join('\n'), without = added.reduce((text, sentence) => text.replaceAll(sentence, ''), all)
  // A label of the site's that she removes everywhere (the course's `label`), with what it says in brackets.
  const bare = label ? [new RegExp(`\\b${label}\\b`, 'g'), new RegExp(`\\b${label}: [^);]*|\\b${label}\\b`, 'g')] : []
  const there = line => [line, ...bare.map(pattern => line.replace(pattern, ''))].map(close).some(text => all.includes(text) || without.includes(text))
  const items = line => / 2\. \S/.test(line) ? numberedLines(`1. ${line}`, 'the site').map(read) : [line]
  // A page's first line is in its payload twice.
  return [...new Set(textLines(before).map(norm).filter(line => line && !/^\d+\.\d+$/.test(line) && line !== 'Explain more').flatMap(items).map(read))].filter(line => line && !there(line)
    && !records.some(({ from, to }) => from.includes(line) || (to === null && line.includes(from)))
    && !records.some(({ from, to }) => to !== null && line.includes(from) && there(line.replace(from, () => to)))
    && !there(records.reduce((text, { from, to }) => to !== null && text.includes(from) ? text.replace(from, () => to) : text, line)))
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
  return { ...course, courseId, items, audited: {}, listed: [], linesGone: [], sections: guide.practice, notShown: guide.home.notShown }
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
  const { code, contentKey } = course, live = state.courses.find(row => row.contentKey === contentKey)
  assert.ok(live && live.kinds.course_overview.length === 1, `${code}: a course the site publishes`)
  const files = readCourse(code), guide = readGuide(course, files, live), { changes } = files
  const { courseId, kinds } = live, items = [], listed = []
  // Practice questions.
  // Changes her record describes in words, read one by one: each is named in the config, and each is used.
  const unsaid = new Set(course.said ?? []), said = name => (course.said ?? []).includes(name) && (unsaid.delete(name), true)
  const bank = matchQuestions({ code, changes, live: kinds.cbt_question.map(row => ({ id: last(row.sourceKey), payload: row.payload, row })),
    hers: files.bank.map(row => ({ id: row.id, payload: bankPayload(row, `${code} ${row.id}`) })), renumbered: course.renumbered })
  for (const match of bank.matched) {
    const next = takeChanges(match, changes, { topics: course.topics, said })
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
  for (const [id, pairs] of Object.entries(course.joined ?? {})) for (const [broken, whole] of pairs) {
    const row = files.theory.find(entry => entry.id === id)
    assert.equal(row?.model_answer.split(broken).length, 2, `${code} ${id}: "${broken}" once`)
    row.model_answer = row.model_answer.replace(broken, () => whole)
  }
  const payloads = new Map(files.theory.map(row => [row.id, theoryPayloads(row, `${code} ${row.id}`)]))
  const asQuestion = (id, prompt, explanation) => ({ id, payload: { prompt, options: [], explanation } })
  // Where the site publishes no theory, her placeholders stand for the topics' own questions, which the owner content rule took off
  // (22 Nov 2026). They are hers now, and new: each gets the next id of the course.
  const unlisted = !kinds.theory_question.length && files.theory.every(row => PLACEHOLDER.test(row.id))
  if (unlisted) {
    files.theory = files.theory.map((row, index) => ({ ...row, id: `${code}-T${String(index + 1).padStart(3, '0')}`, herId: row.id }))
    for (const row of files.theory) payloads.set(row.id, payloads.get(row.herId))
  }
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
      assert.ok(next[kind].marks === rows[kind].payload.marks, `${code} ${hers.id}: other marks`)
      if (isRecorded(inWords(text(rows[kind].payload)), inWords(text(next[kind])), records, inWords) || said(`${hers.id} ${kind.replace('_', ' ')}`)) {
        sameCells(text(rows[kind].payload), text(next[kind]), `${code} ${hers.id} ${kind}`)
        taken.set(kind, next[kind])
      } else listed.push({ kind: kind.replace('_', ' '), id, herId: hers.id, field: 'text', live: text(rows[kind].payload), hers: text(next[kind]) })
    }
    if (!taken.size) continue
    const behind = listed.filter(entry => entry.herId === hers.id && entry.kind !== 'theory question')
    assert.ok(!taken.has('theory_question') || !behind.length, `${code} ${hers.id}: a new question, and the ${behind.map(({ kind }) => kind).join(' and ')} would stay`)
    const moved = taken.has('theory_question'), revision = row.revision + (moved ? 1 : 0)
    for (const [kind] of THEORY) {
      if (!taken.has(kind) && !moved) continue
      items.push(item(kind, rows[kind], taken.get(kind) ?? rows[kind].payload,
        kind === 'theory_question' ? {} : { beforeParent: row.revision, parentRevision: revision }))
    }
  }
  assert.deepEqual([...unsaid], [], `${code}: a change named as described, and not there`)
  listed.push(...theory.missing.map(({ id }) => ({ kind: 'theory question', id, field: 'not in her file; kept' })))
  theory.added.map(({ id }) => files.theory.find(row => row.id === id)).sort((a, b) => a.id < b.id ? -1 : 1)
    .forEach((row, index) => items.push(...newTheory(courseId, row, kinds.theory_question.length + index + 1, code)))
  // Her guide, topic by topic, and her home page.
  const gone = [], retired = Object.entries(course.retired ?? {}).map(([number, into]) =>
    ({ row: kinds.note.find(note => note.payload.number === Number(number)), into }))
  for (const topic of guide.topics) {
    const row = siteTopic(course, live, topic.number)
    assert.ok(row && row.payload.title === topic.title, `${code} topic ${topic.number}: the site's topic of that number and title`)
    const after = notePayload(topic, row.payload.practice ?? [], row.payload.theory)
    // The site's own page with other bold or italics is no change she made: the site's stays.
    if (same(textLines(after), textLines(row.payload)) && after.number === row.payload.number) continue
    const before = [row, ...retired.filter(({ into }) => into === topic.number).map(entry => entry.row)].map(note => note.payload)
    gone.push(...linesGone(before, after, changes, course.label).map(line => ({ page: `topic ${topic.number}`, line })))
    items.push(item('note', row, after))
  }
  // A topic whose lessons and questions another of hers has. It leaves the site, and its item and history stay.
  for (const { row, into } of retired) {
    assert.ok(row && guide.topics[into - 1] && !(row.payload.practice ?? []).some(button => guide.practice.includes(button.topic)), `${code}: the topic that goes, and the one that has its questions`)
    items.push({ ...item('note', row, null), retire: true })
  }
  assert.equal(kinds.note.length, guide.topics.length + retired.length, `${code}: every topic of the site's guide`)
  const [overview] = kinds.course_overview
  const after = { ...overviewPayload(overview.payload.title, guide) }
  for (const key of ['formulaSheet', 'examFocus', 'outlineMap']) if (overview.payload[key] && !after[key]) after[key] = overview.payload[key]
  if (!same(textLines(after), textLines(overview.payload))) {
    gone.push(...linesGone(overview.payload, after, changes, course.label).map(line => ({ page: 'home page', line })))
    items.push(item('course_overview', overview, after))
  }
  allReviewed(course, gone)
  return { ...course, courseId, items, listed, linesGone: gone, sections: guide.practice, notShown: guide.home.notShown,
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

/** A copy the site has already: each item its source changes, changed the same way, under the copy's own title. A source's hidden
 *  theory link names the source's own question, and a copy has none. */
function revisedCopyPlan(course, state, source) {
  const { code, contentKey, copyOf } = course, live = state.courses.find(row => row.contentKey === contentKey)
  const before = source.live, { courseId, kinds } = live, all = KINDS.flatMap(kind => kinds[kind]), own = new Map(all.map(row => [`${row.kind} ${row.sourceKey}`, row]))
  const bare = ({ theory: _link, title: _title, ...payload }) => payload, key = row => `${row.kind} ${row.sourceKey}`
  const sourceRows = KINDS.flatMap(kind => before.kinds[kind]), absent = sourceRows.filter(row => !own.has(key(row))).map(key)
  // LAG-PRM109 has no home page of its own; the page shows its topics without one.
  assert.deepEqual(absent, kinds.course_overview.length ? [] : ['course_overview course-overview'], `${code}: what ${copyOf} has and it does not`)
  assert.equal(all.length, sourceRows.length - absent.length, `${code}: nothing of its own`)
  for (const row of sourceRows) if (own.has(key(row))) assert.ok(same(bare(own.get(key(row)).payload), bare(row.payload)), `${code} ${key(row)}: a copy of ${copyOf}'s`)
  const copied = new Map(sourceRows.filter(row => own.has(key(row))).map(row => [row.itemId, own.get(key(row)).itemId])), items = []
  for (const entry of source.items.slice().sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))) {
    const row = own.get(key(entry))
    if (absent.includes(key(entry))) continue
    const text = () => {
      const { theory: _link, ...payload } = entry.after
      return entry.kind === 'course_overview' ? { ...payload, title: row.payload.title } : payload
    }
    const { position, parentRevision, beforeParent, taken } = entry, extra = Object.fromEntries(Object.entries({ position, parentRevision, beforeParent, taken }).filter(([, value]) => value !== undefined))
    if (entry.base) {
      assert.equal(Boolean(row), true, `${code} ${key(entry)}: on the copy`)
      // The copy's own revisions: they can be fewer than its source's.
      if (row.parentItemId) {
        const parent = all.find(other => other.itemId === row.parentItemId), moves = source.items.some(other => other.itemId === entry.parentItemId)
        Object.assign(extra, { beforeParent: parent.revision, parentRevision: parent.revision + (moves ? 1 : 0) })
      }
      items.push(entry.retire ? { ...item(entry.kind, row, null), retire: true } : item(entry.kind, row, text(), extra))
      continue
    }
    assert.ok(!row, `${code} ${key(entry)}: new on the copy`)
    const ids = entry.kind === 'cbt_question' ? questionIds(courseId, entry.sourceKey) : { itemId: newId(courseId, entry.kind, entry.sourceKey) }
    copied.set(entry.itemId, ids.itemId)
    items.push(item(entry.kind, { ...ids, sourceKey: entry.sourceKey, parentItemId: entry.parentItemId && copied.get(entry.parentItemId) }, text(), extra))
  }
  return { ...course, courseId, items, listed: [], linesGone: [], notShown: [], absent, audited: audited(live, items) }
}

/** What the site publishes once one course's plan is applied. */
function withCourse(state, plan) {
  const gone = new Set(plan.items.filter(entry => entry.retire).map(entry => entry.itemId))
  const revised = new Map(plan.items.filter(entry => entry.base).map(entry => [entry.itemId, entry]))
  const fresh = kind => plan.items.filter(entry => !entry.base && entry.kind === kind).map(entry => ({ itemId: entry.itemId, courseId: plan.courseId, kind,
    questionId: entry.questionId, sourceKey: entry.sourceKey, parentItemId: entry.parentItemId, revision: 1, payload: entry.after }))
  const next = kinds => Object.fromEntries(KINDS.map(kind => [kind, [...kinds[kind].filter(row => !gone.has(row.itemId)).map(row => {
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
    const live = after.courses.find(row => row.contentKey === course.contentKey)
    const plan = course.copyOf ? course.catalogue ? copyPlan(course, after) : revisedCopyPlan(course, after, courses0.get(course.copyOf))
      : course.catalogue ? newCoursePlan(course) : revisedCoursePlan(course, after)
    plan.sections ??= courses0.get(course.copyOf).sections
    const { questions, theory, topics } = (course.copyOf ? COURSES.find(row => row.code === course.copyOf) : course).expected
    after = withCourse(after, plan)
    const now = after.courses.find(row => row.courseId === plan.courseId), kept = kind => plan.listed.filter(entry => entry.kind === kind && /kept$/.test(entry.field)).length
    assert.deepEqual([now.kinds.cbt_question.length, now.kinds.theory_question.length, now.kinds.note.length],
      [questions + kept('practice question'), theory + kept('theory question'), topics], `${plan.code}: her counts, and what is kept`)
    assert.equal(new Set(plan.items.map(entry => entry.itemId)).size, plan.items.length, `${plan.code}: one change an item`)
    // What the course published before, for a copy to follow; not part of what is built.
    Object.defineProperty(plan, 'live', { value: live, enumerable: false })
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
      { new: count(kind, entry => !entry.base), revised: count(kind, entry => entry.base && !entry.retire), retired: count(kind, entry => entry.retire) }])), listed: course.listed, linesGone: course.linesGone, notShown: course.notShown }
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

module.exports = { KINDS, allReviewed, keepSiteLines, linesGone, longAnswers, packagePlan, publishedAfterAll, report, textLines, sameCells, theoryPayloads }
