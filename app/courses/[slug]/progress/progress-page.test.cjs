// app/courses/[slug]/progress/progress-page.test.cjs — Your progress (approved 14 Dec 2026): the headline, Revise next
// with a Practise button per topic and the topics not started on one line, every started topic with its band word
// beside its colour, and exam scores; the shared trail back; the report stays readable once access has ended, and a
// course with nothing to report on goes back to its course page.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const path = require('node:path')
const { renderToStaticMarkup } = require('react-dom/server')
const { withTsx } = require('../../../../lib/test/tsx-loader.cjs')

const root = path.join(__dirname, '../../../..')
const staticCourse = { slug: 'central-route', code: 'STATIC 999', title: 'Static repository title', contentKey: 'central-key', textbooks: [] }
const repository = { state: 'shelved', repositoryCourseId: 'repository-id', contentKey: 'central-key', isShared: false,
  route: { slug: 'central-route', href: '/courses/central-route', course: staticCourse } }
const ready = (flags = {}) => ({ state: 'ready', study: { notes: false, cbtPractice: true, theory: false, overview: false, ...flags } })
const practice = { href: '/courses/central-route/quiz', bankSize: 262, attemptSize: 50, timerSeconds: 1800 }
const institutional = (content, withPractice = practice) => ({ status: 'ok', learning: null, practice: withPractice,
  course: { institutionalCourseId: 'inst-id', code: 'INST101', title: 'Institutional title', isFree: false, applicability: [],
    repository, content } })
const topic = (name, bankSize, answered = 0, correct = 0) => ({ topic: name, bankSize, answered, correct })
const exam = (finishedAt, score, total = 50) => ({ finishedAt, score, total })
const REPORT = () => ({ status: 'ok', progress: { bank: 262, answered: 128, correct: 82, excluded: false,
  topics: [topic('Configured first', 49, 20, 15), topic('Ratios & Returns', 40, 8, 3), topic('Third', 30),
    topic('Fourth', 60, 3, 1), topic('Fifth', 25, 10, 6), topic('Sixth', 20)],
  exams: [exam('2026-12-12T09:00:00+00:00', 34), exam('2026-12-01T09:00:00+00:00', 30)] } })

const anchors = html => [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/&amp;/g, '&').trim()
const hrefOf = link => link.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&')
const section = (html, id) => {
  const start = html.indexOf(`<section aria-labelledby="${id}"`)
  return start === -1 ? null : html.slice(start, html.indexOf('</section>', start) + '</section>'.length)
}

async function fixture(run) {
  return withTsx(async () => {
    const load = Module._load, calls = [], client = { name: 'verified client' }
    // open: whether Your progress is open on this site (lib/practice/progress-release.ts; the test site).
    const state = { result: institutional(ready()), signedOut: false, clientError: false, report: REPORT(), reportError: false,
      policy: true, plansOnSale: false, buildTime: { notes: true, cbtPractice: true, theory: false }, open: true }
    function StudentAccessGate() { return null }
    try {
      const progressModel = require(path.join(root, 'lib/practice/course-progress.ts'))
      Module._load = function(name, ...args) {
        if (name === 'server-only') return {}
        if (name === '@/lib/practice/progress-release') return { progressReportOpen: () => state.open }
        if (name === '@/components/auth/StudentAccessGate') return { StudentAccessGate }
        if (name === '@/components/auth/NavigationSession') return { useNavigationSession: () => ({ signedIn: true }) }
        if (name === 'next/navigation') return { usePathname: () => '/courses/central-route/progress',
          redirect: destination => { throw new Error('redirect:' + destination) }, notFound: () => { throw new Error('notFound') } }
        if (name === '@/lib/supabase/server') return { createClient: async () => {
          calls.push('client'); if (state.clientError) throw new Error('private provider details'); return client
        } }
        if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async (_, supplied) => {
          assert.equal(supplied, client); calls.push('verify')
          return state.signedOut ? null : { user: { id: 'verified-student' }, sessionId: 'live-session' }
        } }
        if (name === '@/lib/courses/read-model') return { getStudentCourseBySlugForVerifiedStudent: async (supplied, slug) => {
          assert.equal(supplied, client); calls.push(['lookup', slug]); return state.result
        } }
        if (name === '@/lib/courses/build-time-study') return { buildTimeStudy: () => state.buildTime }
        if (name === '@/lib/entitlements/server') return { readPlansOnSale: async () => state.plansOnSale }
        if (name === '@/lib/practice/server') return { practicePolicyFor: slug => {
          assert.equal(slug, 'central-route'); return state.policy ? { size: 50, seconds: 1800, sections: ['Configured first'] } : null
        } }
        if (name === '@/lib/practice/course-progress') return { ...progressModel,
          readCourseProgress: async (sessionId, courseId, sections) => {
            calls.push(['report', sessionId, courseId, sections])
            if (state.reportError) throw new Error('private provider details')
            return state.report
          },
        }
        return load.call(this, name, ...args)
      }
      const route = require('./page.tsx')
      const granted = async (slug = 'central-route') => {
        const gated = await route.default({ params: Promise.resolve({ slug }) })
        assert.equal(gated.type, StudentAccessGate)
        assert.equal(gated.props.returnPath, `/courses/${slug}/progress`)
        assert.deepEqual(gated.props.withoutSelection, { freeCourse: slug }, 'a course page: a free course opens without a department')
        const child = gated.props.children('page-token')
        return child.type(child.props)
      }
      await run({ state, calls, granted, html: async slug => renderToStaticMarkup(await granted(slug)), metadata: route.metadata,
        page: async (slug = 'central-route') => route.default({ params: Promise.resolve({ slug }) }) })
    } finally { Module._load = load }
  })
}

test('the report: the headline, Revise next with Practise, the topics not started, every started topic and exam scores', async () => fixture(async f => {
  const html = await f.html()
  assert.deepEqual(f.calls, ['client', 'verify', ['lookup', 'central-route'], ['report', 'live-session', 'repository-id', ['Configured first']]])
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /<h1[^>]*>Your progress<\/h1>/)
  assert.match(html, /<p>INST101 · Institutional title<\/p>/)
  assert.match(html, /<p class="student-progress-headline">128 of 262 questions answered · 64% right<\/p>/)
  assert.doesNotMatch(html, /Based on the current question bank/, 'said only when retired questions left the report')

  const revise = section(html, 'progress-revise-title')
  assert.match(revise, /<h2 id="progress-revise-title" class="student-section-title">Revise next<\/h2>/)
  // The 3 lowest topics with a band, lowest first; a topic below 5 answers has no band and is not named.
  assert.deepEqual([...revise.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => text(match[1])), [
    'Ratios & Returns Weak · 37% right · answered 8 of 40 Practise',
    'Fifth Average · 60% right · answered 10 of 25 Practise',
    'Configured first Strong · 75% right · answered 20 of 49 Practise',
  ])
  assert.deepEqual(anchors(revise).map(link => [hrefOf(link), link.match(/aria-label="([^"]+)"/)[1].replace(/&amp;/g, '&')]), [
    ['/courses/central-route/quiz?topic=Ratios%20%26%20Returns', 'Practise Ratios & Returns'],
    ['/courses/central-route/quiz?topic=Fifth', 'Practise Fifth'],
    ['/courses/central-route/quiz?topic=Configured%20first', 'Practise Configured first'],
  ], 'each opens the practice of its topic')
  assert.match(revise, /<p class="student-meta">Not started: Third, Sixth<\/p>/, 'topics never practised: one line, no button')
  // A band is its word beside a square of its colour: never colour alone, never a pill, never an emoji.
  assert.match(revise, /<span class="student-progress-band" data-band="weak"><span class="student-progress-swatch" aria-hidden="true"><\/span><b>Weak<\/b><\/span>/)

  const topics = section(html, 'progress-topics-title')
  assert.deepEqual([...topics.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => text(match[1])), [
    'Configured first Strong · 75% right · answered 20 of 49',
    'Ratios & Returns Weak · 37% right · answered 8 of 40',
    'Fourth answered 3 of 60',
    'Fifth Average · 60% right · answered 10 of 25',
  ], 'started topics in the course order; below 5 answers, only how many are answered')
  assert.equal(anchors(topics).length, 0)

  const exams = section(html, 'progress-exams-title')
  assert.match(exams, /<h2 id="progress-exams-title" class="student-section-title">Exam scores<\/h2>/)
  assert.deepEqual([...exams.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => text(match[1])), ['1 Dec 60%', '12 Dec 68%'],
    'oldest first, each with its date')
  assert.match(exams, /<span class="student-progress-exam-bar" aria-hidden="true"><span style="width:60%"><\/span><\/span>/)

  assert.ok(html.indexOf('student-progress-headline') < html.indexOf('progress-revise-title') &&
    html.indexOf('progress-revise-title') < html.indexOf('progress-topics-title') &&
    html.indexOf('progress-topics-title') < html.indexOf('progress-exams-title'))
  // The shared trail is the only other way out.
  assert.deepEqual(anchors(html).filter(link => !link.includes('/quiz?topic=')).map(link => [hrefOf(link), text(link)]),
    [['/courses/central-route', '‹ Back to course'], ['/dashboard', 'Go to Dashboard']])
  assert.doesNotMatch(html, /<svg|rounded-full|pill|rank|other students|class average/i)
  assert.doesNotMatch(html, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'no emoji')
  assert.deepEqual(f.metadata, { title: 'Your progress | CampusIntell', robots: { index: false, follow: false } })
}))

test('retired questions are named once; one exam is its score; no exam, no topics or nothing to revise leaves those out', async () => fixture(async f => {
  f.state.report.progress.excluded = true
  f.state.report.progress.exams = [exam('2026-12-12T09:00:00+00:00', 34)]
  let html = await f.html()
  assert.match(html, /<p class="student-progress-headline">128 of 262 questions answered · 64% right<\/p><p class="student-meta">Based on the current question bank<\/p>/)
  assert.match(section(html, 'progress-exams-title'), /<p class="student-progress-single">68% · 12 Dec<\/p>/)
  assert.doesNotMatch(html, /student-progress-exams/, 'no chart for one exam')

  f.state.report = { status: 'ok', progress: { bank: 262, answered: 0, correct: 0, excluded: false, topics: [], exams: [exam('2026-12-12T09:00:00+00:00', 0)] } }
  html = await f.html()
  assert.match(html, /<p class="student-progress-headline">0 of 262 questions answered<\/p>/, 'an exam with nothing answered')
  assert.equal(section(html, 'progress-revise-title'), null)
  assert.equal(section(html, 'progress-topics-title'), null)
  assert.match(text(html), /Exam scores 0% · 12 Dec$/)

  f.state.report = { status: 'ok', progress: { ...REPORT().progress, exams: [], topics: [topic('A', 40, 2, 1), topic('B', 3, 1, 1)] } }
  html = await f.html()
  assert.equal(section(html, 'progress-revise-title'), null, 'no topic has a band yet and every topic is started')
  assert.deepEqual([...section(html, 'progress-topics-title').matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => text(match[1])),
    ['A answered 2 of 40', 'B answered 1 of 3'])
  assert.equal(section(html, 'progress-exams-title'), null)
}))

test('nothing answered yet: one notice, and Start practice opens the course’s Practice', async () => fixture(async f => {
  f.state.report = { status: 'empty' }
  const html = await f.html()
  assert.match(html, /<h1[^>]*>Your progress<\/h1>/)
  assert.match(text(html), /No questions answered yet\. Start practice$/)
  assert.deepEqual(anchors(html).map(hrefOf), ['/courses/central-route', '/dashboard', '/courses/central-route#cbtPractice'])
  assert.doesNotMatch(html, /student-progress|role="alert"/)
}))

test('access has ended: the report stays readable and Practise leads to the course’s usual unlock step', async () => fixture(async f => {
  f.state.result = institutional({ state: 'locked' }, null)
  const html = await f.html()
  assert.match(html, /<p class="student-progress-headline">128 of 262 questions answered · 64% right<\/p>/)
  assert.deepEqual(anchors(section(html, 'progress-revise-title')).map(hrefOf), ['/courses/central-route/quiz?topic=Ratios%20%26%20Returns',
    '/courses/central-route/quiz?topic=Fifth', '/courses/central-route/quiz?topic=Configured%20first'])
  assert.doesNotMatch(html, /Included with a plan|student-notice/)
}))

test('no history and no access: the one unlock notice, and nothing of the bank', async () => fixture(async f => {
  // Locked by the course read or by the report's own access check (which wins when they disagree).
  for (const [result, report] of [[institutional({ state: 'locked' }, null), { status: 'locked' }],
    [institutional({ state: 'locked' }, null), { status: 'empty' }], [institutional(ready()), { status: 'locked' }]]) {
    f.state.result = result
    f.state.report = report
    const html = await f.html()
    assert.match(html, /<h1[^>]*>Your progress<\/h1>/)
    assert.match(text(html), /Included with a plan\. Study guide · Practice See how to unlock Back to course$/)
    assert.equal((html.match(/class="student-notice"/g) || []).length, 1)
    assert.doesNotMatch(html, /student-progress|Configured first/, report.status)
  }
}))

test('a report that cannot be read offers Try again and the way back, never the sign-in page', async () => fixture(async f => {
  for (const unreadable of [state => { state.report = { status: 'unavailable' } }, state => { state.reportError = true }]) {
    unreadable(f.state)
    const html = await f.html()
    assert.match(html, /role="alert"/)
    assert.match(text(html), /We couldn’t load your progress\. Try again Back to course$/)
    assert.deepEqual(anchors(html).map(hrefOf), ['/courses/central-route', '/dashboard', '/courses/central-route/progress', '/courses/central-route'])
    assert.doesNotMatch(html, /student-progress-headline|private provider details/)
  }
  f.state.reportError = false
  f.state.report = REPORT()
  f.calls.length = 0
  f.state.result = institutional({ state: 'temporarily-unavailable', reason: 'publication-read-failed' }, null)
  assert.match(text(await f.html()), /We couldn’t load your progress\. Try again Back to course$/)
  assert.equal(f.calls.some(call => Array.isArray(call) && call[0] === 'report'), false, 'no report is read for a course that cannot be read')
  // A session that ended between the course read and the report goes to sign in, like every page.
  f.state.result = institutional(ready())
  f.state.report = { status: 'signed-out' }
  await assert.rejects(f.granted(), /redirect:\/login\?next=%2Fcourses%2Fcentral-route%2Fprogress$/)
}))

test('a course with nothing to report on goes back to its course page', async () => fixture(async f => {
  f.state.report = { status: 'no-bank' }
  await assert.rejects(f.granted(), /redirect:\/courses\/central-route$/, 'every question left the bank')
  f.state.report = REPORT()
  f.calls.length = 0
  for (const [result, buildTime, policy] of [[institutional(ready(), null)], [institutional(ready({ cbtPractice: false }))],
    [institutional(ready()), undefined, false],
    [institutional({ state: 'no-published-learning', study: ready().study }, null)],
    [institutional({ state: 'locked' }, null), { notes: true, cbtPractice: false, theory: false }],
    [{ status: 'repository-only', learning: null, practice: null, course: { repository, content: { state: 'not-available' } } }]]) {
    f.state.result = result
    f.state.buildTime = buildTime ?? { notes: true, cbtPractice: true, theory: false }
    f.state.policy = policy ?? true
    await assert.rejects(f.granted(), /redirect:\/courses\/central-route$/, JSON.stringify(result))
  }
  assert.equal(f.calls.some(call => Array.isArray(call) && call[0] === 'report'), false, 'nothing is read for a course without practice')
}))

test('signed-out, unknown and unreadable courses show no report', async () => fixture(async f => {
  f.state.signedOut = true
  await assert.rejects(f.granted(), /redirect:\/login\?next=%2Fcourses%2Fcentral-route%2Fprogress$/)
  f.state.signedOut = false
  f.state.result = { status: 'signed-out' }
  await assert.rejects(f.granted(), /redirect:\/login\?next=%2Fcourses%2Fcentral-route%2Fprogress$/)
  f.state.result = { status: 'not-found' }
  await assert.rejects(f.granted('not-a-course'), /notFound/)
  for (const [status, title, href] of [['unavailable', 'We couldn’t load this course.', '/courses/central-route/progress'],
    ['invariant-failure', 'We couldn’t show the course details.', '/contact']]) {
    f.state.result = { status }
    const html = await f.html()
    assert.ok(html.includes(title), status)
    assert.deepEqual(anchors(html).map(hrefOf).filter(href => href !== '/dashboard'), [href])
    assert.doesNotMatch(html, /INST101|Institutional title|student-progress/)
  }
  f.state.clientError = true
  const failed = await f.html()
  assert.match(failed, /We couldn’t load this course\./)
  assert.doesNotMatch(failed, /private provider details|student-progress/)
  assert.equal(f.calls.some(call => Array.isArray(call) && call[0] === 'report'), false)
}))

test('a repository-only course is named as additional study material, never as an institutional course', async () => fixture(async f => {
  f.state.result = { status: 'repository-only', learning: null, practice, course: { repository, content: ready() } }
  const html = await f.html()
  assert.match(html, /<p>Additional study material · Static repository title<\/p>/)
  assert.doesNotMatch(html, /INST101|Institutional title|STATIC 999/)
  assert.match(html, /student-progress-headline/)
}))

test('a site where Your progress is not open yet (the live site until the owner’s changes): not found, before any sign-in or read', async () => fixture(async f => {
  f.state.open = false
  await assert.rejects(f.page(), /notFound/)
  assert.deepEqual(f.calls, [], 'no client, session, course or report read')
}))
