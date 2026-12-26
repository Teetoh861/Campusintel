// Read-only sizing against every published guide (including the course copies): Ask Campus Bot on a topic page, and the
// Campus Bot page's chat (courseChatReport).
// Run: node -r ./lib/auth/test-loader.cjs scripts/campus-bot/chat-capacity.cjs
const { loadSource } = require('../managed-content/source-manifest.cjs')
const { contentLayers } = require('../managed-content/layers.cjs')
const { notesContextFromTopic } = require('../../lib/campus-bot/notes-context.ts')
const { buildAskPrompt } = require('../../lib/campus-bot/prompts.ts')
const { buildCourseChatPrompt } = require('../../lib/campus-bot/course-chat-prompt.ts')
const { courseChatNotes } = require('../../lib/campus-bot/course-chat.ts')
const { promptTokenBound, fitChatPrompt } = require('../../lib/campus-bot/model-call.ts')
const { CHAT_LIMITS } = require('../../lib/campus-bot/contract.ts')

const READ_CEILING = 18_000
const READ_ROUNDING = 500
// Match private.guide_inline_text, private.guide_blocks_text and private.note_passages_of.
const inline = spans => (spans ?? []).map(span => span.text ?? '').join('')
function blocks(values, depth = 0) {
  if (!Array.isArray(values) || depth > 6) return ''
  const indent = '  '.repeat(Math.min(Math.max(depth, 0), 6))
  let out = ''
  for (const block of values) {
    if (block.type === 'paragraph') out += indent + inline(block.text) + '\n'
    else if (block.type === 'preformatted') out += (block.text ?? '') + '\n'
    else if (block.type === 'list') {
      let number = /^\d{1,4}$/.test(String(block.start)) ? block.start : 1
      for (const item of block.items) {
        out += indent + (block.ordered ? number + '. ' : '- ') + inline(item.text) + '\n' + blocks(item.blocks, depth + 1)
        number++
      }
    } else if (block.type === 'table') {
      for (const row of [block.header, ...block.rows]) out += indent + row.map(inline).join(' | ') + '\n'
    }
  }
  return out
}
function passages(payload) {
  return [
    { heading: 'What you must know', body: (inline(payload.mustKnow) + '\n' + blocks(payload.introMore)).trim() },
    ...payload.lessons.map(lesson => ({ heading: [lesson.number, lesson.title].join(' ').trim(),
      body: (blocks(lesson.mustKnow) + blocks(lesson.explainMore)).trim() })),
    { heading: 'Recap', body: blocks(payload.recap).trim() },
  ].filter(row => row.body !== '')
}

/** The same final published state used by the managed-content parity tests. */
function publishedTopics() {
  const layers = contentLayers()
  const { plans: banks, copies, later, guides, guideCopies, laterGuides } = layers
  // After every layer: the 8 Dec handoff, part A of the rest of the 13 Dec update (its revised topics and LAG-PRM109's copy),
  // then the calculations update of 20 Dec 2026 and the owner's package of 24 Dec 2026.
  const after = require('../managed-content/package-24dec.cjs').publishedAfterAll(layers)
  const catalogue = loadSource().courses
  return after.courses.flatMap(course => {
    const repository = catalogue.find(row => row.contentKey === course.contentKey)
    const imported = [...banks, ...copies, ...later, ...guides, ...guideCopies, ...laterGuides]
      .find(row => row.courseId === course.courseId)
    return course.kinds.note.map(note => ({ itemId: note.itemId, courseId: course.courseId,
      code: imported?.code ?? repository?.code ?? course.code ?? course.slug,
      courseTitle: repository?.title ?? imported?.course?.title ?? course.title ?? course.slug,
      payload: note.payload, passages: passages(note.payload) }))
  })
}

/** Size the current prompt with maximum valid fields, including a check on every bot turn and Explain again's rule.
 * The strict wire shape allows twelve bot messages, so this deliberately bounds that too.
 * An optional database snapshot uses the same shape as publishedTopics(), with SQL-extracted passages. */
function capacityReport(topics = publishedTopics()) {
  const history = Array.from({ length: CHAT_LIMITS.plusTurns }, () => ({ role: 'bot',
    text: 'x'.repeat(CHAT_LIMITS.turnChars), check: 'q'.repeat(CHAT_LIMITS.checkChars) }))
  const limits = { model: 'claude-haiku-5-5', maxInputTokens: READ_CEILING, maxOutputTokens: 1_500 }
  const rows = topics.map(topic => {
    const title = topic.payload.title
    const notes = notesContextFromTopic(title, topic.passages)
    if (notes === null) throw new Error(`No passages for ${topic.code}: ${title}`)
    const course = { code: topic.code, title: topic.courseTitle }
    const build = (context, turns) => buildAskPrompt(course, title, context, turns,
      'm'.repeat(CHAT_LIMITS.messageChars), true)
    const fitted = fitChatPrompt(notes, history, build, limits)
    return { itemId: topic.itemId, course: topic.code, topic: title,
      noteChars: notes.passages.reduce((sum, passage) => sum + passage.text.length, 0),
      fullInputBound: promptTokenBound(build(notes, history)),
      notesOnlyBound: promptTokenBound(build(notes, [])),
      keptMessages: fitted?.turns.length ?? 0,
      lostLessons: notes.passages.slice(fitted?.notes.passages.length ?? 0).map(passage => passage.heading) }
  })
  const largest = rows.reduce((a, b) => b.fullInputBound > a.fullInputBound ? b : a)
  const needed = Math.ceil(largest.fullInputBound / READ_ROUNDING) * READ_ROUNDING
  return { topics: rows.length, largest, fullHistoryReadRequired: needed,
    chosenRead: Math.min(needed, READ_CEILING), written: limits.maxOutputTokens,
    // The shipped tiers have weight 5 and the writing model Haiku has price weight 1.
    haikuReservation: Math.min(needed, READ_CEILING) + 5 * limits.maxOutputTokens,
    topicsWithShorterMemory: rows.filter(row => row.keptMessages < CHAT_LIMITS.plusTurns),
    notesLostAt18000: rows.filter(row => row.lostLessons.length > 0) }
}

// begin_campus_bot_course_chat (20261215100000): a topic is sent whole within 36,000 characters (its first passage
// always); a typed message on no topic gets up to 8 passages found within 12,000 characters (the first always).
const TOPIC_CHARS = 36_000
const SEARCH_CHARS = 12_000
const SEARCH_PASSAGES = 8
const within = (rows, maxChars, maxRows = Infinity) => {
  let running = 0
  return rows.filter((row, index) => {
    running += row.body.length
    return index < maxRows && (index === 0 || running <= maxChars)
  })
}

/**
 * The Campus Bot page's chat (owner decisions of 14 December 2026), with maximum history and message as above:
 * - a starter, a reply's button or a follow-up on a topic: the topic whole, its "Topic:" line, no topics list;
 * - a typed message on no topic: the course's longest passages as a search could return them, and every topic of the
 *   course in <topics>.
 */
function courseChatReport(topics = publishedTopics()) {
  const history = Array.from({ length: CHAT_LIMITS.plusTurns }, () => ({ role: 'bot',
    text: 'x'.repeat(CHAT_LIMITS.turnChars), check: 'q'.repeat(CHAT_LIMITS.checkChars) }))
  const limits = { model: 'claude-haiku-5-5', maxInputTokens: READ_CEILING, maxOutputTokens: 1_500 }
  const message = 'm'.repeat(CHAT_LIMITS.messageChars)
  const measure = (notes, build) => {
    const fitted = fitChatPrompt(notes, history, build, limits)
    return { noteChars: notes.passages.reduce((sum, passage) => sum + passage.text.length, 0),
      fullInputBound: promptTokenBound(build(notes, history)), notesOnlyBound: promptTokenBound(build(notes, [])),
      keptMessages: fitted?.turns.length ?? 0,
      lostLessons: notes.passages.slice(fitted?.notes.passages.length ?? 0).map(passage => passage.heading) }
  }
  const rowsOf = (topic, list) => list.map((passage, index) => ({ item_id: topic.itemId, ordinal: index + 1,
    topic_number: 1, topic_title: topic.payload.title, heading: passage.heading, body: passage.body }))
  const onTopic = topics.map(topic => {
    const course = { code: topic.code, title: topic.courseTitle }
    const { notes } = courseChatNotes(rowsOf(topic, within(topic.passages, TOPIC_CHARS)))
    return { itemId: topic.itemId, course: topic.code, topic: topic.payload.title, ...measure(notes,
      (context, turns) => buildCourseChatPrompt(course, topic.payload.title, null, context, turns, message)) }
  })
  const courses = new Map()
  for (const topic of topics) {
    const key = topic.courseId ?? topic.code
    courses.set(key, [...(courses.get(key) ?? []), topic])
  }
  const typed = [...courses.values()].map(list => {
    const course = { code: list[0].code, title: list[0].courseTitle }
    const longest = list.flatMap(topic => rowsOf(topic, topic.passages)).sort((a, b) => b.body.length - a.body.length)
    const { notes } = courseChatNotes(within(longest, SEARCH_CHARS, SEARCH_PASSAGES))
    const listed = list.map((topic, index) => ({ number: index + 1, title: topic.payload.title }))
    return { course: course.code, topics: list.length, ...measure(notes,
      (context, turns) => buildCourseChatPrompt(course, null, null, context, turns, message, false, listed)) }
  })
  const largest = rows => rows.reduce((a, b) => b.fullInputBound > a.fullInputBound ? b : a)
  return { topics: onTopic.length, courses: typed.length,
    largestOnTopic: largest(onTopic), largestTyped: largest(typed),
    onTopicWithShorterMemory: onTopic.filter(row => row.keptMessages < CHAT_LIMITS.plusTurns).length,
    typedWithShorterMemory: typed.filter(row => row.keptMessages < CHAT_LIMITS.plusTurns).length,
    onTopicNotesLostAt18000: onTopic.filter(row => row.lostLessons.length > 0),
    typedNotesLostAt18000: typed.filter(row => row.lostLessons.length > 0) }
}

if (require.main === module) {
  const fs = require('node:fs')
  const topics = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : publishedTopics()
  process.stdout.write(JSON.stringify({ ask: capacityReport(topics), courseChat: courseChatReport(topics) }, null, 2)
    + '\n')
}
module.exports = { capacityReport, courseChatReport, passages, publishedTopics }
