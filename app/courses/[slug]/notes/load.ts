// app/courses/[slug]/notes/load.ts — Resolve a course's published notes for the notes pages, behind the same course
// access as the course page.
import 'server-only'
import { getStudentCourseBySlugForVerifiedStudent } from '@/lib/courses/read-model'
import type { CourseLockReason } from '@/lib/courses/read-model'
import type { ManagedNote, ManagedOverview } from '@/lib/managed-content/student-projection'
import type { createClient } from '@/lib/supabase/server'

export type NotesCourse = { slug: string; href: string; code: string; title: string }
export type NotesResult =
  | { status: 'ready'; course: NotesCourse; notes: ManagedNote[]
      // This course's practice, when the student can open it; guide topics link their practice topics to it.
      practiceHref: string | null
      // Theory questions the theory page offers for practice, by item id.
      theoryItems: ReadonlySet<string>
      // The guide's formulas, which the Formulas page shows (none for most courses).
      formulas: NonNullable<ManagedOverview['formulaSheet']> }
  | { status: 'locked'; course: NotesCourse; outsideList?: boolean; reason?: CourseLockReason }
  | { status: 'unavailable'; course?: NotesCourse; notAvailable?: true }
  | { status: 'signed-out' | 'not-found' | 'invariant-failure' }

export async function getNotesForVerifiedStudent(client: Awaited<ReturnType<typeof createClient>>, slug: string): Promise<NotesResult> {
  const result = await getStudentCourseBySlugForVerifiedStudent(client, slug)
  if (result.status !== 'ok' && result.status !== 'repository-only') return result
  const { content, repository } = result.course
  const { route } = repository
  const course: NotesCourse = { slug: route.slug, href: route.href,
    code: result.status === 'ok' ? result.course.code : route.course.code,
    title: result.status === 'ok' ? result.course.title : route.course.title }
  if (content.state === 'locked') return { status: 'locked', course,
    ...(content.reason === 'outside-list' ? { outsideList: true } : {}), ...(content.reason ? { reason: content.reason } : {}) }
  if (content.state === 'temporarily-unavailable') return { status: 'unavailable', course }
  if (content.state !== 'ready' || result.learning === null || result.learning.notes.length === 0) {
    return { status: 'unavailable', course, notAvailable: true }
  }
  const learning = result.learning
  return { status: 'ready', course,
    notes: learning.notes,
    practiceHref: content.study.cbtPractice && result.practice !== null ? result.practice.href : null,
    theoryItems: new Set(learning.theoryPracticeItems),
    formulas: learning.overview?.formulaSheet ?? [] }
}
