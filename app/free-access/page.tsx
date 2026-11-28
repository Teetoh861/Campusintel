// app/free-access/page.tsx — Step 3 of 3 from sign-up: free access on a page of its own, straight after a new student
// saves their profile, only while the database says this student can claim it (the eligibility read the other offers
// use). Its Start claims at once and goes to the Dashboard; Not now goes there without it. Anyone who cannot claim goes
// straight to the Dashboard, as before. Every day and price here is the database's, written out on the server.
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { Check } from 'lucide-react'
import { FreeAccessStart } from '@/app/access/FreeMonthOffer'
import { AuthFlowSync } from '@/components/auth/AuthFlowSync'
import { ProfilePageFrame } from '@/components/profile/ProfilePageFrame'
import { redirectForStudentState } from '@/components/student/result-state'
import { issueAccountContinuityToken } from '@/lib/auth/account-continuity'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { STUDENT_HOME_PATH } from '@/lib/auth/constants'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { FREE_MONTH_COPY, cheapestSemesterKobo, freeMonthClaim } from '@/lib/entitlements/presentation'
import type { FreeMonthClaim } from '@/lib/entitlements/presentation'
import { readEntitlementForVerifiedStudent } from '@/lib/entitlements/server'
import { readProfileRevision } from '@/lib/profile/course-selection'
import { FREE_ACCESS_PATH, PROFILE_SELECTION_PATH } from '@/lib/profile/paths'
import { getCurrentStudentProfileForVerifiedStudent } from '@/lib/profile/student-profile'
import { createClient } from '@/lib/supabase/server'
import type { Metadata } from 'next'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'

type Offer =
  | { kind: 'offer'; claim: FreeMonthClaim; priceKobo: number | null }
  | { kind: 'signed-out' }
  | { kind: 'elsewhere'; to: string }

/** The offer this student can take now, read once per request (the tab's title and the page share it). Anything that is
 *  not a yes from the database, a failed read included, sends the student to the Dashboard. */
const readOffer = cache(async (): Promise<Offer> => {
  if (!isStudentAuthEnabled()) return { kind: 'elsewhere', to: STUDENT_HOME_PATH }
  try {
    const client = await createClient()
    const context = await getStudentSessionContext(undefined, client)
    if (context === null) return { kind: 'signed-out' }
    const profile = await getCurrentStudentProfileForVerifiedStudent(client, context.user)
    if (profile.status === 'signed-out') return { kind: 'signed-out' }
    if (profile.status === 'incomplete') return { kind: 'elsewhere', to: PROFILE_SELECTION_PATH }
    if (profile.status !== 'complete') return { kind: 'elsewhere', to: STUDENT_HOME_PATH }
    const [read, revision] = await Promise.all([readEntitlementForVerifiedStudent(client, { freeMonth: true }),
      readProfileRevision(client, context.user.id)])
    if (read.status === 'signed-out') return { kind: 'signed-out' }
    // Bound to the profile revision the student just saved, so free access sets exactly those courses (D7).
    const claim = read.status === 'ok'
      ? freeMonthClaim(read.entitlement, issueAccountContinuityToken(context.user.id, context.sessionId), revision) : null
    if (read.status !== 'ok' || claim === null) return { kind: 'elsewhere', to: STUDENT_HOME_PATH }
    return { kind: 'offer', claim, priceKobo: cheapestSemesterKobo(read.entitlement.plans) }
  } catch {
    return { kind: 'elsewhere', to: STUDENT_HOME_PATH }
  }
})

/** The tab is named as the page is: free access by its name, with its last day. */
export async function generateMetadata(): Promise<Metadata> {
  const offer = await readOffer()
  return { ...(offer.kind === 'offer' ? { title: `${FREE_MONTH_COPY.title(offer.claim.endsOn)} | CampusIntell` } : {}),
    robots: { index: false, follow: false } }
}

export default async function FreeAccessPage(): Promise<ReactElement> {
  const offer = await readOffer()
  if (offer.kind === 'signed-out') return redirectForStudentState('signed-out', FREE_ACCESS_PATH)
  if (offer.kind === 'elsewhere') redirect(offer.to)
  const { claim, priceKobo } = offer
  return <ProfilePageFrame title={FREE_MONTH_COPY.title(claim.endsOn)} step={FREE_MONTH_COPY.step(3)} narrow>
    <AuthFlowSync signedIn continuityToken={claim.continuityToken} />
    <section aria-label={FREE_MONTH_COPY.description} className="student-surface student-surface-raised grid gap-5"
      data-free-month="page">
      <ul className="grid gap-3 text-base font-semibold text-student-text-primary">
        {FREE_MONTH_COPY.gives.map(item => <li key={item} className="flex items-start gap-2">
          <Check aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-student-primary" /><span>{item}</span>
        </li>)}
      </ul>
      <div className="grid gap-1 border-t border-student-border pt-4 text-sm text-student-text-secondary">
        <ul className="grid gap-1">{FREE_MONTH_COPY.terms(claim.endsOn).map(term => <li key={term}>{term}</li>)}</ul>
        {priceKobo !== null && <p>{FREE_MONTH_COPY.then(priceKobo)}</p>}
      </div>
      <FreeAccessStart {...claim} />
    </section>
  </ProfilePageFrame>
}
