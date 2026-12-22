// components/auth/student-access-gate.test.cjs — Student learning routes cross the server account boundary.
// Run with lib/auth/test-loader.cjs preloaded.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')

const root = path.join(__dirname, '../..')
const realCourses = require(path.join(root, 'lib/data/courses.ts'))
const realQuizzes = require(path.join(root, 'lib/data/quizzes.ts'))
const { elementNodes } = require('../../lib/test/element-walker.cjs')

const course = realCourses.getCourseBySlug('financial-accounting-1')

const PROTECTED = [
  ['app/courses/page.tsx', () => ({}), '/courses', 'CourseDirectoryPage'],
  ['app/courses/[slug]/page.tsx', () => ({ params: Promise.resolve({ slug: course.slug }) }), `/courses/${course.slug}`, 'CourseDetail'],
  // Exam mode's entry: a bare practice visit goes back to the course's topic list.
  ['app/courses/[slug]/quiz/page.tsx', () => ({ params: Promise.resolve({ slug: course.slug }),
    searchParams: Promise.resolve({ mode: 'exam' }) }),
    `/courses/${course.slug}/quiz`, 'Quiz'],
  ['app/courses/[slug]/materials/page.tsx', () => ({ params: Promise.resolve({ slug: course.slug }) }), `/courses/${course.slug}/materials`, 'CourseMaterials'],
  ['app/materials/page.tsx', () => ({}), '/materials', 'MaterialsClient'],
  ['app/bookmarks/page.tsx', () => ({}), '/bookmarks', 'Bookmarks'],
]
const PUBLIC = ['app/page.tsx', 'app/login/page.tsx', 'app/register/page.tsx', 'app/confirm-email/page.tsx',
  'app/resend-confirmation/page.tsx', 'app/forgot-password/page.tsx', 'app/reset-password/page.tsx',
  'app/contact/page.tsx', 'app/tutors/page.tsx', 'app/become-a-tutor/page.tsx']

const named = name => ({ [name]: Object.defineProperty(() => null, 'name', { value: name }) })

async function fixture(run) {
  const originalLoad = Module._load
  const originalTsx = Module._extensions['.tsx']
  const originalCache = { ...require.cache }
  const state = { enabled: true, user: { id: 'student' }, sessionError: false,
    profile: { status: 'complete' }, profileReads: 0, contentReads: 0,
    // What the catalogue says about each route slug the gate asks about, for a student without a saved department.
    freeSlugs: new Set(), freeChecks: [], freeCheckFails: false }
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, file)
    Module._load = function(name, ...args) {
      if (name === 'next/navigation') return {
        redirect: to => { throw new Error('redirect:' + to) },
        notFound: () => { throw new Error('notFound') },
      }
      if (name === '@/lib/auth/config') return { isStudentAuthEnabled: () => state.enabled }
      if (name === '@/lib/auth/account-continuity') return {
        issueAccountContinuityToken: (userId, sessionId) => `page:${userId}:${sessionId}`,
      }
      if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async () => {
        if (state.sessionError) throw new Error('Session validation failed')
        return state.user === null ? null : { user: state.user, sessionId: 'fixture-session' }
      } }
      if (name === '@/lib/profile/student-profile') return { getCurrentStudentProfile: async () => {
        state.profileReads++
        return state.profile
      } }
      if (name === '@/lib/data/courses') return { ...realCourses, getCourseBySlug: slug => {
        state.contentReads++
        return realCourses.getCourseBySlug(slug)
      } }
      if (name === '@/lib/data/quizzes') return { ...realQuizzes, getQuizByCourseSlug: slug => {
        state.contentReads++
        return realQuizzes.getQuizByCourseSlug(slug)
      } }
      if (name === '@/lib/supabase/server') return { createClient: async () => ({ fixture: 'request-scoped client' }) }
      if (name === '@/lib/courses/read-model') return {
        ...originalLoad.call(this, path.join(root, 'lib/courses/read-model.ts'), ...args),
        isFreeCourseSlug: async (client, slug) => {
          assert.deepEqual(client, { fixture: 'request-scoped client' }, 'asked on a verified request client')
          state.freeChecks.push(slug)
          if (state.freeCheckFails) throw new Error('catalogue read failed')
          return state.freeSlugs.has(slug)
        },
        getStudentCourseBySlugForVerifiedStudent: async (_client, slug) => {
          state.contentReads++
          if (slug !== course.slug) return { status: 'not-found' }
          // Practice-ready central truth: the quiz route only launches when the one-course model says it may.
          return { status: 'ok', learning: null, course: {
            institutionalCourseId: 'fixture-institutional', code: 'ACC-CM201', title: 'Financial Accounting I',
            isFree: false, applicability: [], content: { state: 'ready',
              study: { notes: false, cbtPractice: true, theory: false, overview: false } },
            repository: { state: 'shelved', repositoryCourseId: 'fixture-repository', contentKey: course.contentKey,
              isShared: null, route: { slug: course.slug, href: `/courses/${course.slug}`, course } },
          }, practice: { href: `/courses/${course.slug}/quiz`, bankSize: 1, attemptSize: 1, timerSeconds: 3600 } }
        },
      }
      // Practice reads only the student's own attempts on the verified session; no attempt yet.
      if (name === '@/lib/practice/server') return {
        readPracticeState: async sessionId => {
          state.contentReads++
          assert.equal(sessionId, 'fixture-session')
          return { status: 'none' }
        },
        readPracticeAttempt: async () => ({ status: 'not-found' }),
      }
      if (name === '@/components/auth/AuthShell') return named('AuthUnavailable')
      if (name === '@/components/chrome/Feedback') return named('Feedback')
      if (name === './AuthFlowSync') return named('AuthFlowSync')
      for (const client of ['QuizClient', 'BookmarkButton', 'CourseViewTracker',
        'CourseDirectory', 'BookmarksClient', 'MaterialsClient']) {
        if (name === './' + client) return named(client)
      }
      return originalLoad.call(this, name, ...args)
    }
    const load = file => require(path.join(root, file)).default
    // Render the real gate exactly as React would: only its returned tree is ever rendered.
    const visit = async (file, props) => {
      const gated = await load(file)(props)
      assert.equal(gated.type.name, 'StudentAccessGate')
      return { gated, result: await gated.type(gated.props) }
    }
    await run({ state, load, visit })
  } finally {
    Module._load = originalLoad
    if (originalTsx) Module._extensions['.tsx'] = originalTsx; else delete Module._extensions['.tsx']
    for (const file of Object.keys(require.cache)) if (!Object.hasOwn(originalCache, file)) delete require.cache[file]
  }
}

test('signed-out visits to every learning route redirect to login with a safe return path', async () => fixture(async f => {
  f.state.user = null
  const { getSafeReturnPath } = require(path.join(root, 'lib/auth/redirect.ts'))
  for (const [file, props, returnPath] of PROTECTED) {
    assert.equal(getSafeReturnPath(returnPath), returnPath)
    await assert.rejects(f.visit(file, props()), new RegExp('redirect:/login\\?next=' + encodeURIComponent(returnPath).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'))
  }
  assert.equal(f.state.profileReads, 0)
  assert.equal(f.state.contentReads, 0)
}))

test('a revoked session discovered at the profile read still routes through login', async () => fixture(async f => {
  f.state.profile = { status: 'signed-out' }
  for (const [file, props, returnPath] of PROTECTED) {
    await assert.rejects(f.visit(file, props()), new RegExp('redirect:/login\\?next=' + encodeURIComponent(returnPath)))
  }
  assert.equal(f.state.contentReads, 0)
}))

test('an unsafe requested slug falls back to the default safe return path', async () => fixture(async f => {
  f.state.user = null
  await assert.rejects(f.visit('app/courses/[slug]/page.tsx', { params: Promise.resolve({ slug: '..%2F%2Fevil.test' }) }),
    /redirect:\/login\?next=%2Fdashboard$/)
  assert.equal(f.state.contentReads, 0)
}))

test('signed-in students without a completed selection are sent to profile selection', async () => fixture(async f => {
  f.state.profile = { status: 'incomplete', options: {} }
  for (const [file, props] of PROTECTED) await assert.rejects(f.visit(file, props()), /redirect:\/profile-selection$/)
  assert.equal(f.state.contentReads, 0)
  // Only the course pages ask whether their course is free, and only for a student without a saved department.
  assert.deepEqual(f.state.freeChecks, [course.slug, course.slug, course.slug])
}))

test('owner decision 28 Nov (item 6): a student without a saved department opens a free course\'s pages, and only those', async () => fixture(async f => {
  f.state.profile = { status: 'incomplete', options: {} }
  f.state.freeSlugs.add(course.slug)
  for (const [file, props, , content] of PROTECTED.filter(([file]) => file.startsWith('app/courses/[slug]/'))) {
    const { result } = await f.visit(file, props())
    const [sync, child] = result.props.children
    assert.deepEqual(sync.props, { signedIn: true, continuityToken: 'page:student:fixture-session' }, file)
    assert.equal(child.type.name, content, `${file}: the page renders as for any student`)
  }
  // The directory, Request material, Bookmarks and every other page still send them to set up their profile.
  for (const [file, props] of PROTECTED.filter(([file]) => !file.startsWith('app/courses/[slug]/'))) {
    await assert.rejects(f.visit(file, props()), /redirect:\/profile-selection$/, file)
  }
  // A course the catalogue cannot confirm free fails closed.
  f.state.freeCheckFails = true
  await assert.rejects(f.visit(PROTECTED[1][0], PROTECTED[1][1]()), /redirect:\/profile-selection$/)
  // A student with a saved department is never asked about: the gate is as it was.
  f.state.freeCheckFails = false
  f.state.freeChecks.length = 0
  f.state.profile = { status: 'complete' }
  await f.visit(PROTECTED[1][0], PROTECTED[1][1]())
  assert.deepEqual(f.state.freeChecks, [])
}))

test('owner decision 28 Nov (item 6): every page of a course passes its slug, and no other page opens without a department', () => {
  const COURSE_PAGES = ['app/courses/[slug]/page.tsx', 'app/courses/[slug]/notes/page.tsx', 'app/courses/[slug]/notes/[topic]/page.tsx',
    'app/courses/[slug]/practice/page.tsx', 'app/courses/[slug]/quiz/page.tsx', 'app/courses/[slug]/theory/page.tsx',
    'app/courses/[slug]/materials/page.tsx', 'app/courses/[slug]/progress/page.tsx', 'app/courses/[slug]/formulas/page.tsx']
  for (const file of COURSE_PAGES) {
    assert.match(fs.readFileSync(path.join(root, file), 'utf8'), /withoutSelection=\{\{ freeCourse: slug \}\}/, file)
  }
  const gated = require('node:child_process').execFileSync('git', ['grep', '--untracked', '-l', 'StudentAccessGate', '--', 'app'],
    { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(file => file.endsWith('.tsx'))
  for (const file of gated.filter(file => !COURSE_PAGES.includes(file))) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    assert.equal(/withoutSelection/.test(source), file === 'app/free-courses/page.tsx', file)
  }
  assert.match(fs.readFileSync(path.join(root, 'app/free-courses/page.tsx'), 'utf8'), /withoutSelection="free-courses"/)
})

test('session infrastructure failure, profile failure and disabled rollout fail closed', async () => fixture(async f => {
  f.state.sessionError = true
  for (const [file, props] of PROTECTED) assert.equal((await f.visit(file, props())).result.type.name, 'Feedback')
  assert.equal(f.state.profileReads, 0)
  f.state.sessionError = false
  for (const status of ['unavailable', 'missing-profile', 'invariant-failure', 'session-changed']) {
    f.state.profile = { status }
    for (const [file, props] of PROTECTED) assert.equal((await f.visit(file, props())).result.type.name, 'Feedback')
  }
  f.state.enabled = false
  const reads = f.state.profileReads
  for (const [file, props] of PROTECTED) assert.equal((await f.visit(file, props())).result.type.name, 'AuthUnavailable')
  assert.equal(f.state.profileReads, reads)
  assert.equal(f.state.contentReads, 0)
}))

test('completed students reach every existing surface with page account continuity', async () => fixture(async f => {
  for (const [file, props, , content] of PROTECTED) {
    const { result } = await f.visit(file, props())
    const [sync, child] = result.props.children
    assert.equal(sync.type.name, 'AuthFlowSync')
    assert.deepEqual(sync.props, { signedIn: true, continuityToken: 'page:student:fixture-session' })
    assert.equal(child.type.name, content)
  }
  const detail = await f.visit(PROTECTED[1][0], PROTECTED[1][1]())
  const child = detail.result.props.children[1]
  const nodes = element => elementNodes(element, { expand: true, skip: ['BookmarkButton', 'CourseViewTracker', 'StudentTrail', 'QuizNotice', 'QuizNoticeProvider'] })
  assert.ok(nodes(await child.type(child.props)).some(node => node.type?.name === 'BookmarkButton'))
  const quiz = await f.visit(PROTECTED[2][0], PROTECTED[2][1]())
  const quizChild = quiz.result.props.children[1]
  const quizClient = await quizChild.type(quizChild.props)
  assert.equal(quizClient.type.name, 'QuizClient')
  assert.equal(quizClient.props.continuityToken, 'page:student:fixture-session')
  assert.ok(f.state.contentReads > 0)
}))

test('learning routes are per-request, never prerendered, and covered by session refresh', async () => {
  const { config } = require(path.join(root, 'proxy.ts'))
  for (const [file] of PROTECTED) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    assert.match(source, /export const dynamic = 'force-dynamic'/, file)
    assert.doesNotMatch(source, /generateStaticParams|'use client'/, file)
  }
  const { unstable_doesMiddlewareMatch } = require('next/experimental/testing/server')
  for (const url of ['/courses', '/courses/test/quiz', '/materials', '/bookmarks', '/account', '/dashboard', '/profile-selection']) {
    assert.ok(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url }), url)
  }
})

test('homepage and account-entry/recovery/support routes stay outside the learning gate', () => {
  for (const file of PUBLIC) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /StudentAccessGate/, file)
  }
})
