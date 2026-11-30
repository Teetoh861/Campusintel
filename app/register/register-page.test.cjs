// app/register/register-page.test.cjs — Sign-up while free access is offered (launch batch 3, owner items C8 and C9): it
// is step 1 of 3 and says, under its heading, "Get free access to all your courses until 20 December.", by the landing
// FAQ's rule (until the end of that day, Lagos, decided on the server per request). Afterwards, or while sign-in is
// switched off, neither shows. Run with lib/auth/test-loader.cjs preloaded.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const root = path.join(__dirname, '../..')
const { FREE_ACCESS_ENDS_AT } = require(path.join(root, 'lib/landing/content.ts'))
const END = Date.parse(FREE_ACCESS_ENDS_AT)
const LINE = 'Get free access to all your courses until 20 December.'

async function fixture(run) {
  const load = Module._load, tsx = Module._extensions['.tsx'], cache = { ...require.cache }, now = Date.now
  const state = { enabled: true, forms: [] }
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true },
    }).outputText, file)
    Module._load = function(name, ...args) {
      if (name === '@/lib/auth/config') return { isStudentAuthEnabled: () => state.enabled }
      if (name === '@/components/auth/SignedOutGate') return { SignedOutGate: ({ children }) => children }
      // The form is driven with its own handlers in lib/auth/recovery-ui.test.cjs; here, what the page hands it.
      if (name === './RegisterForm') return { RegisterForm: props => { state.forms.push(props)
        return React.createElement('register-form', { 'data-next': props.next }, props.offer) } }
      return load.call(this, name, ...args)
    }
    const file = path.join(__dirname, 'page.tsx')
    delete require.cache[file]
    const Page = require(file).default
    const html = async (at, params = {}) => {
      Date.now = () => at
      const gate = Page({ searchParams: Promise.resolve(params) })
      const content = gate.props.children
      return renderToStaticMarkup(await content.type(content.props))
    }
    await run({ state, html })
  } finally {
    Date.now = now
    Module._load = load
    if (tsx) Module._extensions['.tsx'] = tsx; else delete Module._extensions['.tsx']
    for (const key of Object.keys(require.cache)) if (!Object.hasOwn(cache, key)) delete require.cache[key]
  }
}

test('while free access is offered, sign-up is step 1 of 3 and names what an account gets, under its heading', async () => fixture(async f => {
  for (const at of [Date.parse('2026-12-01T08:00:00Z'), END - 1]) {
    const html = await f.html(at, { next: '/courses' })
    assert.match(html, /<p class="student-step">Step 1 of 3<\/p><h1 class="student-title mb-3">Create account<\/h1>/,
      'the step sits above the heading')
    assert.match(html, new RegExp(`<register-form data-next="/courses">${LINE}</register-form>`), 'the line goes under the heading')
    assert.deepEqual(f.state.forms.at(-1), { next: '/courses', offer: LINE })
  }
}))

test('from the end of 20 December (Lagos), or with sign-in switched off, there is no step and no line', async () => fixture(async f => {
  for (const at of [END, END + 86_400_000]) {
    const html = await f.html(at)
    assert.doesNotMatch(html, /Step \d of 3|free access/i, String(new Date(at).toISOString()))
    assert.equal(f.state.forms.at(-1).offer, null)
  }
  f.state.enabled = false
  const off = await f.html(END - 1)
  assert.doesNotMatch(off, /Step \d of 3|free access|register-form/i)
}))

test('the rule is the landing FAQ\'s, decided on the server: the page never depends on the device\'s clock', () => {
  const source = fs.readFileSync(path.join(__dirname, 'page.tsx'), 'utf8')
  assert.match(source, /freeAccessOffered\(Date\.now\(\)\)/)
  assert.match(source, /export const dynamic = 'force-dynamic'/, 'decided per request, never at build time')
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'RegisterForm.tsx'), 'utf8'), /Date\.now|new Date\(|FREE_ACCESS/,
    'the form only shows the line it is given')
})
