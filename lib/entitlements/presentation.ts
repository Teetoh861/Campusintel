// lib/entitlements/presentation.ts — Plan copy and the one access notice a student sees, from the server summary.
// Every comparison uses the database's `now`, so the notice never depends on the viewer's clock.
import { discoveryOffered } from './contract'
import { DISCOVERY_KINDS } from './discovery-contract'
import { SIGNED_IN_ON_ANOTHER_TAB } from '@/lib/auth/constants'
import type { AccessSource, EntitlementSummary, PaidPlan, PlanKey, PlanOnSale, PlanPeriod, PlanTier, Receipt, StudentRefund,
  TrialPolicy } from './contract'
import type { DiscoveryKind } from './discovery-contract'

const HOUR_MS = 3_600_000
// How long after a Discovery Pass ends the "pass has ended" notice keeps showing.
const ENDED_NOTICE_DAYS = 14
const DAY_MS = 24 * HOUR_MS

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false,
})

/** Lagos time, the timezone every student is in. Server-side only, so client hydration stays deterministic. */
export function formatAccessDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date)
}

// The Discovery Pass, as students see it.
export const DISCOVERY_PASS_LABEL = 'Free pass'
/** The pass mid-sentence ("your free pass"). */
export const DISCOVERY_PASS_NOUN = 'free pass'

const DAY_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hour12: false })
const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long' })
const MONTH_DAY_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long' })

/** A Lagos calendar day without a time ("Mon 8 Mar 2027"). */
export function formatAccessDay(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : DAY_FORMAT.format(date)
}
/** The last day a semester end covers. Semester ends are stored as the exclusive midnight after the last day (Lagos), so
 *  "until" names the day before that instant: a semester whose last day is 8 March reads "until Mon, 8 Mar 2027". */
export function formatAccessLastDay(iso: string): string {
  const end = Date.parse(iso)
  return Number.isNaN(end) ? '' : formatAccessDay(new Date(end - 1).toISOString())
}
/** A Lagos time of day ("14:00"). */
export function formatAccessTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : TIME_FORMAT.format(date)
}
/** A Lagos weekday ("Tuesday"). */
export function formatAccessWeekday(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : WEEKDAY_FORMAT.format(date)
}
/** The last Lagos day free access covers, as students read it ("20 December"). Ends are exclusive instants, so an
 *  end at Lagos midnight names the day before it, as formatAccessLastDay does. The year is not shown. The instant is
 *  always the database's; pages format it on the server. */
export function formatFreeMonthDay(iso: string): string {
  const end = Date.parse(iso)
  return Number.isNaN(end) ? '' : MONTH_DAY_FORMAT.format(new Date(end - 1))
}

/** What every place that offers free access needs from its page. */
export type FreeMonthClaim = {
  continuityToken: string
  /** The profile revision the page showed, so free access sets exactly those courses (D7). */
  profileRevision: number
  /** The last day free access would cover, as the server wrote it from the database's answer ("20 December"). */
  endsOn: string
  /** How long the claim stays open after this page was read, from the database's own clock (its `now` and the stored
   *  closing instant): the open page lets the offer go then, without reading the device's clock. */
  closesInMs: number
}

/** The free access offer for this page, or null: only when the database says this student can claim it now, and never
 *  without the profile revision it would be bound to (D7). */
export function freeMonthClaim(summary: EntitlementSummary, continuityToken: string, profileRevision: number | null):
  FreeMonthClaim | null {
  const offer = summary.free_month
  if (offer === null || profileRevision === null) return null
  const closesInMs = Date.parse(offer.closesAt) - Date.parse(summary.now)
  return { continuityToken, profileRevision, endsOn: formatFreeMonthDay(offer.endsAt),
    closesInMs: Number.isFinite(closesInMs) ? Math.max(0, closesInMs) : 0 }
}

// ---------------------------------------------------------------------------------------------------------------------
// Plans and payment (part 3). Every plan string a student reads lives here so the owner can adjust it in one place.
// No token numbers or itemised limits are ever shown.
// ---------------------------------------------------------------------------------------------------------------------
const NAIRA = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 })

/** ₦4,000 from kobo. */
export function naira(kobo: number): string {
  return `₦${NAIRA.format(Math.round(kobo / 100))}`
}

const NAIRA_KOBO = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** ₦4,060, or ₦3,552.50 when there are kobo: every amount a student must pay to the kobo, or did. */
export function nairaExact(kobo: number): string {
  return kobo % 100 === 0 ? naira(kobo) : `₦${NAIRA_KOBO.format(kobo / 100)}`
}

export const PLAN_TIER_NAME: Record<PlanTier, string> = { standard: 'Standard', plus: 'Plus' }
export const PLAN_PERIOD_NAME: Record<PlanPeriod, string> = { semester: 'Semester', session: 'Session' }
export const CAMPUS_BOT_PLAN_LINE = 'Campus Bot: explains answers, helps while you read and makes practice from your notes'
// Bank transfer, and OPay while the site offers it (the OPay switch, 20261223140000), while card payments are paused
// (CHECKOUT_METHODS in lib/payments/bachs.ts, 18 December 2026); both cost 1.5%. When cards come back, this returns to 'A
// processing fee is added at checkout: 1.5% for bank transfer or OPay, 2% for card.' and the plan line and the Paying
// terms below name cards again.
const PROCESSING_FEE_NOTICE = 'A 1.5% processing fee is added at checkout.'

/** "Standard · Semester": a plan's name wherever the frames said Semester plan or Session plan. */
export function planName(tier: PlanTier, period: PlanPeriod): string {
  return `${PLAN_TIER_NAME[tier]} · ${PLAN_PERIOD_NAME[period]}`
}

export const PLAN_COPY = {
  heading: 'Choose a plan',
  periodSwitchLabel: 'Billing period',
  cardLine: {
    standard: 'For studying all your courses.',
    plus: 'For students who use Campus Bot a lot.',
  } satisfies Record<PlanTier, string>,
  perPeriod: { semester: '/ semester', session: '/ session' } satisfies Record<PlanPeriod, string>,
  courses: { semester: 'All your courses for this semester', session: 'All your courses for both semesters' },
  study: 'Study guides, practice questions and timed exams',
  plusIntro: 'Everything in Standard, plus:',
  plusBenefit: '2× Campus Bot use',
  plusMemory: 'Longer Campus Bot chat memory',
  choose: (tier: PlanTier) => `Choose ${PLAN_TIER_NAME[tier]}`,
  // OPay is named only while checkout offers it (readOpayOffered in lib/payments/server.ts).
  payment: (opayOffered: boolean) => `Pay by bank transfer${opayOffered ? ' or OPay' : ''}. ${PROCESSING_FEE_NOTICE}`,
  refund: 'Full refund of the plan price within 48 hours of paying, as long as you haven’t made a Campus Bot question set or flashcards, or used a large part of your plan. The processing fee isn’t refunded.',
  termsLink: 'Payment terms',
  switchToSession: 'Switch to Session',
} as const

/** The lowest Semester price on sale now, from the catalogue; null while no Semester plan is on sale. */
export function cheapestSemesterKobo(plans: ReadonlyArray<PlanOnSale>): number | null {
  const prices = plans.filter(plan => plan.period === 'semester').map(plan => plan.price_kobo)
  return prices.length > 0 ? Math.min(...prices) : null
}

/** The Session price per semester and its saving, both from the catalogue. */
export function sessionSavingLine(sessionPriceKobo: number, savingKobo: number): string {
  return `${naira(sessionPriceKobo / 2)} a semester${savingKobo > 0 ? ` · Save ${naira(savingKobo)}` : ''}`
}
/** The optional alternative above Pay; it never interrupts the Semester checkout. */
export function sessionUpgradeLine(sessionPriceKobo: number, savingKobo: number): string {
  return `Pay for the whole session instead: ${naira(sessionPriceKobo)} for both semesters${savingKobo > 0 ? `, save ${naira(savingKobo)}` : ''}.`
}

/** One saving on the period switch; unequal tier savings name their maximum honestly. */
export function sessionSavingBadge(plans: ReadonlyArray<PlanOnSale>): string | null {
  const savings = (['standard', 'plus'] as const).flatMap(tier => {
    const prices = tierPrices(plans, tier)
    return prices.semester !== null && prices.session !== null ? [prices.savingKobo] : []
  })
  const largest = Math.max(0, ...savings)
  if (largest === 0) return null
  return `Save ${new Set(savings).size > 1 ? 'up to ' : ''}${naira(largest)}`
}

/** A tier's Semester and Session prices from the catalogue, and what the Session saves. */
export function tierPrices(plans: ReadonlyArray<PlanOnSale>, tier: PlanTier):
  { semester: PlanOnSale | null; session: PlanOnSale | null; savingKobo: number } {
  const semester = plans.find(plan => plan.tier === tier && plan.period === 'semester') ?? null
  const session = plans.find(plan => plan.tier === tier && plan.period === 'session') ?? null
  const savingKobo = semester !== null && session !== null ? Math.max(0, 2 * semester.price_kobo - session.price_kobo) : 0
  return { semester, session, savingKobo }
}

/** A plan key's tier and period. */
export function planOf(plan: PlanKey): { tier: PlanTier; period: PlanPeriod } {
  const [tier, period] = plan.split('_') as [PlanTier, PlanPeriod]
  return { tier, period }
}

/** A receipt's state beside its date, when it is not simply paid. */
export const RECEIPT_STATUS_LINE: Record<Receipt['status'], string | null> = {
  'paid': null, 'paid-duplicate': 'Paid twice, extra being refunded', 'refund-pending': 'Refund in progress', 'refunded': 'Refunded',
}

/** Where a student's refund is, in the same words on every screen (owner-approved). The amount is the refund's own. */
export const REFUND_LINE = {
  toCard: (kobo: number) => `Your refund of ${naira(kobo)} is on its way to your card. Banks usually take a few working days to show it.`,
  toAccount: (kobo: number) => `We’re sending ${naira(kobo)} back to the account you paid from.`,
  delayed: 'Your refund is taking longer than usual. We’re on it.',
  // The date never breaks across lines: its own spaces are no-break spaces.
  refunded: (kobo: number, refundedAt: string | null) => refundedAt === null ? `Your payment of ${naira(kobo)} was refunded.`
    : `Your payment of ${naira(kobo)} was refunded on ${formatAccessDay(refundedAt).replace(/ /g, '\u00a0')}.`,
} as const

/** The line for a refunding or refunded payment. Money is on its way only when our record says so; anything else still
 *  open is "taking longer". `amountKobo` stands in only when the database sent no refund. */
export function refundLine(status: string, refund: StudentRefund | null | undefined, amountKobo: number): string {
  const kobo = refund?.amount_kobo ?? amountKobo
  if (status === 'refunded') return REFUND_LINE.refunded(kobo, refund?.refunded_at ?? null)
  if (refund?.stage === 'to-card') return REFUND_LINE.toCard(kobo)
  if (refund?.stage === 'to-account') return REFUND_LINE.toAccount(kobo)
  return REFUND_LINE.delayed
}

/** The student's own paid plan, as Plan & Access names it. */
export function paidPlanName(paid: PaidPlan): string {
  return planName(paid.tier, paid.period)
}

/** What a student is told before a plan, a free pass or a free month fixes their courses for the semester. */
export const COURSES_FIXED_LINE = 'You can’t change your department, level or semester until the semester ends.'

export const CONFIRM_COPY = {
  title: 'Confirm your courses',
  change: 'Change',
  coursesHeading: (count: number) => `Your ${count} ${count === 1 ? 'course' : 'courses'}`,
  // The one sentence before any commitment that fixes the student's courses (a plan, a free pass, a free month).
  setAfterPaying: COURSES_FIXED_LINE,
  // The totals above Pay (owner, 25 Dec 2026): the plan's price, this fee, then what the student pays in all.
  fee: 'Processing fee (1.5%)',
  total: 'Total to pay',
  pay: (totalKobo: number) => `Pay ${nairaExact(totalKobo)}`,
  opening: 'Please wait…',
  securePayment: 'Secure payment by Bachs.',
  // On the checkout page only (owner, 25 Dec 2026): a transfer without the fee, or in parts, adds no plan.
  exactTotal: (totalKobo: number) => `If you pay by bank transfer, send exactly ${nairaExact(totalKobo)} in one transfer.`,
  notNow: 'Not now',
  free: 'Free',
  needsSelection: 'Confirm your courses for this semester to choose a plan.',
  confirmCourses: 'Confirm your courses',
} as const

/** Why a promo code takes nothing off, under its field and, after Pay, at the top (owner-approved, 12 Dec 2026). */
export const PROMO_PROBLEM = {
  'invalid': 'That code isn’t valid.',
  'ended': 'This promo has ended.',
  'used': 'You’ve already used this code.',
  'not-for-plan': 'This code doesn’t apply to this plan.',
  // The code could not be checked: nothing was decided about it.
  'unavailable': 'Couldn’t check. Try again.',
} as const

/** The promo code above Pay, on the confirm screen only (owner-approved, 12 Dec 2026). */
export const PROMO_COPY = {
  open: 'Have a promo code?',
  label: 'Promo code',
  apply: 'Apply',
  applied: (discountKobo: number, code: string) => `${naira(discountKobo)} off with the ${code} promo.`,
  // A code for one department, to a student in another (owner, 12 Dec 2026): the department's own name.
  forDepartment: (department: string) => `This code is for ${department} students.`,
  // What a screen reader hears for the struck-through price.
  price: (amountKobo: number, listPriceKobo: number) => `${naira(amountKobo)}, was ${naira(listPriceKobo)}`,
} as const

/** Why the payment page could not open, by the reason the checkout route sent back (never a promise about charges). */
export const CHECKOUT_PROBLEM: Record<string, string> = {
  'unavailable': 'Payment couldn’t start. Please try again.',
  'checkout-expired': 'Your payment session expired. Please try again.',
  'selection-changed': 'Your courses changed. Check the list below, then try again.',
  'needs-selection': 'Confirm your courses for this semester first.',
  'sales-closed': 'Plans aren’t on sale right now.',
  'plan-unavailable': 'That plan isn’t available right now.',
  'account-restricted': 'Plans can’t be bought while this account is scheduled for deletion.',
  'session-changed': SIGNED_IN_ON_ANOTHER_TAB,
  'invalid-request': 'Payment couldn’t start. Refresh the page and try again.',
  // Pay was refused because the code changed after the page showed it.
  'promo-invalid': PROMO_PROBLEM.invalid,
  'promo-ended': PROMO_PROBLEM.ended,
  'promo-used': PROMO_PROBLEM.used,
  'promo-not-for-plan': PROMO_PROBLEM['not-for-plan'],
}

export const RETURN_COPY = {
  title: 'Your payment',
  confirmingTitle: 'Confirming your payment',
  confirmingBody: 'This usually takes a few seconds.',
  stillTitle: 'We’re still confirming your payment',
  stillBody: 'This can take a few minutes.',
  // On the still-confirming screen only: the page has stopped asking, and the student need not stay.
  stillLeave: 'You can leave this page. We’ll add your plan as soon as your payment is confirmed.',
  stillWaiting: 'Paid but still waiting?',
  checkAgain: 'Check again',
  checking: 'Checking…',
  checkFailed: 'Couldn’t check. Try again.',
  subscribedTitle: 'You’re subscribed',
  failedTitle: 'Your payment didn’t go through',
  failedBody: 'No plan was added. If money left your account, message us with the time you paid and we’ll sort it out.',
  cancelledTitle: 'Payment not completed',
  // Also what a student who left the payment page without paying sees straight away (owner, 25 Dec 2026).
  cancelledBody: 'No plan was added. If you have already sent a transfer, we will add your plan when it arrives.',
  alreadyTitle: 'You’re already subscribed',
  duplicateBody: 'We received two payments for this plan. We’ll refund the extra one. You don’t need to do anything.',
  refundPendingTitle: 'Your refund is being processed',
  refundedTitle: 'Your refund is complete',
  notFoundTitle: 'We couldn’t find that payment',
  // Our order couldn't be read. Never worded as a missing payment: nothing is known about it yet.
  unavailableTitle: 'We couldn’t check your payment right now',
  mismatchTitle: 'Payment didn’t match the plan price',
  mismatchBody: 'We’ll refund the full amount. You can then pay for your plan again.',
  nowOpen: (count: number) => count > 0 ? `Now open in your ${count} ${count === 1 ? 'course' : 'courses'}` : 'Now open in your courses',
  startStudying: 'Start studying',
  viewReceipt: 'View receipt',
  tryAgain: 'Try again',
  messageUs: 'Message us',
  backToAccess: 'Back to Plan & Access',
  accessLink: 'Plan & Access',
  toDashboard: 'Go to Dashboard',
  plan: 'Plan', amount: 'Amount', amountReceived: 'Amount received', reference: 'Payment reference',
} as const

/** What a paid plan opens, in this order; each line only when one of the student's own courses has it. */
const UNLOCKED_FEATURES = [
  { has: 'notes', line: 'Study guide by topic' },
  { has: 'cbtPractice', line: 'Practice with instant feedback' },
  { has: 'cbtPractice', line: 'Exam mode' },
  { has: 'theory', line: 'Theory questions with suggested answers' },
] as const
type StudyFlags = { notes: boolean; cbtPractice: boolean; theory: boolean }

/** The lines "You're subscribed" lists for the student's courses, or null while any course is still locked (its
 *  content unread), so nothing is listed that the student's courses may not have. */
export function unlockedFeatures(contents: ReadonlyArray<{ state: string; study?: StudyFlags }>): string[] | null {
  if (contents.some(content => content.state === 'locked' || content.state === 'temporarily-unavailable')) return null
  const studies = contents.flatMap(content => content.study === undefined ? [] : [content.study])
  return UNLOCKED_FEATURES.filter(feature => studies.some(study => study[feature.has])).map(feature => feature.line)
}

/** What the confirmed plan keeps open, in the student's own dates. */
export function subscribedBody(plan: { tier: PlanTier; period: PlanPeriod; ends_at: string | null;
  second_starts_at?: string | null }): string {
  const name = planName(plan.tier, plan.period)
  const until = plan.ends_at === null ? '' : ` until ${formatAccessLastDay(plan.ends_at)}`
  if (plan.period === 'session') {
    return `${name} keeps your First Semester courses open${until}. Second Semester opens when it resumes.`
  }
  return `${name} keeps your courses open${until}.`
}

/** A short payment reference students can quote (the full order id goes in support messages). */
export function paymentReference(orderId: string): string {
  return orderId.replaceAll('-', '').slice(0, 10).toUpperCase()
}

/** The support message with the reference filled in. */
export function paymentSupportMessage(orderId: string): string {
  return `Hello CampusIntell, I need help with my payment. Reference: ${paymentReference(orderId)} (${orderId}).`
}

/** A pass length in whole days (the database fixes it in hours). */
function passDays(hours: number): number {
  return Math.max(1, Math.round(hours / 24))
}

export const FREE_PASS_COPY = {
  heading: DISCOVERY_PASS_LABEL,
  // The offer reads the same everywhere it appears (My Courses, the course page, Plan & Access); what the pass includes
  // and its terms appear only in the modal.
  line: (hours: number) => `Try your department courses free for ${passDays(hours)} days.`,
  start: 'Get your free pass',
  modalTitle: 'Your free pass',
  gives: ['A full exam from one of your courses', 'A complete study guide topic from one of your courses',
    'Practise from your notes'],
  terms: (hours: number) => [`It lasts ${passDays(hours)} days from now.`, 'Each student can have one free pass.',
    COURSES_FIXED_LINE],
  confirm: 'Start your free pass',
  cancel: 'Not now',
  starting: 'Starting…',
  endsAt: (iso: string) => `Ends ${formatAccessDate(iso)}`,
} as const

// Early Access, as students see it: free access until a day ("Free until 20 December"). "Early Access" is never shown.
/** The name of free access, with the last day it covers. */
export function freeUntil(day: string): string {
  return `Free until ${day}`
}
/** From sign-up to free access: Create account, Set up your profile, then free access. Counted only while it can be
 *  claimed. */
const FREE_ACCESS_STEPS = 3
/** How many days before free access ends the Dashboard says so, with the way to the plans (owner item D7). */
export const FREE_ACCESS_NOTICE_DAYS = 7
/**
 * Every free access string. Each day a string carries is the database's (the eligibility read's end before the claim,
 * the grant's own end after it), formatted on the server as the last day covered; `endsOn` / `day` is that text.
 */
export const FREE_MONTH_COPY = {
  // The offer: the Dashboard card, the plan card on Plan & Access and the confirmation's title.
  title: (day: string) => freeUntil(day),
  line: 'Full access to your courses and Campus Bot.',
  start: 'Get free access',
  // As a plan card beside the paid plans.
  planName: (day: string) => freeUntil(day),
  price: '₦0',
  // On checkout, above Pay.
  instead: (day: string) => `You can get free access until ${day} instead.`,
  // The confirmation. Its title carries the day, so the terms only say when it starts.
  description: 'What free access gives, and its terms.',
  gives: ['Full access to your courses, study guides and practice', 'Campus Bot included'],
  terms: (_day: string) => ['Starts now', COURSES_FIXED_LINE],
  confirm: 'Start free access',
  cancel: 'Not now',
  starting: 'Starting…',
  // From sign-up to free access, while it can be claimed: the step each screen is.
  step: (step: 1 | 2 | 3) => `Step ${step} of ${FREE_ACCESS_STEPS}`,
  // Under the sign-up heading, while it can be claimed.
  signUp: (day: string) => `Get free access to all your courses until ${day}.`,
  // On the free access page, after its terms: the lowest Semester price on sale.
  then: (priceKobo: number) => `Then choose a plan to keep access, from ${naira(priceKobo)} a semester.`,
  // Once the offer has gone from the free access page, its one way on.
  toDashboard: 'Go to Dashboard',
  // The Dashboard's notice in the last days of free access.
  viewPlans: 'View plans',
  // Once claimed, and once over.
  active: (day: string) => freeUntil(day),
  ended: 'Your free access has ended.',
  continues: (day: string) => `Your free access continues until ${day}.`,
  // Where a locked course or Campus Bot offers it.
  lockedTitle: (day: string) => `Included free until ${day}.`,
  campusBot: (day: string) => `Campus Bot is included free until ${day}.`,
  // What a student is told when the claim does not start free access.
  error: 'Couldn’t start your free access. Try again.',
  offerEnded: 'This offer has ended.',
  unavailable: 'Free access isn’t available on this account.',
} as const

export const USAGE_COPY = {
  heading: 'Campus Bot',
  session: '5-hour limit',
  week: 'Weekly limit',
  sessionResets: (iso: string) => `Resets at ${formatAccessTime(iso)}`,
  weekResets: (iso: string) => `Resets ${formatAccessWeekday(iso)} at ${formatAccessTime(iso)}`,
  notStarted: 'Not used yet',
} as const

/** A Campus Bot window in words for its bar: used share (for the bar only) and a phrase, never a number. */
export function usageLevel(window: { limit: number; used: number; inFlight: number }):
  { key: 'plenty' | 'half' | 'low' | 'none'; words: string; usedPercent: number } {
  const used = window.limit <= 0 ? 1 : Math.min(1, Math.max(0, (window.used + window.inFlight) / window.limit))
  const usedPercent = Math.round(used * 100)
  if (used >= 1) return { key: 'none', words: 'Used up', usedPercent }
  if (used >= 0.75) return { key: 'low', words: 'A little left', usedPercent }
  if (used >= 0.4) return { key: 'half', words: 'About half left', usedPercent }
  return { key: 'plenty', words: 'Plenty left', usedPercent }
}

/** The Campus Bot limit states on the AI page: what has run out, then when it comes back. */
export const CAMPUS_BOT_LIMIT_COPY = {
  session: { title: 'You’ve used up Campus Bot for now.',
    line: (iso: string | null) => iso ? `It resets at ${formatAccessTime(iso)}.` : '' },
  week: { title: 'You’ve used up Campus Bot for this week.',
    line: (iso: string | null) => iso ? `It resets ${formatAccessWeekday(iso)} at ${formatAccessTime(iso)}.` : '' },
  undelivered: { title: 'Campus Bot limit reached.',
    line: () => 'Campus Bot couldn’t finish your last few sets. Try again tomorrow.' },
} as const

/** The Payment terms page, word for word as the owner approved it (2026-11-05; the Refunds line's flashcards,
 *  2026-11-23), except Paying while cards are paused: bank transfer, or OPay when it's offered, true whether the OPay
 *  switch is on or off (2026-12-23). Prices are the launch catalogue (20261102190000_payments.sql); a price change needs
 *  this table and the catalogue changed together.
 *  Each "message us" in a body line becomes the app's message-us link. */
export const TERMS_COPY = {
  title: 'Payment terms',
  table: {
    columns: ['Semester', 'Session (both semesters)'],
    rows: [{ plan: 'Standard', semesterKobo: 400000, sessionKobo: 700000 }, { plan: 'Plus', semesterKobo: 600000, sessionKobo: 1100000 }],
  },
  intro: 'Both plans include all your department courses for your level, with study guides, practice questions and Campus Bot. ' +
    'Plus gives you twice as much Campus Bot. GST courses are always free.',
  sections: [
    { heading: 'Paying', body: `Pay once by bank transfer, or by OPay when it’s offered at checkout. ${PROCESSING_FEE_NOTICE} ` +
      'Your plan doesn’t renew on its own, so you’re only charged when you buy. Bachs handles payments for us, and we never see your card details.' },
    { heading: 'When your plan starts', body: 'Your plan starts as soon as your payment is confirmed. If it hasn’t started ' +
      '30 minutes after you’ve paid, message us with your payment reference.' },
    { heading: 'How long it lasts', body: 'A Semester plan lasts until the semester ends, and a Session plan until the ' +
      'session ends. With a Session plan, your First Semester courses stay open all session. You’ll find your end date on ' +
      'Plan & Access.' },
    { heading: 'Your courses', body: 'Your plan is for the department, level and semester you confirm before paying. To ' +
      'change them or add a carry-over course, message us.' },
    { heading: 'Campus Bot', body: 'Campus Bot has a 5-hour limit and a weekly limit. Your usage bar shows what’s left and ' +
      'when it resets. Plus doubles both limits, and Campus Bot remembers up to the last 12 messages of a chat instead of 6.' },
    { heading: 'Your account', body: 'Your plan is just for you, and you can be signed in on one device at a time.' },
    { heading: 'Refunds', body: "Full refund of the plan price within 48 hours of paying, as long as you haven’t:",
      points: ['started an exam', 'made a Campus Bot question set or flashcards', 'answered more than 10 practice questions',
        'opened more than 3 study guide topics', 'had more than 10 Campus Bot replies'],
      after: "GST courses don’t count, and you can get one refund this way. Message us to ask, and please don’t use your plan " +
        "while we process it. Your plan ends when your refund starts. The money goes back to the card or account you paid " +
        "with. If your card can’t take the refund, we’ll send it to a bank account in the cardholder’s name. The processing " +
        "fee isn’t refunded. If a problem on our side stops you using your plan, we’ll refund you." },
    { heading: 'Wrong amount', body: 'Paid more than the amount shown at checkout? Your plan starts and we refund the extra. Paid too little? It’s ' +
      'refunded in full.' },
    { heading: 'Changes', body: 'Prices may change for future plans. A plan you’ve already paid for keeps its price and end date.' },
  ],
} as const

// ---------------------------------------------------------------------------------------------------------------------
// The copy switch (docs/payments-design.md §6): one flag, plans_on_sale. Before plans are on sale a locked course is
// "Included with a plan." (the same words as its row, components/student/study-families.ts) and nothing says
// "subscribe" or names a price.
// ---------------------------------------------------------------------------------------------------------------------
export function accessCopy(onSale: boolean) {
  return onSale ? {
    lockedTitle: 'Included when you subscribe.',
    lockedAction: 'Subscribe',
    studyLocked: 'Included when you subscribe.',
    previewOthers: (code: string) => `The other topics in ${code} are included when you subscribe.`,
    answersLine: 'Answers and explanations are included when you subscribe.',
    aiNotEntitled: 'Campus Bot is included when you subscribe.',
    aiSection: 'Practise from your notes is included when you subscribe.',
  } as const : {
    lockedTitle: 'Included with a plan.',
    lockedAction: 'See how to unlock',
    studyLocked: 'Included with a plan.',
    previewOthers: (code: string) => `The other topics in ${code} come with full access.`,
    answersLine: 'Answers and explanations are included with full access.',
    aiNotEntitled: 'Campus Bot is included with a plan.',
    aiSection: 'Practise from your notes is included with a plan.',
  } as const
}

export const ACCESS_SOURCE_LABEL: Record<AccessSource, string> = {
  // A seven-day trial issued before the Discovery Pass replaced it.
  trial: 'Free trial',
  early_access: 'Free access',
  manual: 'Full access',
  tester: 'Full access',
  // Named by the plan itself where the summary carries it (paidPlanName).
  paid: 'Paid plan',
}


/** What the student's own trial is called: a Discovery Pass, or the seven-day trial they were issued earlier. */
export function trialLabel(summary: EntitlementSummary): string {
  return summary.trial.policy === 'seven-day' ? 'free trial' : DISCOVERY_PASS_NOUN
}

/**
 * What a surface may say about the student's trial, from their own grant rather than from what the database could
 * issue: `policy` names the grant they actually hold (a Discovery Pass, a seven-day trial issued before the pass, or
 * null when there is none or the plan could not be read), and `passAvailable` says whether a pass can still be
 * started from Plan & Access (the database offers one, this account has not had its trial, and the server's eligibility
 * read said yes). Nothing ever says why a pass is not available.
 */
export type TrialWording = { policy: TrialPolicy | null; passAvailable: boolean }

/** Neutral: no pass is advertised and the grant is called a trial, never a Discovery Pass. */
export const NEUTRAL_TRIAL_WORDING: TrialWording = Object.freeze({ policy: null, passAvailable: false })

export function trialWording(summary: EntitlementSummary | null | undefined): TrialWording {
  if (summary == null) return NEUTRAL_TRIAL_WORDING
  return { policy: summary.trial.policy, passAvailable: passOfferable(summary) }
}

function passOfferable(summary: EntitlementSummary): boolean {
  return discoveryOffered(summary) && summary.trial.status === 'available' && summary.discovery_eligible
}

/** The name of a trial grant in running copy ("your …"): accurate for the grant held, neutral when unknown. */
export function trialGrantName(policy: TrialPolicy | null): string {
  return policy === 'discovery' ? DISCOVERY_PASS_NOUN : policy === 'seven-day' ? 'free trial' : 'trial access'
}

/** The preview names a student sees, in the order the course page offers them. */
export const DISCOVERY_PREVIEW_LABEL: Record<DiscoveryKind, string> = {
  cbt: 'CBT exam',
  study_guide: 'study guide topic',
}

export type AccessNotice = { id: string; tone: 'info' | 'error'; title: string; body: string; action: string }

function msUntil(summary: EntitlementSummary, iso: string | null): number {
  return iso === null ? Number.NaN : Date.parse(iso) - Date.parse(summary.now)
}

/**
 * When free access ends, as its ending notice says it. Free access ends at a Lagos midnight (the end of its last day),
 * which a date and time would print as the next day at 00:00, so a midnight end names the last day instead: "at midnight
 * tonight" when the database's now is on that day, otherwise "at the end of" that day. Any other end (a grant claimed
 * before free access had a fixed end) keeps its date and time. Every day here is a Lagos day of the database's clock.
 */
function freeAccessEndingTitle(now: string, endsAt: string): string {
  const lastDay = formatAccessLastDay(endsAt)
  if (formatAccessDay(endsAt) === lastDay) return `Your free access ends ${formatAccessDate(endsAt)}.`
  return formatAccessDay(now) === lastDay ? 'Your free access ends at midnight tonight.'
    : `Your free access ends at the end of ${lastDay}.`
}

/** The previews this pass has not used yet, by their student-facing names. */
export function unusedPreviews(summary: EntitlementSummary): DiscoveryKind[] {
  if (!discoveryOffered(summary)) return []
  const used = new Set(summary.discovery.previews.map(preview => preview.kind))
  return DISCOVERY_KINDS.filter(kind => !used.has(kind))
}

/**
 * The single most useful access message for this student now, or null when there is nothing to say. A page that asks
 * for `freeAccessDays` (the Dashboard) says free access is ending from that many days before its end, with the way to
 * the plans; every other ending is said only inside the database's notice window.
 */
export function accessNotice(summary: EntitlementSummary, { freeAccessDays }: { freeAccessDays?: number } = {}):
  AccessNotice | null {
  const { trial, access } = summary
  const noticeWindow = summary.expiry_notice_hours * HOUR_MS
  if (access !== null) {
    const left = msUntil(summary, access.ends_at)
    // A Session plan does not end with its first half (design §2.3 F), whether its Second Semester is set or still
    // pending. Its Second Semester's own end is the plan's end, and is said like a Semester plan's.
    const paid = access.source === 'paid' ? summary.paid : null
    const continues = paid !== null && (paid.second_ends_at === null ? paid.period === 'session'
      : Date.parse(access.ends_at) < Date.parse(paid.second_ends_at))
    const early = access.source === 'early_access' && freeAccessDays !== undefined
    if (left > 0 && left <= (early ? freeAccessDays * DAY_MS : noticeWindow) && !continues) {
      // Free access by its name; every other full access is the student's plan. A paid plan ends at a Lagos midnight,
      // so it names its last day, as Plan & Access and the plan's emails do; any other plan keeps its date and time.
      const title = access.source === 'early_access' ? freeAccessEndingTitle(summary.now, access.ends_at)
        : access.source === 'paid' ? `Your plan’s last day is ${formatAccessLastDay(access.ends_at)}.`
        : `Your plan ends ${formatAccessDate(access.ends_at)}.`
      return { id: 'access-ending', tone: 'info', title, body: 'After that, only GST courses stay free.',
        action: early ? FREE_MONTH_COPY.viewPlans : 'View your plan' }
    }
    return null
  }
  if (trial.status === 'active' && trial.ends_at !== null) {
    const left = msUntil(summary, trial.ends_at)
    // A pass shows its end time only, in one line: no allowances or per-course limits.
    return { id: left <= noticeWindow ? 'discovery-ending' : 'discovery-active', tone: 'info',
      title: `Your ${DISCOVERY_PASS_NOUN} ends ${formatAccessDate(trial.ends_at)}.`, body: '', action: 'View your plan' }
  }
  if (trial.status === 'ended') {
    const since = -msUntil(summary, trial.ends_at)
    if (since >= 0 && since <= ENDED_NOTICE_DAYS * DAY_MS) {
      return { id: 'trial-ended', tone: 'info', title: `Your ${trialLabel(summary)} has ended.`,
        body: 'GST courses stay free, and your saved bookmarks and results are kept.', action: 'View your plan' }
    }
    return null
  }
  if (passOfferable(summary) && discoveryOffered(summary)) {
    return { id: 'trial-available', tone: 'info', title: FREE_PASS_COPY.heading,
      body: FREE_PASS_COPY.line(summary.trial_hours), action: FREE_PASS_COPY.start }
  }
  return null
}
