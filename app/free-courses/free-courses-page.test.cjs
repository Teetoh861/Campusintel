// app/free-courses/free-courses-page.test.cjs — "My department isn't listed" (launch batch 3, item 6; owner decision,
// 28 November 2026): every free course, each opening as it does anywhere else, and the landing page's waitlist on
// WhatsApp. The page opens without a saved department and stores nothing. Run with lib/auth/test-loader.cjs preloaded.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const root = path.join(__dirname, '../..')
const { whatsAppChatUrl } = require(path.join(root, 'lib/whatsapp.ts'))
const { landingContent } = require(path.join(root, 'lib/landing/content.ts'))
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/** A free course as the central read model returns it: shelved and ready to study. */
function freeCourse(code, slug, title) {
  return { institutionalCourseId: `id-${code}`, code, title, isFree: true, applicability: [],
    repository: { state: 'shelved', repositoryCourseId: `repo-${code}`, contentKey: slug, isShared: true,
      route: { slug, href: `/courses/${slug}`, course: { slug, code, title } } },
    content: { state: 'ready', study: { notes: true, cbtPractice: true, theory: false, overview: false } } }
}

async function fixture(run) {
  const load = Module._load, tsx = Module._extensions['.tsx'], cache = { ...require.cache }
  const state = { context: { user: { id: 'student' }, sessionId: 'session' }, number: '2348000000000', reads: 0,
    result: { status: 'ok', courses: [freeCourse('GST102', 'philosophy-and-logic', 'Philosophy and Logic'),
      freeCourse('GST111', 'use-of-english', 'Communication in English')] } }
  function StudentAccessGate() { return null }
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true },
    }).outputText, file)
    Module._load = function(name, ...args) {
      if (name === 'next/navigation') return { redirect: target => { throw Error('redirect:' + target) } }
      if (name === 'next/link') return { __esModule: true, default: ({ href, prefetch: _prefetch, children, ...rest }) =>
        React.createElement('a', { href, ...rest }, children) }
      if (name === '@/components/auth/StudentAccessGate') return { StudentAccessGate }
      if (name === '@/components/landing/icons') return { BrandIcon: ({ name: brand }) => React.createElement('brand-icon', { name: brand }) }
      if (name === '@/lib/supabase/server') return { createClient: async () => ({ fixture: 'client' }) }
      if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async () => state.context }
      // The real course predicates the rows use; only the verified read is the fixture's.
      if (name === '@/lib/courses/read-model') return { ...load.call(this, path.join(root, 'lib/courses/read-model.ts'), ...args),
        getFreeCoursesForVerifiedStudent: async client => {
        assert.deepEqual(client, { fixture: 'client' }); state.reads++
        if (state.result === 'throws') throw Error('private provider details')
        return state.result
      } }
      // The landing page's own helper, with the number this test configures (empty: none configured).
      if (name === '@/lib/whatsapp') return { whatsAppChatUrl: message => whatsAppChatUrl(message, state.number) }
      return load.call(this, name, ...args)
    }
    const file = path.join(__dirname, 'page.tsx')
    delete require.cache[file]
    const mod = require(file)
    const gated = () => mod.default()
    const html = async () => {
      const child = gated().props.children
      return renderToStaticMarkup(await child.type(child.props))
    }
    await run({ state, mod, gated, html, StudentAccessGate })
  } finally {
    Module._load = load
    if (tsx) Module._extensions['.tsx'] = tsx; else delete Module._extensions['.tsx']
    for (const key of Object.keys(require.cache)) if (!Object.hasOwn(cache, key)) delete require.cache[key]
  }
}

test('the page opens for a signed-in student with or without a saved department, and is per request', async () => fixture(async f => {
  const gate = f.gated()
  assert.equal(gate.type, f.StudentAccessGate)
  assert.deepEqual({ returnPath: gate.props.returnPath, withoutSelection: gate.props.withoutSelection },
    { returnPath: '/free-courses', withoutSelection: 'free-courses' })
  assert.equal(f.mod.metadata.title, 'Free courses | CampusIntell')
  assert.match(fs.readFileSync(path.join(__dirname, 'page.tsx'), 'utf8'), /export const dynamic = 'force-dynamic'/)
}))

test('every free course is listed, each opening its own course page, with the landing page\'s waitlist on WhatsApp', async () => fixture(async f => {
  const html = await f.html()
  assert.match(html, /<h1 class="student-page-band-title">Free courses<\/h1>/)
  assert.deepEqual([...html.matchAll(/<a href="(\/courses\/[^"]+)"/g)].map(found => found[1]),
    ['/courses/philosophy-and-logic', '/courses/use-of-english'], 'each course opens normally, in code order')
  assert.match(text(html), /GST102 Philosophy and Logic .*GST111 Communication in English/)
  // The waitlist: the landing page's own words and message, in a new tab.
  const waitlist = html.match(/<a href="(https:\/\/wa\.me\/[^"]+)"([^>]*)>([\s\S]*?)<\/a>/)
  assert.ok(waitlist, 'the waitlist link is on the page')
  const href = waitlist[1].replaceAll('&amp;', '&').replaceAll('&#x27;', "'")
  assert.equal(href, whatsAppChatUrl(landingContent.finalCta.waitlistMessage, '2348000000000'))
  assert.equal(new URL(href).searchParams.get('text'), "I'd like to join the waitlist for my faculty.")
  assert.match(waitlist[2], /target="_blank" rel="noopener noreferrer"/)
  assert.match(waitlist[2], /bg-student-primary/, 'the brand mark sits inside a Navy button')
  assert.equal(text(waitlist[3]), 'Join the waitlist on WhatsApp (opens in a new tab)')
  assert.match(waitlist[3], /<brand-icon name="whatsapp"><\/brand-icon>/)
  assert.doesNotMatch(text(html), /free month|Early Access|department isn|database|Discovery|applicab/i,
    'no internal words and nothing said about the list')
}))

test('without a WhatsApp number the waitlist link is hidden, as on the landing page; the courses stay', async () => fixture(async f => {
  f.state.number = ''
  const html = await f.html()
  assert.doesNotMatch(html, /wa\.me|waitlist/i)
  assert.match(html, /\/courses\/use-of-english/)
}))

test('a read that fails says so with a way to try again; a lost session goes to sign-in and back here', async () => fixture(async f => {
  for (const result of [{ status: 'unavailable' }, 'throws']) {
    f.state.result = result
    const html = await f.html()
    assert.match(text(html), /We couldn’t load your courses\. Try again/)
    assert.match(html, /<a href="\/free-courses"/)
    assert.match(html, /wa\.me/, 'the waitlist does not depend on the course read')
  }
  f.state.result = { status: 'invariant-failure' }
  assert.match(text(await f.html()), /We couldn’t show the course details\./)
  f.state.result = { status: 'ok', courses: [] }
  assert.doesNotMatch(await f.html(), /student-course-register/, 'no empty list')
  f.state.context = null
  await assert.rejects(f.html(), /^Error: redirect:\/login\?next=%2Ffree-courses$/)
}))
