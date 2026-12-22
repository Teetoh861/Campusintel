// app/courses/[slug]/page.tsx — Account-gated Course Detail study hub composed from central one-course truth.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { FileUp } from 'lucide-react'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { DiscoveryOffer, discoveryOffers } from '@/components/student/DiscoveryOffer'
import { LockedCourseNotice } from '@/components/student/LockedCourseNotice'
import { Notice } from '@/components/student/Notice'
import { REPOSITORY_COURSE_LABEL } from '@/components/student/CourseRow'
import { PageBand } from '@/components/student/PageBand'
import { ResultNotice } from '@/components/student/ResultNotice'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { STUDY_COPY } from '@/components/student/study-families'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { readCampusBotCourses } from '@/lib/ai-practice/campus-bot-courses'
import { isAiPracticeAvailable } from '@/lib/ai-practice/config'
import { aiPracticePath } from '@/lib/ai-practice/routes'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { buildTimeStudy } from '@/lib/courses/build-time-study'
import { getStudentCourseBySlugForVerifiedStudent, hasActiveCourseOffering, isActionableStudentCourse }
  from '@/lib/courses/read-model'
import { courses } from '@/lib/data/courses'
import { discoveryOffered } from '@/lib/entitlements/contract'
import { freeMonthClaim, trialWording } from '@/lib/entitlements/presentation'
import type { FreeMonthClaim } from '@/lib/entitlements/presentation'
import { readEntitlementForVerifiedStudent, readPlansOnSale } from '@/lib/entitlements/server'
import { readProfileRevision } from '@/lib/profile/course-selection'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { createClient } from '@/lib/supabase/server'
import { BookmarkButton } from './BookmarkButton'
import { CourseViewTracker } from './CourseViewTracker'
import { readTopicRows } from './practice/load'
import { progressHref, readProgressLine } from './progress/load'
import { NotesCard, OverviewSection, PracticeCard, ProgressCard, ReadingList, StudyNav, TheoryCard, studySections }
  from './sections'
import type { StudentCourseLookupResult } from '@/lib/courses/read-model'
import type { DiscoveryPass } from '@/components/student/DiscoveryOffer'
import type { PracticeTopicRow } from '@/lib/practice/topics'
import type { StudySectionId } from './sections'
import type { Metadata } from 'next'
import type { ReactElement } from 'react'

type PageProps = { params: Promise<{ slug: string }> }
type ResolvedCourse = Extract<StudentCourseLookupResult, { status: 'ok' | 'repository-only' }>

// Account-gated per student; never prerender or share across viewers.
export const dynamic = 'force-dynamic'

// Legacy local bookmark aliases only; course identity never comes from this list.
const BOOKMARK_CATALOG = courses.map(({ slug, code, contentKey }) => ({ slug, code, contentKey }))

/**
 * The one verified course read of a request, shared by the browser tab's title and the page. Course identity is read
 * only for a live student session, here as everywhere.
 */
const readCourse = cache(async (slug: string) => {
  const client = await createClient()
  const context = await getStudentSessionContext(undefined, client)
  const result: StudentCourseLookupResult = context === null ? { status: 'signed-out' }
    : await getStudentCourseBySlugForVerifiedStudent(client, slug)
  return { client, context, result }
})

/** The tab names the course as the page does: the student's own course code and title, never an unverified one. */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const robots = { index: false, follow: false }
  try {
    const { result } = await readCourse(slug)
    if (result.status === 'ok') return { title: `${result.course.code} ${result.course.title} | CampusIntell`, robots }
    if (result.status === 'repository-only') {
      const { code, title } = result.course.repository.route.course
      return { title: `${code} ${title} | CampusIntell`, robots }
    }
  } catch { /* The page says what went wrong; the tab keeps the site's own title. */ }
  return { robots }
}

/** Cross the student account boundary before any course content is read. */
export default async function CourseDetailPage({ params }: PageProps): Promise<ReactElement> {
  const { slug } = await params
  return <StudentAccessGate returnPath={`/courses/${slug}`} withoutSelection={{ freeCourse: slug }}>
    {continuityToken => <CourseDetail slug={slug} continuityToken={continuityToken} />}
  </StudentAccessGate>
}

/** Resolve the one-course truth on a fresh request-scoped client after the gate. */
async function CourseDetail({ slug, continuityToken }: { slug: string; continuityToken: string }): Promise<ReactElement> {
  let result: StudentCourseLookupResult
  // Read only for a locked course that is offered now: an active Discovery Pass offers previews in place of the locked
  // notice. Repository-only and retired courses have no previews.
  let pass: DiscoveryPass | null = null
  // Mentioned only when this account can still start a pass: the database offers one (a database from before the
  // pass offers none) and the account has not had its one trial.
  let passHours: number | null = null
  // The free month, only when the database says this student can claim it now (and never without the profile revision
  // the month would be bound to). Read only for a locked course on the student's own list.
  let freeMonth: FreeMonthClaim | null = null
  // The copy switch for the lock notice (plans_on_sale), read only for a locked course.
  let plansOnSale = false
  // The course's practice topics with this student's progress. A topic read that fails leaves Exam mode only, never the
  // page unavailable.
  let topics: PracticeTopicRow[] = []
  // The headline of this student's report on the course, once they have answered something in it. A read that fails
  // shows no way in, never the page unavailable.
  let progressLine: string | null = null
  let campusBotHref: string | null = null
  try {
    const { client, context, result: read } = await readCourse(slug)
    result = read
    if (result.status === 'ok' && result.course.content.state === 'locked' && result.course.content.reason === undefined && hasActiveCourseOffering(result.course)) {
      const [read, profileRevision] = await Promise.all([readEntitlementForVerifiedStudent(client, { freeMonth: true }),
        context === null ? null : readProfileRevision(client, context.user.id)])
      const entitlement = read.status === 'ok' ? read.entitlement : null
      passHours = entitlement !== null && trialWording(entitlement).passAvailable ? entitlement.trial_hours : null
      freeMonth = entitlement === null ? null : freeMonthClaim(entitlement, continuityToken, profileRevision)
      pass = discoveryOffered(entitlement) && entitlement.trial.status === 'active' && entitlement.trial.policy === 'discovery'
        ? { discovery: entitlement.discovery, endsAt: entitlement.trial.ends_at } : null
    }
    if ((result.status === 'ok' || result.status === 'repository-only') && result.course.content.state === 'locked') {
      plansOnSale = await readPlansOnSale(client)
    }
    if (context !== null && (result.status === 'ok' || result.status === 'repository-only') && result.practice !== null) {
      const { repositoryCourseId, route } = result.course.repository
      const [rows, line] = await Promise.all([readTopicRows(client, context.sessionId, { slug: route.slug, repositoryCourseId }),
        readProgressLine(context.sessionId, { slug: route.slug, repositoryCourseId })])
      topics = rows ?? []
      progressLine = line
    }
    // Access has ended: what the student answered stays theirs to read (no practice data otherwise reaches a locked page).
    if (context !== null && (result.status === 'ok' || result.status === 'repository-only') &&
        result.course.content.state === 'locked' && buildTimeStudy(result.course.repository.route.slug).cbtPractice) {
      const { repositoryCourseId, route } = result.course.repository
      progressLine = await readProgressLine(context.sessionId, { slug: route.slug, repositoryCourseId })
    }
    if (context !== null && result.status === 'ok' && isActionableStudentCourse(result.course) &&
        hasActiveCourseOffering(result.course) && isAiPracticeAvailable()) {
      const covered = await readCampusBotCourses(client, context.user, [result.course]).catch(() => new Set<string>())
      if (covered.has(result.course.institutionalCourseId)) campusBotHref = aiPracticePath(result.course.institutionalCourseId)
    }
  } catch { result = { status: 'unavailable' } }
  if (result.status === 'ok' || result.status === 'repository-only') {
    return <CourseStudyHub result={result} pass={pass} passHours={passHours} topics={topics} progressLine={progressLine}
      continuityToken={continuityToken} plansOnSale={plansOnSale} freeMonth={freeMonth} campusBotHref={campusBotHref} />
  }
  if (result.status === 'not-found') return notFound()
  if (result.status === 'signed-out') return redirectForStudentState('signed-out', `/courses/${slug}`)
  return <CourseUnavailable status={result.status} slug={slug} />
}

/** Fail closed without any unverified course identity. An error is not missing material: no way to ask for it here. */
function CourseUnavailable({ status, slug }: { status: 'unavailable' | 'invariant-failure'; slug: string }): ReactElement {
  return <StudentPage band={<PageBand title="Course" />}>
    <ResultNotice state={status === 'invariant-failure' ? 'course-invariant' : 'course-unavailable'}
      retryHref={`/courses/${encodeURIComponent(slug)}`} />
  </StudentPage>
}

/** Asking for material is offered only by a course with nothing published yet. */
function RequestMaterialLink({ href }: { href: string }): ReactElement {
  return <Link href={href} prefetch={false} className={studentAction(btnNavy, studentFocusDark)}>
    {STUDENT_DESTINATIONS.materials.label}
  </Link>
}

/** Compose institutional or repository identity, availability and the study families from central truth. */
function CourseStudyHub({ result, pass, passHours, topics, progressLine, continuityToken, plansOnSale, freeMonth,
  campusBotHref }: {
  result: ResolvedCourse; pass: DiscoveryPass | null; passHours: number | null; topics: ReadonlyArray<PracticeTopicRow>
  progressLine: string | null; continuityToken: string; plansOnSale: boolean; freeMonth: FreeMonthClaim | null
  campusBotHref: string | null
}): ReactElement {
  const { learning, practice } = result
  const { repository, content } = result.course
  const institutional = result.status === 'ok' ? result.course : null
  const { route } = repository
  const code = institutional?.code ?? route.course.code
  const title = institutional?.title ?? route.course.title
  const materialsHref = `${route.href}/materials`
  const locked = content.state === 'locked'
  const scopeNotice = content.state === 'locked' && content.reason !== undefined
  const study = content.state === 'ready' ? content.study : null
  const sections = locked || content.state === 'not-available' ? [] : studySections({
    study, learning, practice, textbooks: route.course.textbooks.length,
  })
  const contents = sections.length >= 2
  const number = (id: StudySectionId) => sections.indexOf(id) + 1
  // What a locked course publishes, from build-time data. An active pass offers only that; with nothing to try, the
  // course shows the locked notice.
  const has = buildTimeStudy(route.slug)
  const offered = pass !== null && !scopeNotice && discoveryOffers(pass, repository.contentKey, route.href, has).length > 0
  const progress = progressLine === null ? null : { href: progressHref(route.href), line: progressLine }
  return <StudentPage workspaceClassName="student-detail-workspace" band={<>
    <CourseViewTracker courseSlug={route.slug} />
    <PageBand title={title}
      context={<p>{institutional ? <>{code}{institutional.isFree && ' · Free'}</> : <>{REPOSITORY_COURSE_LABEL} · {code}</>}</p>}
      aside={<div className="student-band-actions">
        {campusBotHref === null ? <span /> : <Link href={campusBotHref} prefetch={false}
          className={studentAction(btnGhost, 'bg-student-surface')}>
          <FileUp aria-hidden="true" size={18} strokeWidth={1.75} /> Practise from your notes
        </Link>}
        <BookmarkButton slug={route.slug} code={route.course.code} name={institutional?.code ?? title}
          contentKey={repository.contentKey} catalog={BOOKMARK_CATALOG} />
      </div>} />
  </>}>
    {contents && <aside className="student-detail-rail"><StudyNav sections={sections} /></aside>}
    <div className="student-detail-reading">
      {!institutional && content.state !== 'not-available'
        && <Notice tone="info" title="Check this against your course outline." />}
      {locked && (!offered || pass === null ? <LockedCourseNotice passHours={passHours} reason={content.reason}
        plansOnSale={plansOnSale} has={has} freeMonth={scopeNotice ? null : freeMonth} />
        : <DiscoveryOffer pass={pass} contentKey={repository.contentKey} courseHref={route.href} has={has} />)}
      {locked && progress !== null && <ProgressCard progress={progress} />}
      {content.state === 'temporarily-unavailable' && <Notice title={STUDY_COPY.temporarilyUnavailable}
        action={<a href={route.href} className={studentAction(btnGhost, 'bg-student-surface')}>Try again</a>} />}
      {content.state === 'not-available' && <Notice tone="info" title={STUDY_COPY.notYetAvailable}>{null}</Notice>}
      {content.state === 'no-published-learning' && <Notice tone="info" title={STUDY_COPY.notYetAvailable}
        action={<RequestMaterialLink href={materialsHref} />} />}
      {sections.includes('notes') && learning && <NotesCard notes={learning.notes} href={`${route.href}/notes`}
        formulas={learning.overview?.formulaSheet?.length ?? 0} formulasHref={`${route.href}/formulas`}
        number={number('notes')} />}
      {sections.includes('cbtPractice') && practice && <PracticeCard practice={practice} topics={topics}
        topicsHref={`${route.href}/practice`} progress={progress} number={number('cbtPractice')} />}
      {sections.includes('theory') && learning && <TheoryCard questions={learning.theoryQuestions.length}
        href={`${route.href}/theory`} number={number('theory')} />}
      {sections.includes('overview') && learning?.overview && <OverviewSection overview={learning.overview}
        number={number('overview')} />}
      {sections.includes('reading') && <ReadingList textbooks={route.course.textbooks} number={number('reading')} />}
    </div>
  </StudentPage>
}
