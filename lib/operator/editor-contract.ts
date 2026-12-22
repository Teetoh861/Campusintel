// lib/operator/editor-contract.ts — Validated payloads, requests, and read models for the operator editor.
import { z } from 'zod'

export const contentKind = z.enum([
  'course_overview', 'note', 'cbt_question', 'theory_question', 'model_answer', 'rubric',
])
export type ContentKind = z.infer<typeof contentKind>

const uuid = z.string().uuid()
const requiredText = (limit: number) => z.string().max(limit).refine(value => value.trim().length > 0)
const optionalText = (limit: number) => requiredText(limit).optional()
const textContent = z.object({ title: requiredText(240), body: requiredText(200000) }).strict()
const studyText = requiredText(10000)
export const outlineMapContent = z.object({ title: requiredText(240), intro: studyText,
  headers: z.tuple([studyText, studyText]),
  rows: z.array(z.object({ official: studyText, topics: studyText }).strict()).min(1).max(200),
}).strict()
// A formula (20261220090000_calc_20dec_formats.sql): the guide topic it belongs to, by number, and an explanation only
// where the owner wrote one.
export const formulaEntryContent = z.object({ name: studyText, formula: studyText, explanation: studyText.optional(),
  example: studyText.optional(), topic: z.number().int().min(1).max(200).optional() }).strict()
// The owner's note on the law a course follows: a title and its points.
export const lawNoteContent = z.object({ title: requiredText(240), items: z.array(studyText).min(1).max(20) }).strict()
export const courseOverviewContent = textContent.extend({
  outlineMap: outlineMapContent.optional(),
  topics: z.array(z.object({ chapter: studyText, description: studyText }).strict()).max(200).optional(),
  examFocus: z.array(studyText).max(200).optional(),
  keyTakeaways: z.array(z.object({ title: studyText, description: studyText }).strict()).max(200).optional(),
  formulaSheet: z.array(formulaEntryContent).max(200).optional(),
  outcomes: z.array(studyText).max(200).optional(),
  assessment: z.array(studyText).max(200).optional(),
  lawNote: lawNoteContent.optional(),
}).strict()
const topicNoteContent = textContent.extend({ noteType: z.literal('topic_note'),
  keyPoints: z.array(studyText).min(1).max(200), examTip: studyText.optional() }).strict()
const calculatorTrickContent = textContent.extend({ noteType: z.literal('calculator_trick'),
  example: studyText, formula: studyText.optional() }).strict()
// A study guide topic (20261112110000_study_guide_notes.sql, private.valid_guide_topic): plain text spans with bold and
// italic flags inside paragraphs, lists, tables and preformatted text. Nothing in it is ever HTML.
const guideSpan = z.object({ text: z.string().min(1).max(20000), bold: z.literal(true).optional(),
  italic: z.literal(true).optional() }).strict()
const guideInline = z.array(guideSpan).min(1).max(500)
const guideCell = z.array(guideSpan).max(500)
export type GuideSpan = z.infer<typeof guideSpan>
export type GuideBlock =
  | { type: 'paragraph'; text: GuideSpan[] }
  | { type: 'preformatted'; text: string }
  | { type: 'list'; ordered: boolean; start?: number; items: Array<{ text: GuideSpan[]; blocks?: GuideBlock[] }> }
  | { type: 'table'; header: GuideSpan[][]; rows: GuideSpan[][][] }
const guideBlocks = (depth: number): z.ZodType<GuideBlock[]> => z.array(z.union([
  z.object({ type: z.literal('paragraph'), text: guideInline }).strict(),
  z.object({ type: z.literal('preformatted'), text: z.string().min(1).max(20000) }).strict(),
  z.object({ type: z.literal('list'), ordered: z.boolean(), start: z.number().int().min(1).max(9999).optional(),
    items: z.array(z.object({ text: guideInline, blocks: depth < 6 ? z.lazy(() => guideBlocks(depth + 1)).optional()
      : z.never().optional() }).strict()).min(1).max(500) }).strict()
    .refine(list => list.ordered === (list.start !== undefined)),
  z.object({ type: z.literal('table'), header: z.array(guideCell).min(1).max(20), rows: z.array(z.array(guideCell)).max(500) })
    .strict().refine(table => table.rows.every(row => row.length === table.header.length)),
])).min(1).max(2000)
const guideTopicContent = textContent.extend({ noteType: z.literal('guide_topic'),
  format: z.literal('sections').optional(), recapTitle: requiredText(240).optional(),
  number: z.number().int().min(1).max(99), mustKnow: guideInline, introMore: guideBlocks(0).optional(),
  lessons: z.array(z.object({ number: z.string().regex(/^[1-9]\d?\.[1-9]\d?$/), title: requiredText(240),
    mustKnow: guideBlocks(0).or(z.tuple([])), explainMore: guideBlocks(0).optional() }).strict()).min(1).max(50),
  recap: guideBlocks(0),
  theory: z.object({ itemId: uuid, question: guideBlocks(0) }).strict().optional(),
  practice: z.array(z.object({ topic: requiredText(240), named: z.boolean() }).strict()).min(1).max(10).optional(),
}).strict().refine(topic => topic.format === 'sections'
  ? topic.introMore !== undefined && topic.recapTitle !== undefined && topic.theory === undefined
  : topic.recapTitle === undefined && topic.lessons.every(lesson => lesson.mustKnow.length > 0))
export type GuideTopicPayload = z.infer<typeof guideTopicContent>
/** A guide's tree of text and one line of it, for other kinds that carry it (a model answer's blocks, a rubric's points). */
export const guideBlockList = guideBlocks(0)
export const guideInlineText = guideInline
export const noteContent = z.union([textContent, topicNoteContent, calculatorTrickContent, guideTopicContent])
export type CourseOverviewPayload = z.infer<typeof courseOverviewContent>
export type NotePayload = z.infer<typeof noteContent>
const cbtContent = z.object({
  prompt: requiredText(10000),
  options: z.array(requiredText(2000)).min(2).max(8),
  correctOption: z.number().int().min(0).max(7),
  section: optionalText(240),
  explanation: optionalText(10000),
}).strict().refine(value => value.correctOption < value.options.length)
// The owner's theory packs (30 Nov 2026) add a question's total marks, and a model answer's and a rubric's text as a guide
// topic's tree of text beside the plain body (20261130150000_theory_practice_final_pack.sql checks them as SQL does).
const theoryContent = z.object({ prompt: requiredText(20000), examTip: optionalText(10000),
  marks: z.number().min(0.5).max(1000).optional() }).strict()
const modelAnswerContent = z.object({ body: requiredText(200000), blocks: guideBlocks(0).optional() }).strict()
const rubricContent = z.object({ body: requiredText(200000), points: z.array(guideInline).min(1).max(500).optional() }).strict()

const payloadSchemas = {
  course_overview: courseOverviewContent,
  note: noteContent,
  cbt_question: cbtContent,
  theory_question: theoryContent,
  model_answer: modelAnswerContent,
  rubric: rubricContent,
}
// Must match private.assert_managed_payload's octet_length(p_payload::text) limit.
const MAX_MANAGED_PAYLOAD_BYTES = 262144

function jsonbFormattingSpaces(value: unknown): number {
  if (Array.isArray(value)) {
    return Math.max(0, value.length - 1) + value.reduce<number>((total, entry) =>
      total + jsonbFormattingSpaces(entry), 0)
  }
  if (value === null || typeof value !== 'object') return 0
  const entries: unknown[] = Object.values(value).filter(entry => entry !== undefined)
  return Math.max(0, entries.length * 2 - 1) + entries.reduce<number>((total, entry) =>
    total + jsonbFormattingSpaces(entry), 0)
}

function managedPayloadBytes(payload: Record<string, unknown>): number {
  // jsonb::text adds one space after each comma and colon in compact JSON.
  return new TextEncoder().encode(JSON.stringify(payload)).byteLength + jsonbFormattingSpaces(payload)
}

/** Validate an editor payload against the same family contract enforced by SQL. */
export function parseContentPayload(kind: ContentKind, payload: unknown): Record<string, unknown> | null {
  const result = payloadSchemas[kind].safeParse(payload)
  return result.success && managedPayloadBytes(result.data) <= MAX_MANAGED_PAYLOAD_BYTES ? result.data : null
}

/** Describe the first failure from the same payload schema used for editor writes. */
export function contentPayloadProblem(kind: ContentKind, payload: unknown): string | null {
  const subtype = kind === 'note' && typeof payload === 'object' && payload !== null && 'noteType' in payload
    ? payload.noteType : null
  const schema = subtype === 'topic_note' ? topicNoteContent
    : subtype === 'calculator_trick' ? calculatorTrickContent : payloadSchemas[kind]
  const result = schema.safeParse(payload)
  if (result.success) {
    return managedPayloadBytes(result.data) > MAX_MANAGED_PAYLOAD_BYTES
      ? 'Content exceeds the 262,144-byte limit. Shorten or remove some fields before saving.' : null
  }
  const issue = result.error.issues[0]
  if (!issue) return 'Check the content fields.'
  const path = issue.path.map(part => typeof part === 'number' ? `entry ${part + 1}` : part).join(' / ')
  const reason = issue.message === 'Invalid input' ? 'enter a non-empty value.' : issue.message
  return `Check ${path || 'the content'}: ${reason}`
}

export const editorMutation = z.discriminatedUnion('action', [
  z.object({ action: z.literal('provision'), institutionalCourseId: uuid }).strict(),
  z.object({ action: z.literal('create'), createIntentId: uuid, courseId: uuid, kind: contentKind,
    parentItemId: uuid.optional(), payload: z.unknown() }).strict(),
  z.object({ action: z.literal('revise'), itemId: uuid, expectedLockVersion: z.number().int().positive(),
    payload: z.unknown() }).strict(),
  z.object({ action: z.literal('review'), itemId: uuid, expectedLockVersion: z.number().int().positive(),
    revision: z.number().int().positive(), decision: z.enum(['approved', 'rejected']),
    note: z.string().max(2000).optional(), parentRevision: z.number().int().positive().optional() }).strict(),
  z.object({ action: z.literal('publish'), itemId: uuid, expectedLockVersion: z.number().int().positive(),
    revision: z.number().int().positive() }).strict(),
  z.object({ action: z.literal('unpublish'), itemId: uuid, expectedLockVersion: z.number().int().positive() }).strict(),
])
export type EditorMutation = z.infer<typeof editorMutation>
export type ContentMutation = Exclude<EditorMutation, { action: 'provision' }>
// Forms supply content; the workspace owns the unresolved create intent's lifetime.
export type ContentDraft = Exclude<ContentMutation, { action: 'create' }>
  | Omit<Extract<ContentMutation, { action: 'create' }>, 'createIntentId'>

export const repositoryCourse = z.object({
  id: uuid, content_key: z.string().min(1), is_shared: z.boolean().nullable(),
}).strict()
export const institutionalCourse = z.object({
  id: uuid, course_code: z.string().min(1), display_title: z.string().min(1),
  repository_course_id: uuid.nullable(),
}).strict()
export type RepositoryCourse = z.infer<typeof repositoryCourse>
export type InstitutionalCourse = z.infer<typeof institutionalCourse>

export const managedItem = z.object({
  item_id: uuid, course_id: uuid, kind: contentKind, question_id: uuid.nullable(),
  source_key: z.string().nullable(), parent_item_id: uuid.nullable(),
  current_revision: z.number().int().positive(), approved_revision: z.number().int().positive().nullable(),
  published_revision: z.number().int().positive().nullable(),
  published_parent_revision: z.number().int().positive().nullable(),
  lock_version: z.number().int().positive(), payload: z.record(z.unknown()),
}).strict()
export type ManagedItem = z.infer<typeof managedItem>

export const managedHistory = z.object({
  item: z.object({
    id: uuid, course_id: uuid, kind: contentKind, question_id: uuid.nullable(),
    source_key: z.string().nullable(), parent_item_id: uuid.nullable(),
    current_revision: z.number().int().positive(), approved_revision: z.number().int().positive().nullable(),
    published_revision: z.number().int().positive().nullable(),
    published_parent_revision: z.number().int().positive().nullable(),
    lock_version: z.number().int().positive(), created_by: uuid,
    created_at: z.string(), updated_at: z.string(),
  }).strict(),
  revisions: z.array(z.object({ item_id: uuid, revision: z.number().int().positive(),
    schema_version: z.number().int().positive(), payload: z.record(z.unknown()),
    authored_by: uuid, authored_at: z.string() }).strict()),
  reviews: z.array(z.object({ item_id: uuid, revision: z.number().int().positive(),
    parent_revision: z.number().int().positive().nullable(), decision: z.enum(['approved', 'rejected']),
    note: z.string().nullable(), reviewed_by: uuid, reviewed_at: z.string(),
    lock_version: z.number().int().positive() }).strict()),
  publications: z.array(z.object({ item_id: uuid, lock_version: z.number().int().positive(),
    action: z.enum(['publish', 'unpublish']), revision: z.number().int().positive().nullable(),
    parent_revision: z.number().int().positive().nullable(), previous_revision: z.number().int().positive().nullable(),
    previous_parent_revision: z.number().int().positive().nullable(), acted_by: uuid,
    acted_at: z.string() }).strict()),
}).strict()
export type ManagedHistory = z.infer<typeof managedHistory>
