// app/access/checkout/page.tsx — Confirm your courses: every Pay comes here first. The plan and its catalogue price, the
// student's study context and course list, then one form that posts to /api/payments/checkout. No amount ever comes
// from the browser; the server copies the price onto the order. A reason the checkout route sent back (?status=) is
// never rendered here: ConfirmAndPay reads it in the browser, shows it once and takes it out of the address. A promo
// code in the address (?code=) is checked by the database for this student and plan; a valid one strikes through the
// price, names the promo above Pay and goes with the form, and the order checks it again. Above Pay: the price, the
// processing fee our payment partner adds, and the exact total to pay (lib/payments/fee.ts).
import { randomUUID } from 'node:crypto'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { Notice } from '@/components/student/Notice'
import { PageBand } from '@/components/student/PageBand'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { getCurrentStudentCoursesForVerifiedStudent } from '@/lib/courses/read-model'
import { CHECKOUT_PROBLEM, CONFIRM_COPY, FREE_MONTH_COPY, PROMO_COPY, PROMO_PROBLEM, RETURN_COPY, formatAccessLastDay,
  freeMonthClaim, naira, paidPlanName, planName, planOf, sessionUpgradeLine, tierPrices, PLAN_COPY }
  from '@/lib/entitlements/presentation'
import { readEntitlementForVerifiedStudent } from '@/lib/entitlements/server'
import { checkoutTotal } from '@/lib/payments/fee'
import { checkoutHref } from '@/lib/payments/paths'
import { PROMO_CODE, readPromoQuote, typedPromoCode } from '@/lib/payments/promo'
import type { PromoQuote } from '@/lib/payments/promo'
import { readCourseSelection, readProfileRevision } from '@/lib/profile/course-selection'
import { profileSelectionHref } from '@/lib/profile/paths'
import { getCurrentStudentProfileForVerifiedStudent } from '@/lib/profile/student-profile'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { createClient } from '@/lib/supabase/server'
import { FreeMonthInstead } from '../FreeMonthOffer'
import { CheckoutTotals } from './CheckoutTotals'
import { ConfirmAndPay } from './ConfirmAndPay'
import type { PromoField } from './ConfirmAndPay'
import type { PlanKey } from '@/lib/entitlements/contract'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Confirm your courses | CampusIntell', robots: { index: false, follow: false } }

const PLANS: ReadonlySet<string> = new Set(['standard_semester', 'standard_session', 'plus_semester', 'plus_session'])
type Search = { plan?: string; code?: string | string[] }
type Offer = Extract<PromoQuote, { state: 'valid' }>

export default async function ConfirmCoursesPage({ searchParams }: { searchParams: Promise<Search> }): Promise<ReactElement> {
  const { plan, code } = await searchParams
  if (typeof plan !== 'string' || !PLANS.has(plan)) redirect(STUDENT_DESTINATIONS.access.href)
  const promoCode = typedPromoCode(code)
  // This page's own address keeps a code only when it is shaped like one.
  const here = checkoutHref(plan as PlanKey, promoCode !== null && PROMO_CODE.test(promoCode) ? promoCode : null)
  return <StudentAccessGate returnPath={here}>
    {continuityToken => <ConfirmCourses plan={plan as PlanKey} promoCode={promoCode} continuityToken={continuityToken}
      here={here} />}
  </StudentAccessGate>
}

async function ConfirmCourses({ plan, promoCode, continuityToken, here }: {
  plan: PlanKey; promoCode: string | null; continuityToken: string; here: string
}): Promise<ReactElement> {
  const client = await createClient()
  const context = await getStudentSessionContext(undefined, client)
  if (context === null) return redirectForStudentState('signed-out', here)
  const [read, current, profile, selection, revision, quote] = await Promise.all([
    readEntitlementForVerifiedStudent(client, { discoveryEligibility: false, freeMonth: true }),
    getCurrentStudentCoursesForVerifiedStudent(client, context.user).catch(() => null),
    getCurrentStudentProfileForVerifiedStudent(client, context.user).catch(() => null),
    readCourseSelection(client), readProfileRevision(client, context.user.id),
    promoCode === null ? null : readPromoQuote(client, plan, promoCode)])
  if (read.status === 'signed-out') return redirectForStudentState('signed-out', here)
  const { tier, period } = planOf(plan)
  const back = <Link href={STUDENT_DESTINATIONS.access.href} prefetch={false}
    className={studentAction(btnGhost, 'bg-student-surface')}>{RETURN_COPY.backToAccess}</Link>
  const entitlement = read.status === 'ok' ? read.entitlement : null
  const onSale = entitlement?.plans.find(item => item.plan === plan) ?? null
  // With a code that takes money off, the catalogue price is struck through beside the price to pay.
  const band = (lede?: string, offer: Offer | null = null) => <PageBand title={CONFIRM_COPY.title} lede={lede}
    back={{ href: STUDENT_DESTINATIONS.access.href, label: STUDENT_DESTINATIONS.access.label }}
    context={onSale === null ? <p>{planName(tier, period)}</p> : offer === null
      ? <p>{planName(tier, period)} · {naira(onSale.price_kobo)}</p>
      : <p>{planName(tier, period)} · <span className="sr-only">{PROMO_COPY.price(offer.amountKobo, offer.listPriceKobo)}</span>
        <span aria-hidden="true"><s>{naira(offer.listPriceKobo)}</s> {naira(offer.amountKobo)}</span></p>} />

  if (entitlement === null) return <StudentPage band={band()}>
    <Notice title="We couldn’t load your plan." action={<a href={here} className={studentAction(btnGhost)}>Try again</a>} />
  </StudentPage>
  // Only the server's paid summary decides this. A stale status=already-paid in the address shows checkout as normal.
  if (entitlement.paid !== null) return <StudentPage band={band()}>
    <Notice tone="info" title={RETURN_COPY.alreadyTitle} action={<Link href={STUDENT_DESTINATIONS.myCourses.href} prefetch={false}
      className={studentAction(btnNavy, studentFocusDark)}>Go to your courses</Link>}>
      {`${paidPlanName(entitlement.paid)} covers your courses${entitlement.paid.first_ends_at
        ? ` until ${formatAccessLastDay(entitlement.paid.first_ends_at)}` : ''}.`}
    </Notice>
  </StudentPage>
  if (onSale === null) return <StudentPage band={band()}>
    <Notice tone="info" title={entitlement.plans_on_sale ? CHECKOUT_PROBLEM['plan-unavailable']! : CHECKOUT_PROBLEM['sales-closed']!}
      action={back}>{entitlement.plans_on_sale ? null : 'GST courses stay free.'}</Notice>
  </StudentPage>

  const offer = quote?.state === 'valid' ? quote : null
  const total = checkoutTotal(offer?.amountKobo ?? onSale.price_kobo)
  // A price whose fee isn't exact is not sold: there is no total to show that is sure to be the one asked for.
  if (total === null) return <StudentPage band={band()}>
    <Notice tone="info" title={CHECKOUT_PROBLEM['plan-unavailable']!} action={back} />
  </StudentPage>

  const term = entitlement.term
  const termName = term === null ? 'this semester' : `${term.period_name} ${term.session_label}`
  const lede = period === 'session'
    ? `Your plan covers these courses for ${termName}, and your Second Semester courses once it resumes.`
    : `Your plan covers these courses for ${termName}.`
  const courses = current?.status === 'ok' ? current.courses : null
  const ready = selection !== null && (selection.state === 'open' || selection.state === 'locked')
  const studyContext = profile?.status === 'complete'
    ? `${profile.selection.department.label} · ${profile.selection.academicLevel.label} · ${profile.selection.academicPeriod.label}`
    : null
  // No line at the top here: there is no course list yet for it to describe.
  if (!ready || courses === null || revision === null || studyContext === null) return <StudentPage band={band()}>
    <Notice tone="info" title={CONFIRM_COPY.needsSelection} action={<>
      <Link href={profileSelectionHref(here)} prefetch={false} className={studentAction(btnNavy, studentFocusDark)}>
        {CONFIRM_COPY.confirmCourses}</Link>{back}</>}>
      Your plan covers the courses for your department, level and semester.
    </Notice>
  </StudentPage>
  // Free access already running, by the last day the database's end covers (an end at Lagos midnight names the day
  // before it).
  const early = entitlement.access?.source === 'early_access' ? entitlement.access.ends_at : null
  // Free access this student could claim instead of paying, only when the database says so now.
  const freeMonth = freeMonthClaim(entitlement, continuityToken, revision)
  const prices = tierPrices(entitlement.plans, tier)
  const sessionOffer = period === 'semester' && entitlement.plans_on_sale ? prices.session : null
  const promo: PromoField = { code: promoCode, appliedCode: offer?.code ?? null,
    applied: offer === null ? null : PROMO_COPY.applied(offer.discountKobo, offer.code),
    problem: quote === null || quote.state === 'valid' ? null
      : quote.state === 'not-for-department' ? PROMO_COPY.forDepartment(quote.department) : PROMO_PROBLEM[quote.state] }
  return <StudentPage band={band(lede, offer)}>
    <div className="mx-auto grid w-full max-w-[680px] gap-6">
      <ConfirmAndPay plan={plan} promo={promo} totalKobo={total.totalKobo}
        totals={<CheckoutTotals plan={planName(tier, period)} {...total} />}
        expectedRevision={revision} requestId={randomUUID()} continuityToken={continuityToken}>
        <div className="student-surface flex items-center justify-between gap-3 bg-student-brand-surface py-2">
          <p className="min-w-0 font-semibold text-student-text-primary">{studyContext}</p>
          {selection.state === 'open' && <Link href={profileSelectionHref(here)} prefetch={false}
            className={studentAction(btnGhost, 'bg-student-surface')}>{CONFIRM_COPY.change}</Link>}
        </div>
        <section aria-labelledby="courses-heading">
          <h2 id="courses-heading" className="student-section-title">{CONFIRM_COPY.coursesHeading(courses.length)}</h2>
          <ul className="mt-3 overflow-hidden rounded-lg border border-student-border bg-student-surface">
            {courses.map(course => <li key={course.institutionalCourseId}
              className="flex min-h-[60px] items-center justify-between gap-3 border-b border-student-border px-4 py-3 last:border-b-0">
              <span className="min-w-0">
                <span className="block font-semibold text-student-text-primary">{course.title}</span>
                <span className="block text-sm text-student-text-secondary">{course.code}</span>
              </span>
              {course.isFree && <span className="shrink-0 text-sm font-semibold text-student-text-secondary">{CONFIRM_COPY.free}</span>}
            </li>)}
          </ul>
        </section>
        <Notice tone="info" title={CONFIRM_COPY.setAfterPaying}>
          {early !== null ? `${FREE_MONTH_COPY.continues(formatAccessLastDay(early))} Your plan then keeps your ` +
            `courses open${term === null ? '' : ` until ${formatAccessLastDay(term.ends_at)}`}.` : null}
        </Notice>
        {sessionOffer !== null && <p className="text-sm text-student-text-secondary">
          {sessionUpgradeLine(sessionOffer.price_kobo, prices.savingKobo)}{' '}
          <Link href={checkoutHref(sessionOffer.plan, offer?.code ?? null)} prefetch={false}
            className="inline-flex min-h-11 items-center font-bold text-student-primary">
            {PLAN_COPY.switchToSession}</Link>
        </p>}
        {/* The last thing above the promo code and Pay. Paying stays possible. */}
        {freeMonth !== null && <FreeMonthInstead {...freeMonth} />}
      </ConfirmAndPay>
    </div>
  </StudentPage>
}
