// lib/courses/direct-entry.ts — The one write for Direct Entry (owner, 12 Dec 2026): a 200 Level student sets which
// first-year GST courses are on their list (save_direct_entry_courses, 20261212100000_direct_entry_gst.sql). The acting
// student is the verified session's; the database decides the offer and refuses anything outside it.
import 'server-only'
import { z } from 'zod'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { matchesAccountContinuityToken } from '@/lib/auth/account-continuity'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { createClient } from '@/lib/supabase/server'
import type { NextResponse } from 'next/server'

/** The picker, under My Courses, and the save it sends. */
export const DIRECT_ENTRY_PATH = '/my-courses/direct-entry'
export const DIRECT_ENTRY_API = '/api/direct-entry-courses'

/** The most courses one save may name; the database refuses more (22023). */
export const MAX_DIRECT_ENTRY_COURSES = 20

/** The whole choice: the courses ticked now. Every other offered course comes off the student's list. */
export const directEntryCommand = z.object({
  courseIds: z.array(z.string().uuid()).max(MAX_DIRECT_ENTRY_COURSES),
}).strict()

export type DirectEntryCommand = z.infer<typeof directEntryCommand>

/** `changed`: the offer moved under the page (a semester or level change), so the page must be read again. */
export type DirectEntrySaveResult =
  | { status: 'saved'; courseIds: string[] }
  | { status: 'signed-out' | 'session-changed' | 'changed' | 'invalid-request' | 'unavailable' }

/** Set the signed-in student's Direct Entry courses to `input.courseIds`, adding and removing in one transaction. */
export async function saveCurrentDirectEntryCourses(
  input: DirectEntryCommand, response: NextResponse, pageToken: string | null,
): Promise<DirectEntrySaveResult> {
  if (!isStudentAuthEnabled()) return { status: 'unavailable' }
  try {
    const client = await createClient(response)
    const context = await getStudentSessionContext(response, client)
    if (context === null) return { status: 'signed-out' }
    if (!pageToken || !matchesAccountContinuityToken(pageToken, context.user.id, context.sessionId)) {
      return { status: 'session-changed' }
    }
    const result = await client.rpc('save_direct_entry_courses', { p_course_ids: input.courseIds })
    if (result.error) {
      return { status: result.error.code === '42501' ? 'signed-out' : result.error.code === 'CI424' ? 'changed'
        : result.error.code === '22023' ? 'invalid-request' : 'unavailable' }
    }
    // The database answers with the student's courses from the offer after the save: exactly the ones ticked.
    const saved = z.array(z.string().uuid()).safeParse(result.data)
    const ticked = new Set(input.courseIds)
    if (!saved.success || saved.data.length !== ticked.size || !saved.data.every(id => ticked.has(id))) {
      return { status: 'unavailable' }
    }
    return { status: 'saved', courseIds: saved.data }
  } catch {
    return { status: 'unavailable' }
  }
}
