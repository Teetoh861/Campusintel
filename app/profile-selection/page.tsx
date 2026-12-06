import { authUnavailableMessage, createAuthDiagnostic } from '@/lib/auth/unavailable'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { AuthFlowSync } from '@/components/auth/AuthFlowSync'
import { AuthUnavailable } from '@/components/auth/AuthShell'
import { Feedback } from '@/components/chrome/Feedback'
import { btnBase, buttonClassName, btnGhost, btnSm } from '@/components/chrome/ui'
import { studentFocusControl } from '@/components/student/ui'
import { ProfilePageFrame } from '@/components/profile/ProfilePageFrame'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { issueAccountContinuityToken } from '@/lib/auth/account-continuity'
import { AUTH_PATHS } from '@/lib/auth/constants'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { freeMonthCouldBeClaimed } from '@/lib/entitlements/contract'
import { FREE_MONTH_COPY } from '@/lib/entitlements/presentation'
import { readEntitlementForVerifiedStudent } from '@/lib/entitlements/server'
import { readCourseSelection } from '@/lib/profile/course-selection'
import { getCurrentStudentProfile } from '@/lib/profile/student-profile'
import { PROFILE_SELECTION_PATH, PROFILE_TITLE, selectionReturnPath } from '@/lib/profile/paths'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { createClient } from '@/lib/supabase/server'
import { ProfileSelectionForm } from './ProfileSelectionForm'
import type { CourseSelectionMode } from './ProfileSelectionForm'
import type { StudentProfileState } from '@/lib/profile/student-profile'
import type { Metadata } from 'next'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
const readProfile = cache(getCurrentStudentProfile)

function profileTitle(profile: StudentProfileState): string {
  if (profile.status === 'incomplete') return profile.selection ? PROFILE_TITLE : 'Set up your profile'
  return profile.status === 'complete' ? PROFILE_TITLE : 'Profile'
}

/** Name the tab from the same verified selection as the form, sharing the request's profile read. */
export async function generateMetadata(): Promise<Metadata> {
  return { title: `${profileTitle(await readProfile())} | CampusIntell`, robots: { index: false, follow: false } }
}

/**
 * Locked when the database says the courses are set for the semester. A first pick while a plan or pass is running is
 * warned about, because that save sets them. Unknown lock or plan state withholds the form until a refresh.
 * `freeAccess`: a first pick by a student the database's own instants say could still claim free access (launched, the
 * claim open, never had it, no paid plan). Its eligibility read cannot say yes before the courses are set, so the free
 * access page asks it once they are.
 */
async function courseSelectionMode(): Promise<{ mode: CourseSelectionMode; freeAccess: boolean } | null> {
  try {
    const client = await createClient()
    const lock = await readCourseSelection(client)
    if (lock === null) return null
    if (lock.locked) return { mode: 'locked', freeAccess: false }
    if (lock.state !== 'incomplete') return { mode: 'open', freeAccess: false }
    const read = await readEntitlementForVerifiedStudent(client, { discoveryEligibility: false })
    if (read.status !== 'ok') return null
    const running = (read.entitlement.tier === 'full' && read.entitlement.access?.source !== 'tester')
      || read.entitlement.trial.status === 'active'
    return { mode: running ? 'first-pick' : 'open', freeAccess: freeMonthCouldBeClaimed(read.entitlement) }
  } catch {
    return null
  }
}

/** Load the live student's profile on the server; only presentation data enters the form. */
export default async function ProfileSelectionPage({ searchParams }: { searchParams?: Promise<{ return?: string }> } = {}):
  Promise<ReactElement> {
  // Where a save returns to: only Confirm courses or a practice result (allow-listed); otherwise the home page.
  const diagnostic = createAuthDiagnostic('/profile-selection')
  const returnPath = selectionReturnPath((await searchParams)?.return)
  if (!isStudentAuthEnabled()) return <ProfilePageFrame title="Profile" narrow>
    <div className="student-surface"><AuthUnavailable /></div>
  </ProfilePageFrame>
  let continuityToken: string | undefined
  try {
    const context = await getStudentSessionContext()
    if (context !== null) continuityToken = issueAccountContinuityToken(context.user.id, context.sessionId)
  } catch (error) {
    return <ProfilePageFrame title="Profile" narrow>
      <div className="student-surface"><Feedback tone="error" message={authUnavailableMessage('/profile-selection', error, diagnostic)} /></div>
    </ProfilePageFrame>
  }
  if (!continuityToken) redirect(AUTH_PATHS.login + '?next=' + encodeURIComponent(PROFILE_SELECTION_PATH))
  const profile = await readProfile()
  if (profile.status === 'signed-out') {
    redirect(AUTH_PATHS.login + '?next=' + encodeURIComponent(PROFILE_SELECTION_PATH))
  }
  const complete = profile.status === 'complete'
  const read = profile.status === 'incomplete' || complete ? await courseSelectionMode()
    : { mode: 'open' as const, freeAccess: false }
  // Setting up a profile is step 2 of 3 on the way to free access, while this student could claim it.
  const steps = profile.status === 'incomplete' && !profile.selection && read?.freeAccess === true
  return <ProfilePageFrame title={profileTitle(profile)} step={steps ? FREE_MONTH_COPY.step(2) : undefined} narrow>
    <AuthFlowSync signedIn continuityToken={continuityToken} />
    {read === null ? <div className="student-surface">
      <Feedback tone="error" message={<>We couldn’t load your courses. <a href={PROFILE_SELECTION_PATH}
        className="font-bold text-student-primary">Reload</a></>} />
    </div> : profile.status === 'incomplete' || complete ? <ProfileSelectionForm initial={profile} continuityToken={continuityToken}
      mode={read.mode} returnPath={returnPath} freeAccessNext={steps} /> : <div className="student-surface space-y-3">
      <Feedback tone="error" message={profile.status === 'missing-profile' || profile.status === 'invariant-failure' ? <>
        {profile.status === 'missing-profile' ? 'We couldn’t find your profile.' : 'We couldn’t load your profile.'}{' '}
        <Link href={STUDENT_DESTINATIONS.contact.href} prefetch={false} className="whitespace-nowrap font-bold text-student-primary">
          {STUDENT_DESTINATIONS.contact.label}</Link></> : authUnavailableMessage('/profile-selection', null, diagnostic)} />
      <Link href={AUTH_PATHS.account} className={buttonClassName(btnBase, btnSm, btnGhost, studentFocusControl)}>Back to profile</Link>
    </div>}
  </ProfilePageFrame>
}
