// app/courses/[slug]/preview/[kind]/page.tsx — The free pass (Discovery Pass) exam or notes topic on a locked course.
// Loading this page never spends anything: it only reads what the database has pinned. Opening is the explicit
// OpenPreview step, and everything shown comes from the server's pinned slice, never from the full course.
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { CampusBotArea } from '@/components/student/CampusBotArea'
import { Notice } from '@/components/student/Notice'
import { PageBand } from '@/components/student/PageBand'
import { ResultNotice } from '@/components/student/ResultNotice'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { AI_PRACTICE_LIMITS } from '@/lib/ai-practice/contract'
import { readQuizPassLine } from '@/lib/ai-practice/quiz-pass'
import { noteWords } from '@/lib/ai-practice/topic-source'
import { AUTH_PATHS } from '@/lib/auth/constants'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { readCampusBotFeatures } from '@/lib/campus-bot/features'
import { getStudentCourseBySlugForVerifiedStudent, hasActiveCourseOffering } from '@/lib/courses/read-model'
import { examSecondsFor, readDiscoveryPreview } from '@/lib/entitlements/discovery'
import { kindFromSegment, PREVIEW_SEGMENT } from '@/lib/entitlements/discovery-contract'
import { discoveryOffered } from '@/lib/entitlements/contract'
import { DISCOVERY_PASS_LABEL, DISCOVERY_PASS_NOUN, accessCopy, formatAccessDate, trialWording } from '@/lib/entitlements/presentation'
import { readEntitlementForVerifiedStudent } from '@/lib/entitlements/server'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { createClient } from '@/lib/supabase/server'
import { AskCampusBot } from '../../notes/AskCampusBot'
import { QuizMe } from '../../notes/QuizMe'
import { PRACTICE_COPY } from '../../quiz/practice-presentation'
import { NoteArticle } from '../../sections'
import { DiscoveryExam } from './DiscoveryExam'
import { OpenPreview } from './OpenPreview'
import type { DiscoveryKind, DiscoveryPreview, DiscoveryResult } from '@/lib/entitlements/discovery-contract'
import type { ReactElement } from 'react'

type PageProps = { params: Promise<{ slug: string; kind: string }> }

// Account-gated per student; never prerender or share across viewers.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Free pass | CampusIntell', robots: { index: false, follow: false } }

const TITLE: Record<DiscoveryKind, string> = { cbt: 'CBT exam', study_guide: 'Study guide topic' }
// The same two, mid-sentence ("Your … is on ACC 101.").
const NOUN: Record<DiscoveryKind, string> = { cbt: 'CBT exam', study_guide: 'study guide topic' }

export default async function PreviewPage({ params }: PageProps): Promise<ReactElement> {
  const { slug, kind: segment } = await params
  const kind = kindFromSegment(segment)
  if (kind === null) return notFound()
  return <StudentAccessGate returnPath={`/courses/${slug}/preview/${segment}`}>
    {continuityToken => <Preview slug={slug} kind={kind} continuityToken={continuityToken} />}
  </StudentAccessGate>
}

type CourseIdentity = { href: string; code: string; title: string; slug: string }

async function Preview({ slug, kind, continuityToken }: { slug: string; kind: DiscoveryKind; continuityToken: string }):
  Promise<ReactElement> {
  const returnPath = `/courses/${slug}/preview/${PREVIEW_SEGMENT[kind]}`
  const client = await createClient()
  const context = await getStudentSessionContext(undefined, client)
  if (context === null) return redirectForStudentState('signed-out', returnPath)
  const lookup = await getStudentCourseBySlugForVerifiedStudent(client, slug)
  if (lookup.status === 'not-found') return notFound()
  if (lookup.status === 'signed-out') return redirectForStudentState('signed-out', returnPath)
  if (lookup.status !== 'ok' && lookup.status !== 'repository-only') {
    return <StudentPage band={<PageBand title={TITLE[kind]} />}>
      <ResultNotice state="course-unavailable" retryHref={returnPath} />
    </StudentPage>
  }
  const { repository, content } = lookup.course
  const route = repository.route
  // A course the student can already read in full needs no preview, except a free-pass preview opened before they
  // bought a plan: it keeps its deadline and its score-only result (checked below).
  const unlocked = content.state !== 'locked'
  if (!unlocked && content.reason === 'outside-list') redirect(route.href)
  if (unlocked && lookup.status !== 'ok') redirect(route.href)
  // Previews belong to courses offered now; a repository-only or retired course has none.
  if (lookup.status !== 'ok' || !hasActiveCourseOffering(lookup.course)) return notFound()
  const course: CourseIdentity = { href: route.href, slug: route.slug, code: lookup.course.code,
    title: lookup.course.title }

  const examSeconds = kind === 'cbt' ? examSecondsFor(route.slug) : null
  const [result, plan] = await Promise.all([
    readDiscoveryPreview(context.sessionId, repository.repositoryCourseId, kind, examSeconds),
    readEntitlementForVerifiedStudent(client),
  ])
  if (result.status === 'signed-out') return redirectForStudentState('signed-out', returnPath)
  if (result.status === 'free-course' || result.status === 'full-access') redirect(route.href)
  if (unlocked && result.status !== 'ready') redirect(route.href)
  const plansOnSale = plan.status === 'ok' && plan.entitlement.plans_on_sale
  // A pass is named as something to start only when this student is eligible for one (read on the server, fail closed).
  const offered = plan.status === 'ok' && trialWording(plan.entitlement).passAvailable
  const examQuestions = plan.status === 'ok' && discoveryOffered(plan.entitlement) ? plan.entitlement.discovery.cbt_questions : null
  const endsAt = 'endsAt' in result ? result.endsAt : null
  // Ask Campus Bot about the topic this pass pinned, and a quiz on it, when the team has each switched on.
  const pinned = result.status === 'ready' && result.preview.kind === 'study_guide' ? result.preview.items[0] ?? null : null
  const features = pinned === null ? null : await readCampusBotFeatures(client).catch(() => null)
  const ask = pinned !== null && features?.ask === true
  const quiz = pinned !== null && features?.topicSets === true && noteWords(pinned.note) >= AI_PRACTICE_LIMITS.minSourceWords
  const passLine = quiz ? await readQuizPassLine(client) : null
  const signInHref = `${AUTH_PATHS.login}?next=${encodeURIComponent(returnPath)}`
  const band = <PageBand title={TITLE[kind]} course={course} lede={`${course.code} · ${course.title}`}
    context={endsAt !== null && <p>{DISCOVERY_PASS_LABEL} · ends {formatAccessDate(endsAt)}</p>} />
  // The exam owns its way out: Exit (which ends it) while it runs, Back to course under its result.
  const exam = result.status === 'ready' && result.preview.kind === 'cbt'
  return <StudentPage band={band}>
    <div className="grid min-w-0 max-w-3xl gap-4">
      <PreviewBody result={result} kind={kind} course={course} examQuestions={examQuestions} offered={offered}
        continuityToken={continuityToken} plansOnSale={plansOnSale} />
      {/* The topic this pass pinned: the same Campus Bot area as a notes topic. */}
      {(ask || quiz) && pinned !== null ? <CampusBotArea>
        {ask ? <AskCampusBot courseSlug={course.slug} itemId={pinned.item_id} topicTitle={pinned.note.title}
          continuityToken={continuityToken} signInHref={signInHref} reloadHref={returnPath}
          offers={{ flashcards: noteWords(pinned.note) >= AI_PRACTICE_LIMITS.minSourceWords, quiz }} /> : null}
        {quiz ? <QuizMe courseSlug={course.slug} itemId={pinned.item_id} passLine={passLine}
          continuityToken={continuityToken} signInHref={signInHref} reloadHref={returnPath} /> : null}
      </CampusBotArea> : null}
      {exam ? null : <Link href={course.href} prefetch={false}
        className={studentAction(btnGhost, 'bg-student-surface', 'justify-self-start')}>
        Back to course
      </Link>}
    </div>
  </StudentPage>
}

const SECONDS_PER_MINUTE = 60

function PreviewBody({ result, kind, course, examQuestions, offered, continuityToken, plansOnSale }: {
  result: DiscoveryResult; kind: DiscoveryKind; course: CourseIdentity; examQuestions: number | null
  /** Whether this student can still start a pass; otherwise the pass is never named, only full access. */
  offered: boolean
  continuityToken: string
  /** The copy switch (plans_on_sale). */
  plansOnSale: boolean
}): ReactElement {
  const copy = accessCopy(plansOnSale)
  const plan = <Link href={STUDENT_DESTINATIONS.access.href} prefetch={false}
    className={studentAction(btnNavy, studentFocusDark)}>View your plan</Link>
  switch (result.status) {
    case 'ready':
      return <Pinned preview={result.preview} now={result.now} course={course} continuityToken={continuityToken}
        plansOnSale={plansOnSale} />
    case 'available':
      if (kind === 'cbt') {
        const seconds = examSecondsFor(course.slug)
        if (seconds === null) return <NotOffered course={course} what="a CBT exam" />
        const minutes = Math.round(seconds / SECONDS_PER_MINUTE)
        return <section className="student-surface student-surface-raised" aria-labelledby="open-title">
          <h2 id="open-title" className="student-section-title">{course.code} CBT exam</h2>
          <p className="student-detail-prose mt-2">
            {examQuestions !== null && <>{examQuestions} questions · </>}{minutes} minutes. {PRACTICE_COPY.timerRule}
          </p>
          <p className="student-meta mt-2">Your free pass includes one CBT exam, on the course you start it on.</p>
          <div className="mt-4">
            <OpenPreview continuityToken={continuityToken} command={{ action: 'open', courseSlug: course.slug, kind: 'cbt' }}
              label="Start exam" />
          </div>
        </section>
      }
      if (result.topics === null || result.topics.length === 0) {
        return <NotOffered course={course} what="study guide topics" />
      }
      return <section className="student-surface student-surface-raised" aria-labelledby="topics-title">
        <h2 id="topics-title" className="student-section-title">Choose one topic</h2>
        <ul className="mt-4 grid gap-2">
          {result.topics.map(topic => <li key={topic.item_id}>
            <OpenPreview continuityToken={continuityToken} quiet label={topic.title}
              confirm={`Open “${topic.title}”? This is your one topic, and it can’t be changed later.`}
              command={{ action: 'open-topic', courseSlug: course.slug, itemId: topic.item_id }} />
          </li>)}
        </ul>
      </section>
    case 'not-enough-time':
      return <Notice tone="info" title="Not enough time left on your free pass." action={plan}>
        The {course.code} CBT exam takes {Math.round((examSecondsFor(course.slug) ?? 0) / SECONDS_PER_MINUTE)} minutes,
        and your {DISCOVERY_PASS_NOUN} ends {formatAccessDate(result.endsAt)}. Nothing was used.
      </Notice>
    case 'used-elsewhere':
      return <Notice tone="info" title={`Your ${NOUN[kind]} is on ${result.courseCode ?? 'another course'}.`}
        action={result.courseSlug !== null
          && <Link href={`/courses/${result.courseSlug}/preview/${PREVIEW_SEGMENT[kind]}`} prefetch={false}
            className={studentAction(btnNavy, studentFocusDark)}>Go to {result.courseCode}</Link>} />
    case 'expired':
      return <Notice tone="info" title={`Your ${DISCOVERY_PASS_NOUN} has ended.`} action={plan} />
    case 'no-pass':
      if (!offered) {
        return <Notice tone="info" title={copy.lockedTitle} action={plan} />
      }
      // The button is the way to the pass itself, so the notice needs no line saying where to find it.
      return <Notice tone="info" title={`This comes with a ${DISCOVERY_PASS_NOUN}.`} action={<Link href={STUDENT_DESTINATIONS.access.href}
        prefetch={false} className={studentAction(btnNavy, studentFocusDark)}>Get your {DISCOVERY_PASS_NOUN}</Link>} />
    case 'nothing-to-preview':
      return <NotOffered course={course} what={kind === 'cbt' ? 'a CBT exam' : 'study guide topics'} />
    default:
      return <Notice title="We couldn’t load this." action={<a href={`${course.href}/preview/${PREVIEW_SEGMENT[kind]}`}
        className={studentAction(btnGhost, 'bg-student-surface')}>Try again</a>}>Nothing was used.</Notice>
  }
}

function NotOffered({ course, what }: { course: CourseIdentity; what: string }): ReactElement {
  return <Notice tone="info" title={`${course.code} doesn’t have ${what} yet.`}>Choose another course.</Notice>
}

function Pinned({ preview, now, course, continuityToken, plansOnSale }: {
  preview: DiscoveryPreview; now: string; course: CourseIdentity; continuityToken: string; plansOnSale: boolean
}): ReactElement {
  if (preview.kind === 'cbt') {
    return <DiscoveryExam continuityToken={continuityToken} courseSlug={course.slug} courseHref={course.href}
      questions={preview.questions} deadlineAt={preview.deadline_at} serverNow={now} savedSheet={preview.saved}
      initialResult={preview.result} plansOnSale={plansOnSale} />
  }
  return <>{preview.items.map(item => <NoteArticle key={item.item_id}
    note={{ itemId: item.item_id, publishedRevision: item.revision, ...item.note }} />)}
    <p className="student-meta">{accessCopy(plansOnSale).previewOthers(course.code)}</p>
  </>
}
