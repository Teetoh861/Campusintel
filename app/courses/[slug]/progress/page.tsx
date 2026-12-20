// app/courses/[slug]/progress/page.tsx — Your progress: one course's report from the student's own practice and exam
// answers (approved 14 Dec 2026). It opens from the course page's Practice card; the shared trail leads back to the
// course and the Dashboard. The report stays readable when access has ended, and its Practise buttons then lead to the
// usual unlock step. A course with nothing to report on goes back to its course page.
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { LockedCourseNotice } from '@/components/student/LockedCourseNotice'
import { Notice } from '@/components/student/Notice'
import { PageBand } from '@/components/student/PageBand'
import { ResultNotice } from '@/components/student/ResultNotice'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { buildTimeStudy } from '@/lib/courses/build-time-study'
import { getStudentCourseBySlugForVerifiedStudent } from '@/lib/courses/read-model'
import { readPlansOnSale } from '@/lib/entitlements/server'
import { PROGRESS_COPY, readCourseProgress } from '@/lib/practice/course-progress'
import { progressReportOpen } from '@/lib/practice/progress-release'
import { practicePolicyFor } from '@/lib/practice/server'
import { createClient } from '@/lib/supabase/server'
import { PRACTICE_COPY, practiceContext } from '../quiz/practice-presentation'
import { progressHref } from './load'
import { ProgressReport } from './report'
import type { StudentCourseLookupResult } from '@/lib/courses/read-model'
import type { CourseProgressRead } from '@/lib/practice/course-progress'
import type { ReactElement, ReactNode } from 'react'

// Account-gated per student; never prerender or share across viewers.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your progress | CampusIntell', robots: { index: false, follow: false } }

/** Cross the student account boundary before any course or report is read. */
export default async function CourseProgressPage({ params }: { params: Promise<{ slug: string }> }): Promise<ReactElement> {
  const { slug } = await params
  // Not open on this site yet (lib/practice/progress-release.ts): not found, before any sign-in or read.
  if (!progressReportOpen()) return notFound()
  return <StudentAccessGate returnPath={`/courses/${slug}/progress`} withoutSelection={{ freeCourse: slug }}>
    {() => <CourseProgressReport slug={slug} />}
  </StudentAccessGate>
}

async function CourseProgressReport({ slug }: { slug: string }): Promise<ReactElement> {
  const path = `/courses/${slug}/progress`
  let result: StudentCourseLookupResult
  let sessionId: string | null = null
  let client: Awaited<ReturnType<typeof createClient>> | null = null
  try {
    client = await createClient()
    const context = await getStudentSessionContext(undefined, client)
    sessionId = context?.sessionId ?? null
    result = context === null ? { status: 'signed-out' } : await getStudentCourseBySlugForVerifiedStudent(client, slug)
  } catch { result = { status: 'unavailable' } }
  if (result.status === 'not-found') return notFound()
  if (result.status === 'signed-out') return redirectForStudentState('signed-out', path)
  // A course that cannot be read now says so here; only a missing sign-in goes to the sign-in page.
  if ((result.status !== 'ok' && result.status !== 'repository-only') || sessionId === null || client === null) {
    return <StudentPage band={<PageBand title={PROGRESS_COPY.title} />}>
      <ResultNotice state={result.status === 'invariant-failure' ? 'course-invariant' : 'course-unavailable'}
        retryHref={`/courses/${encodeURIComponent(slug)}/progress`} />
    </StudentPage>
  }

  const { course } = result
  const { route, repositoryCourseId } = course.repository
  const identity = practiceContext(result)
  const page = (children: ReactNode) => <StudentPage band={<PageBand title={PROGRESS_COPY.title}
    context={<p>{identity.context}</p>} course={{ code: identity.code, href: route.href }} />}>{children}</StudentPage>
  const backToCourse = <Link href={route.href} prefetch={false} className={studentAction(btnGhost, 'bg-student-surface')}>
    {PRACTICE_COPY.backToCourse}
  </Link>
  const failed = page(<Notice title={PROGRESS_COPY.failedTitle} action={<>
    <a href={progressHref(route.href)} className={studentAction(btnNavy, studentFocusDark)}>{PRACTICE_COPY.tryAgain}</a>
    {backToCourse}
  </>} />)
  const { content } = course
  const locked = content.state === 'locked'
  const policy = practicePolicyFor(route.slug)
  // Nothing to report on: the course page says what this course has.
  if (policy === null || content.state === 'not-available' || content.state === 'no-published-learning' ||
      (content.state === 'ready' && (!content.study.cbtPractice || result.practice === null)) ||
      (locked && !buildTimeStudy(route.slug).cbtPractice)) redirect(route.href)
  if (content.state === 'temporarily-unavailable') return failed

  const read = await readCourseProgress(sessionId, repositoryCourseId, policy.sections)
    .catch((): CourseProgressRead => ({ status: 'unavailable' }))
  if (read.status === 'signed-out') return redirectForStudentState('signed-out', path)
  if (read.status === 'no-bank') redirect(route.href)
  if (read.status === 'unavailable') return failed
  // The report, with access or after it has ended; a topic's practice is the course's practice page with ?topic=.
  if (read.status === 'ok') return page(<ProgressReport progress={read.progress} practiceHref={`${route.href}/quiz`} />)
  if (read.status === 'empty' && !locked) {
    return page(<Notice tone="info" title={PROGRESS_COPY.emptyTitle} action={<Link href={`${route.href}#cbtPractice`}
      prefetch={false} className={studentAction(btnNavy, studentFocusDark)}>{PROGRESS_COPY.startPractice}</Link>} />)
  }
  // Nothing answered and no access now: the one unlock notice, as on every page of a locked course.
  return page(<LockedCourseNotice reason={content.state === 'locked' ? content.reason : undefined} backHref={route.href}
    backLabel={PRACTICE_COPY.backToCourse} plansOnSale={await readPlansOnSale(client).catch(() => false)}
    has={buildTimeStudy(route.slug)} />)
}
