// app/my-courses/direct-entry/page.tsx — Direct Entry: a 200 Level student picks the first-year GST courses they take
// this semester. The database derives the offer; anyone it offers nothing goes back to My Courses.
import { redirect } from 'next/navigation'
import { AuthFlowSync } from '@/components/auth/AuthFlowSync'
import { Notice } from '@/components/student/Notice'
import { PageBand } from '@/components/student/PageBand'
import { ResultNotice } from '@/components/student/ResultNotice'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { AUTH_MESSAGES } from '@/lib/auth/constants'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { issueAccountContinuityToken } from '@/lib/auth/account-continuity'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { DIRECT_ENTRY_API, DIRECT_ENTRY_PATH } from '@/lib/courses/direct-entry'
import { getDirectEntryCoursesForVerifiedStudent } from '@/lib/courses/read-model'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { createClient } from '@/lib/supabase/server'
import { DirectEntryForm } from './DirectEntryForm'
import type { ReactElement } from 'react'

const MY_COURSES_PATH = STUDENT_DESTINATIONS.myCourses.href
const TITLE = 'First-year GST courses'

export const dynamic = 'force-dynamic'
export const metadata = { title: `${TITLE} | CampusIntell`, robots: { index: false, follow: false } }

function DirectEntryPage({ children }: { children: ReactElement }): ReactElement {
  return <StudentPage band={<PageBand title={TITLE} trail={false} />}>{children}</StudentPage>
}

export default async function DirectEntryCoursesPage(): Promise<ReactElement> {
  if (!isStudentAuthEnabled()) return <DirectEntryPage><Notice title={AUTH_MESSAGES.comingSoon} tone="info" /></DirectEntryPage>

  let verified: {
    client: Awaited<ReturnType<typeof createClient>>
    continuityToken: string
  } | null
  try {
    const client = await createClient()
    const context = await getStudentSessionContext(undefined, client)
    verified = context === null ? null
      : { client, continuityToken: issueAccountContinuityToken(context.user.id, context.sessionId) }
  } catch {
    return <DirectEntryPage><ResultNotice state="courses-unavailable" retryHref={DIRECT_ENTRY_PATH} /></DirectEntryPage>
  }
  if (verified === null) redirectForStudentState('signed-out', DIRECT_ENTRY_PATH)

  const result = await getDirectEntryCoursesForVerifiedStudent(verified.client)
  if (result.status === 'signed-out') redirectForStudentState('signed-out', DIRECT_ENTRY_PATH)
  const continuity = <AuthFlowSync signedIn continuityToken={verified.continuityToken} />
  if (result.status !== 'ok') return <>{continuity}<DirectEntryPage>
    <ResultNotice state={result.status === 'invariant-failure' ? 'course-invariant' : 'courses-unavailable'}
      retryHref={DIRECT_ENTRY_PATH} />
  </DirectEntryPage></>
  // Not at 200 Level, or nothing to add this semester.
  if (result.courses.length === 0) redirect(MY_COURSES_PATH)

  return <>{continuity}<DirectEntryPage>
    <DirectEntryForm courses={result.courses.map(course => ({ id: course.institutionalCourseId, code: course.code,
      title: course.title, added: course.added }))} continuityToken={verified.continuityToken}
      api={DIRECT_ENTRY_API} path={DIRECT_ENTRY_PATH} returnPath={MY_COURSES_PATH} />
  </DirectEntryPage></>
}
