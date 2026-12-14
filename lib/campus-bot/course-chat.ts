// lib/campus-bot/course-chat.ts — One message in a Campus Bot page chat about a whole course, over an injected, already
// authorized environment. The database decides the course the student may ask about, the funding, the limits and the
// saved-chat caps, reads the chat so far from storage, and returns the study guide passages for the message
// (begin_campus_bot_course_chat): no question bank or answer key is ever in reach. Ask Campus Bot's reply guards apply
// unchanged. The passages a reply drew on are checked here and turned into its source line; a reply that says it comes
// from the study guide but names no passage it was given reads as not covered (Explain's rule).
import 'server-only'
import { checkPending, readChatReply, recentTurns } from './ask'
import { CHAT_LIMITS } from './contract'
import { EXPLAIN_TOPIC_MESSAGE, buildCourseChatPrompt } from './course-chat-prompt'
import { readFlashcards } from './flashcards'
import { callCampusBotModel, fitChatPrompt, fitNotesPrompt } from './model-call'
import { passageById } from './notes-context'
import { buildFlashcardsPrompt, EXPLAIN_AGAIN_MESSAGE } from './prompts'
import { studentText } from './reply-text'
import type { UsageReport } from '@/lib/ai-practice/contract'
import type { ProviderDiagnostic, ProviderErrorCode, QuestionGenerationProvider } from '@/lib/ai-practice/provider'
import type { ChatReply } from './ask'
import type { CampusBotNoticeKind, CourseChatAction, CourseChatMode, CourseChatResult, Flashcard, GuideSource }
  from './contract'
import type { CampusBotModelLimits } from './model-call'
import type { NotesContext } from './notes-context'
import type { ChatTurn, CourseLabel } from './prompts'

/** Deadline of the one call, as Ask's; the reservation outlasts admission, this and settlement. */
export const COURSE_CHAT_TIMEOUT_MS = 25_000

/** A source as the database keeps it: the passage's topic item, its place in that topic, the topic's place in the study
 *  guide, and the lesson the passage is ("5.3"), or null for a topic's opening or recap. */
export type SavedSource = { kind: 'guide'; item_id: string; ordinal: number; topic_number: number; lesson: string | null }

/** A passage as the database chose it, numbered for the model (N1, N2, ...) by notes-context. */
export type CourseChatPassage = { itemId: string; ordinal: number; topicNumber: number; topicTitle: string }

export type CourseChatBegin =
  | { state: 'started'; replyId: string; chatId: string; limits: CampusBotModelLimits; course: CourseLabel
      topic: { itemId: string; number: number; title: string } | null; notes: NotesContext
      passages: ReadonlyArray<CourseChatPassage>; history: ReadonlyArray<ChatTurn> }
  // This message was already answered and is saved in this chat.
  | { state: 'saved'; chatId: string }
  | { state: 'session-limit' | 'week-limit'; resetsAt: string | null }
  | { state: 'signed-out' | 'disabled' | 'not-found' | 'exam-open' | 'locked' | 'not-entitled' | 'busy'
      | 'undelivered-limit' | 'pass-limit' | 'capacity' | 'chat-deleted' | 'chat-full' | 'course-full'
      | 'saved-full' }

export type CourseChatSettlement =
  | { outcome: 'answered'; reply: ChatReply; sources: ReadonlyArray<SavedSource>; usage: UsageReport }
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

/** The passages a reply drew on, as the server checked them: ids of passages it was sent, once each, in the model's
 *  order, at most three. Anything else the model listed is ignored. */
export function replySources(json: unknown, notes: NotesContext, passages: ReadonlyArray<CourseChatPassage>):
  SavedSource[] {
  const listed = typeof json === 'object' && json !== null ? (json as { sources?: unknown }).sources : undefined
  if (!Array.isArray(listed)) return []
  const seen = new Set<string>()
  const sources: SavedSource[] = []
  for (const id of listed) {
    if (typeof id !== 'string' || sources.length >= 3) continue
    const passage = passageById(notes, id)
    const index = passage === null ? -1 : notes.passages.indexOf(passage)
    const chosen = index < 0 ? undefined : passages[index]
    if (passage === null || chosen === undefined || seen.has(passage.id)) continue
    seen.add(passage.id)
    sources.push({ kind: 'guide', item_id: chosen.itemId, ordinal: chosen.ordinal, topic_number: chosen.topicNumber,
      lesson: lessonOf(passage.heading) })
  }
  return sources
}

/** A saved source as the page shows it. */
function shownSource(source: SavedSource): GuideSource {
  return { itemId: source.item_id, topicNumber: source.topic_number, lesson: source.lesson }
}

/** What the model is asked: a button's fixed message, or the student's own words, cleaned. */
function modelMessage(command: CourseChatCommand): string {
  if (command.action === 'explain-again') return EXPLAIN_AGAIN_MESSAGE
  if (command.action === 'explain-topic') return EXPLAIN_TOPIC_MESSAGE
  if (command.action === 'flashcards') return ''
  return studentText(command.message, CHAT_LIMITS.messageChars)
}

/** Answer one message for the verified student bound into env, and save it in its chat. Every outcome is a value. */
export async function courseChat(env: CourseChatEnv, command: CourseChatCommand): Promise<CourseChatResult> {
  // The student's turn as the chat shows it: what they typed, or the button's words, cleaned the same way.
  const turn = studentText(command.message, CHAT_LIMITS.messageChars)
  const message = modelMessage(command)
  if (turn === '' || (message === '' && command.action !== 'flashcards')) return { status: 'invalid-request' }
  if ((command.action === 'flashcards' || command.action === 'explain-topic') && !command.topicItemId) {
    return { status: 'invalid-request' }
  }
  const begun = await env.begin({ requestId: command.requestId, courseId: command.courseId, chatId: command.chatId,
    topicItemId: command.topicItemId ?? null, query: command.action === undefined ? message : '' },
  env.provider !== null)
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
  const save = { message: turn, ...(command.action ? { action: command.action } : {}),
    ...(command.mode ? { mode: command.mode } : {}) }
  if (provider === null) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: null }, save)
    return { status: 'disabled' }
  }
  if (command.action === 'flashcards') return makeCourseFlashcards(env, begun, provider, save)

  const explainAgain = command.action === 'explain-again'
  const turns = recentTurns(begun.history, CHAT_LIMITS.plusTurns)
  // Notes are given up only after the whole history; the database already chose the passages and their budget.
  const fitted = fitChatPrompt(begun.notes, turns, (notes, recent) => buildCourseChatPrompt(begun.course,
    begun.topic?.title ?? null, command.mode ?? null, notes, recent, message, explainAgain), begun.limits)
  if (fitted === null) {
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
  const read = reply.kind === 'completed' ? readChatReply(reply.json, checkPending(fitted.turns), explainAgain) : null
  const answer = read?.reply ?? null
  if (reply.kind !== 'completed' || answer === null) {
    await env.finish(begun.replyId, { outcome: 'failed', usage: reply.usage }, save)
    return { status: 'failed' }
  }
  // Sources only from the passages actually sent, and only for a reply from the study guide. A reply that says it is
  // from the study guide but names none of them is shown as not covered, unless it marks an answer or explains the last
  // reply again, which are always about the study guide.
  const sources = answer.inNotes ? replySources(reply.json, fitted.notes, begun.passages.slice(0,
    fitted.notes.passages.length)) : []
  const shown: ChatReply = answer.inNotes && sources.length === 0 && answer.verdict === 'none' && !explainAgain
    ? { ...answer, inNotes: false } : answer
  const saved = await env.finish(begun.replyId, { outcome: 'answered', reply: shown, sources, usage: reply.usage }, save)
  if (saved === null || saved === 'failed') return { status: 'failed' }
  return { status: 'answered', chatId: saved.chatId, ...shown,
    sources: sources.map(shownSource) }
}

/** Make flashcards from the chosen topic's study guide alone: nothing of the chat goes with them. */
async function makeCourseFlashcards(env: CourseChatEnv, begun: Extract<CourseChatBegin, { state: 'started' }>,
  provider: QuestionGenerationProvider, save: { message: string; action?: CourseChatAction; mode?: CourseChatMode }):
  Promise<CourseChatResult> {
  const title = begun.topic?.title ?? null
  const fitted = title === null ? null
    : fitNotesPrompt(begun.notes, notes => buildFlashcardsPrompt(begun.course, title, notes), begun.limits)
  if (fitted === null) {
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
    : { status: 'flashcards', chatId: saved.chatId, cards: read.cards }
}
