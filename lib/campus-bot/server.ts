// lib/campus-bot/server.ts — Supabase-backed Explain and Ask Campus Bot, and the verified request entry point for every
// Campus Bot command (the Campus Bot page's chat is lib/campus-bot/course-chat-server.ts).
// Every database call is a service-role function given the verified session id, so the database derives the student
// itself (20261117100000_campus_bot_explain_ask.sql): the attempt check, course access, funding, limits, the notes and
// every charge are decided there. The student's own client is used only to find the course behind a slug, to choose
// the line a student without Campus Bot reads, and to delete one of their own saved chats.
import 'server-only'
import { z } from 'zod'
import { AI_ADMISSION_TIMEOUT_MS, AI_SETTLEMENT_TIMEOUT_MS, withAiDeadline } from '@/lib/ai-practice/lifetime'
import { matchesAccountContinuityToken } from '@/lib/auth/account-continuity'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { getStudentCourseBySlugForVerifiedStudent } from '@/lib/courses/read-model'
import { createClient } from '@/lib/supabase/server'
import { fundedByTesterOffSite } from '@/lib/tester/site.cjs'
import { askCampusBot, CHAT_TIMEOUT_MS } from './ask'
import { campusBotCommandSchema, CHAT_LIMITS, chatVerdict, flashcardsSchema } from './contract'
import { courseChat } from './course-chat'
import { createSupabaseCourseChatEnv, deleteSavedChat } from './course-chat-server'
import { explainQuestion, EXPLAIN_CHECK_TIMEOUT_MS, EXPLAIN_WRITE_TIMEOUT_MS } from './explain'
import { notesContextFromSearch, notesContextFromTopic } from './notes-context'
import { campusBotProvider } from './provider'
import { createCampusBotServiceClient, courseLabel, limitRow, limits, outlasts, sharedEnv, usageJson, uuid }
  from './service'
import type { NextResponse } from 'next/server'
import type { QuestionGenerationProvider } from '@/lib/ai-practice/provider'
import type { AskBegin, AskEnv, AskSettlement } from './ask'
import type { CampusBotResult } from './contract'
import type { ExplainBegin, ExplainEnv, ExplainSettlement, SavedExplanation } from './explain'
import type { ServiceClient, StudentClient } from './service'

const topic = z.object({ item_id: uuid, number: z.number().int().positive(), title: z.string().min(1) }).nullable()
const saved = z.object({ outcome: z.enum(['explained', 'not-covered', 'check-failed']), body: z.string().nullable(),
  topic })
const PLAIN_EXPLAIN = ['signed-out', 'disabled', 'not-found', 'not-answered', 'exam-open', 'locked', 'not-entitled',
  'busy', 'undelivered-limit', 'pass-limit', 'capacity'] as const
const PLAIN_ASK = ['signed-out', 'disabled', 'not-found', 'exam-open', 'locked', 'not-entitled', 'busy',
  'undelivered-limit', 'pass-limit', 'capacity'] as const

const explainBegin = z.union([
  limits.extend({ state: z.literal('started'), reply_id: uuid, reservation_seconds: z.number().int().positive(),
    check: limits.nullable(), course: courseLabel, passages: z.unknown(),
    question: z.object({ prompt: z.string().min(1), options: z.array(z.string().min(1)).min(2).max(8),
      correct_option: z.number().int().min(0).max(7), chosen_option: z.number().int().min(0).max(7).nullable(),
      explanation: z.string().nullable() }) }),
  saved.extend({ state: z.literal('saved') }),
  limitRow,
  z.object({ state: z.enum(PLAIN_EXPLAIN) }),
])
const explainFinish = z.union([
  saved.extend({ state: z.literal('finished') }),
  z.object({ state: z.literal('finished'), outcome: z.literal('failed') }),
  z.object({ state: z.enum(['already-finished', 'not-found']) }),
])
// A kept chat reply: marked ({text, in_notes, verdict, check, memory_trick}, 20261123100000), or one kept before replies
// were marked ({text, in_notes}), which reads as unmarked with no check question or memory trick; or flashcards
// ({cards}, 20261124100000).
const chatReplyText = z.string().min(1).max(4_000)
const chatReply = z.union([
  z.object({ text: chatReplyText, in_notes: z.boolean(), verdict: chatVerdict,
    check: z.string().min(1).max(CHAT_LIMITS.checkChars).nullable(),
    memory_trick: z.string().min(1).max(CHAT_LIMITS.memoryTrickChars).nullable() }).strict(),
  z.object({ text: chatReplyText, in_notes: z.boolean() }).strict()
    .transform(row => ({ ...row, verdict: 'none' as const, check: null, memory_trick: null })),
])
const keptFlashcards = z.object({ cards: flashcardsSchema }).strict()
const askBegin = z.union([
  limits.extend({ state: z.literal('started'), reply_id: uuid, reservation_seconds: z.number().int().positive(),
    course: courseLabel, topic: z.object({ title: z.string().min(1) }), passages: z.unknown(),
    history_messages: z.union([z.literal(6), z.literal(12)]).optional().default(CHAT_LIMITS.turns) }),
  z.object({ state: z.literal('answered'), reply: z.union([chatReply, keptFlashcards]).nullable() }),
  limitRow,
  z.object({ state: z.enum(PLAIN_ASK) }),
])
const askFinish = z.object({ state: z.literal('finished'), outcome: z.enum(['answered', 'failed']) })

function savedFrom(row: z.infer<typeof saved>): SavedExplanation | null {
  const link = row.topic === null ? null : { number: row.topic.number, title: row.topic.title }
  if (row.outcome === 'not-covered') return { outcome: 'not-covered' }
  if (row.outcome === 'check-failed') return { outcome: 'check-failed', topic: link }
  return row.body === null || row.body.trim() === '' ? null : { outcome: 'explained', body: row.body, topic: link }
}

export function createSupabaseExplainEnv(client: StudentClient, userId: string, sessionId: string,
  provider: QuestionGenerationProvider | null, service: () => ServiceClient = createCampusBotServiceClient): ExplainEnv {
  return {
    ...sharedEnv(client, provider),
    async begin(attemptId, questionId, generate): Promise<ExplainBegin | null> {
      const { data, error } = await withAiDeadline(signal => service().rpc('begin_campus_bot_explanation', {
        p_session_id: sessionId, p_attempt_id: attemptId, p_question_id: questionId, p_generate: generate })
        .abortSignal(signal), AI_ADMISSION_TIMEOUT_MS)
      const parsed = explainBegin.safeParse(data)
      if (error || !parsed.success) return null
      const row = parsed.data
      if (row.state === 'saved') {
        const explanation = savedFrom(row)
        return explanation === null ? null : { state: 'saved', saved: explanation }
      }
      if (row.state === 'session-limit' || row.state === 'week-limit') return { state: row.state, resetsAt: row.resets_at }
      if (row.state !== 'started') return { state: row.state }
      if (fundedByTesterOffSite(data)) return null
      const notes = notesContextFromSearch(row.passages)
      if (notes === null || row.question.correct_option >= row.question.options.length
          || !outlasts(row.reservation_seconds, EXPLAIN_WRITE_TIMEOUT_MS + EXPLAIN_CHECK_TIMEOUT_MS)) return null
      return { state: 'started', replyId: row.reply_id,
        limits: { model: row.model, maxInputTokens: row.max_input_tokens, maxOutputTokens: row.max_output_tokens },
        check: row.check === null ? null : { model: row.check.model, maxInputTokens: row.check.max_input_tokens,
          maxOutputTokens: row.check.max_output_tokens },
        course: row.course, notes, question: { prompt: row.question.prompt, options: row.question.options,
          correctOption: row.question.correct_option, chosenOption: row.question.chosen_option,
          officialExplanation: row.question.explanation } }
    },
    async finish(replyId, settlement: ExplainSettlement): Promise<SavedExplanation | 'failed' | null> {
      const { data, error } = await withAiDeadline(signal => service().rpc('finish_campus_bot_explanation', {
        p_user_id: userId, p_reply_id: replyId, p_outcome: settlement.outcome,
        p_body: settlement.outcome === 'explained' ? settlement.body : null,
        p_topic_item_id: settlement.outcome === 'explained' || settlement.outcome === 'check-failed'
          ? settlement.topicItemId : null,
        p_usage: usageJson(settlement.usage),
        p_check_usage: settlement.outcome === 'not-covered' ? null : usageJson(settlement.checkUsage) })
        .abortSignal(signal), AI_SETTLEMENT_TIMEOUT_MS).catch(() => ({ data: null, error: true }))
      const parsed = explainFinish.safeParse(data)
      if (error || !parsed.success || parsed.data.state !== 'finished') return null
      return parsed.data.outcome === 'failed' ? 'failed' : savedFrom(parsed.data)
    },
  }
}

export function createSupabaseAskEnv(client: StudentClient, userId: string, sessionId: string,
  provider: QuestionGenerationProvider | null, service: () => ServiceClient = createCampusBotServiceClient): AskEnv {
  return {
    ...sharedEnv(client, provider),
    async begin(requestId, courseId, itemId, generate): Promise<AskBegin | null> {
      const { data, error } = await withAiDeadline(signal => service().rpc('begin_campus_bot_chat', {
        p_session_id: sessionId, p_request_id: requestId, p_course_id: courseId, p_item_id: itemId,
        p_generate: generate }).abortSignal(signal), AI_ADMISSION_TIMEOUT_MS)
      const parsed = askBegin.safeParse(data)
      if (error || !parsed.success) return null
      const row = parsed.data
      if (row.state === 'answered') {
        const kept = row.reply
        return { state: 'answered', reply: kept === null ? null : 'cards' in kept ? { cards: kept.cards }
          : { text: kept.text, inNotes: kept.in_notes, verdict: kept.verdict, check: kept.check,
            memoryTrick: kept.memory_trick } }
      }
      if (row.state === 'session-limit' || row.state === 'week-limit') return { state: row.state, resetsAt: row.resets_at }
      if (row.state !== 'started') return { state: row.state }
      if (fundedByTesterOffSite(data)) return null
      const notes = notesContextFromTopic(row.topic.title, row.passages)
      if (notes === null || !outlasts(row.reservation_seconds, CHAT_TIMEOUT_MS)) return null
      return { state: 'started', replyId: row.reply_id,
        limits: { model: row.model, maxInputTokens: row.max_input_tokens, maxOutputTokens: row.max_output_tokens },
        course: row.course, topicTitle: row.topic.title, notes, historyMessages: row.history_messages }
    },
    async finish(replyId, settlement: AskSettlement): Promise<boolean> {
      // Flashcards are a delivered reply of their own shape ({cards}); the database records them as a set.
      const { data, error } = await withAiDeadline(signal => service().rpc('finish_campus_bot_chat', {
        p_user_id: userId, p_reply_id: replyId, p_outcome: settlement.outcome === 'failed' ? 'failed' : 'answered',
        p_reply: settlement.outcome === 'answered' ? { text: settlement.reply.text, in_notes: settlement.reply.inNotes,
          verdict: settlement.reply.verdict, check: settlement.reply.check,
          memory_trick: settlement.reply.memoryTrick }
          : settlement.outcome === 'flashcards' ? { cards: settlement.cards } : null,
        p_usage: usageJson(settlement.usage) }).abortSignal(signal), AI_SETTLEMENT_TIMEOUT_MS)
        .catch(() => ({ data: null, error: true }))
      const parsed = askFinish.safeParse(data)
      return !error && parsed.success && parsed.data.outcome === 'answered'
    },
  }
}

/** Verify the live session and page continuity, then run one command for that student only. */
export async function runCampusBotRequest(input: unknown, response: NextResponse, pageToken: string | null):
  Promise<CampusBotResult> {
  if (!isStudentAuthEnabled()) return { status: 'disabled' }
  try {
    const client = await createClient(response)
    const context = await getStudentSessionContext(response, client)
    if (context === null) return { status: 'signed-out' }
    if (pageToken === null || !matchesAccountContinuityToken(pageToken, context.user.id, context.sessionId)) {
      return { status: 'session-changed' }
    }
    const parsed = campusBotCommandSchema.safeParse(input)
    if (!parsed.success) return { status: 'invalid-request' }
    const command = parsed.data
    const provider = campusBotProvider()
    if (command.operation === 'explain') {
      return await explainQuestion(createSupabaseExplainEnv(client, context.user.id, context.sessionId, provider),
        command)
    }
    if (command.operation === 'delete-chat') return await deleteSavedChat(client, command.chatId)
    // The course behind the slug, on the student's own client. Access to it is the database's decision at admission.
    const course = await getStudentCourseBySlugForVerifiedStudent(client, command.courseSlug)
    if (course.status === 'signed-out' || course.status === 'not-found') return { status: course.status }
    if (course.status !== 'ok' && course.status !== 'repository-only') return { status: 'unavailable' }
    const courseId = course.course.repository.repositoryCourseId
    if (command.operation === 'course-chat') {
      return await courseChat(createSupabaseCourseChatEnv(client, context.user.id, context.sessionId, provider), {
        courseId, chatId: command.chatId, requestId: command.requestId, message: command.message,
        ...(command.topicItemId ? { topicItemId: command.topicItemId } : {}),
        ...(command.action ? { action: command.action } : {}), ...(command.mode ? { mode: command.mode } : {}) })
    }
    return await askCampusBot(createSupabaseAskEnv(client, context.user.id, context.sessionId, provider), {
      courseId, itemId: command.itemId, requestId: command.requestId,
      message: command.message, history: command.history, ...(command.action ? { action: command.action } : {}) })
  } catch (error) {
    console.error('campus-bot: request failed', error instanceof Error ? error.name : 'unknown')
    return { status: 'unavailable' }
  }
}
