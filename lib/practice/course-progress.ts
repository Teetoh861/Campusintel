// lib/practice/course-progress.ts — Your progress: one course's report for the verified session
// (20261216120000_course_progress_report.sql). Each question counts once, by its latest answer in practice or an exam;
// a topic gets a band once enough of its questions are answered; Revise next names the weakest topics. Counts and
// scores only: no question ever leaves the database here. Only this student's own figures, never a comparison.
import 'server-only'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getAuthSecretKey, getSupabaseConfig } from '@/lib/auth/config'

/** The words of the report (approved 14 Dec 2026). The course page's row reuses the title. */
export const PROGRESS_COPY = {
  title: 'Your progress',
  reviseNext: 'Revise next',
  topics: 'Topics',
  examScores: 'Exam scores',
  practise: 'Practise',
  notStarted: 'Not started',
  currentBank: 'Based on the current question bank',
  emptyTitle: 'No questions answered yet.',
  startPractice: 'Start practice',
  failedTitle: 'We couldn’t load your progress.',
} as const

/** UNILAG's grade bands: Strong from 70% (an A), Average from 50% (a C), Weak below. */
export const PROGRESS_BAND_FLOORS = { strong: 70, average: 50 } as const
/** A topic gets a band once this many of its questions are answered, or all of them when it has fewer. */
export const BAND_MIN_ANSWERED = 5
/** How many topics Revise next names at most. */
export const REVISE_NEXT_LIMIT = 3
/** How many exams the database returns at most, newest first. */
export const EXAM_LIMIT = 10
/** Exam scores show as a chart from this many exams; a single exam shows as its score. */
export const EXAM_CHART_MIN = 2
const PERCENT = 100
// The sections a course's practice policy can configure (the database refuses more).
const SECTION_LIMIT = 100

export type ProgressBand = 'Strong' | 'Average' | 'Weak'
export type ProgressTopic = { topic: string; bankSize: number; answered: number; correct: number }
export type ExamScore = { finishedAt: string; score: number; total: number }
/** Topics in the course's order; exams newest first. `excluded`: an answered question has left the bank. */
export type CourseProgress = {
  bank: number; answered: number; correct: number; excluded: boolean
  topics: ProgressTopic[]; exams: ExamScore[]
}
/** `empty`: no history yet, with access; `locked`: no history and no access; `no-bank`: nothing to report on;
 * `unavailable`: the report cannot be read now. */
export type CourseProgressRead =
  | { status: 'ok'; progress: CourseProgress }
  | { status: 'empty' | 'locked' | 'no-bank' | 'signed-out' | 'unavailable' }

const count = z.number().int().nonnegative()
const dbTopic = z.object({ ordinal: z.number().int().positive(), topic: z.string().min(1), bank_size: z.number().int().positive(),
  answered: count, correct: count }).strict()
const dbExam = z.object({ finished_at: z.string().datetime({ offset: true }), score: count, total: z.number().int().positive() })
  .strict()
const dbReport = z.discriminatedUnion('state', [
  z.object({ state: z.literal('ok'), bank: z.number().int().positive(), answered: count, correct: count, excluded: z.boolean(),
    topics: z.array(dbTopic), exams: z.array(dbExam).max(EXAM_LIMIT) }).strict(),
  z.object({ state: z.literal('empty') }).strict(),
  z.object({ state: z.literal('locked') }).strict(),
  z.object({ state: z.literal('no-bank') }).strict(),
  z.object({ state: z.literal('signed-out') }).strict(),
])
type DbOk = Extract<z.infer<typeof dbReport>, { state: 'ok' }>

/** Figures that cannot all be true are no report: never a guessed or impossible percentage. */
function consistent(report: DbOk): boolean {
  if (report.answered > report.bank || report.correct > report.answered) return false
  if (new Set(report.topics.map(topic => topic.topic)).size !== report.topics.length ||
      new Set(report.topics.map(topic => topic.ordinal)).size !== report.topics.length) return false
  if (report.topics.some(topic => topic.answered > topic.bank_size || topic.correct > topic.answered)) return false
  const sum = (key: 'bank_size' | 'answered' | 'correct') => report.topics.reduce((total, topic) => total + topic[key], 0)
  if (sum('bank_size') > report.bank || sum('answered') > report.answered || sum('correct') > report.correct) return false
  return report.exams.every(exam => exam.score <= exam.total)
}

/** The database's answer as a report; anything malformed or inconsistent cannot be read. */
export function courseProgressFrom(data: unknown): CourseProgressRead {
  const parsed = dbReport.safeParse(data)
  if (!parsed.success) return { status: 'unavailable' }
  if (parsed.data.state !== 'ok') return { status: parsed.data.state }
  const report = parsed.data
  if (!consistent(report)) return { status: 'unavailable' }
  return { status: 'ok', progress: {
    bank: report.bank, answered: report.answered, correct: report.correct, excluded: report.excluded,
    topics: [...report.topics].sort((a, b) => a.ordinal - b.ordinal)
      .map(topic => ({ topic: topic.topic, bankSize: topic.bank_size, answered: topic.answered, correct: topic.correct })),
    exams: [...report.exams].sort((a, b) => Date.parse(b.finished_at) - Date.parse(a.finished_at))
      .map(exam => ({ finishedAt: exam.finished_at, score: exam.score, total: exam.total })),
  } }
}

/** Whole percent right, rounded down: 69.9% is 69%, never Strong. */
export function percentRight(correct: number, answered: number): number {
  return answered === 0 ? 0 : Math.floor((PERCENT * correct) / answered)
}

export function bandOf(percent: number): ProgressBand {
  if (percent >= PROGRESS_BAND_FLOORS.strong) return 'Strong'
  if (percent >= PROGRESS_BAND_FLOORS.average) return 'Average'
  return 'Weak'
}

/** A topic's band, once at least BAND_MIN_ANSWERED of its questions are answered (all of them when it has fewer). */
export function topicBand(topic: ProgressTopic): ProgressBand | null {
  return topic.answered >= Math.min(BAND_MIN_ANSWERED, topic.bankSize)
    ? bandOf(percentRight(topic.correct, topic.answered)) : null
}

/** A topic's line after its band word: "38% right · answered 8 of 40", or "answered 3 of 40" before it has a band. */
export function topicFigures(topic: ProgressTopic): string {
  const answered = `answered ${topic.answered} of ${topic.bankSize}`
  return topicBand(topic) === null ? answered : `${percentRight(topic.correct, topic.answered)}% right · ${answered}`
}

/** The whole line as it reads: "Weak · 38% right · answered 8 of 40". */
export function topicLine(topic: ProgressTopic): string {
  const band = topicBand(topic)
  return band === null ? topicFigures(topic) : `${band} · ${topicFigures(topic)}`
}

/** The lowest topics that have a band, at most REVISE_NEXT_LIMIT. A tie (the same shown percent) goes to the topic with
 * more questions in the bank, then to the course's order. */
export function reviseNext(topics: ReadonlyArray<ProgressTopic>): ProgressTopic[] {
  return topics.map((topic, order) => ({ topic, order, percent: percentRight(topic.correct, topic.answered) }))
    .filter(entry => topicBand(entry.topic) !== null)
    .sort((a, b) => a.percent - b.percent || b.topic.bankSize - a.topic.bankSize || a.order - b.order)
    .slice(0, REVISE_NEXT_LIMIT).map(entry => entry.topic)
}

/** Topics with no answer yet, in the course's order. */
export function notStartedTopics(topics: ReadonlyArray<ProgressTopic>): string[] {
  return topics.filter(topic => topic.answered === 0).map(topic => topic.topic)
}

/** Topics with at least one answer, in the course's order. */
export function startedTopics(topics: ReadonlyArray<ProgressTopic>): ProgressTopic[] {
  return topics.filter(topic => topic.answered > 0)
}

/** The report's headline: "128 of 262 questions answered · 64% right"; no percentage before any answer. */
export function headerLine(progress: Pick<CourseProgress, 'bank' | 'answered' | 'correct'>): string {
  const answered = `${progress.answered} of ${progress.bank} ${progress.bank === 1 ? 'question' : 'questions'} answered`
  return progress.answered === 0 ? answered : `${answered} · ${percentRight(progress.correct, progress.answered)}% right`
}

// The date as the student's calendar shows it: "12 Dec".
const EXAM_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' })

export type ExamRow = { key: string; date: string; percent: number }

/** Exam scores oldest first, as the chart reads top to bottom, each as its whole percent right and its date. */
export function examRows(exams: ReadonlyArray<ExamScore>): ExamRow[] {
  return [...exams].sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt)).map((exam, index) => ({
    key: `${exam.finishedAt}-${index}`, date: EXAM_DATE.format(new Date(exam.finishedAt)),
    percent: percentRight(exam.score, exam.total),
  }))
}

export type CourseProgressEnv = {
  progress(courseId: string, sections: string[]): Promise<{ data: unknown; error: unknown }>
}

function createSupabaseCourseProgressEnv(sessionId: string): CourseProgressEnv {
  // Server-only client, created per request (never shared between students); mirrors lib/practice/topics.ts.
  const service = createServiceClient(getSupabaseConfig().url, getAuthSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { progress: async (courseId, sections) => await service.rpc('practice_course_progress', {
    p_session_id: sessionId, p_course_id: courseId, p_sections: sections }) }
}

/** The verified session's report on one course. `sections` is the course's configured section list (topic order). */
export async function readCourseProgress(sessionId: string, courseId: string, sections: ReadonlyArray<string>,
  env?: CourseProgressEnv): Promise<CourseProgressRead> {
  if (sections.length > SECTION_LIMIT) return { status: 'unavailable' }
  try {
    const { data, error } = await (env ?? createSupabaseCourseProgressEnv(sessionId)).progress(courseId, [...sections])
    return error ? { status: 'unavailable' } : courseProgressFrom(data)
  } catch {
    return { status: 'unavailable' }
  }
}
