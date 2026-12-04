// Navigation presentation across the student page types; no account or course read is introduced.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const fs = require('node:fs')
const path = require('node:path')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { withTsx } = require('../../lib/test/tsx-loader.cjs')

const root = path.resolve(__dirname, '../..')
const routes = [
  '/access', '/access/checkout', '/access/receipts/receipt', '/account', '/account/deletion', '/bookmarks', '/contact',
  '/courses', '/free-courses', '/my-courses', '/payment-terms', '/courses/business-mathematics',
  '/courses/business-mathematics/materials',
]
const deep = ['notes', 'notes/1', 'practice', 'preview/topic', 'preview/exam', 'quiz', 'quiz?mode=exam', 'theory', 'campus-bot/set']
const anchors = html => [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
  .map(([, href, label]) => [href, label.replace(/<[^>]*>/g, '').trim()])

async function fixture(run) {
  const original = Module._load
  const state = { signedIn: true, pathname: '/account' }
  try {
    await withTsx(async () => {
      Module._load = function(name, ...args) {
        if (name === '@/components/auth/NavigationSession') return { useNavigationSession: () => state }
        if (name === 'next/navigation') return { usePathname: () => state.pathname }
        if (name === 'next/link') return ({ prefetch, ...props }) => React.createElement('a', props)
        return original.call(this, name, ...args)
      }
      const { PageBand } = require('./PageBand.tsx')
      await run({ state, band: props => renderToStaticMarkup(React.createElement(PageBand, { title: 'Study guide', ...props })) })
    })
  } finally { Module._load = original }
}

const course = { code: 'INS-CM201', href: '/courses/insurance' }
const dashboard = [['/dashboard', '‹ Back to Dashboard']]
const inside = [[course.href, '‹ Back to course'], ['/dashboard', 'Go to Dashboard']]

test('inside a verified course: the course comes first and Dashboard is a separate jump', async () => fixture(({ state, band }) => {
  for (const suffix of [...deep, 'materials']) {
    state.pathname = '/courses/insurance/' + suffix.split('?')[0]
    assert.deepEqual(anchors(band({ course })), inside, suffix)
  }
  // A different address cannot invent or override the page's verified destination.
  state.pathname = '/courses/untrusted-slug/notes'
  assert.deepEqual(anchors(band({ course })), inside)
}))

test('the course page itself has only Back to Dashboard, even with a verified course', async () => fixture(({ state, band }) => {
  for (const pathname of ['/courses/insurance', '/courses/insurance/']) {
    state.pathname = pathname
    assert.deepEqual(anchors(band({ course })), dashboard)
  }
}))

test('pages outside a course and loading bands have only Back to Dashboard', async () => fixture(({ state, band }) => {
  for (const pathname of routes) {
    state.pathname = pathname
    assert.deepEqual(anchors(band()), dashboard, pathname)
  }
  for (const pathname of ['/account', '/bookmarks', '/access']) {
    state.pathname = pathname
    assert.deepEqual(anchors(band({ course })), dashboard, pathname)
  }
}))

test('Dashboard and admin pages have no trail', async () => fixture(({ state, band }) => {
  for (const pathname of ['/dashboard', '/admin', '/admin/content']) {
    state.pathname = pathname
    assert.deepEqual(anchors(band({ course })), [], pathname)
  }
}))

test('signed-out and unknown sessions have no trail', async () => fixture(({ state, band }) => {
  for (const signedIn of [false, undefined, null]) {
    state.signedIn = signedIn
    for (const pathname of [...routes, '/courses/insurance/practice', '/courses/ai-practice/institutional-course']) {
      state.pathname = pathname
      assert.deepEqual(anchors(band({ course })), [], pathname)
    }
  }
}))

test('Campus Bot uses its verified course, including institutional-course addresses', async () => fixture(({ state, band }) => {
  for (const pathname of ['/courses/insurance/campus-bot/set', '/courses/ai-practice/institutional-course']) {
    state.pathname = pathname
    assert.deepEqual(anchors(band({ course })), inside, pathname)
  }
}))

test('Campus Bot and other course pages without a verified destination return to Dashboard', async () => fixture(({ state, band }) => {
  for (const pathname of ['/courses/insurance/campus-bot/set', '/courses/ai-practice/institutional-course', '/courses/insurance/notes']) {
    state.pathname = pathname
    for (const supplied of [undefined, { code: course.code }, { href: course.href }]) {
      assert.deepEqual(anchors(band({ course: supplied })), dashboard, pathname)
    }
  }
}))

test('error and active-attempt bands still opt out, and an unknown pathname renders no trail', async () => fixture(({ state, band }) => {
  state.pathname = '/courses/insurance/quiz'
  assert.deepEqual(anchors(band({ trail: false, course })), [])
  state.pathname = null
  assert.deepEqual(anchors(band({ course })), [])
  for (const file of ['app/error.tsx', 'app/global-error.tsx', 'app/not-found.tsx',
    'app/courses/[slug]/quiz/ResumeScreen.tsx', 'app/courses/[slug]/quiz/loading.tsx']) {
    assert.match(fs.readFileSync(path.join(root, file), 'utf8'), /<PageBand trail=\{false\}/, file)
  }
}))

test('labelled links keep the navigation label, a decorative chevron and keyboard focus controls', async () => fixture(({ state, band }) => {
  state.pathname = '/courses/insurance/notes/1'
  const html = band({ course: { ...course, code: 'LONGEST-COURSE-CODE-221' } })
  assert.match(html, /aria-label="Back to"/)
  assert.match(html, /<span aria-hidden="true">‹<\/span>/)
  assert.doesNotMatch(html, /LONGEST-COURSE-CODE-221|title=|>\/<\/span>/)
  assert.equal((html.match(/student-focus-control/g) ?? []).length, 2)
  assert.match(html, /student-page-trail-jump/)
}))
