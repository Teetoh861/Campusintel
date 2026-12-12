// app/my-courses/direct-entry/direct-entry.test.cjs — The Direct Entry picker: the verified student's offer with their
// picks ticked, one Save and Back to My Courses; a failed save keeps the ticks and says so plainly.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const ts = require('typescript')
const { elementNodes } = require('../../../lib/test/element-walker.cjs')
const { fixture: controlFixture } = require('../../../components/student/control-fixture.cjs')
const { AUTH_CONTINUITY_HEADER, AUTH_PATHS } = require('../../../lib/auth/constants.ts')

const GST102 = { institutionalCourseId: 'gst102-id', code: 'GST102', title: 'Nigerian Peoples and Culture', added: false }
const GST111 = { institutionalCourseId: 'gst111-id', code: 'GST111', title: 'Communication in English', added: true }
const PICKER = '/my-courses/direct-entry'
const SIGN_IN = AUTH_PATHS.login + '?next=' + encodeURIComponent(PICKER)

async function pageFixture(run) {
  const originalLoad = Module._load
  const originalTsx = Module._extensions['.tsx']
  const files = ['./page.tsx', './DirectEntryForm.tsx', './loading.tsx'].map(file => require.resolve(file))
  const state = {
    enabled: true, context: { user: { id: 'current-student' }, sessionId: 'live-session' }, contextError: null,
    result: { status: 'ok', courses: [GST102, GST111] }, reads: 0, client: { source: 'request-scoped RLS client' },
  }
  const local = relative => path.join(__dirname, '../../..', relative)
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, file)
    Module._load = function(name, ...args) {
      if (name === 'next/navigation') return { redirect: destination => { throw new Error('redirect:' + destination) } }
      if (name === '@/lib/auth/config') return { isStudentAuthEnabled: () => state.enabled }
      if (name === '@/lib/supabase/server') return { createClient: async () => state.client }
      if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async (_response, client) => {
        assert.equal(client, state.client)
        if (state.contextError) throw state.contextError
        return state.context
      } }
      if (name === '@/lib/auth/account-continuity') return { issueAccountContinuityToken: (id, sessionId) => `page:${id}:${sessionId}` }
      if (name === '@/lib/courses/read-model') return { getDirectEntryCoursesForVerifiedStudent: async client => {
        assert.equal(client, state.client, 'the offer is read on the verified client')
        state.reads++
        return state.result
      } }
      if (name === '@/components/auth/AuthFlowSync') return { AuthFlowSync: function AuthFlowSync() { return null } }
      if (name === '@/components/ui/skeleton') return {
        Skeleton: ({ className, ...props }) => React.createElement('div', { className, ...props }),
      }
      if (name === '@/lib/auth/constants') return originalLoad.call(this, local('lib/auth/constants.ts'), ...args)
      if (name === '@/components/chrome/Feedback') return originalLoad.call(this, local('components/chrome/Feedback.tsx'), ...args)
      if (name === '@/components/chrome/ui') return originalLoad.call(this, local('components/chrome/ui.tsx'), ...args)
      return originalLoad.call(this, name, ...args)
    }
    for (const file of files) delete require.cache[file]
    const page = require(files[0]).default
    const { DirectEntryForm } = require(files[1])
    const loading = require(files[2]).default
    await run({ state, page, DirectEntryForm, loading, render: async () => renderToStaticMarkup(await page()) })
  } finally {
    Module._load = originalLoad
    if (originalTsx) Module._extensions['.tsx'] = originalTsx; else delete Module._extensions['.tsx']
    for (const file of files) delete require.cache[file]
  }
}

const redirectOf = async promise => {
  try { await promise } catch (error) { return error.message }
  return null
}

test('the picker lists this semester\'s first-year GST courses with the student\'s picks ticked', async () => pageFixture(async f => {
  const tree = await f.page(), html = renderToStaticMarkup(tree)
  const nodes = elementNodes(tree)
  assert.equal(nodes.find(node => node.type?.name === 'AuthFlowSync').props.continuityToken, 'page:current-student:live-session')
  assert.deepEqual(nodes.find(node => node.type === f.DirectEntryForm).props, {
    courses: [{ id: 'gst102-id', code: 'GST102', title: 'Nigerian Peoples and Culture', added: false },
      { id: 'gst111-id', code: 'GST111', title: 'Communication in English', added: true }],
    continuityToken: 'page:current-student:live-session', api: '/api/direct-entry-courses', path: PICKER,
    returnPath: '/my-courses',
  })
  assert.match(html, /<h1[^>]*>First-year GST courses<\/h1>/)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.doesNotMatch(html, /Back to Dashboard|student-page-trail/, 'Back to My Courses is the one way back')
  assert.match(html, /<ul class="student-course-register" aria-label="First-year GST courses"/)
  const boxes = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map(match => match[0])
  assert.equal(boxes.length, 2)
  assert.doesNotMatch(boxes[0], /checked/)
  assert.match(boxes[1], /checked=""/)
  assert.ok(html.indexOf('GST102') < html.indexOf('Nigerian Peoples and Culture') &&
    html.indexOf('Nigerian Peoples and Culture') < html.indexOf('GST111'))
  assert.match(html, /<button type="submit"[^>]*>Save<\/button>/)
  assert.match(html, /<a [^>]*href="\/my-courses"[^>]*>Back to My Courses<\/a>/)
  assert.doesNotMatch(html, /Tick|Select|Choose|role="alert"|Couldn’t save/, 'no instructions and no message before a save')
  assert.equal(f.state.reads, 1)
}))

test('anyone offered nothing goes back to My Courses; no session goes to sign-in and back', async () => pageFixture(async f => {
  f.state.result = { status: 'ok', courses: [] }
  assert.equal(await redirectOf(f.page()), 'redirect:/my-courses')
  f.state.result = { status: 'signed-out' }
  assert.equal(await redirectOf(f.page()), 'redirect:' + SIGN_IN)
  f.state.result = { status: 'ok', courses: [GST111] }
  f.state.context = null
  assert.equal(await redirectOf(f.page()), 'redirect:' + SIGN_IN)
}))

test('a failed read offers a retry here and never an empty picker', async () => pageFixture(async f => {
  for (const [status, title] of [['unavailable', 'We couldn’t load your courses.'],
    ['invariant-failure', 'We couldn’t show the course details.']]) {
    f.state.result = { status }
    const html = await f.render()
    assert.ok(html.includes(title), status)
    assert.doesNotMatch(html, /<input\b|<form\b|>Save</)
  }
  f.state.result = { status: 'unavailable' }
  assert.match(await f.render(), /href="\/my-courses\/direct-entry"/)
  f.state.contextError = new Error('auth provider failure')
  const failed = await f.render()
  assert.ok(failed.includes('We couldn’t load your courses.'))
  assert.doesNotMatch(failed, /auth provider failure/)
  f.state.enabled = false
  f.state.reads = 0
  assert.match(await f.render(), /isn’t available right now/)
  assert.equal(f.state.reads, 0)
}))

test('the picker\'s own loading state names it and holds no controls', async () => pageFixture(async f => {
  const html = renderToStaticMarkup(f.loading())
  assert.match(html, /<h1[^>]*>First-year GST courses<\/h1>/)
  assert.match(html, /Loading your first-year GST courses\./)
  assert.doesNotMatch(html, /Loading your semester courses|<input\b|<button\b/)
}))

// The form's save, with controlled hooks and the bounded request replaced.
async function form(run) {
  await controlFixture(async f => {
    const load = Module._load, requests = [], destinations = []
    const replies = []
    global.window.location = { replace: target => destinations.push(target), reload: () => destinations.push('reload') }
    Module._load = function (name, ...args) {
      if (name === '@/lib/auth/client-request') return { fetchAuthReply: async (endpoint, init) => {
        requests.push({ endpoint, init })
        const reply = replies.shift()
        if (reply instanceof Error) throw reply
        return typeof reply === 'function' ? reply() : reply
      } }
      return load.call(this, name, ...args)
    }
    try {
      const { DirectEntryForm, DIRECT_ENTRY_SAVE_FAILED } = require('./DirectEntryForm.tsx')
      const props = { courses: [{ id: 'gst102-id', code: 'GST102', title: 'Nigerian Peoples and Culture', added: false },
        { id: 'gst111-id', code: 'GST111', title: 'Communication in English', added: true }],
      continuityToken: 'page-token', api: '/api/direct-entry-courses', path: PICKER, returnPath: '/my-courses' }
      // A save that navigates keeps the form held (the page is leaving), so each navigation needs a fresh mount.
      let view = f.mount(DirectEntryForm, props)
      const remount = () => { view = f.mount(DirectEntryForm, props); return view }
      const ui = () => {
        const nodes = f.nodes(view.render())
        return { nodes, boxes: nodes.filter(node => node.type === 'input' && node.props.type === 'checkbox'),
          submit: event => nodes.find(node => node.type === 'form').props.onSubmit(event ?? { preventDefault() {} }),
          button: nodes.find(node => node.type === 'button'), message: nodes.find(node => node.props?.tone === 'error') }
      }
      await run({ ...f, get view() { return view }, remount, ui, requests, replies, destinations, DIRECT_ENTRY_SAVE_FAILED })
    } finally { Module._load = load }
  })
}
const reply = (status, value) => ({ response: { status, ok: status >= 200 && status < 300 }, value })

test('Save sends the ticked courses with the page\'s token and returns to My Courses', async () => form(async f => {
  let view = f.ui()
  assert.deepEqual(view.boxes.map(box => box.props.checked), [false, true], 'the current picks are ticked')
  view.boxes[0].props.onChange({ currentTarget: { checked: true } })
  view = f.ui()
  assert.deepEqual(view.boxes.map(box => box.props.checked), [true, true])
  f.view.props = { ...f.view.props, continuityToken: 'later-token' }
  f.replies.push(reply(200, { status: 'saved', courseIds: ['gst102-id', 'gst111-id'] }))
  let prevented = 0
  await view.submit({ preventDefault() { prevented++ } })
  assert.equal(prevented, 1)
  assert.equal(f.requests.length, 1)
  const { endpoint, init } = f.requests[0]
  assert.equal(endpoint, '/api/direct-entry-courses')
  assert.equal(init.method, 'PUT')
  assert.equal(init.credentials, 'same-origin')
  assert.equal(init.cache, 'no-store')
  assert.equal(init.headers[AUTH_CONTINUITY_HEADER], 'page-token', 'the token the page was rendered with')
  assert.deepEqual(JSON.parse(init.body), { courseIds: ['gst102-id', 'gst111-id'] })
  assert.deepEqual(f.destinations, ['/my-courses'])
  assert.equal(f.ui().button.props.disabled, true, 'held while the page leaves')
  // Unticking is a save too: a fresh page with GST111 added, unticked.
  f.remount()
  f.ui().boxes[1].props.onChange({ currentTarget: { checked: false } })
  f.replies.push(reply(200, { status: 'saved', courseIds: [] }))
  await f.ui().submit()
  assert.deepEqual(JSON.parse(f.requests[1].init.body), { courseIds: [] })
  assert.deepEqual(f.destinations, ['/my-courses', '/my-courses'])
}))

test('a failed save keeps the ticks and says Couldn’t save. Try again. until the student changes something', async () => form(async f => {
  assert.equal(f.DIRECT_ENTRY_SAVE_FAILED, 'Couldn’t save. Try again.')
  f.ui().boxes[0].props.onChange({ currentTarget: { checked: true } })
  for (const failure of [reply(503, { status: 'unavailable' }), reply(400, { status: 'invalid-request' }),
    reply(200, { status: 'unavailable' }), new Error('connection')]) {
    f.replies.push(failure)
    await f.ui().submit()
    const view = f.ui()
    assert.equal(view.message.props.message, 'Couldn’t save. Try again.')
    assert.deepEqual(view.boxes.map(box => box.props.checked), [true, true], 'the ticks stay')
    assert.equal(view.button.props.disabled, false)
    assert.equal(view.button.props.children, 'Save')
    assert.deepEqual(f.destinations, [])
  }
  const html = f.html(f.view.render())
  assert.match(html, /role="alert"[^>]*>.*Couldn’t save\. Try again\./)
  assert.doesNotMatch(html, /503|400|unavailable|invalid/, 'no codes')
  f.ui().boxes[1].props.onChange({ currentTarget: { checked: false } })
  assert.equal(f.ui().message, undefined, 'the message goes once the student changes a tick')
}))

test('a lost session signs in again; another account or a moved offer reloads the page', async () => form(async f => {
  for (const answer of [reply(401, { status: 'signed-out' }), reply(409, { status: 'session-changed' }),
    reply(409, { status: 'changed' })]) {
    f.remount()
    f.replies.push(answer)
    await f.ui().submit()
  }
  assert.deepEqual(f.destinations, [SIGN_IN, 'reload', 'reload'])
  // A 401 or 409 that does not say why is a failed save, not a navigation.
  for (const answer of [reply(401, {}), reply(409, { status: 'conflict' })]) {
    f.remount()
    f.replies.push(answer)
    await f.ui().submit()
    assert.equal(f.ui().message.props.message, 'Couldn’t save. Try again.')
  }
  assert.equal(f.destinations.length, 3)
}))

test('one save at a time: while it runs the ticks and Save are held', async () => form(async f => {
  let finish
  f.replies.push(() => new Promise(resolve => { finish = resolve }))
  const first = f.ui().submit()
  await f.ui().submit()
  assert.equal(f.requests.length, 1, 'a second press sends nothing')
  const view = f.ui()
  assert.equal(view.button.props.children, 'Saving…')
  assert.equal(view.button.props.disabled, true)
  assert.equal(view.button.props['aria-busy'], true)
  assert.ok(view.boxes.every(box => box.props.disabled))
  finish(reply(200, { status: 'saved', courseIds: ['gst111-id'] }))
  await first
  assert.deepEqual(f.destinations, ['/my-courses'])
}))
