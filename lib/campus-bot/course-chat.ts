// lib/campus-bot/course-chat.ts — One message in a Campus Bot page chat about a whole course, over an injected, already
// authorized environment. The database decides the course the student may ask about, the funding, the limits and the
// saved-chat caps, reads the chat so far from storage, and returns the study guide passages for the message
// (begin_campus_bot_course_chat): no question bank or answer key is ever in reach. Ask Campus Bot's reply guards apply.
// Each reply has one kind (owner decisions of 14 December 2026), settled here from what the model wrote and checked
// again by the database: the passages a reply drew on are checked and turned into its source line, a quick check is
// shown only when its answer is in those passages, and a reply that says it answers from the study guide but names no
// passage it was given is an answer from beyond it. A typed message that only follows on ("why?") or only asks for
// flashcards is about the topic the chat is on, which the database finds.
import 'server-only'
import { checkPending, readChatReply, recentTurns } from './ask'
import { CHAT_LIMITS, COURSE_REPLY_KINDS } from './contract'
import { EXPLAIN_TOPIC_MESSAGE, buildCourseChatPrompt } from './course-chat-prompt'
import { readFlashcards } from './flashcards'
import { asksForFlashcards, isFollowUp, onlyAsksForFlashcards } from './follow-up'
import { callCampusBotModel, fitChatPrompt, fitNotesPrompt } from './model-call'
import { passageById } from './notes-context'
import { buildFlashcardsPrompt, EXPLAIN_AGAIN_MESSAGE } from './prompts'
import { answerWords, studentText, wholeWordCount, wordFinder } from './reply-text'
import type { UsageReport } from '@/lib/ai-practice/contract'
import type { ProviderDiagnostic, ProviderErrorCode, QuestionGenerationProvider } from '@/lib/ai-practice/provider'
import type { ChatGuard, ChatRemoved, ChatReply } from './ask'
import type { CampusBotNoticeKind, CourseChatAction, CourseChatMode, CourseChatResult, CourseReplyKind,
  CourseTopicAction, Flashcard, GuideSource } from './contract'
import type { CampusBotModelLimits } from './model-call'
import type { NotesContext, NotesPassage } from './notes-context'
import type { ChatTurn, CourseLabel } from './prompts'

/** Deadline of the one call, as Ask's; the reservation outlasts admission, this and settlement. */
export const COURSE_CHAT_TIMEOUT_MS = 25_000

/** A source as the database keeps it: the passage's topic item, its place in that topic, the topic's place in the study
 *  guide, and the lesson the passage is ("5.3"), or null for a topic's opening or recap. */
export type SavedSource = { kind: 'guide'; item_id: string; ordinal: number; topic_number: number; lesson: string | null }

/** A passage as the database chose it, numbered for the model (N1, N2, ...) by notes-context. */
export type CourseChatPassage = { itemId: string; ordinal: number; topicNumber: number; topicTitle: string }
/** A study guide topic of the course, by its place in the guide. */
export type CourseChatTopic = { itemId: string; number: number; title: string }
/** A passage as begin_campus_bot_course_chat returns it. */
export type CourseChatPassageRow = { item_id: string; ordinal: number; topic_number: number; topic_title: string
  heading: string; body: string }

/** The passages the database chose, as the model is sent them (N1, N2, ...) and where each is in the study guide. */
export function courseChatNotes(rows: ReadonlyArray<CourseChatPassageRow>):
  { notes: NotesContext; passages: CourseChatPassage[] } {
  return {
    notes: { passages: rows.map((row, index) => ({ id: `N${index + 1}`, topicItemId: row.item_id,
      topicNumber: row.topic_number, topicTitle: row.topic_title, heading: row.heading, text: row.body })) },
    passages: rows.map(row => ({ itemId: row.item_id, ordinal: row.ordinal, topicNumber: row.topic_number,
      topicTitle: row.topic_title })),
  }
}

export type CourseChatBegin =
  // `topic` is the topic the request named, or for a follow-up the one the chat is on; `topics` the course's study
  // guide topics, which a clarifying question may offer.
  | { state: 'started'; replyId: string; chatId: string; limits: CampusBotModelLimits; course: CourseLabel
      topic: CourseChatTopic | null; topics: ReadonlyArray<CourseChatTopic>; notes: NotesContext
      passages: ReadonlyArray<CourseChatPassage>; history: ReadonlyArray<ChatTurn> }
  // This message was already answered and is saved in this chat.
  | { state: 'saved'; chatId: string }
  | { state: 'session-limit' | 'week-limit'; resetsAt: string | null }
  | { state: 'signed-out' | 'disabled' | 'not-found' | 'exam-open' | 'locked' | 'not-entitled' | 'busy'
      | 'undelivered-limit' | 'pass-limit' | 'capacity' | 'chat-deleted' | 'chat-full' | 'course-full'
      | 'saved-full' }

export type CourseChatSettlement =
  // A reply and its kind; a clarifying question's topics (item ids) and what tapping one asks, otherwise none.
  | { outcome: 'answered'; kind: CourseReplyKind; reply: ChatReply; sources: ReadonlyArray<SavedSource>
      topics: ReadonlyArray<string>; topicAction: CourseTopicAction | null; usage: UsageReport }
  | { outcome: 'flashcards'; cards: Flashcard[]; usage: UsageReport }
  | { outcome: 'failed'; usage: UsageReport | null }

export type CourseChatCommand = { courseId: string; chatId: string | null; requestId: string; message: string
  topicItemId?: string; action?: CourseChatAction; mode?: CourseChatMode }

export type CourseChatEnv = {
  provider: QuestionGenerationProvider | null
  begin(command: { requestId: string; courseId: string; chatId: string | null; topicItemId: string | null
    query: string }, generate: boolean): Promise<CourseChatBegin | null>
  /** Settle and save. The chat's id once the message and its reply are saved; 'failed' when nothing was saved. */
  finish(replyId: string, settlement: CourseChatSettlement, turn: { message: string; action?: CourseChatAction
    mode?: CourseChatMode }): Promise<{ chatId: string } | 'failed' | null>
  notice(): Promise<CampusBotNoticeKind>
  plansOnSale(): Promise<boolean>
  reportProviderProblem(code: ProviderErrorCode, diagnostic: ProviderDiagnostic): void
}

const LESSON = /^([1-9]\d?\.[1-9]\d?)\s/

/** A passage heading's lesson number ("5.3 Straight-line method" is lesson 5.3); null for "What you must know", a
 *  recap, or any heading that does not start with one. */
export function lessonOf(heading: string): string | null {
  return LESSON.exec(heading.trim())?.[1] ?? null
}

/** The passages a reply drew on, as the server checked them: passages it was sent, once each, in the model's order, at
 *  most three, each with its source. Anything else the model listed is ignored. */
function citedPassages(json: unknown, notes: NotesContext, passages: ReadonlyArray<CourseChatPassage>):
  Array<{ passage: NotesPassage; source: SavedSource }> {
  const listed = typeof json === 'object' && json !== null ? (json as { sources?: unknown }).sources : undefined
  if (!Array.isArray(listed)) return []
  const cited: Array<{ passage: NotesPassage; source: SavedSource }> = []
  for (const id of listed) {
    if (typeof id !== 'string' || cited.length >= 3) continue
    const passage = passageById(notes, id)
    const index = passage === null ? -1 : notes.passages.indexOf(passage)
    const chosen = index < 0 ? undefined : passages[index]
    if (passage === null || chosen === undefined || cited.some(kept => kept.passage.id === passage.id)) continue
    cited.push({ passage, source: { kind: 'guide', item_id: chosen.itemId, ordinal: chosen.ordinal,
      topic_number: chosen.topicNumber, lesson: lessonOf(passage.heading) } })
  }
  return cited
}

/** The passages a reply drew on, as the server checked them: ids of passages it was sent, once each, in the model's
 *  order, at most three. Anything else the model listed is ignored. */
export function replySources(json: unknown, notes: NotesContext, passages: ReadonlyArray<CourseChatPassage>):
  SavedSource[] {
  return citedPassages(json, notes, passages).map(cited => cited.source)
}

/** Whether a check question's answer is in these passages (their headings and text): every word of it worth comparing
 *  (answerWords), in any simple form ("strategy", "strategies"), numbers as they are; an answer of short words only
 *  ("IS") must stand there whole. Owner decision D1: a check whose answer is not word for word in the passages the
 *  reply cites is not shown. */
export function answerInPassages(answer: string, passages: ReadonlyArray<NotesPassage>): boolean {
  const text = passages.map(passage => `${passage.heading}\n${passage.text}`).join('\n')
  if (text.trim() === '') return false
  const words = answerWords(answer, '')
  if (words.length === 0) return wholeWordCount(text, answer.trim()) > 0
  const has = wordFinder(text)
  return words.every(word => has(word))
}

/** Which of the server's own checks of a reply's kind changed what the model wrote: kept for the human review, never
 *  shown or stored. */
export type CourseReplyGuard = 'kind-answer-by-verdict' | 'kind-answer-for-button' | 'kind-beyond-without-source'
  | 'kind-extras-removed' | 'sources-dropped' | 'topics-dropped'

/** What the server knows of the message a reply answers. */
export type CourseReplyContext = {
  /** The button or starter the message came from; none for a typed message. */
  action?: CourseChatAction
  /** Whether the last Campus Bot turn sent with the message asked a check question. */
  pending: boolean
  /** The passages the model was sent, numbered as it saw them, and where each is in the study guide. */
  notes: NotesContext
  passages: ReadonlyArray<CourseChatPassage>
  /** The topics the model was sent in <topics>, which a clarifying question may offer; none when none were sent. */
  topics: ReadonlyArray<CourseChatTopic>
  /** Whether the message asked for flashcards: a clarifying question's topics then make flashcards. */
  flashcards: boolean
}

/** A reply as the server settled it. */
export type SettledCourseReply = { kind: CourseReplyKind; reply: ChatReply | null; sources: SavedSource[]
  topics: string[]; topicAction: CourseTopicAction | null; guards: Array<ChatGuard | CourseReplyGuard>
  removed: ChatRemoved }

/**
 * A course chat reply as the student may see it, or null when the model's answer is not one; `reply` is null when the
 * guards leave nothing to show. The kind is the server's, from what the model wrote and what it was sent:
 * - a reply that marks the answer to a check question that was waiting is an answer, whatever kind the model gave;
 * - a reply to Explain a topic simply or Explain again is an answer or from beyond the study guide, nothing else;
 * - an answer that names no passage it was sent, and marks nothing, is from beyond the study guide;
 * - only an answer has a verdict, a check question or a memory trick; only an answer or pushback has sources; only a
 *   clarifying question offers topics, the ones it was sent (once each, at most three), and they make flashcards when
 *   the message asked for them, otherwise each explains its topic simply.
 * Ask Campus Bot's guards (readChatReply) then run on the answer, and its check question is kept only when its answer is
 * in the passages it cites (answerInPassages).
 */
export function settleCourseReply(json: unknown, context: CourseReplyContext): SettledCourseReply | null {
  if (typeof json !== 'object' || json === null) return null
  const fields = json as Record<string, unknown>
  const { kind: rawKind, verdict: rawVerdict, reply, memoryTrick, check, checkAnswer, topics: rawTopics } = fields
  if (typeof rawKind !== 'string' || !(COURSE_REPLY_KINDS as ReadonlyArray<string>).includes(rawKind)
      || !Array.isArray(rawTopics) || typeof rawVerdict !== 'string' || typeof reply !== 'string'
      || typeof memoryTrick !== 'string' || typeof check !== 'string' || typeof checkAnswer !== 'string') return null
  const guards: CourseReplyGuard[] = []
  const explainAgain = context.action === 'explain-again'
  let kind = rawKind as CourseReplyKind
  const marks = rawVerdict !== 'none' && context.pending && !explainAgain
  if (marks && kind !== 'answer') {
    kind = 'answer'
    guards.push('kind-answer-by-verdict')
  }
  if (context.action !== undefined && kind !== 'answer' && kind !== 'beyond') {
    kind = 'answer'
    guards.push('kind-answer-for-button')
  }
  const cited = kind === 'answer' || kind === 'pushback' ? citedPassages(json, context.notes, context.passages) : []
  if (kind !== 'answer' && kind !== 'pushback' && Array.isArray(fields.sources) && fields.sources.length > 0) {
    guards.push('sources-dropped')
  }
  if (kind === 'answer' && cited.length === 0 && !marks) {
    kind = 'beyond'
    guards.push('kind-beyond-without-source')
  }
  const answer = kind === 'answer'
  if (!answer && (rawVerdict !== 'none' || check.trim() !== '' || memoryTrick.trim() !== '')) {
    guards.push('kind-extras-removed')
  }
  const read = readChatReply({ inNotes: answer || kind === 'pushback', reply, verdict: answer ? rawVerdict : 'none',
    memoryTrick: answer ? memoryTrick : '', check: answer ? check : '', checkAnswer: answer ? checkAnswer : '' },
  context.pending, explainAgain, answer ? value => answerInPassages(value, cited.map(item => item.passage)) : undefined)
  if (read === null) return null
  // A clarifying question's topics: those it was sent, by their place in the guide ("T3").
  const topics: string[] = []
  if (kind === 'clarify') {
    for (const id of rawTopics) {
      const number = typeof id === 'string' ? /^T([1-9]\d{0,3})$/i.exec(id.trim())?.[1] : undefined
      const topic = number === undefined ? undefined
        : context.topics.find(candidate => candidate.number === Number(number))
      if (topic === undefined || topics.includes(topic.itemId) || topics.length >= 3) {
        if (!guards.includes('topics-dropped')) guards.push('topics-dropped')
        continue
      }
      topics.push(topic.itemId)
    }
  } else if (rawTopics.length > 0) guards.push('topics-dropped')
  return { kind, reply: read.reply, sources: cited.map(item => item.source), topics,
    topicAction: kind === 'clarify' ? (context.flashcards ? 'flashcards' : 'explain-topic') : null,
    guards: [...read.guards, ...guards], removed: read.removed }
}

/** A saved source as the page shows it. */
function shownSource(source: SavedSource): GuideSource {
  return { itemId: source.item_id, topicNumber: source.topic_number, lesson: source.lesson }
}

/** What the model is asked: a button's fixed message, or the student's own words, cleaned. */
function modelMessage(command: Pick<CourseChatCommand, 'message' | 'action'>): string {
  if (command.action === 'explain-again') return EXPLAIN_AGAIN_MESSAGE
  if (command.action === 'explain-topic') return EXPLAIN_TOPIC_MESSAGE
  if (command.action === 'flashcards') return ''
  return studentText(command.message, CHAT_LIMITS.messageChars)
}

/** One message as the server reads it: the student's turn as the chat shows it, what the model is asked, and what the
 *  database is asked for (`topicItemId` and `query`). */
export type CourseChatRequest = { turn: string; message: string; typed: boolean; cardsOnly: boolean
  topicItemId: string | null; query: string }

/**
 * What one message asks of the database, or null when it is not a message (empty, or a button with no topic). A typed
 * message that only follows on ("why?") or only asks for flashcards has nothing to search: the database gives it the
 * topic the chat is on, or the one the page names (the topic this tab last started a quiz on). Any other typed message
 * searches the whole course, and a topic the page names with it is ignored. A button names its topic.
 */
export function courseChatRequest(command: Pick<CourseChatCommand, 'message' | 'topicItemId' | 'action'>):
  CourseChatRequest | null {
  // The student's turn as the chat shows it: what they typed, or the button's words, cleaned the same way.
  const turn = studentText(command.message, CHAT_LIMITS.messageChars)
  const message = modelMessage(command)
  if (turn === '' || (message === '' && command.action !== 'flashcards')) return null
  if ((command.action === 'flashcards' || command.action === 'explain-topic') && !command.topicItemId) return null
  const typed = command.action === undefined
  const cardsOnly = typed && onlyAsksForFlashcards(message)
  const followUp = typed && (cardsOnly || isFollowUp(message))
  return { turn, message, typed, cardsOnly, topicItemId: typed && !followUp ? null : command.topicItemId ?? null,
    query: typed && !followUp ? message : '' }
}

/**
 * The model request for a message the database admitted, and what the server knows when it settles the reply; null
 * when it does not fit the input cap. The study guide's topics go with a typed message on no topic (the ones a
 * clarifying question may offer). Notes are given up only after the whole history; the database already chose the
 * passages and their budget.
 */
export function courseChatPrompt(begun: Extract<CourseChatBegin, { state: 'started' }>, request: CourseChatRequest,
  command: Pick<CourseChatCommand, 'action' | 'mode'>):
  { prompt: ReturnType<typeof buildCourseChatPrompt>; context: CourseReplyContext } | null {
  const turns = recentTurns(begun.history, CHAT_LIMITS.plusTurns)
  const topics = request.typed && begun.topic === null ? begun.topics : []
  const fitted = fitChatPrompt(begun.notes, turns, (notes, recent) => buildCourseChatPrompt(begun.course,
    begun.topic?.title ?? null, command.mode ?? null, notes, recent, request.message, command.action === 'explain-again',
    topics.map(topic => ({ number: topic.number, title: topic.title }))), begun.limits)
  if (fitted === null) return null
  // Sources only from the passages actually sent; a check question only when its answer is in the passages the reply
  // cites.
  return { prompt: fitted.prompt, context: { action: command.action, pending: checkPending(fitted.turns),
    notes: fitted.notes, topics, passages: begun.passages.slice(0, fitted.notes.passages.length),
    flashcards: request.typed && asksForFlashcards(request.message) } }
}

/** Answer one message for the verified student bound into env, and save it in its chat. Every outcome is a value. */
export async function courseChat(env: CourseChatEnv, command: CourseChatCommand): Promise<CourseChatResult> {
  const request = courseChatRequest(command)
  if (request === null) return { status: 'invalid-request' }
  const begun = await env.begin({ requestId: command.requestId, courseId: command.courseId, chatId: command.chatId,
    topicItemId: request.topicItemId, query: request.query }, env.provider !== null)
  if (begun === null) return { status: 'unavailable' }
  if (begun.state === 'saved') return { status: 'saved', chatId: begun.chatId }
  if (begun.state === 'session-limit' || begun.state === 'week-limit') {
    return { status: 'limit', limit: begun.state === 'session-limit' ? 'session' : 'week', resetsAt: begun.resetsAt }
  }
  if (begun.state === 'pass-limit') return { status: 'limit', limit: 'pass', resetsAt: null }
  if (begun.state === 'undelivered-limit') return { status: 'limit', limit: 'undelivered', resetsAt: null }
  if (begun.state === 'not-entitled') return { status: 'not-entitled', notice: await env.notice() }
  if (begun.state === 'locked') return { status: 'locked', plansOnSale: await env.plansOnSale() }
  if (begun.state === 'busy') return { status: 'in-progress' }
  if (begun.state === 'capacity') return { status: 'busy' }
  if (begun.state !== 'started') return { status: begun.state }
  const provider = env.provider
  const save = { message: request.turn, ...(command.action ? { action: command.action } : {}),
    ...(command.mode ? { mode: command.mode } : {}) }
  if (provider === null) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: null }, save)
    return { status: 'disabled' }
  }
  if (command.action === 'flashcards') return makeCourseFlashcards(env, begun, provider, save)
  // Flashcards asked for in words, with a topic: made as the button makes them, and saved as such (owner decision D3).
  // With none, Campus Bot asks which topic, and the topics it offers make flashcards.
  if (request.cardsOnly && begun.topic !== null) {
    return makeCourseFlashcards(env, begun, provider, { ...save, action: 'flashcards' })
  }

  const asked = courseChatPrompt(begun, request, command)
  if (asked === null) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: null }, save)
    return { status: 'failed' }
  }
  const reply = await callCampusBotModel(provider, { ...asked.prompt, limits: begun.limits, effort: 'low',
    timeoutMs: COURSE_CHAT_TIMEOUT_MS })
  if (reply.kind === 'failed') {
    env.reportProviderProblem(reply.code, reply.diagnostic)
    await env.finish(begun.replyId, { outcome: 'failed', usage: null }, save)
    return { status: 'busy' }
  }
  const settled = reply.kind === 'completed' ? settleCourseReply(reply.json, asked.context) : null
  const answer = settled?.reply ?? null
  if (reply.kind !== 'completed' || settled === null || answer === null) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: reply.usage }, save)
    return { status: 'failed' }
  }
  const saved = await env.finish(begun.replyId, { outcome: 'answered', kind: settled.kind, reply: answer,
    sources: settled.sources, topics: settled.topics, topicAction: settled.topicAction, usage: reply.usage }, save)
  if (saved === null || saved === 'failed') return { status: 'failed' }
  return { status: 'answered', chatId: saved.chatId, kind: settled.kind, text: answer.text, verdict: answer.verdict,
    check: answer.check, memoryTrick: answer.memoryTrick, sources: settled.sources.map(shownSource),
    topics: settled.topics, topicAction: settled.topicAction }
}

/** Make flashcards from the chosen topic's study guide alone: nothing of the chat goes with them, nor the passages of
 *  other topics a follow-up also carries. */
async function makeCourseFlashcards(env: CourseChatEnv, begun: Extract<CourseChatBegin, { state: 'started' }>,
  provider: QuestionGenerationProvider, save: { message: string; action?: CourseChatAction; mode?: CourseChatMode }):
  Promise<CourseChatResult> {
  const topic = begun.topic
  const notes = topic === null ? null
    : { passages: begun.notes.passages.filter(passage => passage.topicItemId === topic.itemId) }
  const fitted = topic === null || notes === null || notes.passages.length === 0 ? null
    : fitNotesPrompt(notes, topicNotes => buildFlashcardsPrompt(begun.course, topic.title, topicNotes), begun.limits)
  if (topic === null || fitted === null) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: null }, save)
    return { status: 'failed' }
  }
  const reply = await callCampusBotModel(provider, { ...fitted.prompt, limits: begun.limits, effort: 'low',
    timeoutMs: COURSE_CHAT_TIMEOUT_MS })
  if (reply.kind === 'failed') {
    env.reportProviderProblem(reply.code, reply.diagnostic)
    await env.finish(begun.replyId, { outcome: 'failed', usage: null }, save)
    return { status: 'busy' }
  }
  const read = reply.kind === 'completed' ? readFlashcards(reply.json, fitted.notes) : null
  if (read === null || read.cards.length === 0) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: reply.usage }, save)
    return { status: 'failed' }
  }
  const saved = await env.finish(begun.replyId, { outcome: 'flashcards', cards: read.cards, usage: reply.usage }, save)
  return saved === null || saved === 'failed' ? { status: 'failed' }
    : { status: 'flashcards', chatId: saved.chatId, topicItemId: topic.itemId, cards: read.cards }
}
