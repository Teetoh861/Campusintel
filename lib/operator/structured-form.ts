// lib/operator/structured-form.ts — Preserve validated overview and note fields in editable drafts.
import { courseOverviewContent, noteContent } from './editor-contract'
import type { CourseOverviewPayload, NotePayload } from './editor-contract'

export type OverviewDraft = {
  // An official-outline map is imported with its guide and kept as it is; the form does not edit it.
  outlineMap?: CourseOverviewPayload['outlineMap']
  topics?: CourseOverviewPayload['topics']
  examFocus?: CourseOverviewPayload['examFocus']
  keyTakeaways?: CourseOverviewPayload['keyTakeaways']
  formulaSheet?: CourseOverviewPayload['formulaSheet']
  outcomes?: CourseOverviewPayload['outcomes']
  assessment?: CourseOverviewPayload['assessment']
  lawNote?: CourseOverviewPayload['lawNote']
}

export type NoteFormat = 'generic' | 'topic_note' | 'calculator_trick'
export type NoteDraft =
  | { format: 'generic' }
  | { format: 'topic_note'; keyPoints: string[]; examTip: string }
  | { format: 'calculator_trick'; example: string; formula: string }

/** Load every supported overview field, retaining absent and empty collections distinctly. */
export function initialOverviewDraft(payload?: unknown): OverviewDraft | null {
  if (payload === undefined) return {}
  const parsed = courseOverviewContent.safeParse(payload)
  if (!parsed.success) return null
  const value = parsed.data
  return {
    outlineMap: value.outlineMap === undefined ? undefined : structuredClone(value.outlineMap),
    topics: value.topics?.map(entry => ({ ...entry })),
    examFocus: value.examFocus?.slice(),
    keyTakeaways: value.keyTakeaways?.map(entry => ({ ...entry })),
    formulaSheet: value.formulaSheet?.map(entry => ({ ...entry })),
    outcomes: value.outcomes?.slice(),
    assessment: value.assessment?.slice(),
    lawNote: value.lawNote === undefined ? undefined : { title: value.lawNote.title, items: value.lawNote.items.slice() },
  }
}

/** Select a note subtype explicitly while creating a new note. */
export function emptyNoteDraft(format: NoteFormat): NoteDraft {
  if (format === 'topic_note') return { format, keyPoints: [], examTip: '' }
  if (format === 'calculator_trick') return { format, example: '', formula: '' }
  return { format: 'generic' }
}

/** Whether a stored note is a study guide topic. Guide topics come from an import and are changed only by a new one:
 *  the editor never loads them into a form, so a save can never drop their lessons. */
export function isGuideTopic(payload: unknown): boolean {
  return typeof payload === 'object' && payload !== null && (payload as { noteType?: unknown }).noteType === 'guide_topic'
}

/** Load the existing note subtype and all of its supported fields. */
export function initialNoteDraft(payload?: unknown): NoteDraft | null {
  if (payload === undefined) return emptyNoteDraft('generic')
  const parsed = noteContent.safeParse(payload)
  if (!parsed.success || isGuideTopic(parsed.data)) return null
  const value = parsed.data
  if ('noteType' in value && value.noteType === 'topic_note') {
    return { format: 'topic_note', keyPoints: value.keyPoints.slice(), examTip: value.examTip ?? '' }
  }
  if ('noteType' in value && value.noteType === 'calculator_trick') {
    return { format: 'calculator_trick', example: value.example, formula: value.formula ?? '' }
  }
  return emptyNoteDraft('generic')
}

/** Build the exact overview contract without inventing absent optional collections. */
export function overviewPayload(title: string, body: string, draft: OverviewDraft): CourseOverviewPayload {
  return {
    title, body,
    ...(draft.outlineMap === undefined ? {} : { outlineMap: draft.outlineMap }),
    ...(draft.topics === undefined ? {} : { topics: draft.topics }),
    ...(draft.examFocus === undefined ? {} : { examFocus: draft.examFocus }),
    ...(draft.keyTakeaways === undefined ? {} : { keyTakeaways: draft.keyTakeaways }),
    ...(draft.formulaSheet === undefined ? {} : { formulaSheet: draft.formulaSheet }),
    ...(draft.outcomes === undefined ? {} : { outcomes: draft.outcomes }),
    ...(draft.assessment === undefined ? {} : { assessment: draft.assessment }),
    ...(draft.lawNote === undefined ? {} : { lawNote: draft.lawNote }),
  }
}

/** Build only the chosen note subtype; blank optional text is deliberately omitted. */
export function notePayload(title: string, body: string, draft: NoteDraft): NotePayload {
  if (draft.format === 'topic_note') return {
    title, body, noteType: 'topic_note', keyPoints: draft.keyPoints,
    ...(draft.examTip === '' ? {} : { examTip: draft.examTip }),
  }
  if (draft.format === 'calculator_trick') return {
    title, body, noteType: 'calculator_trick', example: draft.example,
    ...(draft.formula === '' ? {} : { formula: draft.formula }),
  }
  return { title, body }
}
