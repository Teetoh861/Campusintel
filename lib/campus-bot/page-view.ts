// lib/campus-bot/page-view.ts — What the Campus Bot page shows, as plain data: the student's course folders and saved
// chats, a chat's turns, and the rules for the buttons under Campus Bot's newest turn and for its source line. Shared by
// the server pages and the chat in the browser.
import { isLeadIn } from './reply-text'
import { COURSE_CHAT_CAPS } from './contract'
import type { CampusBotNoticeKind, ChatVerdict, CourseChatAction, CourseChatMode, CourseReplyKind, CourseTopicAction,
  Flashcard } from './contract'

export type KeepPeriod = '12-months' | '6-months' | '90-days'
export type ChatRow = { id: string; title: string; lastMessageAt: string }
/** A course with Campus Bot chats: current (chats can be started and continued) or earlier (read and delete only).
 *  `courseId` ties a saved chat to its course; it is never shown. */
export type CourseFolder = { courseId: string; slug: string; code: string; title: string; current: boolean
  chats: ChatRow[] }
/** Why nothing can be sent now, when that is known before sending. */
export type SendState = { state: 'open' } | { state: 'exam-open' } | { state: 'not-entitled'; notice: CampusBotNoticeKind }
export type CampusBotList = { current: CourseFolder[]; earlier: CourseFolder[]; keep: KeepPeriod; hasChats: boolean
  savedMessages: number; send: SendState }

/** A study guide passage a reply drew on: its topic's place in the guide, the lesson when it is one, and whether the
 *  topic can still be opened there. */
export type PageSource = { itemId: string; topicNumber: number; lesson: string | null; linked: boolean }
/** A turn of a chat. A student's turn from a starter or a reply's button names what it asked and of which topic. A
 *  Campus Bot turn carries its kind (none for a reply saved before 14 December 2026, which shows as it did), how it
 *  marked the answer before it, its check question, a memory trick and its sources; a clarifying question the topics it
 *  offers and what tapping one asks. Flashcards are a Campus Bot turn of their own, with the cards and no text. Never
 *  the check question's answer. */
export type PageTurn = { id: string; role: 'student' | 'bot'; text: string; action?: CourseChatAction
  topicItemId?: string | null; kind?: CourseReplyKind; inNotes?: boolean; verdict?: ChatVerdict; check?: string | null
  memoryTrick?: string | null; cards?: ReadonlyArray<Flashcard>; sources?: ReadonlyArray<PageSource>
  topics?: ReadonlyArray<string>; topicAction?: CourseTopicAction | null }
/** A study guide topic, by its place in the guide; `practice` when it has enough text for flashcards and a quiz. */
export type GuideTopic = { itemId: string; number: number; title: string; practice: boolean }
/** A message on its way: what the student's turn shows, and what it asks. */
export type PageMessage = { message: string; action?: CourseChatAction; topicItemId?: string; mode?: CourseChatMode }
/** Why nothing can be sent in a chat: known when the page loads, or answered by the server when a message was sent. */
export type ChatClosed = { kind: 'exam-open' } | { kind: 'not-entitled'; notice: CampusBotNoticeKind } | { kind: 'earlier' }
  | { kind: 'chat-full' } | { kind: 'course-full' } | { kind: 'saved-full' } | { kind: 'chat-deleted' }

/** A course's new chat, or one of its saved chats. */
export const chatPath = (slug: string, chatId?: string): string =>
  `/campus-bot/${encodeURIComponent(slug)}${chatId ? `/${chatId}` : ''}`

/** What the page already knows stops a message: an earlier course, an exam, no Campus Bot, or a full chat, course or
 *  store. `revision` is the open chat's message count; null for a new chat. Each message adds two saved messages. */
export function chatClosed(list: CampusBotList, folder: CourseFolder, revision: number | null): ChatClosed | null {
  if (!folder.current) return { kind: 'earlier' }
  if (list.send.state === 'exam-open') return { kind: 'exam-open' }
  if (list.send.state === 'not-entitled') return { kind: 'not-entitled', notice: list.send.notice }
  if (revision !== null && revision + 2 > COURSE_CHAT_CAPS.chatMessages) return { kind: 'chat-full' }
  if (revision === null && folder.chats.length >= COURSE_CHAT_CAPS.courseChats) return { kind: 'course-full' }
  if (list.savedMessages + 2 > COURSE_CHAT_CAPS.savedMessages) return { kind: 'saved-full' }
  return null
}

/** Whether the chat waits for the student's answer: Campus Bot's latest reply asks a check question. Flashcards are not
 *  part of the conversation, so a check question shown before them still waits. */
export function awaitsAnswer(turns: ReadonlyArray<PageTurn>): boolean {
  const lastBot = [...turns].reverse().find(turn => turn.role === 'bot' && !turn.cards)
  return Boolean(lastBot?.check)
}

export type PageOffer = 'explain-again' | 'flashcards' | 'quiz'
/** The buttons under Campus Bot's newest turn, and the topic they act on: the reply's first source (a reply not
 *  covered by the study guide has none, so offers Explain again alone), or the topic the flashcards were made for.
 *  None under a student's turn, none the topic cannot offer, and none while something is being written or a notice
 *  shows (`busy`). A reply that only introduces its Quick check offers no Explain again. Only an answer has them: a
 *  clarifying question offers topics (topicChoices), pushback its lesson (lessonToOpen), and a reply from beyond the
 *  study guide or a redirect nothing (owner decisions of 14 December 2026). */
export function pageOffers(turns: ReadonlyArray<PageTurn>, topics: ReadonlyArray<GuideTopic> | null, quiz: boolean,
  busy = false): { offers: PageOffer[]; topicItemId: string | null } {
  const none = { offers: [], topicItemId: null }
  const latest = turns.at(-1)
  if (busy || latest === undefined || latest.role !== 'bot') return none
  if (latest.kind !== undefined && latest.kind !== 'answer') return none
  const practice = (itemId: string | null | undefined) => itemId != null
    && topics !== null && topics.some(topic => topic.itemId === itemId && topic.practice)
  if (latest.cards) {
    const asked = turns.at(-2)?.topicItemId ?? null
    return quiz && practice(asked) ? { offers: ['quiz'], topicItemId: asked } : none
  }
  const topicItemId = latest.sources?.[0]?.itemId ?? null
  const offers: PageOffer[] = isLeadIn(latest.text) ? [] : ['explain-again']
  if (latest.inNotes !== false && practice(topicItemId)) offers.push('flashcards', ...(quiz ? ['quiz' as const] : []))
  return { offers, topicItemId }
}

/** The topics under a clarifying question, as the study guide lists them, and what tapping one asks: Explain a topic
 *  simply, or Make flashcards (only topics with enough text for them). Flashcards asked for with no topic Campus Bot
 *  could name offer every topic they can be made from (owner decision D3). Null when there are none to offer, under any
 *  other turn, and while something is being written or a notice shows (`busy`). */
export function topicChoices(turns: ReadonlyArray<PageTurn>, topics: ReadonlyArray<GuideTopic> | null, busy = false):
  { action: CourseTopicAction; topics: GuideTopic[] } | null {
  const latest = turns.at(-1)
  if (busy || topics === null || latest === undefined || latest.role !== 'bot' || latest.kind !== 'clarify') return null
  const action = latest.topicAction ?? 'explain-topic'
  const usable = (topic: GuideTopic) => action === 'explain-topic' || topic.practice
  const named = (latest.topics ?? []).flatMap(itemId => topics.filter(topic => topic.itemId === itemId && usable(topic)))
  const listed = named.length > 0 ? named : action === 'flashcards' ? topics.filter(topic => topic.practice) : []
  return listed.length > 0 ? { action, topics: listed } : null
}

/** Where "Open the lesson" under pushback goes: the first lesson the reply cites, while its topic is in the guide. Null
 *  under any other turn, when it cites no lesson, and while something is being written or a notice shows (`busy`). */
export function lessonToOpen(turns: ReadonlyArray<PageTurn>, slug: string, busy = false): string | null {
  const latest = turns.at(-1)
  if (busy || latest === undefined || latest.role !== 'bot' || latest.kind !== 'pushback') return null
  const source = latest.sources?.find(cited => cited.lesson !== null && cited.linked)
  return source === undefined ? null : sourceLine(slug, [source]).parts[0]?.href ?? null
}

/** A source line's parts after "From the ACC101 study guide · ": "Lesson 5.3", "Lessons 5.3 and 6.1", "Topic 5",
 *  or "Lesson 5.3 and Topic 6" when they mix; each part links to its place in the guide while the topic is there. */
export function sourceLine(slug: string, sources: ReadonlyArray<PageSource>):
  { lead: string; parts: Array<{ text: string; href: string | null }>; joiners: string[] } {
  const seen = new Set<string>()
  const unique = sources.filter(source => {
    const key = `${source.topicNumber}:${source.lesson ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const lessons = unique.every(source => source.lesson !== null)
  const topics = unique.every(source => source.lesson === null)
  const lead = lessons ? (unique.length === 1 ? 'Lesson ' : 'Lessons ') : topics ? (unique.length === 1 ? 'Topic ' : 'Topics ') : ''
  const parts = unique.map(source => ({
    text: source.lesson === null ? (topics ? String(source.topicNumber) : `Topic ${source.topicNumber}`)
      : lessons ? source.lesson : `Lesson ${source.lesson}`,
    href: source.linked ? `/courses/${encodeURIComponent(slug)}/notes/${source.topicNumber}${source.lesson === null
      ? '' : `#${lessonAnchor(source.lesson)}`}` : null,
  }))
  const joiners = parts.map((_, index) => index === parts.length - 1 ? '' : index === parts.length - 2 ? ' and ' : ', ')
  return { lead, parts, joiners }
}

/** A lesson's place on its topic's page: "5.3" is #lesson-5-3. */
export function lessonAnchor(lesson: string): string {
  return `lesson-${lesson.replace('.', '-')}`
}
