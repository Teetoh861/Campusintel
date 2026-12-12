import { z } from 'zod'

export const ORIENTATION_PATH = '/orientation'
export const ORIENTATION_HOST_PATH = '/admin/orientation'
export const PIN_PATTERN = /^[0-9]{6}$/
export const LOBBY_POLL_MS = 3_000
export const LIVE_POLL_MS = 2_000
export const HOST_POLL_MS = 1_000
export const QUESTION_COUNT = 10
/** Earlier quizzes had 15 questions, and a finished quiz keeps its last one: their rooms must still parse. */
const ROOM_QUESTION_LIMIT = 15
export const ORIENTATION_BODY_MAX_BYTES = 200_000
/** The start countdown leads straight into question 1: the server opens it when the countdown ends. */
export const START_COUNTDOWN_MS = 5_000
/** Phones receive question 1 at Start, this long before it opens. */
export const QUESTION_ONE_LEAD_MS = 5_000
/** From question 2, the server opens each question this long after Next. */
export const GET_READY_MS = 3_000
export const ANSWERING_MS = 12_000
/** The answer shows on its question page for this long, then the page that follows the question. */
export const ANSWER_REVEAL_MS = 3_000
/** The server accepts Next and End from this long after the close; every page hold ends later. */
export const NEXT_GATE_MS = 4_000
export const PODIUM_STEP_MS = 4_000
export const GAME_STAT_MS = 5_000
export const DEPARTMENT_MS = 8_000
/** Enable department facts, the public finale page and personal department results for a faculty-wide quiz. */
export const DEPARTMENTS_ENABLED = false
/** Enable the finale's Quiz stats pages. Off, the finale goes from the podium to the prize winners and any stats a reply carries are ignored. */
export const GAME_STATS_ENABLED = false
/** The server accepts ratings from this long after the results are final. */
export const RATING_OPENS_MS = 25_000
export const CONTROLS_HIDE_MS = 3_000
export const SCREEN_POLL_MS = 1_000
export const WINNERS_PAGE_MS = 10_000
export const WINNERS_PER_PAGE = 5
export const prizeSchema = z.string().trim().min(1).max(160).refine(value => !/[\u0000-\u001f\u007f]/.test(value))
const uuid = z.string().uuid()
const timestamp = z.string().datetime({ offset: true })
const phase = z.enum(['draft', 'lobby', 'live', 'ended', 'off'])
const leader = z.object({ name: z.string(), position: z.number().int(), score: z.number().int() }).strict()

export const ratingSchema = z.enum(['loved','okay','not-for-me'])
const roomLeader = leader.extend({ movement: z.number().int().nullable(), isMe: z.boolean().optional() }).strict()
// Preserve unknown kinds so a new database fact can still show its text; legacy text has no known kind.
const fact = z.union([z.string().transform(text => ({ kind: null, text })), z.object({
  kind: z.string().nullable(), text: z.string(),
}).strict()])
const department = z.object({ name: z.string(), position: z.number().int(), players: z.number().int(), average: z.number() }).strict()
const statQuestion = z.number().int().min(1).max(ROOM_QUESTION_LIMIT)
const statPercentage = z.number().int().min(0).max(100)
const statSeconds = z.number().finite().nonnegative().multipleOf(0.1)
/** One finale Quiz stats page each. Names are public; account ids never reach the room. */
export const gameStatSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('toughest'), number: statQuestion, percentage: statPercentage }).strict(),
  z.object({ kind: z.literal('fastest'), name: z.string(), number: statQuestion, seconds: statSeconds }).strict(),
  z.object({ kind: z.literal('streak'), name: z.string(), streak: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('perfect'), count: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('easiest'), number: statQuestion, percentage: statPercentage }).strict(),
  z.object({ kind: z.literal('climb'), name: z.string(), places: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('close_finish'), gap: z.number().int().nonnegative() }).strict(),
  z.object({ kind: z.literal('quickest'), name: z.string(), seconds: statSeconds }).strict(),
  z.object({ kind: z.literal('answers'), count: z.number().int().positive() }).strict(),
])
export type GameStat = z.infer<typeof gameStatSchema>
/** Older databases send no list. An unreadable item is dropped and an unreadable list shows no stats pages, never a broken room. */
const gameStats = z.unknown().array().transform(rows => rows.flatMap(row => {
  const parsed = gameStatSchema.safeParse(row)
  return parsed.success ? [parsed.data] : []
}).slice(0, 3)).optional().catch(undefined)
export const roomQuestionSchema = z.object({
  id: uuid, number: z.number().int().min(1).max(ROOM_QUESTION_LIMIT), prompt: z.string(), options: z.string().array().min(2).max(4),
  opensAt: timestamp, closesAt: timestamp, answered: z.number().int(), players: z.number().int(),
  correct: z.number().int().nullable(), counts: z.number().int().array().nullable(), right: z.number().int().nullable(),
  fastest: z.object({ name: z.string(), seconds: z.number() }).strict().nullable(), closedEarly: z.boolean(),
}).strict()
/** This projection is safe to put on a hall screen. It never contains a claim code or account details. */
export const roomSchema = z.object({
  eventId: uuid, title: z.string(), kind: z.enum(['official','practice']), phase,
  pin: z.string().nullable(), joined: z.number().int(), joiners: z.string().array().max(20), serverNow: timestamp,
  startsAt: timestamp.nullable(), finalizedAt: timestamp.nullable(), bigScreen: z.boolean(), sound: z.boolean(),
  question: roomQuestionSchema.nullable(), top: roomLeader.array().max(10), facts: fact.array().max(3),
  moments: z.string().array().max(3), podium: leader.array().max(10), departments: department.array(),
  winners: z.object({ position: z.number().int(), name: z.string(), prize: z.string() }).strict().array().max(300),
  gameStats, drawPending: z.boolean(),
}).strict()
export type Room = z.infer<typeof roomSchema>
export type RoomQuestion = z.infer<typeof roomQuestionSchema>
export const screenStateSchema = z.object({ status: z.enum(['empty','ok']), operator: z.boolean(), questionId: uuid.nullable().optional(), room: roomSchema.nullable() }).strict()
export const screenCommandSchema = z.object({action:z.enum(['lobby','start','next','skip','end','draw','off','reset','big-screen-on','big-screen-off','sound-on','sound-off']),eventId:uuid,questionId:uuid.nullable()}).strict()
export type ScreenState = z.infer<typeof screenStateSchema>
const personalSchema = z.object({
  streak: z.number().int(), movement: z.number().int().nullable(), tenthScore: z.number().int().nullable(),
  department: z.object({ name: z.string(), position: z.number().int(), total: z.number().int() }).strict().nullable(),
}).strict()
export type Rating = z.infer<typeof ratingSchema>
export type EventCommand = 'lobby'|'start'|'next'|'skip'|'hide'|'end'|'draw'|'collect'|'off'|'prizes'|'staff-add'|'staff-remove'|'reset'|'big-screen-on'|'big-screen-off'|'sound-on'|'sound-off'

export const questionSchema = z.object({ id: uuid, number: z.number().int(), prompt: z.string(),
  options: z.string().array().min(2).max(4), opensAt: timestamp, closesAt: timestamp,
  selected: z.number().int().nullable(), correct: z.number().int().nullable(), gotIt: z.boolean().nullable() }).strict()
const player = z.object({ name: z.string(), score: z.number().int(), position: z.number().int(),
  prize: z.string().nullable(), prizePosition: z.number().int().nullable(),
  claimCode: z.string().nullable(), collected: z.boolean().nullable() }).strict()
export const playerStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('inactive') }).strict(),
  // A quiz limited to one department names it when join refuses a student from another department.
  z.object({ status: z.literal('ineligible'), department: z.string().min(1).max(100).optional() }).strict(),
  z.object({ status: z.literal('join'), eventId: uuid, title: z.string(), phase, firstName: z.string().nullable() }).strict(),
  z.object({ status: z.literal('ok'), eventId: uuid, title: z.string(), kind: z.enum(['official','practice']), phase,
    serverNow: timestamp, startsAt: timestamp.nullable(), joined: z.number().int(), question: questionSchema.nullable(), me: player,
    top: leader.array(), drawPending: z.boolean(), room: roomSchema.optional(), personal: personalSchema.optional(), rating: ratingSchema.nullable().optional() }).strict(),
])
export type PlayerState = z.infer<typeof playerStateSchema>
/** Keep uncollected winners current even after the host switches play off. */
export function playerPollInterval(data: PlayerState | null): number | null {
  if (data?.status === 'inactive' || data?.status === 'ineligible') return null
  if (data?.status === 'ok') {
    if (data.phase === 'off' && (!data.me.claimCode || data.me.collected)) return null
    if (data.phase === 'live' || data.phase === 'ended') return LIVE_POLL_MS
  }
  return LOBBY_POLL_MS
}
export type Question = z.infer<typeof questionSchema>
const tieGroup = z.object({ position: z.number().int().positive(),candidates: uuid.array().min(2),
  places: z.number().int().positive(),prizes: z.string().nullable().array().min(2) }).strict()
export const hostStateSchema = z.object({ status: z.enum(['empty','ok']),
  resetAllowed: z.boolean().optional(),
  events: z.object({ id: uuid, title: z.string(), kind: z.string(), phase }).strict().array(),
  eventId: uuid.optional(), title: z.string().optional(), kind: z.string().optional(), phase: phase.optional(),
  pin: z.string().nullable().optional(), prizes: prizeSchema.array().max(300).optional(),
  startsAt: timestamp.nullable().optional(), staff: z.object({ userId: uuid,email: z.string() }).strict().array().optional(), winnerCount: z.number().int().optional(), serverNow: timestamp.optional(),
  questionId: uuid.nullable().optional(), number: z.number().int().nullable().optional(),
  opensAt: timestamp.nullable().optional(), closesAt: timestamp.nullable().optional(), answered: z.number().int().optional(),
  questions: z.object({ id: uuid, ordinal: z.number().int(), category: z.string(), spare: z.boolean(), prompt: z.string(),
    options: z.string().array(), correct: z.number().int().nullable(), current: z.boolean(), used: z.boolean() }).strict().array().optional(),
  players: z.object({ id: uuid, name: z.string(), hidden: z.boolean(), score: z.number().int(), position: z.number().int(), timeUs: z.number().int() }).strict().array().optional(),
  ties: z.object({ needed: z.boolean(),groups: tieGroup.array() }).strict().nullable().optional(),
  draw: z.object({ startedBy: uuid, startedAt: timestamp,groups: tieGroup.extend({ order: uuid.array().min(2) }).array() }).strict().nullable().optional(),
  room: roomSchema.optional(), ratings: z.object({ rating: ratingSchema, count: z.number().int(), percentage: z.number() }).strict().array().optional(),
  winners: z.object({ playerId: uuid, position: z.number().int(), prize: z.string(), name: z.string(), code: z.string(), collectedAt: timestamp.nullable() }).strict().array().optional(),
}).strict()
export type HostState = z.infer<typeof hostStateSchema>
export const mutationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('join'), pin: z.string().regex(PIN_PATTERN), firstName: z.string().trim().min(1).max(80), surname: z.string().trim().min(1).max(80) }).strict(),
  z.object({ action: z.literal('rate'), eventId: uuid, rating: ratingSchema }).strict(),
  z.object({ action: z.literal('answer'), eventId: uuid, questionId: uuid, option: z.number().int().min(0).max(3) }).strict(),
  /** An operator draws a new official quiz for one department from the question bank. */
  z.object({ action: z.literal('create'), department: uuid }).strict(),
  z.object({ action: z.enum(['lobby','start','next','skip','hide','end','draw','collect','off','prizes','staff-add','staff-remove','reset','big-screen-on','big-screen-off','sound-on','sound-off']), eventId: uuid,
    questionId: uuid.nullable(), target: uuid.optional(), prizes: prizeSchema.array().max(300).optional(), email: z.string().trim().email().max(254).optional() }).strict(),
])
export const MESSAGES: Record<string, string> = {
  'wrong-pin': 'Check the game PIN.', limited: 'Too many tries. Try again in five minutes.', invalid: 'Check your details.',
  closed: 'Time’s up.', 'not-joined': 'Join the quiz to answer.', stale: 'The quiz has moved on.',
  'answer-shown': 'Wait for the answer reveal to finish.', 'not-ready': 'The quiz is still finishing.',
  'still-open': 'This question is still open.', 'no-spare': 'There are no unused spares.',
  'too-few-players': 'There are fewer players than prizes.', 'not-finished': 'Finish all ten questions first.',
  frozen: 'The prizes are frozen with the results.', 'prizes-required': 'Save at least one prize before starting.',
  'staff-missing': 'No confirmed account with this email.', official: 'The official quiz can’t be reset.',
  'reset-off': 'You can reset a quiz after it has ended and before it is switched off.',
  finish: 'All ten questions are complete. End the quiz to choose the winners.',
}

export const staffEventsSchema = z.object({ events: z.object({ id: uuid,title: z.string() }).strict().array() }).strict()
export const staffClaimSchema = z.discriminatedUnion('status',[
  z.object({ status: z.literal('missing') }).strict(),
  // A department is shown once the claim reply carries one; today's database sends none.
  z.object({ status: z.literal('ok'),winner: z.object({ name: z.string(),position: z.number().int(),prize: z.string(),department: z.string().nullable().optional(),collectedAt: timestamp.nullable() }).strict() }).strict(),
])
export type StaffClaim = z.infer<typeof staffClaimSchema>
export const staffRequestSchema = z.object({ eventId: uuid,code: z.string().min(1).max(80),collect: z.boolean() }).strict()

// Official-quiz discovery is intentionally separate from the private game and host projections.
export const QUIZ_NOTICE_IDLE_MS = 300_000
export const QUIZ_CARD_ID = 'orientation-quiz'
export const QUIZ_CARD_HREF = '/dashboard#' + QUIZ_CARD_ID
export const quizNoticeStaffSchema = z.object({ eventId: uuid,title: z.string().min(1).max(100) }).strict()
export const quizNoticeSchema = z.discriminatedUnion('status',[
  z.object({ status: z.literal('none'),recheckAfter: z.union([z.literal(20),z.literal(300)]),staff: quizNoticeStaffSchema.nullable() }).strict(),
  z.object({ status: z.literal('open'),eventId: uuid,title: z.string().min(1).max(100),recheckAfter: z.literal(20),staff: quizNoticeStaffSchema.nullable() }).strict(),
  z.object({ status: z.literal('joined'),eventId: uuid,title: z.string().min(1).max(100),phase: z.enum(['lobby','live','ended']),recheckAfter: z.union([z.literal(20),z.literal(300)]),staff: quizNoticeStaffSchema.nullable() }).strict(),
])
export type QuizNotice = z.infer<typeof quizNoticeSchema>
export const QUIZ_NOTICE_NONE: QuizNotice = { status: 'none',recheckAfter: 300,staff: null }
