// app/courses/[slug]/progress/load.ts — The course page's way in to Your progress: the report's headline, read the same
// way as the report page.
import 'server-only'
import { headerLine, readCourseProgress } from '@/lib/practice/course-progress'
import { progressReportOpen } from '@/lib/practice/progress-release'
import { practicePolicyFor } from '@/lib/practice/server'

/** The address of a course's report. */
export function progressHref(courseHref: string): string {
  return `${courseHref}/progress`
}

/** The headline ("128 of 262 questions answered · 64% right") once this student has answered something in the course;
 * null before that, for a course without practice, and when the report cannot be read (the course page then shows no
 * way in, never an error). */
export async function readProgressLine(sessionId: string, course: { slug: string; repositoryCourseId: string }):
  Promise<string | null> {
  // Not open on this site yet (lib/practice/progress-release.ts): no way in, and nothing read.
  if (!progressReportOpen()) return null
  try {
    const policy = practicePolicyFor(course.slug)
    if (policy === null) return null
    const read = await readCourseProgress(sessionId, course.repositoryCourseId, policy.sections)
    return read.status === 'ok' ? headerLine(read.progress) : null
  } catch { return null }
}
