// app/register/page.tsx — Rollout-gated create an account page. While free access is offered (the landing FAQ's rule:
// until the end of its last day), it is step 1 of 3 and says what an account gets.
import { SignedOutGate } from '@/components/auth/SignedOutGate'
import { AuthShell, AuthUnavailable } from '@/components/auth/AuthShell'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { getSafeReturnPath } from '@/lib/auth/redirect'
import { FREE_MONTH_COPY } from '@/lib/entitlements/presentation'
import { FREE_ACCESS_LAST_DAY, freeAccessOffered } from '@/lib/landing/content'
import { RegisterForm } from './RegisterForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Create account | CampusIntell', robots: { index: false, follow: false } }

/** Gate operational forms on the server; query parameters never carry credentials. */
async function Content({ searchParams }: { searchParams: Promise<{ next?: string; state?: string }> }) {
  const params = await searchParams
  const next = getSafeReturnPath(params.next)
  const enabled = isStudentAuthEnabled()
  // Decided per request on the server, so the page never depends on the device's clock.
  const offered = enabled && freeAccessOffered(Date.now())
  return <AuthShell title="Create account" step={offered ? FREE_MONTH_COPY.step(1) : undefined}>
    {enabled ? <RegisterForm next={next} offer={offered ? FREE_MONTH_COPY.signUp(FREE_ACCESS_LAST_DAY) : null} />
      : <AuthUnavailable />}
  </AuthShell>
}

/** Apply the server session guard before rendering the identity-entry page. */
export default function Page(props: Parameters<typeof Content>[0]) {
  return <SignedOutGate route="/register"><Content {...props} /></SignedOutGate>
}
