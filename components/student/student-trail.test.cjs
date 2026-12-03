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

test('student root pages and loading bands have only Dashboard; deep course bands also have their verified code', async () => fixture(({ state, band }) => {
  for (const pathname of routes) {
    state.pathname = pathname
    assert.deepEqual(anchors(band()), [['/dashboard', 'Dashboard']], pathname)
  }
  for (const suffix of deep) {
    state.pathname = '/courses/business-mathematics/' + suffix.split('?')[0]
    assert.deepEqual(anchors(band({ course: { code: 'MATHEMATICS221' } })),
      [['/dashboard', 'Dashboard'], ['/courses/business-mathematics', 'MATHEMATICS221']], suffix)
    assert.deepEqual(anchors(band()), [['/dashboard', 'Dashboard']], 'unavailable course identity: ' + suffix)
  }
  state.pathname = '/courses/ai-practice/institutional-course'
  assert.deepEqual(anchors(band({ course: { code: 'BUS221', href: '/courses/business-mathematics' } })),
    [['/dashboard', 'Dashboard'], ['/courses/business-mathematics', 'BUS221']])
  assert.deepEqual(anchors(band({ course: { code: 'BUS221' } })), [['/dashboard', 'Dashboard']], 'no course page')
}))

test('signed-out, unknown-session, Dashboard, admin, error and active-attempt bands have no trail', async () => fixture(({ state, band }) => {
  for (const pathname of [...routes, ...deep.map(p => '/courses/business-mathematics/' + p), '/courses/ai-practice/course']) {
    state.pathname = pathname
    state.signedIn = false
    assert.deepEqual(anchors(band({ course: { code: 'BUS221', href: '/courses/business-mathematics' } })), [], pathname)
  }
  state.signedIn = true
  for (const pathname of ['/dashboard', '/admin', '/admin/content']) {
    state.pathname = pathname
    assert.deepEqual(anchors(band()), [], pathname)
  }
  state.pathname = '/courses/business-mathematics/quiz'
  assert.deepEqual(anchors(band({ trail: false, course: { code: 'BUS221' } })), [])
  for (const file of ['app/error.tsx', 'app/global-error.tsx', 'app/not-found.tsx',
    'app/courses/[slug]/quiz/ResumeScreen.tsx', 'app/courses/[slug]/quiz/loading.tsx']) {
    assert.match(fs.readFileSync(path.join(root, file), 'utf8'), /<PageBand trail=\{false\}/, file)
  }
}))

test('the trail keeps the slash separator and preserves full code text and keyboard links', async () => fixture(({ state, band }) => {
  state.pathname = '/courses/business-mathematics/notes/1'
  const html = band({ course: { code: 'LONGEST-COURSE-CODE-221' } })
  assert.match(html, /aria-label="Back to"/)
  assert.match(html, /<span aria-hidden="true">\/<\/span>/)
  assert.match(html, /title="LONGEST-COURSE-CODE-221"/)
  assert.equal((html.match(/student-focus-control/g) ?? []).length, 2)
}))
