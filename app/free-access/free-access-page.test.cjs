// app/free-access/free-access-page.test.cjs — Step 3 of 3 (owner items D1, C8): straight after a new student saves their
// profile, free access on a page of its own, only while the database says this student can claim it. What it says (its
// name with the day, what it gives, its terms, the plan line with the lowest Semester price on sale), and where everyone
// else goes: the Dashboard, set-up or sign-in. Run with lib/auth/test-loader.cjs preloaded.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const root = path.join(__dirname, '../..')
const { entitlementSummarySchema } = require(path.join(root, 'lib/entitlements/contract.ts'))
// The database's clock at the read, a day after launch; the claim closes, and free access ends, at the end of
// 20 December in Lagos (20261128200100), 23:00 UTC.
const NOW = '2026-12-01T08:00:00.000Z'
const END = '2026-12-20T23:00:00+00:00'
const catalogue = [
  { plan: 'plus_session', tier: 'plus', period: 'session', price_kobo: 1100000 },
  { plan: 'plus_semester', tier: 'plus', period: 'semester', price_kobo: 600000 },
  { plan: 'standard_session', tier: 'standard', period: 'session', price_kobo: 700000 },
  { plan: 'standard_semester', tier: 'standard', period: 'semester', price_kobo: 400000 }]
const planRead = ({ free_month = { endsAt: END, closesAt: END }, ...overrides } = {}) => ({ status: 'ok',
  entitlement: { ...entitlementSummarySchema.parse({ now: NOW, planned_launch_at: '2026-11-29T23:00:00+00:00',
    actual_launch_at: '2026-11-30T08:00:00+00:00', trial_hours: 72, expiry_notice_hours: 12, tier: 'free', access: null,
    trial: { status: 'available', policy: null, starts_at: null, ends_at: null, available_from: null },
    discovery: { cbt_questions: 50, ai_sets: 1, previews: [] },
    early_access: { status: 'not-listed', starts_at: null, ends_at: null, enrollment_closes_at: END },
    plans_on_sale: true, plans: catalogue, ...overrides }), free_month } })
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

async function fixture(run) {
  const load = Module._load, tsx = Module._extensions['.tsx'], cache = { ...require.cache }
  const state = { enabled: true, context: { user: { id: 'student' }, sessionId: 'session' }, throws: false,
    profile: { status: 'complete' }, plan: planRead(), revision: 5, reads: [] }
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true },
    }).outputText, file)
    Module._load = function(name, ...args) {
      if (name === 'next/navigation') return { redirect: target => { throw Error('redirect:' + target) } }
      if (name === '@/lib/auth/config') return { isStudentAuthEnabled: () => state.enabled }
      if (name === '@/lib/supabase/server') return { createClient: async () => ({ fixture: 'client' }) }
      if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async () => {
        if (state.throws) throw Error('private provider details')
        return state.context
      } }
      if (name === '@/lib/auth/account-continuity') return { issueAccountContinuityToken: (user, session) => {
        assert.deepEqual([user, session], ['student', 'session']); return 'page-token'
      } }
      if (name === '@/lib/profile/student-profile') return { getCurrentStudentProfileForVerifiedStudent: async (_client, user) => {
        assert.equal(user, state.context.user); return state.profile
      } }
      if (name === '@/lib/entitlements/server') return { readEntitlementForVerifiedStudent: async (_client, options) => {
        state.reads.push(options); return state.plan
      } }
      if (name === '@/lib/profile/course-selection') return { readProfileRevision: async (_client, user) => {
        assert.equal(user, 'student'); return state.revision
      } }
      if (name === '@/components/auth/AuthFlowSync') return { AuthFlowSync: () => null }
      // The page's actions are tested with their own handlers (app/access/free-month-offer.test.cjs).
      if (name === '@/app/access/FreeMonthOffer') return { FreeAccessStart: props => React.createElement('free-access-start', {
        'data-token': props.continuityToken, 'data-revision': String(props.profileRevision), 'data-ends-on': props.endsOn,
        'data-closes-in': String(props.closesInMs) }) }
      return load.call(this, name, ...args)
    }
    const file = path.join(__dirname, 'page.tsx')
    delete require.cache[file]
    const mod = require(file)
    await run({ state, page: mod.default, metadata: mod.generateMetadata, html: async () => renderToStaticMarkup(await mod.default()) })
  } finally {
    Module._load = load
    if (tsx) Module._extensions['.tsx'] = tsx; else delete Module._extensions['.tsx']
    for (const key of Object.keys(require.cache)) if (!Object.hasOwn(cache, key)) delete require.cache[key]
  }
}

test('a student who can claim sees step 3 of 3: free access by its name and day, what it gives, its terms and the plan line', async () => fixture(async f => {
  const html = await f.html()
  assert.equal(text(html), 'Step 3 of 3 Free until 20 December ' +
    'Full access to your courses, study guides and practice Campus Bot included ' +
    'Starts now You can’t change your department, level or semester until the semester ends. ' +
    'Then choose a plan to keep access, from ₦4,000 a semester.')
  assert.match(html, /<p class="student-step">Step 3 of 3<\/p><h1 class="student-title">Free until 20 December<\/h1>/,
    'the step sits above the page title')
  // Start and Not now, bound to the page token, the revision the student just saved and the database's day and close.
  assert.match(html, new RegExp('<free-access-start data-token="page-token" data-revision="5" data-ends-on="20 December" ' +
    `data-closes-in="${Date.parse(END) - Date.parse(NOW)}"></free-access-start>`))
  assert.deepEqual(f.state.reads, [{ freeMonth: true }], 'the same eligibility read every other offer uses')
  assert.doesNotMatch(html, /dialog|role="dialog"/, 'a page of its own, not a modal')
  assert.doesNotMatch(text(html), /free month|Early Access|21 December|31 December|30 December|Discovery/i)
  assert.equal((await f.metadata()).title, 'Free until 20 December | CampusIntell', 'the tab is named as the page is')
}))

test('the plan line names the lowest Semester price on sale, and goes while no Semester plan is on sale', async () => fixture(async f => {
  f.state.plan = planRead({ plans: catalogue.filter(plan => plan.tier === 'plus') })
  assert.match(text(await f.html()), /Then choose a plan to keep access, from ₦6,000 a semester\.$/)
  for (const plans of [[], catalogue.filter(plan => plan.period === 'session')]) {
    f.state.plan = planRead({ plans, plans_on_sale: plans.length > 0 })
    const words = text(await f.html())
    assert.doesNotMatch(words, /choose a plan|₦/, 'no price is ever made up')
    assert.match(words, /until the semester ends\.$/)
  }
}))

test('a student who cannot claim goes straight to the Dashboard, as before; nothing about free access is shown', async () => fixture(async f => {
  for (const [label, change] of [
    ['the database offers none', () => { f.state.plan = planRead({ free_month: null }) }],
    ['the revision the claim is bound to cannot be read', () => { f.state.revision = null }],
    ['the plan cannot be read', () => { f.state.plan = { status: 'unavailable' } }],
    ['the profile cannot be read', () => { f.state.profile = { status: 'unavailable' } }],
    ['the session read fails', () => { f.state.throws = true }],
    ['sign-in is switched off', () => { f.state.enabled = false }],
  ]) {
    Object.assign(f.state, { enabled: true, throws: false, profile: { status: 'complete' }, plan: planRead(), revision: 5 })
    change()
    await assert.rejects(f.page(), /^Error: redirect:\/dashboard$/, label)
    assert.equal((await f.metadata()).title, undefined, `${label}: the tab keeps the site's own title`)
  }
}))

test('a student still setting up goes to set-up, and a signed-out visitor to sign-in and back here', async () => fixture(async f => {
  f.state.profile = { status: 'incomplete' }
  await assert.rejects(f.page(), /^Error: redirect:\/profile-selection$/)
  f.state.profile = { status: 'complete' }
  for (const change of [() => { f.state.context = null }, () => { f.state.profile = { status: 'signed-out' } },
    () => { f.state.plan = { status: 'signed-out' } }]) {
    Object.assign(f.state, { context: { user: { id: 'student' }, sessionId: 'session' }, profile: { status: 'complete' },
      plan: planRead() })
    change()
    await assert.rejects(f.page(), /^Error: redirect:\/login\?next=%2Ffree-access$/)
  }
}))

test('the page is per request and every student word on it comes from the shared free access copy', () => {
  const source = fs.readFileSync(path.join(__dirname, 'page.tsx'), 'utf8')
  assert.match(source, /export const dynamic = 'force-dynamic'/)
  assert.doesNotMatch(source, /'use client'|Date\.now|new Date\(/, 'no device or server clock: every day is the database\'s')
  assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), />[A-Z][a-z]+ [a-z]+/, 'no hard-coded sentence in the markup')
})
