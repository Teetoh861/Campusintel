// lib/campus-bot/course-chat-server.ts — The Campus Bot page's chat, backed by Supabase. Sending is two service-role
// functions given the verified session id, so the database derives the student itself
// (20261214100000_campus_bot_page.sql, 20261215100000_campus_bot_conversation.sql): course access, funding, limits, the
// saved-chat caps, the chat so far, the topic it is on, the passages and every charge are decided there, and a reply's
// kind is checked again. Deleting a chat runs as the student, on their own client.
import 'server-only'
import { z } from 'zod'
import { AI_ADMISSION_TIMEOUT_MS, AI_SETTLEMENT_TIMEOUT_MS, withAiDeadline } from '@/lib/ai-practice/lifetime'
import { fundedByTesterOffSite } from '@/lib/tester/site.cjs'
import { COURSE_CHAT_TIMEOUT_MS, courseChatNotes } from './course-chat'
import { createCampusBotServiceClient, courseLabel, limitRow, limits, outlasts, sharedEnv, usageJson, uuid }
  from './service'
import { CAMPUS_BOT_PROMPT_VERSION, COURSE_CHAT_PROMPT_VERSION } from './steps'
import type { QuestionGenerationProvider } from '@/lib/ai-practice/provider'
import type { DeleteChatResult } from './contract'
import type { CourseChatBegin, CourseChatEnv, CourseChatSettlement } from './course-chat'
import type { ServiceClient, StudentClient } from './service'

const PLAIN = ['signed-out', 'disabled', 'not-found', 'exam-open', 'locked', 'not-entitled', 'busy',
  'undelivered-limit', 'pass-limit', 'capacity', 'chat-deleted', 'chat-full', 'course-full', 'saved-full'] as const
const passageRow = z.object({ item_id: uuid, ordinal: z.number().int().min(0), topic_number: z.number().int().positive(),
  topic_title: z.string().min(1), heading: z.string().min(1), body: z.string().min(1) }).strict()
const historyRow = z.object({ role: z.enum(['student', 'bot']), text: z.string().max(4_000),
  check: z.string().max(300).optional() }).strict()
const topicRow = z.object({ item_id: uuid, number: z.number().int().positive(), title: z.string().min(1) }).strict()
const begin = z.union([
  limits.extend({ state: z.literal('started'), reply_id: uuid, chat_id: uuid,
    reservation_seconds: z.number().int().positive(), course: courseLabel, topic: topicRow.nullable(),
    topics: z.array(topicRow).max(500), history: z.array(historyRow).max(12), passages: z.array(passageRow).max(200) }),
  z.object({ state: z.literal('saved'), chat_id: uuid }),
  limitRow,
  z.object({ state: z.enum(PLAIN) }),
])
const finish = z.object({ state: z.literal('finished'), outcome: z.enum(['answered', 'failed']),
  chat_id: uuid.nullable(), chat_deleted: z.boolean() })
const deleted = z.object({ state: z.enum(['deleted', 'not-found']) }).strict()

export function createSupabaseCourseChatEnv(client: StudentClient, userId: string, sessionId: string,
  provider: QuestionGenerationProvider | null, service: () => ServiceClient = createCampusBotServiceClient):
  CourseChatEnv {
  return {
    ...sharedEnv(client, provider),
    async begin(command, generate): Promise<CourseChatBegin | null> {
      const { data, error } = await withAiDeadline(signal => service().rpc('begin_campus_bot_course_chat', {
        p_session_id: sessionId, p_request_id: command.requestId, p_course_id: command.courseId,
        p_chat_id: command.chatId, p_item_id: command.topicItemId, p_query: command.query, p_generate: generate })
        .abortSignal(signal), AI_ADMISSION_TIMEOUT_MS)
      const parsed = begin.safeParse(data)
      if (error || !parsed.success) return null
      const row = parsed.data
      if (row.state === 'saved') return { state: 'saved', chatId: row.chat_id }
      if (row.state === 'session-limit' || row.state === 'week-limit') return { state: row.state, resetsAt: row.resets_at }
      if (row.state !== 'started') return { state: row.state }
      if (fundedByTesterOffSite(data) || !outlasts(row.reservation_seconds, COURSE_CHAT_TIMEOUT_MS)) return null
      // A topic request always carries its topic's passages; a course-wide one may find none (a question the study
      // guide does not cover), and a follow-up on no topic has none.
      if (row.topic !== null && row.passages.length === 0) return null
      return { state: 'started', replyId: row.reply_id, chatId: row.chat_id,
        limits: { model: row.model, maxInputTokens: row.max_input_tokens, maxOutputTokens: row.max_output_tokens },
        course: row.course,
        topic: row.topic === null ? null : { itemId: row.topic.item_id, number: row.topic.number, title: row.topic.title },
        topics: row.topics.map(topic => ({ itemId: topic.item_id, number: topic.number, title: topic.title })),
        ...courseChatNotes(row.passages),
        history: row.history.map(turn => turn.role === 'bot' && turn.check
          ? { role: 'bot' as const, text: turn.text, check: turn.check } : { role: turn.role, text: turn.text }) }
    },
    async finish(replyId, settlement: CourseChatSettlement, turn) {
      const delivered = settlement.outcome !== 'failed'
      const { data, error } = await withAiDeadline(signal => service().rpc('finish_campus_bot_course_chat', {
        p_user_id: userId, p_reply_id: replyId, p_outcome: delivered ? 'answered' : 'failed',
        p_message: delivered ? turn.message : null, p_action: turn.action ?? null, p_mode: turn.mode ?? null,
        // A reply with its kind; a clarifying question also with the topics it offers and what tapping one asks.
        p_reply: settlement.outcome === 'answered' ? { text: settlement.reply.text, kind: settlement.kind,
          in_notes: settlement.reply.inNotes, verdict: settlement.reply.verdict, check: settlement.reply.check,
          memory_trick: settlement.reply.memoryTrick, ...(settlement.kind === 'clarify'
            ? { topics: settlement.topics, topic_action: settlement.topicAction } : {}) }
          : settlement.outcome === 'flashcards' ? { cards: settlement.cards } : null,
        p_sources: settlement.outcome === 'answered' ? settlement.sources : [],
        // Flashcards are written by Ask Campus Bot's flashcards prompt; a reply by the course chat's own.
        p_prompt_version: settlement.outcome === 'answered' ? COURSE_CHAT_PROMPT_VERSION
          : settlement.outcome === 'flashcards' ? CAMPUS_BOT_PROMPT_VERSION : null,
        p_usage: usageJson(settlement.usage) }).abortSignal(signal), AI_SETTLEMENT_TIMEOUT_MS)
        .catch(() => ({ data: null, error: true }))
      const parsed = finish.safeParse(data)
      if (error || !parsed.success) return null
      return parsed.data.outcome === 'answered' && parsed.data.chat_id !== null ? { chatId: parsed.data.chat_id }
        : 'failed'
    },
  }
}

/** Delete one of the student's chats, as the student: another student's chat answers as a missing one. */
export async function deleteSavedChat(client: StudentClient, chatId: string): Promise<DeleteChatResult> {
  const { data, error } = await client.rpc('delete_my_campus_bot_chat', { p_chat_id: chatId })
  const parsed = deleted.safeParse(data)
  if (error || !parsed.success) return { status: 'unavailable' }
  return { status: parsed.data.state }
}
