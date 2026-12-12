// app/dashboard/dashboard.test.cjs — Personalized course-file navigation, unchanged private Continue behavior, the plan the
// student has now as a field of the identity card (owner, 6 Dec 2026: every student has one, Free without other access),
// and free access: one card at the top while this student can claim it (one who tapped Not now after sign-up), then the
// Plan field names it Early Access and, in its last 7 days, a notice with View plans.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const { renderToStaticMarkup } = require('react-dom/server')

const NOW = '2026-10-27T09:00:00.000Z'
// The instant the claim closes and free access ends (20261128200100): the end of 20 December in Lagos, 23:00 UTC.
const END = '2026-12-20T23:00:00+00:00'
const root = path.join(__dirname, '../..')
const { entitlementSummarySchema } = require(path.join(root, 'lib/entitlements/contract.ts'))
// The plan as the server read it, at the database's clock NOW (or `now`), a day after launch, for a student with no plan.
// `free_month` is the database's answer to "can this student claim now", with the instant free access would end.
const planRead = ({ free_month = null, ...overrides } = {}) => ({ status: 'ok', entitlement: { ...entitlementSummarySchema.parse({
  now: NOW, planned_launch_at: '2026-10-25T23:00:00+00:00', actual_launch_at: '2026-10-26T08:00:00+00:00',
  trial_hours: 72, trial_days: 3, expiry_notice_hours: 12, tier: 'free', access: null,
  trial: { status: 'available', policy: null, starts_at: null, ends_at: null, available_from: null },
  discovery: { cbt_questions: 50, ai_sets: 1, previews: [] }, otp: null,
  early_access: { status: 'not-listed', starts_at: null, ends_at: null, enrollment_closes_at: END },
  ...overrides }), free_month } })
const hoursFromNow = hours => new Date(Date.parse(NOW) + hours * 3_600_000).toISOString()
// The value styles/student-app.css gives `property` on rules written exactly as `selector`, at a viewport `width`.
const studentCss = require('postcss').parse(fs.readFileSync(path.join(root, 'styles/student-app.css'), 'utf8'))
function cssAt(selector, property, width) {
  let value
  studentCss.walkRules(rule => {
    if (!rule.selectors.includes(selector)) return
    for (let parent = rule.parent; parent; parent = parent.parent) {
      if (parent.type !== 'atrule' || parent.name !== 'media') continue
      const min = /min-width:\s*(\d+)px/.exec(parent.params)
      const max = /max-width:\s*(\d+)px/.exec(parent.params)
      if ((min && width < Number(min[1])) || (max && width > Number(max[1]))) return
    }
    rule.walkDecls(property, item => { value = item.value })
  })
  return value
}

async function fixture(run) {
  const load = Module._load, tsx = Module._extensions['.tsx'], cache = { ...require.cache }
  const state = { enabled: true, aiAvailable: false, context: { user: { id: 'student', email: 'not-a-name@example.test' }, sessionId: 'session' },
    failure: false, client: {}, profile: { status: 'complete', firstName: 'Ọlá', selection: {
      department: { id: 'dept', label: 'Business Administration', isActive: true },
      academicLevel: { id: 'level', label: '200 Level', isActive: true },
      academicPeriod: { id: 'period', label: 'First Semester', isActive: true },
    } }, profileReads: 0, courseReads: 0, current: { status: 'ok',
      selection: { departmentId: 'dept', academicLevelId: 'level', academicPeriodId: 'period' },
      courses: [], cbtBankSizes: new Map() },
    // What the page asked the course read for, and a promise the course read waits on before it answers, when set.
    courseOptions: [], courseGate: null,
    progressReads: [], progress: { status: 'ok', now: NOW, open: null, latest: null, courses: new Map() },
    // What the plan read and the profile revision read answer, and what the page asked the plan read for.
    plan: { status: 'unavailable' }, revision: 4, planReads: [],
    // The one-course read of an open attempt's course off the student's list, and what the page asked it for.
    bySlug: () => ({ status: 'not-found' }), slugReads: [] }
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, file)
    Module._load = function(name, ...args) {
      if (name === 'next/navigation') return { redirect: target => { throw Error('redirect:' + target) },
        // The free month button asks the router to read the page again; these renders mount no router.
        useRouter: () => ({ refresh() {} }) }
      if (name === '@/lib/entitlements/server') return {
        ...load.call(this, path.join(root, 'lib/entitlements/server.ts'), ...args),
        readEntitlementForVerifiedStudent: async (client, options) => {
          assert.equal(client, state.client); state.planReads.push(options); return state.plan
        },
      }
      if (name === '@/lib/profile/course-selection') return {
        ...load.call(this, path.join(root, 'lib/profile/course-selection.ts'), ...args),
        readProfileRevision: async (client, owner) => {
          assert.equal(client, state.client); assert.equal(owner, state.context.user.id); return state.revision
        },
      }
      if (name === '@/lib/auth/config') return { isStudentAuthEnabled: () => state.enabled }
      if (name === '@/lib/ai-practice/config') return { isAiPracticeAvailable: () => state.aiAvailable }
      if (name === '@/lib/supabase/server') return { createClient: async () => state.client }
      if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async () => {
        if (state.failure) throw Error('private provider details')
        return state.context
      } }
      if (name === '@/lib/auth/account-continuity') return { issueAccountContinuityToken: () => 'page-token' }
      if (name === '@/lib/profile/student-profile') return { getCurrentStudentProfileForVerifiedStudent: async (client, user) => {
        assert.equal(client, state.client); assert.equal(user, state.context.user)
        state.profileReads++; return state.profile
      } }
      if (name === '@/components/auth/AuthFlowSync') return { AuthFlowSync: () => null }
      if (name === '@/lib/practice/progress') return { readPracticeProgress: async sessionId => {
        state.progressReads.push(sessionId); return state.progress
      } }
      if (name === '@/lib/courses/read-model') return {
        // Real central predicates; only the verified-student read is replaced by fixture state.
        ...load.call(this, path.join(__dirname, '../../lib/courses/read-model.ts'), ...args),
        getCurrentStudentCoursesForVerifiedStudent: async (client, user, options) => {
          assert.equal(client, state.client); assert.equal(user, state.context.user)
          state.courseReads++; state.courseOptions.push(options)
          await state.courseGate
          return state.current
        },
        getStudentCourseBySlugForVerifiedStudent: async (client, slug, options) => {
          assert.equal(client, state.client); state.slugReads.push([slug, options]); return state.bySlug(slug)
        },
      }
      return load.call(this, name, ...args)
    }
    const page = require('./page.tsx').default
    await run({ state, page, html: async () => renderToStaticMarkup(await page()) })
  } finally {
    Module._load = load
    if (tsx) Module._extensions['.tsx'] = tsx; else delete Module._extensions['.tsx']
    for (const key of Object.keys(require.cache)) if (!Object.hasOwn(cache, key)) delete require.cache[key]
  }
}

test('sprint plan 23 Oct item 2: home is a real personalized command centre with no fabricated activity', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready')]
  const html = await f.html()
  for (const text of ['Hi, Ọlá', 'Business Administration', '200 Level', 'First Semester',
    'My Courses', 'Practice', 'All Courses', 'Bookmarks', 'Ask for specific material', 'Contact &amp; Support', 'Profile', 'Tutor waitlist']) assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, /Welcome back|Your study space/, 'a first visit is greeted like any other, with no filler beside the university')
  assert.doesNotMatch(html, /streak|GPA|credits remaining|Tobi|not-a-name@|Saved files/)
  assert.match(courseCard(html), /<h2 id="my-courses-title">My Courses<\/h2>/)
  assert.doesNotMatch(html, /This semester|Your courses ·/)
  assert.equal(f.state.profileReads, 1)
  assert.equal(f.state.courseReads, 1)
  assert.deepEqual(f.state.progressReads, ['session'], 'one practice read for every course, for the verified session')
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'page.tsx'), 'utf8'), /CourseRow|use client|cache\(|unstable_cache|use cache/)
}))

// The course-change line ("Picked the wrong department, level or semester? Contact us …") and its no-longer-available
// variant, in any form the Dashboard could render them.
const COURSE_CHANGE = /Picked the wrong department|no longer available|change it for you|href="\/contact#your-courses"|dashboard-selection-help/

test('owner, 6 Dec 2026: no course-change line on the Dashboard, for any plan or selection; only tester access keeps Change', async () => fixture(async f => {
  for (const source of ['paid', 'early_access', 'tester']) {
    f.state.plan = planRead({ tier: 'full', access: { source, ends_at: hoursFromNow(24 * 20) } })
    const html = await f.html()
    assert.equal(html.includes('href="/profile-selection"'), source === 'tester', source)
    assert.doesNotMatch(html, COURSE_CHANGE, source)
  }
  f.state.plan = { status: 'unavailable' }
  assert.doesNotMatch(await f.html(), /href="\/profile-selection"/)
  assert.doesNotMatch(await f.html(), COURSE_CHANGE)
  // Not even when the saved department, level or semester is no longer offered: My Courses and Profile say so.
  for (const field of ['department', 'academicLevel', 'academicPeriod']) {
    f.state.profile.selection[field].isActive = false
    assert.doesNotMatch(await f.html(), COURSE_CHANGE, field)
    f.state.profile.selection[field].isActive = true
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'components/dashboard/StudentIdentity.tsx'), 'utf8'), /SelectionChangeHelp/)
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'styles/student-app.css'), 'utf8'), /dashboard-selection-help/)
}))

test('Practice describes Campus Bot practice according to its availability, separate from material requests', async () => fixture(async f => {
  const html = await f.html()
  assert.doesNotMatch(html, /Verified CBT practice/, 'no unbacked claim above Practice')
  assert.match(html, /href="\/my-courses"/)
  assert.match(html, /Practise from your notes/)
  assert.match(html, /Unavailable right now/)
  assert.doesNotMatch(html, /Campus Bot practice from your notes is unavailable|Choose a course to practise/, 'said once, by the tag')
  const upload = html.match(/<section aria-labelledby="upload-practice-title"[\s\S]*?<\/section>/)?.[0]
  assert.ok(upload)
  assert.doesNotMatch(upload, /<a |<button|type="file"|href=/)
  assert.match(html, /href="\/materials"/)
  assert.doesNotMatch(html, /sparkle|wand|robot|chat|copilot/i)
  const practice = html.match(/<article aria-labelledby="practice-title"[\s\S]*?<\/article>/)?.[0]
  assert.ok(practice.includes(upload), 'future upload is attached to the same Practice proposition')
  assert.ok(practice.indexOf(upload) < practice.indexOf('dashboard-practice-action'), 'quiet upload note precedes the live practice action')
  assert.match(html, /id="practice-title">Practice<\/h2>/)
  assert.doesNotMatch(html, /Practice quizzes|dashboard-status/)
  assert.match(upload, /class="student-status-rail" data-status="unavailable">Unavailable right now/)
  assert.match(html, /<h3>Tutor waitlist<\/h3>/)
  f.state.aiAvailable = true
  const enabled = await f.html()
  assert.doesNotMatch(enabled, /Unavailable right now|Currently unavailable|Coming soon/)
  assert.match(enabled, /<p>Campus Bot turns your notes into practice questions\.<\/p>/)
  assert.doesNotMatch(enabled, /courses without study materials/, 'the card says what Campus Bot does, not which courses it opens for')
}))

test('academic identity owns a full-width band outside the bounded course/action workspace', async () => fixture(async f => {
  const tree = await f.page(), shell = tree.props.children[1]
  assert.equal(shell.type.name, 'StudentPage', 'the shared Student App root owns the page')
  const identity = shell.props.band
  const band = identity.type(identity.props)
  assert.equal(band.type, 'header', 'the identity header is the band, not enclosed by the workspace')
  assert.equal(band.props.className, 'dashboard-identity student-enter')
  const inner = band.props.children[1]
  assert.ok(inner.props.className.split(' ').includes('student-workspace'), 'only the inner academic content is constrained')
  assert.equal(shell.props.workspaceClassName, 'dashboard-workspace')
  const [quiz, offer, notice, next, primary, supporting] = shell.props.children
  assert.equal(quiz.type.name, 'QuizCard', 'the isolated orientation card precedes study actions')
  assert.equal(offer, false, 'no free access card unless the database gives one')
  assert.equal(notice.type.name, 'AccessNotice', 'the plan notice leads the workspace')
  assert.ok(!next, 'no Continue card before the student has started')
  assert.equal(primary.type.name, 'PrimaryCards')
  assert.equal(supporting.type.name, 'SupportingActions')
  const html = await f.html()
  assert.match(html, /class="student-page-root" data-student-app="true"><header class="dashboard-identity/)
  assert.match(html, /class="student-workspace student-page-workspace dashboard-workspace"/)
}))

// What the database offers: a claim now ends when the claim closes, at the end of 20 December (Lagos).
const MONTH = { endsAt: END, closesAt: END }
const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const offerCard = html => html.match(/<section aria-labelledby="free-month-title" class="dashboard-offer student-enter" data-free-month="offer">[\s\S]*?<\/section>/)[0]

test('a student who can claim free access sees one card at the top of the Dashboard: "Free until {day}", one line and the button', async () => fixture(async f => {
  f.state.plan = planRead({ free_month: MONTH })
  f.state.revision = 7
  f.state.current.courses = [mappedCourse(0, 'ready')]
  const tree = await f.page(), shell = tree.props.children[1]
  const [, offer, notice] = shell.props.children
  assert.equal(offer.type.name, 'FreeMonthCard')
  // endsOn: the last Lagos day the end covers, not the 21st its midnight falls on. closesInMs: 20 Dec 23:00 UTC less the
  // database's now, 27 Oct 09:00.
  assert.deepEqual(offer.props, { continuityToken: 'page-token', profileRevision: 7, endsOn: '20 December',
    closesInMs: (54 * 24 + 14) * 3_600_000 },
    'bound to the page token, the profile revision the page read and the last day the database gave')
  assert.equal(notice.type.name, 'AccessNotice', 'and nothing between it and the plan notice')
  assert.deepEqual(f.state.planReads, [{ freeMonth: true }], 'the page asks whether this student can claim now')
  const html = await f.html()
  const card = offerCard(html)
  assert.equal(words(card), 'Free until 20 December Full access to your courses and Campus Bot. Get free access')
  assert.match(card, /<h2 id="free-month-title" class="dashboard-offer-title">Free until 20 December<\/h2>/, 'the title carries the day')
  assert.equal((card.match(/<button\b/g) || []).length, 1)
  assert.ok(html.indexOf('data-free-month="offer"') < html.indexOf('my-courses-title'), 'above every other card')
  assert.equal((html.match(/data-free-month=/g) || []).length, 1, 'offered once: no banner, tag or second card')
  assert.equal((html.match(/20 December/g) || []).length, 1, 'the day is said once, in the title')
  assert.doesNotMatch(html, /Early Access|Free pass|Get your free pass|21 Dec|data-access-notice/,
    'no pass beside it, and never the 21st')
}))

test('free access is offered by the database clock: on 1 December and on its last morning the card reads the same day', async () => fixture(async f => {
  f.state.revision = 7
  // 1 Dec, 09:00 Lagos: the claim closes in 19 days and 15 hours. 20 Dec, 11:00 Lagos: in 13 hours.
  for (const [now, closesInMs] of [['2026-12-01T08:00:00.000Z', 1_695_600_000], ['2026-12-20T10:00:00.000Z', 13 * 3_600_000]]) {
    f.state.plan = planRead({ now, free_month: MONTH })
    const [, offer] = (await f.page()).props.children[1].props.children
    assert.deepEqual(offer.props, { continuityToken: 'page-token', profileRevision: 7, endsOn: '20 December', closesInMs }, now)
    assert.equal(words(offerCard(await f.html())), 'Free until 20 December Full access to your courses and Campus Bot. Get free access', now)
  }
}))

test('no free access card when the database offers none, the revision cannot be read, or the plan cannot be read', async () => fixture(async f => {
  const offered = async () => (await f.page()).props.children[1].props.children[1]
  f.state.plan = planRead()
  assert.equal(await offered(), false)
  f.state.plan = planRead({ free_month: MONTH })
  f.state.revision = null
  assert.equal(await offered(), false, 'free access must be bound to the courses the student saw (D7)')
  f.state.revision = 7
  f.state.plan = { status: 'unavailable' }
  assert.equal(await offered(), false)
  assert.doesNotMatch(await f.html(), /Free until|free access|data-free-month/i)
}))

// Free access as the database reports it once claimed: running until `endsAt`, read at the database's clock `now`.
const running = (endsAt, now = NOW) => planRead({ now, tier: 'full', access: { source: 'early_access', ends_at: endsAt },
  trial: { status: 'not-offered', policy: null, starts_at: null, ends_at: null, available_from: null },
  early_access: { status: 'active', starts_at: hoursFromNow(-24), ends_at: endsAt, enrollment_closes_at: null } })

// The identity card's Plan field has only its label and name, or is absent; and the notice.
const planOf = html => {
  assert.doesNotMatch(html, /Expires/, 'no expiry line anywhere on the Dashboard')
  const field = html.match(/<div class="dashboard-plan">([\s\S]*?)<\/div>/)?.[1]
  if (field === undefined) return null
  const value = field.match(/^<dt>Plan<\/dt><dd>([^<]*)<\/dd>$/)
  assert.ok(value, 'Plan has only its label and one value')
  return value[1]
}
const noticeOf = html => { const notice = html.match(/<div data-access-notice="access-ending">[\s\S]*?<\/div><\/div><\/div>/)
  return notice ? words(notice[0]) : null }

test('owner, 6 Dec 2026: running free access is the Plan field after Semester, as Early Access, with nothing beside the name; 7 days before its end a notice adds View plans', async () => fixture(async f => {
  // A claim made under the old rule keeps its own end, which is not at a Lagos midnight (D2).
  f.state.plan = running(hoursFromNow(24 * 20))
  let html = await f.html()
  assert.equal(planOf(html), 'Early Access')
  assert.match(html, /<div><dt>Semester<\/dt><dd>First Semester<\/dd><\/div><div class="dashboard-plan">/, 'the field after Semester')
  assert.match(html, /<p class="dashboard-eyebrow">University of Lagos<\/p><h1 class="dashboard-greeting">Hi, Ọlá<\/h1><\/div>/,
    'no "Free until" tag beside the name')
  assert.ok(html.indexOf('dashboard-plan') < html.indexOf('dashboard-workspace'), 'in the identity band, above the workspace')
  // Rule 2's one exception: the name is said once, by the field, and the page says nothing else about it yet.
  assert.equal((html.match(/Early Access/gi) || []).length, 1, 'named once, by the field')
  assert.doesNotMatch(html, /dashboard-tag|data-free-month|Free until|free access|data-access-notice|Get free access|free month/i,
    'no tag, no offer and no notice yet')
  // Seven days and an hour before the end: still the field only.
  f.state.plan = running(hoursFromNow(24 * 7 + 1))
  assert.equal(noticeOf(await f.html()), null)
  // Within the last 7 days, by the database's clock: the notice says when it ends and offers the plans; the field stays.
  for (const hours of [24 * 7, 24 * 3, 11]) {
    f.state.plan = running(hoursFromNow(hours))
    html = await f.html()
    const end = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short',
      year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(hoursFromNow(hours)))
    assert.equal(noticeOf(html), `Your free access ends ${end}. After that, only GST courses stay free. View plans`, `${hours} h`)
    assert.match(html, /<a [^>]*href="\/access"[^>]*>View plans<\/a>/, `${hours} h: View plans opens Plan & Access`)
    assert.equal(planOf(html), 'Early Access', `${hours} h: the field stays`)
    assert.equal((html.match(/Early Access/gi) || []).length, 1, `${hours} h: the notice says "free access", in a sentence`)
  }
  // Once it has ended, the plan is Free and the Dashboard says nothing more about it (Plan & Access does, once).
  f.state.plan = planRead({ trial: { status: 'not-offered', policy: null, starts_at: null, ends_at: null, available_from: null },
    early_access: { status: 'ended', starts_at: hoursFromNow(-24 * 31), ends_at: hoursFromNow(-1), enrollment_closes_at: null } })
  html = await f.html()
  assert.equal(planOf(html), 'Free')
  assert.doesNotMatch(html, /Free until|free access|Early Access|data-free-month|data-access-notice/i)
}))

test('free access to the end of 20 December: the Plan field stays Early Access; from 14 December the notice names the end day', async () => fixture(async f => {
  // 1 Dec, and a moment more than 7 days before the end (13 Dec, 23:59:59.999 Lagos): the field only.
  for (const now of ['2026-12-01T08:00:00.000Z', '2026-12-13T22:59:59.999Z']) {
    f.state.plan = running(END, now)
    const html = await f.html()
    assert.equal(planOf(html), 'Early Access', now)
    assert.doesNotMatch(html, /data-access-notice|21 Dec/, now)
  }
  // From the start of 14 December (Lagos), exactly 7 days before the end, to the eve of its last day: the end day.
  for (const now of ['2026-12-13T23:00:00.000Z', '2026-12-17T08:00:00.000Z', '2026-12-19T22:59:59.999Z']) {
    f.state.plan = running(END, now)
    const html = await f.html()
    assert.equal(noticeOf(html), 'Your free access ends at the end of Sun, 20 Dec 2026. After that, only GST courses stay free. View plans', now)
    assert.equal(planOf(html), 'Early Access', now)
    assert.doesNotMatch(html, /21 Dec|00:00/, now)
  }
  // On its last Lagos day, to its end, by the database's clock: "at midnight tonight", which never reads as the 21st.
  for (const now of ['2026-12-19T23:00:00.000Z', '2026-12-20T11:00:00.000Z', '2026-12-20T22:59:59.999Z']) {
    f.state.plan = running(END, now)
    const html = await f.html()
    assert.equal(noticeOf(html), 'Your free access ends at midnight tonight. After that, only GST courses stay free. View plans', now)
    assert.equal(planOf(html), 'Early Access', now)
    assert.doesNotMatch(html, /21 Dec|00:00/, now)
  }
  // At its end the database reports it ended and offers nothing: the Dashboard says nothing about it.
  f.state.plan = planRead({ now: '2026-12-20T23:00:00.000Z',
    trial: { status: 'not-offered', policy: null, starts_at: null, ends_at: null, available_from: null },
    early_access: { status: 'ended', starts_at: hoursFromNow(-24), ends_at: END, enrollment_closes_at: null } })
  assert.doesNotMatch(await f.html(), /Free until|free access|data-free-month|data-access-notice/i)
}))

test('owner item D7: a student who tapped Not now still has the offer card; the 7-day window is the Dashboard\'s alone', async () => fixture(async f => {
  f.state.plan = planRead({ free_month: MONTH })
  const html = await f.html()
  assert.ok(offerCard(html), 'the card stays while the database says this student can claim')
  assert.equal(planOf(html), 'Free', 'Free, with no day, before free access runs')
  assert.doesNotMatch(html, /Early Access/, 'the offer never names it')
  // My Courses keeps the database's notice window (12 hours) and its own action: only the Dashboard is 7 days ahead.
  const { accessNotice } = require(path.join(root, 'lib/entitlements/presentation.ts'))
  const plan = running(END, '2026-12-17T08:00:00.000Z').entitlement
  assert.equal(accessNotice(plan), null)
  assert.equal(accessNotice(plan, { freeAccessDays: 7 }).action, 'View plans')
}))

// A paid plan as the database reports it: our order (`paid`) and the grant running now (`access`). The First Semester ends
// at the end of 8 March 2027 (Lagos), the exclusive midnight after it; a Second Semester, when set, at the end of 1 August.
const FIRST_END = '2027-03-08T23:00:00+00:00'
const SECOND_END = '2027-08-01T23:00:00+00:00'
const paidPlan = (tier, period, { secondEndsAt = null } = {}) => planRead({ tier: 'full', access: { source: 'paid', ends_at: FIRST_END },
  trial: { status: 'not-offered', policy: null, starts_at: null, ends_at: null, available_from: null },
  paid: { plan: `${tier}_${period}`, tier, period, order_id: '3f2c9a1b-7d00-4000-8000-000000000001', amount_kobo: 400000,
    paid_at: hoursFromNow(-24), first_ends_at: FIRST_END, second_starts_at: period === 'session' ? FIRST_END : null,
    second_ends_at: secondEndsAt, term_session_label: '2026/2027' } })
// A free pass running until `endsAt`: no full access, the pass active.
const pass = endsAt => planRead({ trial: { status: 'active', policy: 'discovery', starts_at: hoursFromNow(-1), ends_at: endsAt,
  available_from: null } })

test('owner, 6 Dec 2026: every student\'s Plan field names only their plan; testers and operator grants have none', async () => fixture(async f => {
  const ended = { status: 'ended', policy: 'discovery', starts_at: hoursFromNow(-80), ends_at: hoursFromNow(-8), available_from: null }
  for (const [name, plan, expected] of [
    ['free access', running(END), 'Early Access'],
    ['Standard', paidPlan('standard', 'semester'), 'Standard'],
    ['Plus', paidPlan('plus', 'semester'), 'Plus'],
    // Session plans show their tier whether or not the Second Semester's dates are set.
    ['Plus Session', paidPlan('plus', 'session', { secondEndsAt: SECOND_END }), 'Plus'],
    ['Standard Session, Second Semester not set', paidPlan('standard', 'session'), 'Standard'],
    // The free pass has the same name regardless of when it ends.
    ['free pass', pass('2026-10-29T23:30:00.000Z'), 'Free pass'],
    ['free pass ending at Lagos midnight', pass('2026-10-29T23:00:00.000Z'), 'Free pass'],
    // Without other access, the plan is Free: before a free pass, after one, and before or after free access.
    ['no access', planRead(), 'Free'],
    ['free pass ended', planRead({ trial: ended }), 'Free'],
    ['free pass not started', planRead({ trial: { status: 'available', policy: 'discovery', starts_at: null, ends_at: null,
      available_from: null } }), 'Free'],
    // Not plans: a tester account and an operator's grant.
    ['tester', planRead({ tier: 'full', access: { source: 'tester', ends_at: hoursFromNow(24 * 20) } }), null],
    ['operator grant', planRead({ tier: 'full', access: { source: 'manual', ends_at: hoursFromNow(24 * 20) } }), null],
    // Full access the summary cannot name is never called Free: a seven-day trial from before the free pass, and a
    // paid grant without its order. Nor is a plan that could not be read.
    ['seven-day trial', planRead({ tier: 'full', access: { source: 'trial', ends_at: hoursFromNow(24 * 3) } }), null],
    ['paid grant without its order', planRead({ tier: 'full', access: { source: 'paid', ends_at: FIRST_END } }), null],
    ['plan unreadable', { status: 'unavailable' }, null],
  ]) {
    f.state.plan = plan
    const html = await f.html()
    assert.equal(planOf(html), expected, name)
    assert.match(html, new RegExp(`class="dashboard-record" data-can-change="${name === 'tester'}" data-plan="${expected !== null}">`), name)
    assert.doesNotMatch(html, /dashboard-tag|Free until/, `${name}: no tag`)
    // Rule 2's one exception: "Early Access" only as the plan's name, in the field, and only for free access.
    assert.equal((html.match(/Early Access/gi) || []).length, name === 'free access' ? 1 : 0, name)
  }
  // Only what the page already read: one plan read per render, and the card itself reads nothing.
  f.state.planReads = []
  await f.html()
  assert.deepEqual(f.state.planReads, [{ freeMonth: true }])
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'components/dashboard/StudentIdentity.tsx'), 'utf8'),
    /\basync\b|\bawait\b|supabase|rpc\(|fetch\(|entitlements\/server/)
}))

test('owner, 6 Dec 2026: with the Plan field the identity card is two rows of two on phones and one row from tablet up', () => {
  const PLAN = '.dashboard-record[data-plan="true"] .dashboard-record-fields'
  for (const width of [360, 390]) {
    assert.equal(cssAt('.dashboard-record-fields', 'grid-template-columns', width), 'repeat(2,minmax(0,1fr))', `${width}px`)
    assert.equal(cssAt('.dashboard-record-fields .dashboard-department', 'grid-column', width), '1 / -1',
      `${width}px: without a plan the department has a row of its own`)
    assert.equal(cssAt(`${PLAN} .dashboard-department`, 'grid-column', width), 'auto', `${width}px: with it, two by two`)
    assert.equal(cssAt(`${PLAN} > div:nth-child(2)`, 'border-bottom', width), '1px solid var(--student-border)', `${width}px`)
  }
  for (const width of [768, 1199, 1280]) {
    assert.equal(cssAt('.dashboard-record-fields', 'grid-template-columns', width), 'minmax(0,1.6fr) minmax(0,.65fr) minmax(0,1fr)',
      `${width}px: one row`)
    assert.equal(cssAt(PLAN, 'grid-template-columns', width), 'minmax(0,1.6fr) minmax(0,.65fr) minmax(0,1fr) minmax(0,1fr)',
      `${width}px: the Plan field a fourth column`)
    assert.equal(cssAt('.dashboard-record-fields .dashboard-department', 'grid-column', width), 'auto', `${width}px`)
    assert.equal(cssAt(`${PLAN} > div:nth-child(2)`, 'border-bottom', width), '0', `${width}px`)
  }
  // The greeting sits above the record on a tablet, so the row has the band's width, and beside it on a desktop.
  assert.equal(cssAt('.dashboard-identity-layout', 'grid-template-columns', 768), undefined)
  assert.equal(cssAt('.dashboard-identity-layout', 'grid-template-columns', 1280), 'minmax(0,max-content) minmax(0,1fr)')
  // The quiz card keeps the width of one column of the study cards below it, never the page's.
  assert.equal(cssAt('.dashboard-workspace > [data-orientation-card]', 'width', 390), undefined, 'the card\'s width on a phone')
  for (const [width, gap] of [[768, '20px'], [1280, '32px']]) {
    assert.equal(cssAt('.dashboard-primary-grid', 'gap', width), gap, `${width}px`)
    assert.equal(cssAt('.dashboard-workspace > [data-orientation-card]', 'width', width), `calc((100% - ${gap}) / 2)`, `${width}px`)
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'styles/student-app.css'), 'utf8'), /\.dashboard-tag|\.dashboard-greeting-row/)
})

test('Courses and material retains personal Bookmarks first and quiet icon-led help/account destinations', async () => fixture(async f => {
  const html = await f.html()
  const material = html.match(/<section aria-labelledby="material-title"[\s\S]*?<\/section>/)?.[0]
  assert.ok(material)
  assert.match(material, />Courses and material<\/h2>/)
  assert.deepEqual([...material.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(match => match[1]),
    ['/bookmarks', '/courses', '/materials'])
  assert.deepEqual([...material.matchAll(/<h3>(.*?)<\/h3>/g)].map(match => match[1]),
    ['Bookmarks', 'All Courses', 'Ask for specific material'])
  assert.doesNotMatch(material, /<p\b/, 'each card is its name and its action, with no sentence between')
  assert.match(material, /dashboard-bookmark-card/)
  const utilities = html.match(/<section aria-labelledby="utilities-title"[\s\S]*?<\/section>/)?.[0]
  assert.ok(utilities)
  assert.deepEqual([...utilities.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(match => match[1]),
    ['/tutors', '/contact', '/account'])
  assert.equal((utilities.match(/class="[^"]*dashboard-utility-icon"/g) || []).length, 3)
  assert.doesNotMatch(utilities, /dashboard-utility-arrow|lucide-arrow-right/)
  assert.match(utilities, /<h3>Tutor waitlist<\/h3>/)
  assert.doesNotMatch(utilities, /Sign out|Log out|Logout|<button/)
}))

test('Dashboard actions stay arrow-free with their labels, destinations and keyboard focus families intact', async () => fixture(async f => {
  // A student with courses: an empty list has no View your courses (below).
  f.state.current.courses = [mappedCourse(0, 'ready')]
  const html = await f.html()
  const actions = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, attributes]) => /class="[^"]*\bdashboard-(?:course-file|practice-action|material-card|utility-row)\b/.test(attributes))
  const expected = [
    ['/my-courses', 'View your courses', 'card'], ['/my-courses', 'Choose a course', 'control'],
    ['/bookmarks', 'Open bookmarks', 'card'], ['/courses', 'Browse all courses', 'card'],
    ['/materials', 'Tell us what you need', 'card'], ['/tutors', 'Tutor waitlist', 'row'],
    ['/contact', 'Contact &amp; Support', 'row'], ['/account', 'Profile', 'row'],
  ]
  assert.equal(actions.length, expected.length)
  for (const [index, [href, label, focus]] of expected.entries()) {
    const [, attributes, body] = actions[index]
    assert.ok(attributes.includes(`href="${href}"`), href)
    assert.ok(attributes.includes(`student-focus-${focus}`), `${label}: keyboard focus`)
    assert.ok(body.includes(label), label)
    assert.doesNotMatch(body, /lucide-[\w-]*(?:arrow|chevron|move)[\w-]*right|[→⇒➜⟶➡›»]/i)
    if (focus === 'row') {
      assert.equal((body.match(/<svg\b/g) || []).length, 1, `${label}: retain the meaningful leading icon only`)
      assert.match(body, /dashboard-utility-icon/)
    }
  }
}))

test('server guards redirect absent sessions or incomplete names and keep failures private', async () => fixture(async f => {
  f.state.context = null
  await assert.rejects(f.page, /redirect:\/login\?next=%2Fdashboard/)
  assert.equal(f.state.profileReads, 0)
  assert.equal(f.state.courseReads, 0)
  f.state.context = { user: { id: 'student' }, sessionId: 'session' }
  f.state.profile = { status: 'incomplete', firstName: null, options: {} }
  await assert.rejects(f.page, /redirect:\/profile-selection/)
  f.state.failure = true
  const html = await f.html()
  assert.match(html, /complete your request right now/)
  assert.doesNotMatch(html, /private provider details|Hi, Ọlá/)
  // A profile that can't be shown: the way to the team is the page by its name.
  f.state.failure = false
  f.state.profile = { status: 'invariant-failure' }
  const broken = await f.html()
  assert.match(broken, /complete your request right now/)
  assert.match(broken, /<a[^>]*href="\/contact"[^>]*>Contact &amp; Support<\/a>/)
  assert.doesNotMatch(broken, /Contact support|Hi, Ọlá/)
}))

const shelf = index => ({ slug: `course-${index}`, contentKey: `course-${index}`, code: `SHELF${index}`, title: `Shelf ${index}` })
const shelved = index => ({ state: 'shelved', repositoryCourseId: `repository-${index}`, contentKey: `course-${index}`,
  isShared: false, route: { slug: `course-${index}`, href: `/courses/course-${index}`, course: shelf(index) } })
const unshelved = index => ({ state: 'unshelved-repository', repositoryCourseId: `repository-${index}`,
  contentKey: `provisioned-${index}`, isShared: null })
const study = flags => ({ notes: false, theory: false, cbtPractice: false, overview: true, ...flags })
// `unshelved` carries ready study content with no route; `overview-only` has a route with nothing to study.
const mappedCourse = (index, state) => ({ institutionalCourseId: `course-${index}`, code: `COURSE${index}`,
  title: `Course ${index} title`, isFree: false, applicability: [],
  repository: state === 'not-built' ? { state: 'unlinked' } : state === 'unshelved' ? unshelved(index) : shelved(index),
  content: state === 'ready' || state === 'unshelved' ? { state: 'ready', study: study({ notes: true, cbtPractice: true }) }
    : state === 'not-built' ? { state, reason: 'unlinked' }
      : state === 'locked' ? { state: 'locked' }
        : state === 'overview-only' ? { state: 'no-published-learning', study: study({}) }
          : { state: 'temporarily-unavailable', reason: 'publication-read-failed' } })
const courseCard = html => html.match(/<(a|section)\b[^>]*class="dashboard-course-file\b[^"]*"[^>]*>[\s\S]*?<\/\1>/)?.[0]
const items = html => [...(courseCard(html) ?? '').matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => match[1])
const continueCard = html => html.match(/<a\b[^>]*class="dashboard-continue[^>]*>([\s\S]*?)<\/a>/)?.[0]
const FIGURES = /practised|Last score|\d+ of \d+|progress|completion|streak|%/i
const started = (f, courses) => { f.state.progress = { ...f.state.progress, courses: new Map(courses) } }
const minutesFromNow = minutes => new Date(Date.parse(NOW) + minutes * 60_000).toISOString()


test('day-one course file shows seven courses and three ready without listing identities or figures', async () => fixture(async f => {
  f.state.current.courses = ['ready', 'ready', 'ready', 'locked', 'not-built', 'unshelved', 'overview-only']
    .map((state, index) => mappedCourse(index, state))
  f.state.current.cbtBankSizes = new Map([['course-0', 12]])
  const html = await f.html(), card = courseCard(html)
  assert.ok(card)
  assert.match(card, /^<a\b[^>]*href="\/my-courses"/)
  assert.match(card, /class="dashboard-file-tab">7 courses · 3 ready to study<\/span>/)
  assert.match(card, /<h2 id="my-courses-title">My Courses<\/h2>/)
  assert.doesNotMatch(card, /Your semester, in one place/)
  assert.match(card, />View your courses<\/span>/)
  assert.doesNotMatch(card, /dashboard-file-index|Overview|Notes|CBT practice|Theory/, 'no list of study families: it would read the same for every student')
  assert.equal((card.match(/<a\b/g) || []).length, 1, 'the whole card is one target')
  assert.doesNotMatch(card, /<ul\b|<li\b|<button\b|Available study materials vary by course/)
  assert.doesNotMatch(html, /COURSE\d|Course \d title|This semester|Your courses ·/)
  assert.doesNotMatch(card, FIGURES, 'bank sizes do not produce progress')
  assert.equal(continueCard(html), undefined)
}))

test('course-file tab derives readiness from actionable courses and handles singular and none ready', async () => fixture(async f => {
  for (const [states, expected] of [
    [['ready'], '1 course · 1 ready to study'],
    [['locked', 'not-built', 'unshelved', 'overview-only', 'unavailable', 'not-built', 'locked'], '7 courses'],
    [['not-built'], '1 course'],
  ]) {
    f.state.current.courses = states.map((state, index) => mappedCourse(index, state))
    const card = courseCard(await f.html())
    assert.ok(card.includes(`class="dashboard-file-tab">${expected}</span>`), expected)
    assert.doesNotMatch(card, /0 ready|COURSE\d|Course \d title|Study materials are not available/)
  }
}))

test('sprint plan 23 Oct item 2: after a graded attempt, a Continue card and that course\'s own progress', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready'), mappedCourse(1, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-0', 40], ['course-1', 25]])
  f.state.progress = { ...f.state.progress, latest: { courseId: 'repository-0', contentKey: 'course-0' } }
  started(f, [['repository-0', { practised: 10, lastScore: { score: 6, total: 10 } }]])
  const html = await f.html()
  const next = continueCard(html)
  assert.match(next, /href="\/courses\/course-0#cbtPractice"/, 'practice continues from the course\'s topic list')
  assert.match(next, /data-continue="continue"/)
  assert.match(next, />Continue practising COURSE0</)
  assert.match(next, />Course 0 title</)
  assert.ok(html.indexOf('dashboard-continue') < html.indexOf('my-courses-title'), 'the Continue card comes first')
  assert.doesNotMatch(courseCard(html), FIGURES)
}))

test('sprint plan 23 Oct item 2: an open attempt comes first, with the time it has left', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready'), mappedCourse(1, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-0', 40], ['course-1', 25]])
  f.state.progress = { ...f.state.progress, open: { courseId: 'repository-1', contentKey: 'course-1',
    deadlineAt: minutesFromNow(11.5) }, latest: { courseId: 'repository-0', contentKey: 'course-0' } }
  // The open attempt's course has no graded attempt yet, so the database sends no figures for it.
  started(f, [['repository-0', { practised: 10, lastScore: { score: 6, total: 10 } }]])
  const html = await f.html()
  const next = continueCard(html)
  assert.match(next, /data-continue="resume"/)
  assert.match(next, /href="\/courses\/course-1\/quiz"/)
  assert.match(next, />Resume your exam: COURSE1, 11 min left</, 'an open exam is never called practice')
  assert.equal((html.match(/class="dashboard-continue /g) || []).length, 1, 'one next step only')
  assert.doesNotMatch(courseCard(html), FIGURES)
  for (const [minutes, text] of [[60, '1 hr left'], [95, '1 hr 35 min left'], [0.2, 'less than a minute left']]) {
    f.state.progress = { ...f.state.progress, open: { ...f.state.progress.open, deadlineAt: minutesFromNow(minutes) } }
    assert.match(continueCard(await f.html()), new RegExp(`>Resume your exam: COURSE1, ${text}<`))
  }
  f.state.progress = { ...f.state.progress, open: { ...f.state.progress.open, deadlineAt: NOW } }
  assert.match(continueCard(await f.html()), />Continue practising COURSE0</, 'an attempt whose time is up is never offered')
}))

test('launch batch 4, item 2: the Dashboard rounds the time left down, as the exam\'s resume card does, so both say 29 minutes',
  async () => fixture(async f => {
    f.state.current.courses = [mappedCourse(0, 'ready')]
    f.state.current.cbtBankSizes = new Map([['course-0', 40]])
    const React = require('react')
    const { renderToStaticMarkup } = require('react-dom/server')
    const { wholeMinutesLeft } = require('../../lib/practice/contract.ts')
    const { ResumeScreen } = require('../courses/[slug]/quiz/ResumeScreen.tsx')
    // The resume card, as the quiz page renders it for the same exam at the same instant (the minutes from the same helper).
    const resumeCard = minutesLeft => renderToStaticMarkup(React.createElement(ResumeScreen, { courseCode: 'COURSE0',
      courseTitle: 'Course 0 title', courseHref: '/courses/course-0', repositoryOnly: false, answered: 3, total: 50,
      minutesLeft, opening: false, error: null, onContinue() {}, onRetry() {} })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    for (const [minutes, dashboard, resume] of [[29.5, '29 min left', '29 minutes left'], [29.99, '29 min left', '29 minutes left'],
      [30, '30 min left', '30 minutes left'], [1, '1 min left', '1 minute left'],
      [0.5, 'less than a minute left', 'less than a minute left']]) {
      const deadlineAt = minutesFromNow(minutes)
      f.state.progress = { ...f.state.progress, open: { courseId: 'repository-0', contentKey: 'course-0', deadlineAt } }
      assert.match(continueCard(await f.html()), new RegExp(`>Resume your exam: COURSE0, ${dashboard}<`), `${minutes} minutes`)
      assert.match(resumeCard(wholeMinutesLeft(deadlineAt, NOW)), new RegExp(`3 of 50 answered · ${resume}`), `${minutes} minutes`)
    }
  }))

test('instant feedback: an open attempt is resumed with no clock, and picks show as practised before any score', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready'), mappedCourse(1, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-0', 40], ['course-1', 25]])
  f.state.progress = { ...f.state.progress, open: { courseId: 'repository-1', contentKey: 'course-1',
    deadlineAt: minutesFromNow(170), mode: 'instant' } }
  started(f, [['repository-1', { practised: 3, lastScore: null }]])
  const next = continueCard(await f.html())
  assert.match(next, />Resume practice: COURSE1</)
  assert.doesNotMatch(next, /(min|hr) left/, 'instant feedback shows no clock')
  const { formatCourseProgress } = require('../../lib/dashboard/home-courses.ts')
  assert.equal(formatCourseProgress({ practised: 3, total: 25, lastScore: null }), '3 of 25 questions practised')
  assert.equal(formatCourseProgress({ practised: 3, total: 25, lastScore: { score: 2, total: 3 } }),
    '3 of 25 questions practised · Last score 2 of 3 correct')
}))


test('the course file stays identical after a graded GST111 attempt while Continue appears', async () => fixture(async f => {
  const gst = { ...mappedCourse(0, 'ready'), code: 'GST111', title: 'Use of English',
    repository: { ...shelved(0), contentKey: 'use-of-english', route: { href: '/courses/use-of-english',
      course: { slug: 'use-of-english', contentKey: 'use-of-english', code: 'GST111', title: 'Use of English' } } } }
  f.state.current.courses = [gst, ...['ready', 'ready', 'locked', 'not-built', 'unshelved', 'overview-only']
    .map((state, index) => mappedCourse(index + 1, state))]
  f.state.current.cbtBankSizes = new Map([['course-0', 12]])
  const before = courseCard(await f.html())
  f.state.progress = { ...f.state.progress, latest: { courseId: 'repository-0', contentKey: 'use-of-english' } }
  started(f, [['repository-0', { practised: 8, lastScore: { score: 6, total: 8 } }]])
  const html = await f.html()
  assert.equal(courseCard(html), before)
  assert.match(continueCard(html), />Continue practising GST111</)
  assert.match(continueCard(html), /href="\/courses\/use-of-english#cbtPractice"/)
  assert.doesNotMatch(courseCard(html), /GST111|Use of English/)
  assert.doesNotMatch(html, /questions? practised|Last score/)
}))


test('a course without a countable bank has no figures on home and a locked course offers no Continue', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'overview-only'), mappedCourse(1, 'locked'), mappedCourse(2, 'ready')]
  f.state.current.cbtBankSizes = new Map()
  started(f, [['repository-1', { practised: 3, lastScore: { score: 2, total: 3 } }],
    ['repository-2', { practised: 1, lastScore: { score: 1, total: 1 } }]])
  f.state.progress = { ...f.state.progress, latest: { courseId: 'repository-1', contentKey: 'course-1' } }
  const html = await f.html()
  assert.match(courseCard(html), />3 courses · 1 ready to study</)
  assert.doesNotMatch(courseCard(html), FIGURES)
  assert.equal(continueCard(html), undefined, 'no Continue card into a course the plan now locks')
}))

test('owner content rule: Continue never points at a course that no longer offers practice; an open attempt still resumes', async () => fixture(async f => {
  // Course 0's practice questions were withdrawn: it still opens (its overview), but it has no bank to practise.
  f.state.current.courses = [mappedCourse(0, 'overview-only'), mappedCourse(1, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-1', 25]])
  started(f, [['repository-0', { practised: 10, lastScore: { score: 6, total: 10 } }]])
  f.state.progress = { ...f.state.progress, latest: { courseId: 'repository-0', contentKey: 'course-0' } }
  assert.equal(continueCard(await f.html()), undefined, 'no Continue card into a course with no practice')
  // The same course on a list where it still has a bank is offered as before.
  f.state.current.courses = [mappedCourse(0, 'ready'), mappedCourse(1, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-0', 40], ['course-1', 25]])
  assert.match(continueCard(await f.html()), />Continue practising COURSE0</)
  // An attempt left open in a course with no practice now is still resumed: the practice page finishes it.
  f.state.current.courses = [mappedCourse(0, 'overview-only'), mappedCourse(1, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-1', 25]])
  f.state.progress = { ...f.state.progress, open: { courseId: 'repository-0', contentKey: 'course-0',
    deadlineAt: minutesFromNow(20) } }
  const resume = continueCard(await f.html())
  assert.match(resume, /data-continue="resume"/)
  assert.match(resume, /href="\/courses\/course-0\/quiz"/)
  assert.match(resume, />Resume your exam: COURSE0, 20 min left</)
}))

test('sprint plan 23 Oct item 2: an unavailable or signed-out practice read shows the day-one list, never guessed figures', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-0', 40]])
  for (const status of ['unavailable', 'signed-out']) {
    f.state.progress = { status }
    const html = await f.html()
    assert.match(courseCard(html), />1 course · 1 ready to study</)
    assert.doesNotMatch(html, /Resume practice|Resume your exam|Resume exam|Continue practising|practised|Last score/)
  }
}))

test('sprint plan 23 Oct item 2: an attempt in a course off the shelf offers no Continue card', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready')]
  f.state.progress = { ...f.state.progress, open: { courseId: 'repository-x', contentKey: 'not-on-the-shelf',
    deadlineAt: minutesFromNow(20) }, latest: { courseId: 'repository-y', contentKey: 'also-not-on-the-shelf' } }
  assert.equal(continueCard(await f.html()), undefined)
  assert.deepEqual(f.state.slugReads, [], 'nothing is read for a course with no course page')
}))

test('owner decision D5 (25 Nov 2026): an open attempt off the student\'s list is named by its catalogue code, never the course list\'s', async () => fixture(async f => {
  f.state.current.courses = [mappedCourse(0, 'ready')]
  f.state.current.cbtBankSizes = new Map([['course-0', 40]])
  // An exam left open in LAG-BUA210, which the course list calls BUA210.
  f.state.progress = { ...f.state.progress, open: { courseId: 'repository-lag-bua210', contentKey: 'business-mathematics',
    deadlineAt: minutesFromNow(20) } }
  f.state.bySlug = () => ({ status: 'ok', learning: null, practice: null, course: { ...mappedCourse(9, 'ready'),
    code: 'LAG-BUA210', title: 'Business Mathematics', repository: { ...shelved(9), repositoryCourseId: 'repository-lag-bua210' } } })
  const resume = continueCard(await f.html())
  assert.match(resume, />Resume your exam: LAG-BUA210, 20 min left</)
  assert.match(resume, />Business Mathematics</)
  assert.match(resume, /href="\/courses\/business-mathematics\/quiz"/)
  assert.deepEqual(f.state.slugReads, [['business-mathematics', { readRepositoryOnly: false }]])
  // Without its catalogue course the card names no course at all.
  for (const read of [{ status: 'unavailable' }, { status: 'repository-only', course: {}, learning: null, practice: null }]) {
    f.state.bySlug = () => read
    const html = await f.html()
    assert.equal(continueCard(html), undefined, read.status)
    assert.doesNotMatch(html, /BUA210/)
  }
  // A course on the student's list is named by its own row, with no further read.
  f.state.slugReads = []
  f.state.progress = { ...f.state.progress, open: { courseId: 'repository-0', contentKey: 'course-0', deadlineAt: minutesFromNow(20) } }
  assert.match(continueCard(await f.html()), />Resume your exam: COURSE0, 20 min left</)
  assert.deepEqual(f.state.slugReads, [])
}))

test('sprint plan 23 Oct item 2: empty, unavailable and changed selections list no courses and no figures', async () => fixture(async f => {
  assert.match(courseCard(await f.html()), /Your courses are not available yet\./)
  assert.doesNotMatch(courseCard(await f.html()), /0 courses|ready to study/)
  assert.equal(items(await f.html()).length, 0)
  // Earlier practice in a real shelf course (GST111, Use of English), which the static shelf would otherwise resolve.
  const GST111 = { courseId: '40000000-0000-4000-8000-000000000008', contentKey: 'use-of-english' }
  started(f, [[GST111.courseId, { practised: 3, lastScore: { score: 2, total: 3 } }]])
  f.state.progress = { ...f.state.progress, latest: GST111 }
  // EST's decision: an empty list shows that one sentence and no extra detail, even after earlier practice.
  f.state.profile.selection.department.label = 'Accounting'
  f.state.profile.selection.academicLevel.label = '300 Level'
  const empty = await f.html()
  assert.deepEqual([...courseCard(empty).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map(match => match[1]),
    ['Your courses are not available yet.'])
  assert.doesNotMatch(empty, FIGURES)
  assert.equal(continueCard(empty), undefined)
  // My Courses would open empty, so the card offers no way there.
  assert.doesNotMatch(courseCard(empty), /View your courses|href="\/my-courses"/)
  assert.equal(courseCard(empty).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
    'Your courses are not available yet.')
  for (const status of ['unavailable', 'missing-profile', 'invariant-failure']) {
    f.state.current = { status }
    const html = await f.html()
    // No count and no failure line beside a View your courses that still works.
    assert.doesNotMatch(courseCard(html), /temporarily unavailable|dashboard-file-tab/)
    assert.match(courseCard(html), />View your courses</, 'only an empty list loses the link')
    assert.doesNotMatch(html, FIGURES)
    assert.doesNotMatch(html, /Continue practising/)
  }
  for (const field of ['departmentId', 'academicLevelId', 'academicPeriodId']) {
    f.state.current = { status: 'ok', selection: {
      departmentId: 'dept', academicLevelId: 'level', academicPeriodId: 'period', [field]: 'changed',
    }, courses: [mappedCourse(0, 'ready')], cbtBankSizes: new Map([['course-0', 40]]) }
    const html = await f.html()
    assert.doesNotMatch(courseCard(html), /temporarily unavailable|dashboard-file-tab/)
    assert.match(courseCard(html), />View your courses</)
    assert.equal(items(html).length, 0)
    assert.doesNotMatch(html, /Continue practising|practised/)
  }
}))

// Direct Entry (owner, 12 Dec 2026): a 200 Level student may add their semester's first-year GST courses (GST111 and GST102
// in First Semester) to My Courses, and the course read then returns them in the list, marked directEntry. Six courses of
// their own, five ready to study, as the course file counted them before.
const ownCourses = () => ['ready', 'ready', 'ready', 'ready', 'ready', 'not-built'].map((state, index) => mappedCourse(index, state))
const gst111 = { ...mappedCourse(6, 'ready'), institutionalCourseId: 'gst111', code: 'GST111', title: 'Communication in English',
  isFree: true, directEntry: true, repository: { ...shelved(6), repositoryCourseId: 'repository-gst111', contentKey: 'use-of-english',
    route: { slug: 'use-of-english', href: '/courses/use-of-english', course: { slug: 'use-of-english', contentKey: 'use-of-english',
      code: 'GST111', title: 'Communication in English' } } } }
const gst102 = { ...mappedCourse(7, 'not-built'), institutionalCourseId: 'gst102', code: 'GST102',
  title: 'Philosophy & Logic of Science', isFree: true, directEntry: true }
// The offer the read returns beside the list, each course with whether the student added it.
const offer = added => [gst102, gst111].map(({ institutionalCourseId, code, title }) => ({ institutionalCourseId, code, title, added }))
// GST111 as its course page reads it from the catalogue: the same course, without the list's mark.
const { directEntry: _listMark, ...gst111Catalogue } = gst111
const openInGst111 = () => ({ courseId: 'repository-gst111', contentKey: 'use-of-english', deadlineAt: minutesFromNow(20) })

test('Direct Entry (owner, 12 Dec 2026): the course file counts the GST courses a 200 Level student added, as My Courses does',
  async () => fixture(async f => {
    f.state.current = { ...f.state.current, courses: [...ownCourses(), gst102, gst111], directEntry: offer(true) }
    let release
    f.state.courseGate = new Promise(resolve => { release = resolve })
    const rendering = f.html()
    await new Promise(resolve => setImmediate(resolve))
    const asked = [...f.state.courseOptions], alongside = [f.state.planReads.length, f.state.progressReads.length]
    release()
    const html = await rendering
    assert.deepEqual(asked, [{ directEntry: true }], 'the read My Courses makes, asked for once')
    assert.deepEqual(alongside, [1, 1], 'the plan and practice reads run while the course read is still open')
    assert.match(courseCard(html), /class="dashboard-file-tab">8 courses · 6 ready to study<\/span>/,
      'six of their own (five ready) and the two added (GST111 ready)')
    // Only the figures change: the Dashboard names no course and says nothing about Direct Entry.
    assert.doesNotMatch(html, /GST1\d\d|Communication in English|Philosophy|Direct Entry|direct-entry/)
    for (const file of ['components/dashboard/PrimaryCards.tsx', 'components/dashboard/ContinueCard.tsx']) {
      assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /['"]use client['"]/, `${file}: the list stays on the server`)
    }
  }))

test('Direct Entry: at other levels, with nothing added, or when the Direct Entry read fails, the Dashboard is exactly today\'s',
  async () => fixture(async f => {
    f.state.current.cbtBankSizes = new Map([['course-0', 40]])
    // An exam left open in GST111, which is not on this list: named by its catalogue course, read once, as today.
    f.state.progress = { ...f.state.progress, open: openInGst111() }
    f.state.bySlug = () => ({ status: 'ok', learning: null, practice: null, course: gst111Catalogue })
    // Today's read: the student's own list, with no Direct Entry part at all.
    f.state.current = { ...f.state.current, courses: ownCourses() }
    const today = await f.html()
    assert.match(courseCard(today), />6 courses · 5 ready to study</)
    assert.match(continueCard(today), />Resume your exam: GST111, 20 min left</)
    // Nothing offered (100 or 300 Level), nothing added, and a failed read, whose additions the read model drops.
    for (const [label, directEntry] of [['another level', []], ['nothing added', offer(false)], ['a failed read', null]]) {
      f.state.slugReads = []
      f.state.current = { ...f.state.current, courses: ownCourses(), directEntry }
      assert.equal(await f.html(), today, label)
      assert.deepEqual(f.state.slugReads, [['use-of-english', { readRepositoryOnly: false }]], label)
    }
  }))

test('Direct Entry: a GST course the student added is on their list, so Continue names it by its own row and can continue it',
  async () => fixture(async f => {
    // The read with GST111 added, and the same read when the Direct Entry part fails: the student's own list only.
    const listed = { ...f.state.current, courses: [...ownCourses(), gst102, gst111], directEntry: offer(true),
      cbtBankSizes: new Map([['course-0', 40], ['gst111', 650]]) }
    const offList = { ...f.state.current, courses: ownCourses(), directEntry: null, cbtBankSizes: new Map([['course-0', 40]]) }
    f.state.current = listed
    const card = courseCard(await f.html())
    // An exam left open in it: resumed as before, named by the student's row instead of a read for a course off the list.
    f.state.progress = { ...f.state.progress, open: openInGst111() }
    const resume = continueCard(await f.html())
    assert.match(resume, /href="\/courses\/use-of-english\/quiz"/)
    assert.match(resume, />Resume your exam: GST111, 20 min left</)
    assert.match(resume, />Communication in English</)
    assert.deepEqual(f.state.slugReads, [])
    // The same card as off the list (before, or when the Direct Entry read fails), where it takes that one read.
    f.state.bySlug = () => ({ status: 'ok', learning: null, practice: null, course: gst111Catalogue })
    f.state.current = offList
    assert.equal(continueCard(await f.html()), resume)
    assert.deepEqual(f.state.slugReads, [['use-of-english', { readRepositoryOnly: false }]])
    // Its latest graded attempt: continued like any course on the list that offers practice now. Off the list, a graded
    // attempt offers no Continue card.
    f.state.current = listed
    f.state.progress = { ...f.state.progress, open: null, latest: { courseId: 'repository-gst111', contentKey: 'use-of-english' } }
    started(f, [['repository-gst111', { practised: 8, lastScore: { score: 6, total: 8 } }]])
    const html = await f.html()
    assert.match(continueCard(html), />Continue practising GST111</)
    assert.match(continueCard(html), /href="\/courses\/use-of-english#cbtPractice"/)
    assert.equal(courseCard(html), card, 'practice changes nothing on the course file')
    f.state.current = offList
    assert.equal(continueCard(await f.html()), undefined)
  }))

test('sprint plan 23 Oct item 2: home reads courses and figures only through the shared models', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../components/dashboard/PrimaryCards.tsx'), 'utf8')
  assert.doesNotMatch(source, /content\.state|study\.(?:notes|overview|theory|cbtPractice)|getCourseBy|supabase|rpc\(/)
  const model = fs.readFileSync(path.join(__dirname, '../../lib/dashboard/home-courses.ts'), 'utf8')
  assert.match(model, /getStudentCourseUnavailability\(course\)/, 'open/locked is the read model\'s own rule')
  assert.doesNotMatch(model, /supabase|rpc\(|fetch\(/)
})

test('course-data session loss and incomplete selection retain server routing gates', async () => fixture(async f => {
  f.state.current = { status: 'signed-out' }
  await assert.rejects(f.page, /redirect:\/login\?next=%2Fdashboard/)
  f.state.current = { status: 'incomplete' }
  await assert.rejects(f.page, /redirect:\/profile-selection/)
}))

test('semantic focus, official C texture and reduced motion have shared owners', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../styles/student-app.css'), 'utf8')
  for (const name of ['control', 'row', 'dark', 'card']) assert.match(css, new RegExp(`student-focus-${name}:focus-visible`))
  assert.match(css, /inset 0 0 0/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /\.student-enter \{ animation: none; \}/)
  assert.match(css, /forced-colors: active/)
  assert.match(css, /c-pattern-white\.png/)
  assert.doesNotMatch(css, /text-decoration: underline|0 -3px 0|Geist|Playfair|Myriad/)
})

test('course-file CSS restores the reference tab, focus and equal-height cards without list styles', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../styles/student-app.css'), 'utf8')
  assert.match(css, /\.dashboard-primary-grid \{[^}]*grid-auto-rows: 1fr;[^}]*align-items: stretch;/)
  for (const selector of ['.dashboard-file-tab', '.dashboard-course-file:focus-visible']) {
    assert.ok(css.includes(selector), selector)
  }
  // The card's list of study families and the Practice card's sentence are gone, and so are their styles.
  assert.doesNotMatch(css, /\.dashboard-file-index|\.dashboard-cbt/)
  assert.doesNotMatch(css, /\.dashboard-course-(?:list|item|heading|code|status|title|progress)\b/)
  assert.ok(css.indexOf('[data-student-app] .dashboard-course-file:focus-visible') >
    css.indexOf('[data-student-app] .student-focus-card:focus-visible'), 'course-file focus overrides the shared card focus')
})

test('Dashboard uses its section gap after the quiz card, the plan notice and Continue at phone and desktop widths', () => {
  function margin(selector, property, width) {
    const value = cssAt(selector, property, width)
    const variable = /^var\((--[^,)]+)/.exec(value ?? '')
    return Number.parseFloat(variable ? cssAt('.dashboard-workspace', variable[1], width) : value)
  }
  for (const [width, expected] of [[375, 32], [1199, 32], [1200, 36], [1280, 36]]) {
    const section = margin('.dashboard-section', 'margin-top', width)
    assert.equal(section, expected, `section gap at ${width}px`)
    assert.equal(margin('.dashboard-workspace > [data-access-notice]', 'margin-bottom', width), section,
      `gap after the plan notice at ${width}px`)
    assert.equal(margin('.dashboard-continue', 'margin-bottom', width), section, `gap after Continue at ${width}px`)
    // The quiz card at the top has no margin of its own, so the rule gives it the gap before the next card.
    assert.equal(margin('.dashboard-workspace > [data-orientation-card]', 'margin-bottom', width), section,
      `gap after the quiz card at ${width}px`)
  }
})
