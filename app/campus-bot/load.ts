// app/campus-bot/load.ts — What the Campus Bot pages read for the verified student: their current courses that have a
// study guide (as the Dashboard reads them, Direct Entry included), their saved chats, how long chats are kept, and,
// for a chat, its messages and the course's study guide topics. The page is not found while it is switched off.
import 'server-only'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { redirectForStudentState } from '@/components/student/result-state'
import { AI_PRACTICE_LIMITS } from '@/lib/ai-practice/contract'
import { noteWords } from '@/lib/ai-practice/topic-source'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { COURSE_CHAT_ACTIONS, COURSE_REPLY_KINDS, COURSE_TOPIC_ACTIONS } from '@/lib/campus-bot/contract'
import { readCampusBotFeatures } from '@/lib/campus-bot/features'
import { readCampusBotPageOpen } from '@/lib/campus-bot/page-switch'
import { sharedEnv } from '@/lib/campus-bot/service'
import { getCurrentStudentCoursesForVerifiedStudent, isActionableStudentCourse } from '@/lib/courses/read-model'
import { getCourseByContentKey } from '@/lib/data/courses'
import { createClient } from '@/lib/supabase/server'
import { getNotesForVerifiedStudent } from '../courses/[slug]/notes/load'
import type { User } from '@supabase/supabase-js'
import type { CampusBotList, ChatRow, CourseFolder, GuideTopic, PageTurn, SendState } from '@/lib/campus-bot/page-view'

type StudentClient = Awaited<ReturnType<typeof createClient>>
export type CampusBotSession = { client: StudentClient; user: User }

const uuid = z.string().uuid()
const list = z.object({
  chats: z.array(z.object({ id: uuid, course_id: uuid, title: z.string().min(1).max(60),
    message_count: z.number().int().min(1).max(100), last_message_at: z.string().min(1) }).strict()),
  courses: z.array(z.object({ id: uuid, content_key: z.string().min(1), code: z.string().min(1).nullable(),
    title: z.string().min(1).nullable() }).strict()),
  keep: z.enum(['12-months', '6-months', '90-days']), saved_messages: z.number().int().min(0),
  exam_open: z.boolean(), funded: z.boolean(),
}).strict()
const source = z.object({ kind: z.literal('guide'), item_id: uuid, ordinal: z.number().int().min(0),
  topic_number: z.number().int().positive(), lesson: z.string().nullable(), linked: z.boolean() }).strict()
// A saved reply: with its kind (from 14 December 2026; a clarifying question also with the topics it offers and what
// tapping one asks), as it was saved before, or flashcards.
const reply = z.union([
  z.object({ kind: z.enum(COURSE_REPLY_KINDS), in_notes: z.boolean(), verdict: z.enum(['correct', 'not-quite', 'none']),
    check: z.string().nullable(), memory_trick: z.string().nullable(), topics: z.array(uuid).max(3).optional(),
    topic_action: z.enum(COURSE_TOPIC_ACTIONS).optional() }).strict(),
  z.object({ in_notes: z.boolean(), verdict: z.enum(['correct', 'not-quite', 'none']), check: z.string().nullable(),
    memory_trick: z.string().nullable() }).strict(),
  z.object({ cards: z.array(z.object({ term: z.string().min(1), meaning: z.string().min(1) }).strict()).min(1) }).strict(),
])
const chat = z.union([
  z.object({ state: z.literal('ok'),
    chat: z.object({ id: uuid, course_id: uuid, title: z.string().min(1), message_count: z.number().int().min(1),
      last_message_at: z.string().min(1) }).strict(),
    messages: z.array(z.object({ seq: z.number().int().min(1), role: z.enum(['student', 'bot']), text: z.string(),
      reply: reply.nullable(), action: z.enum(COURSE_CHAT_ACTIONS).nullable(), topic_item_id: uuid.nullable(),
      sources: z.array(source), created_at: z.string() }).strict()) }).strict(),
  z.object({ state: z.literal('not-found') }).strict(),
])

/** The switch and the session, or the page's way out: not found while switched off, sign-in when signed out. */
export async function openCampusBot(returnPath: string): Promise<CampusBotSession> {
  if (!await readCampusBotPageOpen()) notFound()
  const client = await createClient()
  const context = await getStudentSessionContext(undefined, client)
  if (context === null) redirectForStudentState('signed-out', returnPath)
  return { client, user: context.user }
}

/** The student's course folders, saved chats and keep period; null when they cannot be read. */
export async function readCampusBotList(session: CampusBotSession): Promise<CampusBotList | null> {
  const { client } = session
  const [courses, read] = await Promise.all([
    getCurrentStudentCoursesForVerifiedStudent(client, session.user, { directEntry: true }),
    client.rpc('list_my_campus_bot_chats').then(({ data, error }) => error ? null : list.safeParse(data),
      () => null),
  ])
  if (courses.status !== 'ok' || read === null || !read.success) return null
  const saved = read.data
  const byCourse = new Map<string, ChatRow[]>()
  for (const row of saved.chats) {
    const rows = byCourse.get(row.course_id) ?? []
    rows.push({ id: row.id, title: row.title, lastMessageAt: row.last_message_at })
    byCourse.set(row.course_id, rows)
  }
  // Current courses Campus Bot answers about: open now, with a study guide.
  const open = courses.courses.filter(isActionableStudentCourse).filter(course => course.content.study.notes)
  const current: CourseFolder[] = open.map(course => ({ courseId: course.repository.repositoryCourseId,
    slug: course.repository.route.slug, code: course.code, title: course.title, current: true,
    chats: byCourse.get(course.repository.repositoryCourseId) ?? [] }))
  const currentIds = new Set(open.map(course => course.repository.repositoryCourseId))
  // Courses with saved chats that are no longer current: their chats are read and deleted, never continued.
  const earlier: CourseFolder[] = saved.courses.filter(course => !currentIds.has(course.id)).flatMap(course => {
    const shelf = getCourseByContentKey(course.content_key)
    return shelf ? [{ courseId: course.id, slug: shelf.slug, code: course.code ?? shelf.code,
      title: course.title ?? shelf.title, current: false, chats: byCourse.get(course.id) ?? [] }] : []
  })
  const send: SendState = saved.exam_open ? { state: 'exam-open' }
    : saved.funded ? { state: 'open' } : { state: 'not-entitled', notice: await sharedEnv(client, null).notice() }
  return { current, earlier, keep: saved.keep, hasChats: saved.chats.length > 0, savedMessages: saved.saved_messages,
    send }
}

/** One saved chat of this student's, as the page shows it; null when it is not theirs or no longer exists. */
export async function readSavedChat(session: CampusBotSession, chatId: string):
  Promise<{ courseId: string; title: string; revision: number; turns: PageTurn[] } | null | 'unavailable'> {
  if (!uuid.safeParse(chatId).success) return null
  const { data, error } = await session.client.rpc('get_my_campus_bot_chat', { p_chat_id: chatId })
  const parsed = chat.safeParse(data)
  if (error || !parsed.success) return 'unavailable'
  if (parsed.data.state === 'not-found') return null
  const turns = parsed.data.messages.map((message): PageTurn => {
    const id = `saved-${message.seq}`
    if (message.role === 'student') return { id, role: 'student', text: message.text, topicItemId: message.topic_item_id,
      ...(message.action ? { action: message.action } : {}) }
    const kept = message.reply
    if (kept !== null && 'cards' in kept) return { id, role: 'bot', text: '', cards: kept.cards }
    return { id, role: 'bot', text: message.text,
      ...(kept !== null && 'kind' in kept ? { kind: kept.kind, topics: kept.topics ?? [],
        topicAction: kept.topic_action ?? null } : {}),
      inNotes: kept?.in_notes ?? true, verdict: kept?.verdict ?? 'none',
      check: kept?.check ?? null, memoryTrick: kept?.memory_trick ?? null,
      sources: message.sources.map(row => ({ itemId: row.item_id, topicNumber: row.topic_number, lesson: row.lesson,
        linked: row.linked })) }
  })
  return { courseId: parsed.data.chat.course_id, title: parsed.data.chat.title,
    revision: parsed.data.chat.message_count, turns }
}

/** The course's study guide topics in the guide's order, for the topic picker, and whether a quiz can be offered; null
 *  when the student cannot read the guide now. */
export async function readGuideTopics(session: CampusBotSession, slug: string):
  Promise<{ topics: GuideTopic[]; quiz: boolean } | null> {
  const [notes, features] = await Promise.all([getNotesForVerifiedStudent(session.client, slug).catch(() => null),
    readCampusBotFeatures(session.client).catch(() => null)])
  if (notes === null || notes.status !== 'ready') return null
  return { topics: notes.notes.map((note, index) => ({ itemId: note.itemId, number: index + 1, title: note.title,
    practice: noteWords(note) >= AI_PRACTICE_LIMITS.minSourceWords })), quiz: features?.topicSets === true }
}
