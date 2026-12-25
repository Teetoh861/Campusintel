// app/access/checkout/server-pages.test.cjs — The server-rendered payment pages against mocked reads: Confirm courses
// (every state and problem, the form it hands over, never an amount from the client), the return page and the receipt
// (another student's order or an unknown id is "We couldn't find that payment"), and the public Payment terms.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { withTsx } = require('../../../lib/test/tsx-loader.cjs')
const { entitlementSummarySchema } = require('../../../lib/entitlements/contract.ts')
// The sentence the line above Pay shows for the day the page gives it (the line itself is driven in
// app/access/free-month-offer.test.cjs).
const { FREE_MONTH_COPY } = require('../../../lib/entitlements/presentation.ts')

const ORDER = '3f2c9a1b-7d4e-4c2a-9b1f-0123456789ab'
const NOW = '2026-11-03T12:00:00.000+00:00'
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replaceAll('&#x27;', "'").trim()
const catalogue = [
  { plan: 'plus_session', tier: 'plus', period: 'session', price_kobo: 1100000 },
  { plan: 'plus_semester', tier: 'plus', period: 'semester', price_kobo: 600000 },
  { plan: 'standard_session', tier: 'standard', period: 'session', price_kobo: 700000 },
  { plan: 'standard_semester', tier: 'standard', period: 'semester', price_kobo: 400000 }]
const wire = { now: NOW, planned_launch_at: '2026-10-24T23:00:00+00:00', actual_launch_at: null, trial_hours: 72,
  expiry_notice_hours: 12, tier: 'free', access: null,
  trial: { status: 'not-offered', policy: null, starts_at: null, ends_at: null, available_from: null },
  discovery: { cbt_questions: 50, ai_sets: 1, previews: [] },
  early_access: { status: 'not-listed', starts_at: null, ends_at: null, enrollment_closes_at: null },
  plans_on_sale: true, plans: catalogue,
  term: { session_label: '2026/2027', period_key: 'first-semester', period_name: 'First Semester', ends_at: '2027-03-08T22:59:59+00:00' } }
const courses = { status: 'ok', courses: [
  { institutionalCourseId: 'c1', title: 'Financial Management', code: 'BUA 216', isFree: false,
    content: { state: 'ready', study: { notes: true, cbtPractice: true, theory: false, overview: true } } },
  { institutionalCourseId: 'c2', title: 'Use of English', code: 'GST 112', isFree: true,
    content: { state: 'ready', study: { notes: false, cbtPractice: true, theory: false, overview: false } } }] }
const profile = { status: 'complete', selection: { department: { label: 'Business Administration' },
  academicLevel: { label: '200 Level' }, academicPeriod: { label: 'First Semester' } } }

class Redirect extends Error { constructor(to) { super(to); this.to = to } }

/** Renders one server page with its reads mocked; `state` sets what each read answers. */
async function page(file, args, state = {}) {
  return withTsx(async () => {
    const original = Module._load
    const rpcCalls = []
    const readOptions = []
    const promoReads = []
    function StudentAccessGate() { return null }
    function CheckoutForm(props) { return React.createElement('checkout-form', { 'data-plan': props.plan,
      'data-total': String(props.totalKobo), 'data-revision': String(props.expectedRevision), 'data-request': props.requestId,
      'data-token': props.continuityToken, 'data-promo': props.promoCode ?? '' }) }
    function ReturnStatus(props) { return React.createElement('return-status', { 'data-order': props.orderId ?? '',
      'data-read': props.initial.kind === 'order' ? props.initial.order.state : props.initial.kind,
      'data-courses': String(props.courseCount),
      'data-features': props.features === null ? 'null' : props.features.join('|'),
      'data-cancelled': String(props.cancelled), 'data-code': props.promoCode ?? '' }) }
    const client = { rpc: async (name, params) => { rpcCalls.push([name, params]); return state.rpc ?? { data: null, error: null } } }
    try {
      Module._load = function(name, ...args) {
        if (name === '@/components/auth/StudentAccessGate') return { StudentAccessGate }
        if (name === 'next/link') return { __esModule: true, default: props => React.createElement('a', { href: props.href, className: props.className }, props.children) }
        if (name === 'next/navigation') return { usePathname: () => '/access/checkout', redirect: to => { throw new Redirect(to) }, notFound: () => { throw new Redirect('404') } }
        if (name === '@/components/student/result-state') return { redirectForStudentState: (kind, here) => { throw new Redirect(`${kind}:${here}`) } }
        if (name === '@/lib/supabase/server') return { createClient: async () => client }
        if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async () =>
          state.signedOut ? null : ({ user: { id: 'student' }, sessionId: 's' }) }
        // `freeMonth` is what the server's free access read decided before render: the offer, or null.
        if (name === '@/lib/entitlements/server') return { readEntitlementForVerifiedStudent: async (_client, options) => {
          readOptions.push(options)
          return state.entitlement === null ? { status: 'unavailable' }
            : ({ status: 'ok', entitlement: { ...entitlementSummarySchema.parse({ ...wire, ...state.entitlement }),
              discovery_eligible: false, free_month: state.freeMonth ?? null } }) } }
        if (name === '../FreeMonthOffer') return { FreeMonthInstead: props => React.createElement('free-month-instead',
          { 'data-token': props.continuityToken, 'data-revision': String(props.profileRevision), 'data-ends-on': props.endsOn },
          FREE_MONTH_COPY.instead(props.endsOn)) }
        if (name === '@/lib/courses/read-model') return { getCurrentStudentCoursesForVerifiedStudent: async () =>
          state.courses === undefined ? courses : state.courses }
        if (name === '@/lib/profile/student-profile') return { getCurrentStudentProfileForVerifiedStudent: async () =>
          state.profile === undefined ? profile : state.profile }
        if (name === '@/lib/profile/course-selection') return { readCourseSelection: async () =>
          state.selection === undefined ? { state: 'open', locked: false, lastDay: null } : state.selection,
          readProfileRevision: async () => state.revision === undefined ? 7 : state.revision }
        // A signed-in student's way back, as the band draws it.
        if (name === '@/components/auth/NavigationSession') return { useNavigationSession: () => ({ signedIn: true }) }
        if (name === '@/lib/payments/server') return { readOrderPromoCode: async orderId => {
          promoReads.push(orderId); return state.orderPromo ?? null } }
        if (name === './CheckoutForm') return { CheckoutForm }
        if (name === './ReturnStatus') return { ReturnStatus }
        if (name === './PrintReceipt') return { PrintReceipt: () => React.createElement('button', null, 'Save or print') }
        return original.call(this, name, ...args)
      }
      const Page = require(file).default
      let tree
      try { tree = await Page(args) } catch (error) { if (error instanceof Redirect) return { redirect: error.to }; throw error }
      if (tree.type === StudentAccessGate) {
        const child = typeof tree.props.children === 'function' ? tree.props.children('page-token') : tree.props.children
        try { tree = await child.type(child.props) } catch (error) {
          if (error instanceof Redirect) return { redirect: error.to, returnPath: tree.props.returnPath }; throw error }
      }
      return { html: renderToStaticMarkup(tree), rpcCalls, readOptions, promoReads }
    } finally { Module._load = original }
  })
}

const confirm = (plan, state, status, code) => page('./page.tsx', { searchParams: Promise.resolve({ plan, status, code }) }, state)

test('the Session alternative appears only for a Semester tier with its own Session plan on sale', async () => {
  for (const [tier, price, saving] of [['standard', '₦7,000', '₦1,000'], ['plus', '₦11,000', '₦1,000']]) {
    const { html } = await confirm(`${tier}_semester`, {})
    assert.ok(text(html).includes(`Pay for the whole session instead: ${price} for both semesters, save ${saving}.`))
    // Navy and bold with a 44px target, never underlined (owner, 6 Dec 2026).
    assert.match(html, new RegExp(`href="/access/checkout\\?plan=${tier}_session" class="inline-flex min-h-11 items-center font-bold text-student-primary">Switch to Session</a>`))
    assert.match(html, /<checkout-form/, 'the alternative never replaces or blocks paying')
    const session = await confirm(`${tier}_session`, {})
    assert.doesNotMatch(session.html, /Pay for the whole session|Switch to Session/)
    const semesterOnly = await confirm(`${tier}_semester`, { entitlement: { plans: catalogue.filter(plan => plan.plan !== `${tier}_session`) } })
    assert.doesNotMatch(semesterOnly.html, /Pay for the whole session|Switch to Session/)
  }
  const closed = await confirm('standard_semester', { entitlement: { plans_on_sale: false } })
  assert.doesNotMatch(closed.html, /Pay for the whole session|Switch to Session/)
})

test('Confirm courses: the plan, its catalogue price, the study context, the course list and one form with no amount', async () => {
  const { html } = await confirm('standard_semester', {})
  const words = text(html)
  assert.match(words, /Confirm your courses Your plan covers these courses for First Semester 2026\/2027\./)
  assert.match(words, /Standard · Semester · ₦4,000/)
  assert.match(words, /Business Administration · 200 Level · First Semester Change/)
  assert.match(html, /href="\/profile-selection\?return=%2Faccess%2Fcheckout%3Fplan%3Dstandard_semester"/)
  assert.match(words, /Your 2 courses Financial Management BUA 216 Use of English GST 112 Free/)
  assert.match(words, /You can’t change your department, level or semester until the semester ends\./)
  assert.doesNotMatch(words, /are set until|Department, Level and Semester/, 'the one courses sentence, in lower case')
  const form = html.match(/<checkout-form[^>]*>/)[0]
  assert.match(form, /data-plan="standard_semester" data-total="406000" data-revision="7"/)
  assert.match(form, /data-request="[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"/)
  assert.match(form, /data-token="page-token"/)
  assert.doesNotMatch(words, /token|Campus Bot use|limit/i)
})

test('a Session plan says it also covers the Second Semester; a locked selection has no Change link', async () => {
  const words = text((await confirm('plus_session', { selection: { state: 'locked', locked: true, lastDay: '2027-03-08' } })).html)
  assert.match(words, /for First Semester 2026\/2027, and your Second Semester courses once it resumes\./)
  assert.match(words, /Plus · Session · ₦11,000/)
  assert.doesNotMatch(words, /Change/)
})

test('free access already running continues first: the plan keeps courses open after it', async () => {
  const { html } = await confirm('standard_semester', { entitlement: { tier: 'full',
    access: { source: 'early_access', ends_at: '2026-11-25T12:00:00+00:00' } } })
  const words = text(html)
  assert.match(words, /Your free access continues until Wed, 25 Nov 2026\. Your plan then keeps your courses open until Mon, 8 Mar 2027\./)
  assert.doesNotMatch(words, /Early Access/)
  assert.doesNotMatch(html, /<free-month-instead/, 'a student who has free access is not offered it again')
  // Free access to the end of 20 December in Lagos ends at the instant 21 December begins there: the note names the
  // last day it covers.
  const december = text((await confirm('standard_semester', { entitlement: { tier: 'full', now: '2026-12-01T08:00:00+00:00',
    access: { source: 'early_access', ends_at: '2026-12-20T23:00:00+00:00' } } })).html)
  assert.match(december, /Your free access continues until Sun, 20 Dec 2026\. Your plan then keeps your courses open until Mon, 8 Mar 2027\./)
  assert.doesNotMatch(december, /\b21\b/, 'never Mon, 21 Dec')
})

test('a student who can claim free access is offered it in one line above Pay; paying stays possible', async () => {
  const { html, readOptions } = await confirm('standard_semester', { freeMonth: { endsAt: '2026-12-16T13:30:00+00:00', closesAt: '2026-11-12T12:00:00+00:00' } })
  assert.deepEqual(readOptions, [{ discoveryEligibility: false, freeMonth: true }], 'the page asks the database whether it can be claimed')
  const offer = html.match(/<free-month-instead[^>]*>/)[0]
  assert.match(offer, /data-token="page-token" data-revision="7" data-ends-on="16 December"/,
    'the claim is bound to the courses on this page, and the last day is the database answer written out')
  assert.ok(text(html).includes('You can get free access until 16 December instead.'), 'one sentence, with that day')
  assert.ok(html.indexOf('<free-month-instead') < html.indexOf('<checkout-form'), 'above Pay')
  assert.ok(html.indexOf('<free-month-instead') > html.indexOf('You can’t change your department'), 'the last thing above it')
  assert.match(html, /<checkout-form/, 'paying stays possible')
  // Offered from the launch (09:00 Lagos on 1 December): a claim's end, the end of 20 December, reads 20 December.
  const december = await confirm('standard_semester', { entitlement: { now: '2026-12-01T08:00:00+00:00' },
    freeMonth: { endsAt: '2026-12-20T23:00:00+00:00', closesAt: '2026-12-20T23:00:00+00:00' } })
  assert.match(december.html, /<free-month-instead data-token="page-token" data-revision="7" data-ends-on="20 December">You can get free access until 20 December instead\.<\/free-month-instead>/)
  assert.doesNotMatch(text(december.html), /\b21\b/, 'never 21 December')
  // Nobody else sees it: not while the read says no, and not without the revision the claim would be bound to.
  assert.doesNotMatch((await confirm('standard_semester', {})).html, /free-month-instead/)
  assert.doesNotMatch((await confirm('standard_semester', { freeMonth: { endsAt: '2026-12-16T13:30:00+00:00', closesAt: '2026-11-12T12:00:00+00:00' }, revision: null })).html,
    /free-month-instead|checkout-form/)
})

test('a reason the checkout sent back is never in the server\'s page (the browser reads it), and the form is there', async () => {
  for (const status of ['unavailable', 'checkout-expired', 'selection-changed', 'session-changed', 'invalid-request', 'something-new']) {
    const { html } = await confirm('standard_semester', {}, status)
    assert.doesNotMatch(html, /role="alert"|couldn’t open the payment page|expired|Your courses changed|Your session changed|Something went wrong/,
      `${status}: the router's copy of this page holds no reason for Back to bring back`)
    assert.match(html, /<checkout-form/, `${status}: the student can try again from here`)
    assert.ok(html.indexOf('Business Administration') < html.indexOf('<checkout-form'), `${status}: courses, then the form`)
    assert.doesNotMatch(html, /charged/i)
  }
})

test('needs a confirmed selection first: one Confirm your courses link that comes back here, and no form', async () => {
  for (const state of [{ selection: { state: 'incomplete', locked: false, lastDay: null } }, { revision: null },
    { courses: null }, { profile: { status: 'incomplete' } }]) {
    const { html } = await confirm('plus_semester', state)
    assert.match(text(html), /Confirm your courses for this semester to choose a plan\./)
    assert.match(text(html), /Your plan covers the courses for your department, level and semester\./)
    assert.doesNotMatch(text(html), /Your plan covers these courses for/, 'no line at the top while there is no list for it to describe')
    assert.match(html, /href="\/profile-selection\?return=%2Faccess%2Fcheckout%3Fplan%3Dplus_semester"[^>]*>Confirm your courses</)
    assert.doesNotMatch(html, /checkout-form/, JSON.stringify(state))
  }
})

test('already paid, plans closed, a plan not sold now, or a failed read: no form', async () => {
  const paid = { plan: 'standard_semester', tier: 'standard', period: 'semester', order_id: ORDER, amount_kobo: 400000,
    paid_at: NOW, first_ends_at: '2027-03-08T22:59:59+00:00', second_starts_at: null, second_ends_at: null,
    term_session_label: '2026/2027' }
  const cases = [
    [{ entitlement: { paid } }, null, /You’re already subscribed Standard · Semester covers your courses until Mon, 8 Mar 2027\./],
    [{ entitlement: { plans_on_sale: false, plans: [] } }, null, /Plans aren’t on sale right now\. GST courses stay free\./],
    [{ entitlement: { plans: catalogue.filter(plan => plan.period === 'semester') } }, null,
      /That plan isn’t available right now\. Back to Plan &amp; Access/],
    [{ entitlement: null }, null, /We couldn’t load your plan\. Try again/],
  ]
  for (const [state, status, line] of cases) {
    // A Session plan when only Semester plans are sold (outside a First Semester); otherwise a Semester plan.
    const plan = state.entitlement?.plans?.length === 2 ? 'standard_session' : 'standard_semester'
    const { html } = await confirm(plan, state, status)
    assert.match(text(html), line)
    assert.doesNotMatch(html, /checkout-form|₦4,000 a/)
  }
})

test('status=already-paid in the address without a paid plan on the server shows checkout as normal', async () => {
  const { html } = await confirm('standard_semester', { entitlement: { paid: null } }, 'already-paid')
  assert.match(html, /<checkout-form/, 'the student can still pay')
  assert.doesNotMatch(text(html), /already subscribed|We couldn’t open the payment page/)
})

test('an unknown plan goes back to Plan & Access; signed out goes to sign-in and returns to this plan', async () => {
  assert.deepEqual(await confirm('gold_forever', {}), { redirect: '/access' })
  assert.deepEqual(await confirm(undefined, {}), { redirect: '/access' })
  const out = await confirm('plus_session', { signedOut: true })
  assert.equal(out.redirect, 'signed-out:/access/checkout?plan=plus_session')
  assert.equal(out.returnPath, '/access/checkout?plan=plus_session')
})

const QUOTE = { state: 'valid', code: 'LEGACY500', discount_kobo: 50000, list_price_kobo: 400000, amount_kobo: 350000 }

test('a valid promo code: the price struck through, the promo named above Pay, Pay for the new price; links keep the code', async () => {
  const { html, rpcCalls } = await confirm('standard_semester', { rpc: { data: QUOTE, error: null } }, undefined, ' legacy500 ')
  assert.deepEqual(rpcCalls, [['promo_code_quote', { p_plan: 'standard_semester', p_code: 'LEGACY500' }]])
  assert.match(html, /<p>Standard · Semester · <span class="sr-only">₦3,500, was ₦4,000<\/span><span aria-hidden="true"><s>₦4,000<\/s> ₦3,500<\/span><\/p>/,
    'screen readers hear the new price first')
  assert.match(html, /<details id="promo"><summary [^>]*>₦500 off with the LEGACY500 promo\.<\/summary>/)
  assert.match(html, /name="code" value="LEGACY500"/)
  const form = html.match(/<checkout-form[^>]*>/)[0]
  assert.match(form, /data-plan="standard_semester" data-total="355250" data-revision="7"[^>]*data-promo="LEGACY500"/)
  assert.ok(html.indexOf('<details id="promo"') < html.indexOf('<checkout-form'), 'just above Pay')
  assert.match(html, /href="\/access\/checkout\?plan=standard_session&amp;code=LEGACY500" class="inline-flex min-h-11 items-center font-bold text-student-primary">Switch to Session<\/a>/)
  assert.match(html, /href="\/profile-selection\?return=%2Faccess%2Fcheckout%3Fplan%3Dstandard_semester%26code%3DLEGACY500"/,
    'Change comes back with the code')
  assert.equal((text(html).match(/LEGACY500/g) ?? []).length, 1, 'the promo is named once')
  const out = await confirm('plus_session', { signedOut: true }, undefined, 'LEGACY500')
  assert.equal(out.redirect, 'signed-out:/access/checkout?plan=plus_session&code=LEGACY500')
  assert.equal(out.returnPath, '/access/checkout?plan=plus_session&code=LEGACY500')
})

test('a promo code that takes nothing off says why under the open field; the price and Pay stay as they were', async () => {
  for (const [state, line] of [['invalid', 'That code isn’t valid.'], ['ended', 'This promo has ended.'],
    ['used', 'You’ve already used this code.'], ['not-for-plan', 'This code doesn’t apply to this plan.']]) {
    const { html } = await confirm('standard_semester', { rpc: { data: { state }, error: null } }, undefined, 'LEGACY500')
    assert.match(html, /<details id="promo" open=""><summary [^>]*>Have a promo code\?<\/summary>/, state)
    assert.ok(html.includes(`<p id="promo-code-message" class="text-sm font-semibold leading-5 text-student-error">${line}</p>`), state)
    assert.match(text(html), /Standard · Semester · ₦4,000/, state)
    assert.doesNotMatch(html, /<s>/, state)
    assert.match(html.match(/<checkout-form[^>]*>/)[0], /data-total="406000"[^>]*data-promo=""/, state)
    assert.match(html, /href="\/access\/checkout\?plan=standard_session" /,
      `${state}: Switch to Session carries only a code that takes money off`)
  }
  // Accounting only (owner, 12 Dec 2026): another department hears which department the code is for, by its name.
  const elsewhere = await confirm('standard_semester', { rpc: { data: { state: 'not-for-department', department: 'Accounting' },
    error: null } }, undefined, 'LEGACY500')
  assert.match(elsewhere.html, /<details id="promo" open=""><summary [^>]*>Have a promo code\?<\/summary>/)
  assert.ok(elsewhere.html.includes('>This code is for Accounting students.</p>'))
  assert.match(text(elsewhere.html), /Standard · Semester · ₦4,000/)
  assert.match(elsewhere.html.match(/<checkout-form[^>]*>/)[0], /data-total="406000"[^>]*data-promo=""/)
  const down = await confirm('standard_semester', { rpc: { data: null, error: { message: 'down' } } }, undefined, 'LEGACY500')
  assert.ok(down.html.includes('>Couldn’t check. Try again.</p>'), 'a failed check says so, never that the code is wrong')
  assert.match(down.html.match(/<checkout-form[^>]*>/)[0], /data-total="406000"[^>]*data-promo=""/)
  const odd = await confirm('standard_semester', {}, undefined, 'LEGACY-500!')
  assert.deepEqual(odd.rpcCalls, [], 'not shaped like a code: no database call')
  assert.ok(odd.html.includes('>That code isn’t valid.</p>'))
  assert.match(odd.html, /href="\/profile-selection\?return=%2Faccess%2Fcheckout%3Fplan%3Dstandard_semester"/,
    'and the page\'s own address drops it')
  const none = await confirm('standard_semester', {})
  assert.deepEqual(none.rpcCalls, [])
  assert.match(none.html, /<details id="promo"><summary [^>]*>Have a promo code\?<\/summary>/, 'no code: one closed link')
  assert.doesNotMatch(none.html, /promo-code-message|<s>/)
})

/** The totals block's rows: [label, amount]. */
const totals = html => [...html.match(/<dl [^>]*data-checkout-totals=""[^>]*>[\s\S]*?<\/dl>/)[0]
  .matchAll(/<dt[^>]*>([^<]*)<\/dt><dd[^>]*>([^<]*)<\/dd>/g)].map(match => [match[1], match[2]])
const TRAIL = /<nav aria-label="Back to"[^>]*><a href="\/access"[^>]*><span aria-hidden="true">‹<\/span> Plan &amp; Access<\/a><a href="\/dashboard"[^>]*>Go to Dashboard<\/a><\/nav>/

test('the plan, the fee and the exact total stand just above Pay, which charges that total', async () => {
  for (const [plan, name, rows, total] of [
    ['standard_semester', 'Standard · Semester', ['₦4,000', '₦60', '₦4,060'], 406000],
    ['plus_session', 'Plus · Session', ['₦11,000', '₦165', '₦11,165'], 1116500]]) {
    const { html } = await confirm(plan, {})
    assert.deepEqual(totals(html), [[name, rows[0]], ['Processing fee (1.5%)', rows[1]], ['Total to pay', rows[2]]])
    assert.match(html, new RegExp(`</dl><checkout-form data-plan="${plan}" data-total="${total}"`), 'nothing between the total and Pay')
  }
  // With LEGACY500: the price the order will be made at, then the fee on that.
  const { html } = await confirm('standard_semester', { rpc: { data: QUOTE, error: null } }, undefined, 'LEGACY500')
  assert.deepEqual(totals(html), [['Standard · Semester', '₦3,500'], ['Processing fee (1.5%)', '₦52.50'], ['Total to pay', '₦3,552.50']])
  assert.match(html, /<\/details><dl [^>]*data-checkout-totals=""/, 'under the promo code, so Apply shows its effect')
})

test('a price whose fee is not exact is not sold, and is logged: no total, no Pay', async t => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const plans = catalogue.map(plan => plan.plan === 'standard_semester' ? { ...plan, price_kobo: 400100 } : plan)
  const { html } = await confirm('standard_semester', { entitlement: { plans } })
  assert.match(text(html), /That plan isn’t available right now\. Back to Plan &amp; Access$/)
  assert.doesNotMatch(html, /checkout-form|data-checkout-totals/)
  assert.deepEqual(logs, [['payments: price refused, not a whole multiple of NGN 2', 'price_kobo=400100']])
})

test('Plan & Access is the way back from checkout, beside Go to Dashboard, in every state of the page', async () => {
  for (const state of [{}, { entitlement: null }, { entitlement: { plans_on_sale: false, plans: [] } }, { courses: null }]) {
    const { html } = await confirm('standard_semester', state)
    assert.match(html, TRAIL, JSON.stringify(state))
    assert.doesNotMatch(html, /Back to Dashboard/)
  }
})

const returned = (order, state, extra = {}) => page('./return/page.tsx', { searchParams: Promise.resolve({ order, ...extra }) }, state)

test('the return page has the same way back; the cancel address and the order\'s own promo code reach the screen', async () => {
  const mine = state => ({ rpc: { data: { state, order_id: ORDER, plan: 'standard_semester', tier: 'standard', period: 'semester',
    amount_kobo: 350000, created_at: NOW, paid_at: null, ends_at: null, second_starts_at: null, second_ends_at: null },
  error: null }, orderPromo: 'LEGACY500' })
  const back = await returned(ORDER, mine('confirming'))
  assert.match(back.html, TRAIL)
  assert.equal(back.html.match(/<h1\b/g).length, 1, 'one page heading, whatever the order says under it')
  assert.match(back.html, /<h1 [^>]*>Your payment<\/h1>/)
  assert.match(back.html, /data-read="confirming"[^>]*data-cancelled="false" data-code="LEGACY500"/)
  const cancelled = await returned(ORDER, mine('confirming'), { cancelled: '1' })
  assert.match(cancelled.html, /data-read="confirming"[^>]*data-cancelled="true" data-code="LEGACY500"/)
  assert.deepEqual(cancelled.promoReads, [ORDER])
  // Only our own mark counts, and a code in the address is never the order's.
  for (const extra of [{ cancelled: 'true' }, { cancelled: '' }, { cancelled: ['1', '1'] }, { status: 'cancelled' }]) {
    assert.match((await returned(ORDER, mine('confirming'), extra)).html, /data-cancelled="false"/, JSON.stringify(extra))
  }
  assert.match((await returned(ORDER, { ...mine('confirming'), orderPromo: null }, { cancelled: '1', code: 'FREE' })).html, /data-code=""/)
  // Read only for an order that is this student's and can offer Try again.
  assert.deepEqual((await returned(ORDER, mine('paid'), { cancelled: '1' })).promoReads, [])
  assert.deepEqual((await returned(ORDER, { rpc: { data: { state: 'not-found' }, error: null } }, { cancelled: '1' })).promoReads, [])
  // Sign-in keeps the order and drops the mark: it accepts no other address of this page.
  const out = await returned(ORDER, { signedOut: true }, { cancelled: '1' })
  assert.equal(out.returnPath, `/access/checkout/return?order=${ORDER}`)
  assert.equal(out.redirect, `signed-out:/access/checkout/return?order=${ORDER}`)
})

test('the return page reads our own order only; another student\'s order and unknown ids read as not found', async () => {
  const mine = { state: 'paid', order_id: ORDER, plan: 'standard_semester', tier: 'standard', period: 'semester',
    amount_kobo: 400000, created_at: NOW, paid_at: NOW, ends_at: null, second_starts_at: null, second_ends_at: null }
  const ok = await returned(ORDER.toUpperCase(), { rpc: { data: mine, error: null } })
  assert.deepEqual(ok.rpcCalls, [['get_my_payment_order', { p_order_id: ORDER }]])
  assert.match(ok.html, new RegExp(`data-order="${ORDER}" data-read="paid" data-courses="2" ` +
    'data-features="Study guide by topic\\|Practice with instant feedback\\|Exam mode"'), 'only what these courses have: no theory')
  // A course still locked (read before the payment confirmed): nothing is claimed until the page reads it again.
  const locked = { ...courses, courses: [courses.courses[0], { ...courses.courses[1], content: { state: 'locked' } }] }
  assert.match((await returned(ORDER, { rpc: { data: mine, error: null }, courses: locked })).html, /data-features="null"/)
  // get_my_payment_order answers not-found for an order that isn't this student's (no detail leaks).
  const other = await returned(ORDER, { rpc: { data: { state: 'not-found' }, error: null } })
  assert.match(other.html, /data-read="not-found"/)
  for (const bad of ['not-a-uuid', undefined, `${ORDER}' or 1=1`]) {
    const unknown = await returned(bad, {})
    assert.deepEqual(unknown.rpcCalls, [], 'an invalid id is never sent')
    assert.match(unknown.html, /data-order="" data-read="not-found"/)
  }
  assert.match((await returned(ORDER, { rpc: { data: null, error: { code: 'XX000' } } })).html, /data-read="unavailable"/)
  assert.equal((await returned(ORDER, { rpc: { data: null, error: { code: '42501' } } })).redirect,
    `signed-out:/access/checkout/return?order=${ORDER}`)
})

const receipt = (id, state) => page('./../receipts/[id]/page.tsx', { params: Promise.resolve({ id }) }, state)

test('a receipt shows our order\'s plan, amount, date, reference and status; anything else is not found', async () => {
  const paid = { state: 'paid', order_id: ORDER, plan: 'plus_session', tier: 'plus', period: 'session', amount_kobo: 1100000,
    created_at: NOW, paid_at: '2026-11-03T10:01:00+01:00', ends_at: null, second_starts_at: null, second_ends_at: null }
  const words = text((await receipt(ORDER, { rpc: { data: paid, error: null } })).html)
  assert.match(words, /CampusIntell Receipt Plan Plus · Session Amount ₦11,000 Paid Tue, 3 Nov 2026, 10:01 Payment reference/)
  assert.doesNotMatch(words, /\(Lagos\)/)
  assert.match(words, /Payment reference 3F2C9A1B7D Status Paid Save or print/)
  assert.doesNotMatch(words, new RegExp(ORDER), 'the internal order id is not on the receipt')
  for (const state of [{ rpc: { data: { ...paid, state: 'confirming', paid_at: null }, error: null } },
    { rpc: { data: { state: 'not-found' }, error: null } }, { rpc: { data: null, error: { code: 'XX000' } } }]) {
    const missing = text((await receipt(ORDER, state)).html)
    assert.match(missing, /We couldn’t find that payment/)
    assert.doesNotMatch(missing, /₦|Save or print/)
  }
  const bad = await receipt('../../etc', {})
  assert.deepEqual(bad.rpcCalls, [])
  assert.match(text(bad.html), /We couldn’t find that payment/)
})

test('a refunding or refunded receipt says where the money is, under the rows; the status stays short', async () => {
  const base = { order_id: ORDER, plan: 'plus_semester', tier: 'plus', period: 'semester', amount_kobo: 600000,
    created_at: NOW, paid_at: '2026-11-03T10:01:00+01:00', ends_at: null, second_starts_at: null, second_ends_at: null }
  for (const [state, refund, line] of [
    ['refund-pending', { stage: 'to-card', amount_kobo: 600000, refunded_at: null },
      'Status Refund in progress Your refund of ₦6,000 is on its way to your card. Banks usually take a few working days to show it. Save or print'],
    ['refund-pending', { stage: 'to-account', amount_kobo: 600000, refunded_at: null },
      'Status Refund in progress We’re sending ₦6,000 back to the account you paid from. Save or print'],
    ['refund-pending', { stage: 'delayed', amount_kobo: 600000, refunded_at: null },
      'Status Refund in progress Your refund is taking longer than usual. We’re on it. Save or print'],
    ['refunded', { stage: 'refunded', amount_kobo: 600000, refunded_at: '2026-11-04T09:00:00+01:00' },
      'Status Refunded Your payment of ₦6,000 was refunded on Wed, 4 Nov 2026. Save or print'],
    // A database from before it: still never "on its way".
    ['refund-pending', undefined, 'Status Refund in progress Your refund is taking longer than usual. We’re on it. Save or print']]) {
    const html = (await receipt(ORDER, { rpc: { data: { ...base, state, ...(refund ? { refund } : {}) }, error: null } })).html
    assert.ok(text(html).includes(line), `${state} ${refund?.stage}: ${text(html)}`)
    assert.match(html, /data-refund-line=""/)
    // The date never breaks across lines.
    if (refund?.refunded_at) assert.match(html, /refunded on Wed,\u00a04\u00a0Nov\u00a02026\./)
  }
  const paid = (await receipt(ORDER, { rpc: { data: { ...base, state: 'paid' }, error: null } })).html
  assert.doesNotMatch(paid, /data-refund-line/)
})

test('Payment terms state the approved terms in plain words', async () => {
  const words = text((await page('../../payment-terms/page.tsx', undefined, {})).html)
  for (const line of [/Standard ₦4,000 ₦7,000 Plus ₦6,000 ₦11,000/,
    /Pay once by bank transfer, or by OPay when it’s offered at checkout\. A 1\.5% processing fee is added at checkout\./,
    /Full refund of the plan price within 48 hours of paying, as long as you haven’t: started an exam made a Campus Bot question set or flashcards answered more than 10 practice questions opened more than 3 study guide topics had more than 10 Campus Bot replies/,
    /GST courses don’t count, and you can get one refund this way\./,
    /If a problem on our side stops you using your plan, we’ll refund you\./,
    /please don’t use your plan while we process it\. Your plan ends when your refund starts\. The money goes back to the card or account you paid with\. If your card can’t take the refund, we’ll send it to a bank account in the cardholder’s name\. The processing fee isn’t refunded\./,
    /Paid more than the amount shown at checkout\? Your plan starts and we refund the extra\. Paid too little\? It’s refunded in full\./,
    /Prices may change for future plans\. A plan you’ve already paid for keeps its price and end date\./]) {
    assert.match(words, line)
  }
  assert.doesNotMatch(words, /token|order_|status/i)
  // The Refunds text uses curly apostrophes, like the rest of the page.
  assert.doesNotMatch(words.slice(words.indexOf('Refunds'), words.indexOf('Wrong amount')), /'/)
})
