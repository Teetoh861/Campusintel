// app/free-courses/page.tsx — "My department isn't listed" (owner decision, 28 November 2026: other faculties get the free
// courses and a waitlist). Every free course, each opening as it does anywhere else, and the landing page's waitlist
// on WhatsApp. A signed-in student opens it with or without a saved department; nothing is stored.
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { btnNavy } from '@/components/chrome/ui'
import { BrandIcon } from '@/components/landing/icons'
import { CourseRegister } from '@/components/student/CourseRow'
import { PageBand } from '@/components/student/PageBand'
import { ResultNotice } from '@/components/student/ResultNotice'
import { StudentCourseRow } from '@/components/student/StudentCourseRow'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { getFreeCoursesForVerifiedStudent } from '@/lib/courses/read-model'
import type { StudentCatalogueResult } from '@/lib/courses/read-model'
import { landingContent } from '@/lib/landing/content'
import { FREE_COURSES_PATH } from '@/lib/profile/paths'
import { createClient } from '@/lib/supabase/server'
import { whatsAppChatUrl } from '@/lib/whatsapp'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
const TITLE = 'Free courses'
export const metadata = { title: `${TITLE} | CampusIntell`, robots: { index: false, follow: false } }

export default function FreeCoursesPage(): ReactElement {
  return <StudentAccessGate returnPath={FREE_COURSES_PATH} withoutSelection="free-courses"><FreeCourses /></StudentAccessGate>
}

async function FreeCourses(): Promise<ReactElement> {
  let result: StudentCatalogueResult
  try {
    const client = await createClient()
    const context = await getStudentSessionContext(undefined, client)
    result = context === null ? { status: 'signed-out' } : await getFreeCoursesForVerifiedStudent(client)
  } catch { result = { status: 'unavailable' } }
  if (result.status === 'signed-out') redirectForStudentState('signed-out', FREE_COURSES_PATH)
  // The landing page's own request; hidden, as there, while no WhatsApp number is configured.
  const waitlist = whatsAppChatUrl(landingContent.finalCta.waitlistMessage)
  return <StudentPage band={<PageBand title={TITLE} aside={waitlist && <a href={waitlist} target="_blank"
    rel="noopener noreferrer" className={studentAction(btnNavy, studentFocusDark)} data-waitlist="">
    <BrandIcon name="whatsapp" />{landingContent.finalCta.waitlist}<span className="sr-only"> {landingContent.newTab}</span>
  </a>} />}>
    {result.status !== 'ok'
      ? <ResultNotice state={result.status === 'invariant-failure' ? 'course-invariant' : 'courses-unavailable'}
        retryHref={FREE_COURSES_PATH} />
      : result.courses.length > 0 && <CourseRegister label={TITLE}>
        {result.courses.map(course => <StudentCourseRow key={course.institutionalCourseId} course={course} />)}
      </CourseRegister>}
  </StudentPage>
}
