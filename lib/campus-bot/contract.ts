// lib/campus-bot/contract.ts — Campus Bot Explain, Ask Campus Bot and the Campus Bot page as they cross the client
// boundary. The browser names an attempt and a question, a topic and what the student typed, or a course, a saved chat
// and what the student typed. The student, the course access, the answer
// key, the notes and every limit are the server's and the database's. No result carries a prompt, a key or a provider
// detail, and every shape is strict.
import { z } from 'zod'

/** A chat message, and the earlier turns sent with it: the page keeps the chat, so only the last few travel. A bot
 *  turn carries the check question it asked, if any; a reply's memory trick has its own, shorter limit. */
export const CHAT_LIMITS = { messageChars: 500, turnChars: 600, turns: 6, plusTurns: 12,
  checkChars: 300, memoryTrickChars: 200 } as const

/** The buttons under Campus Bot's newest reply that are chat requests (owner decisions B5 and B6, mock 8): explain the
 *  last reply again, more simply, or make flashcards from this topic's notes. The server decides what each one asks. */
export const CHAT_ACTIONS = ['explain-again', 'flashcards'] as const
export const chatAction = z.enum(CHAT_ACTIONS)
export type ChatAction = z.infer<typeof chatAction>

/** A set of flashcards as the student sees it and the database keeps it (20261124100000): 4 to 10 cards, each a term
 *  and its meaning in plain text. */
export const FLASHCARD_LIMITS = { minCards: 4, maxCards: 10, termChars: 80, meaningChars: 200 } as const
const flashcard = z.object({
  term: z.string().min(1).max(FLASHCARD_LIMITS.termChars).refine(value => value.trim() !== ''),
  meaning: z.string().min(1).max(FLASHCARD_LIMITS.meaningChars).refine(value => value.trim() !== ''),
}).strict()
export const flashcardsSchema = z.array(flashcard).min(FLASHCARD_LIMITS.minCards).max(FLASHCARD_LIMITS.maxCards)
export type Flashcard = z.infer<typeof flashcard>

/** The Campus Bot page's chat about a whole course (20261214100000): the buttons and starters that are chat requests.
 *  Explain a topic simply names a topic from the study guide; Make flashcards always names one. */
export const COURSE_CHAT_ACTIONS = ['explain-again', 'flashcards', 'explain-topic'] as const
export const courseChatAction = z.enum(COURSE_CHAT_ACTIONS)
export type CourseChatAction = z.infer<typeof courseChatAction>
/** Whether the student is reading or practising, when the page knows it. */
export const courseChatMode = z.enum(['reading', 'practising'])
export type CourseChatMode = z.infer<typeof courseChatMode>
/** What a course chat reply is (owner decisions of 14 December 2026), as the server settled it: an answer from the study
 *  guide; a clarifying question, which may offer up to three study guide topics; pushback, when the student says a reply
 *  is wrong; an answer from beyond the study guide; or a redirect to the course. */
export const COURSE_REPLY_KINDS = ['answer', 'clarify', 'pushback', 'beyond', 'redirect'] as const
export const courseReplyKind = z.enum(COURSE_REPLY_KINDS)
export type CourseReplyKind = z.infer<typeof courseReplyKind>
/** What tapping a topic a clarifying question offers asks: Explain a topic simply, or Make flashcards. */
export const COURSE_TOPIC_ACTIONS = ['explain-topic', 'flashcards'] as const
export const courseTopicAction = z.enum(COURSE_TOPIC_ACTIONS)
export type CourseTopicAction = z.infer<typeof courseTopicAction>
/** The saved-chat caps (owner decision D5): messages of both sides per chat, chats per course, messages per student. */
export const COURSE_CHAT_CAPS = { chatMessages: 100, courseChats: 50, savedMessages: 5_000 } as const

const uuid = z.string().uuid().transform(value => value.toLowerCase())
const courseSlug = z.string().min(1).max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const turnText = z.string().min(1).max(CHAT_LIMITS.turnChars)
const checkText = z.string().min(1).max(CHAT_LIMITS.checkChars)
const chatTurn = z.discriminatedUnion('role', [
  z.object({ role: z.literal('student'), text: turnText }).strict(),
  // The check question a Campus Bot turn asked travels with it, so the next reply knows an answer is due.
  z.object({ role: z.literal('bot'), text: turnText, check: checkText.optional() }).strict(),
])

export const campusBotCommandSchema = z.discriminatedUnion('operation', [
  // Explain: only the attempt and the question. The choice, the key and the notes are read on the server.
  z.object({ operation: z.literal('explain'), attemptId: uuid, questionId: uuid }).strict(),
  // Ask: the topic being read, a fresh id for this message (a retry repeats it), the message and the recent turns. A
  // button's action is named, never worded: the page sends the button's words as the message, so the student's turn
  // shows them, and the server ignores them.
  z.object({ operation: z.literal('ask'), courseSlug, itemId: uuid, requestId: uuid,
    message: z.string().max(CHAT_LIMITS.messageChars).refine(value => value.trim().length > 0),
    history: z.array(chatTurn).max(CHAT_LIMITS.plusTurns), action: chatAction.optional() }).strict(),
  // The Campus Bot page: the course, the chat being continued (null: a new one), a fresh id for this message, the
  // message as the student's turn shows it, and the topic a starter or a reply's button names. With a typed message,
  // the topic is the one this tab last started a quiz on: the server uses it only for a follow-up ("explain it"). The
  // chat so far is read from the database, never sent. A button's words are its turn; the server decides what it asks.
  z.object({ operation: z.literal('course-chat'), courseSlug, chatId: uuid.nullable(), requestId: uuid,
    message: z.string().max(CHAT_LIMITS.messageChars).refine(value => value.trim().length > 0),
    topicItemId: uuid.optional(), action: courseChatAction.optional(), mode: courseChatMode.optional() }).strict(),
  // Delete one of the student's saved chats.
  z.object({ operation: z.literal('delete-chat'), chatId: uuid }).strict(),
])
export type CampusBotCommand = z.input<typeof campusBotCommandSchema>
export type ParsedCampusBotCommand = z.output<typeof campusBotCommandSchema>

/** Which line the student without Campus Bot reads: plans on sale, a free pass they can still start, or neither. */
export const campusBotNoticeKind = z.enum(['subscribe', 'free-pass', 'plan'])
export type CampusBotNoticeKind = z.infer<typeof campusBotNoticeKind>
export const campusBotLimit = z.enum(['session', 'week', 'pass', 'undelivered'])
export type CampusBotLimit = z.infer<typeof campusBotLimit>

/** A notes topic as a link: its place on the course's notes page and its title. */
const topicLink = z.object({ number: z.number().int().positive(), title: z.string().min(1) }).strict()
export type TopicLink = z.infer<typeof topicLink>

const replyText = z.string().min(1).max(4_000)
const PLAIN_STATUSES = ['busy', 'in-progress', 'exam-open', 'disabled', 'failed', 'not-found', 'signed-out',
  'session-changed', 'invalid-request', 'unavailable'] as const

const shared = [
  z.object({ status: z.literal('not-entitled'), notice: campusBotNoticeKind }).strict(),
  // A Campus Bot limit: this session's or this week's, with when it resets; the free pass's count; or too many tries today.
  z.object({ status: z.literal('limit'), limit: campusBotLimit, resetsAt: z.string().min(1).nullable() }).strict(),
  // The course is no longer included for this student: the same line as a withheld answer review.
  z.object({ status: z.literal('locked'), plansOnSale: z.boolean() }).strict(),
  ...PLAIN_STATUSES.map(status => z.object({ status: z.literal(status) }).strict()),
] as const

export const explainResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('explained'), text: replyText, topic: topicLink.nullable() }).strict(),
  z.object({ status: z.literal('not-covered') }).strict(),
  // A calculation course's explanation did not pass its check: the notes topic to read instead.
  z.object({ status: z.literal('check-failed'), topic: topicLink.nullable() }).strict(),
  ...shared,
])
export type ExplainResult = z.infer<typeof explainResultSchema>

/** How Campus Bot marked the student's answer to its last check question; 'none' when the message was not one. */
export const chatVerdict = z.enum(['correct', 'not-quite', 'none'])
export type ChatVerdict = z.infer<typeof chatVerdict>

export const askResultSchema = z.discriminatedUnion('status', [
  // The reply, how it marked an answer, the check question it asks next and a memory trick. Never the check's answer.
  z.object({ status: z.literal('answered'), text: replyText, inNotes: z.boolean(), verdict: chatVerdict,
    check: checkText.nullable(), memoryTrick: z.string().min(1).max(CHAT_LIMITS.memoryTrickChars).nullable() }).strict(),
  // Make flashcards: the cards, in order.
  z.object({ status: z.literal('flashcards'), cards: flashcardsSchema }).strict(),
  ...shared,
])
export type AskResult = z.infer<typeof askResultSchema>

/** Where a course chat reply comes from: a study guide topic, by its place in the guide, and the lesson ("5.3") when
 *  the passage is one. The server builds it from the passages it sent, never from the model's words. */
export const guideSource = z.object({ itemId: uuid, topicNumber: z.number().int().positive(),
  lesson: z.string().regex(/^[1-9]\d?\.[1-9]\d?$/).nullable() }).strict()
export type GuideSource = z.infer<typeof guideSource>

export const courseChatResultSchema = z.discriminatedUnion('status', [
  // A reply, saved in its chat (a new chat's id is the server's): its kind, as the server settled it, and the study
  // guide passages it drew on. Only an answer marks, asks a check question or has a memory trick; only a clarifying
  // question offers topics (study guide topics of this course, up to three) and says what tapping one asks.
  z.object({ status: z.literal('answered'), chatId: uuid, kind: courseReplyKind, text: replyText, verdict: chatVerdict,
    check: checkText.nullable(), memoryTrick: z.string().min(1).max(CHAT_LIMITS.memoryTrickChars).nullable(),
    sources: z.array(guideSource).max(3), topics: z.array(uuid).max(3), topicAction: courseTopicAction.nullable() })
    .strict(),
  // Flashcards, with the study guide topic they were made from.
  z.object({ status: z.literal('flashcards'), chatId: uuid, topicItemId: uuid, cards: flashcardsSchema }).strict(),
  // This message was already answered: it is saved in its chat, which the page reads again.
  z.object({ status: z.literal('saved'), chatId: uuid }).strict(),
  // The chat was deleted (here or in another tab), or a cap is reached: nothing was sent or charged.
  ...(['chat-deleted', 'chat-full', 'course-full', 'saved-full'] as const)
    .map(status => z.object({ status: z.literal(status) }).strict()),
  ...shared,
])
export type CourseChatResult = z.infer<typeof courseChatResultSchema>

export const deleteChatResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('deleted') }).strict(),
  ...(['not-found', 'disabled', 'signed-out', 'session-changed', 'invalid-request', 'unavailable'] as const)
    .map(status => z.object({ status: z.literal(status) }).strict()),
])
export type DeleteChatResult = z.infer<typeof deleteChatResultSchema>

export type CampusBotResult = ExplainResult | AskResult | CourseChatResult | DeleteChatResult
export type CampusBotProblem = Exclude<ExplainResult | AskResult | CourseChatResult,
  { status: 'explained' | 'not-covered' | 'check-failed' | 'answered' | 'flashcards' | 'saved' | 'chat-deleted'
    | 'chat-full' | 'course-full' | 'saved-full' }>
