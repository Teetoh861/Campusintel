// app/courses/[slug]/formulas/formulas-page.test.cjs — The Formulas page: a course's formulas, behind its study guide's
// access, one closed section a guide topic (titled as the guide titles it) that opens to that topic's formulas. Formulas
// that name no topic are one plain list. A course without formulas has no page.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const root = path.join(__dirname, '../../../..')
const { parseTopic } = require(path.join(root, 'scripts/managed-content/study-guides/parse.cjs'))
const { guideTopicPayload } = require(path.join(root, 'scripts/managed-content/study-guides.cjs'))

const QUESTION = '11111111-1111-4111-8111-111111111111'
const guide = (name, number) => ({ itemId: `g${number}`, publishedRevision: 1, ...guideTopicPayload(parseTopic(fs.readFileSync(
  path.join(root, 'scripts/managed-content/study-guides/source/ACC-CM201', name), 'utf8'), name), QUESTION, [{ topic: 'Any', named: false }]) })
const topics = [guide('T1.md', 1), guide('T4.md', 4)]
const breakEven = { name: 'Break-even point', formula: 'BEQ = FC / (P − v)', explanation: 'Fixed cost over unit contribution.',
  example: 'FC = ₦1,000,000; P − v = ₦2,000 → 500 units', topic: 4 }
const cost = { name: 'Cost of goods sold', formula: 'COGS = Opening + Purchases − Closing', topic: 1 }
const margin = { name: 'Margin of safety', formula: 'MOS = Actual − BEQ', topic: 4 }
const loose = { name: 'Gross profit', formula: 'GP = Sales − COGS' }

const route = { slug: 'financial-accounting', href: '/courses/financial-accounting', course: { slug: 'financial-accounting', code: 'ACC 201', title: 'Static' } }
const course = content => ({ institutionalCourseId: 'inst', code: 'ACC-CM201', title: 'Financial Accounting', isFree: true,
  applicability: [], repository: { state: 'shelved', repositoryCourseId: 'repo', contentKey: 'financial-accounting', isShared: false, route },
  content })
const ready = { state: 'ready', study: { notes: true, cbtPractice: true, theory: false, overview: true } }
const result = formulaSheet => ({ status: 'ok', course: course(ready),
  learning: { overview: { title: 'Overview', body: 'Body.', ...(formulaSheet ? { formulaSheet } : {}) }, notes: topics,
    theoryPractice: false, theoryPracticeItems: [], theoryQuestions: [] },
  practice: { href: '/courses/financial-accounting/quiz', bankSize: 600, attemptSize: 50, timerSeconds: 2400 } })

const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

async function page(run) {
  const load = Module._load, tsx = Module._extensions['.tsx'], cache = new Map(Object.entries(require.cache))
  const state = { result: result([breakEven, cost, margin]) }
  function StudentAccessGate() { return null }
  try {
    Module._extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, file)
    const central = require(path.join(root, 'lib/courses/read-model.ts'))
    Module._load = function(name, ...args) {
      if (name === '@/components/auth/StudentAccessGate') return { StudentAccessGate }
      if (name === '@/components/auth/NavigationSession') return { useNavigationSession: () => ({ signedIn: true }) }
      if (name === 'next/navigation') return { usePathname: () => '/courses/financial-accounting/formulas',
        redirect: destination => { throw new Error('redirect:' + destination) }, notFound: () => { throw new Error('notFound') } }
      if (name === '@/lib/supabase/server') return { createClient: async () => ({ name: 'client' }) }
      if (name === '@/lib/auth/student-state') return { getStudentSessionContext: async () => ({ user: { id: 'student' }, sessionId: 'session' }) }
      if (name === '@/lib/courses/read-model') return { ...central, getStudentCourseBySlugForVerifiedStudent: async () => state.result }
      if (name === '@/lib/entitlements/server') return { readPlansOnSale: async () => false }
      return load.call(this, name, ...args)
    }
    const Page = require('./page.tsx').default
    await run({ state, render: async () => {
      const gated = await Page({ params: Promise.resolve({ slug: 'financial-accounting' }) })
      assert.equal(gated.type, StudentAccessGate)
      assert.equal(gated.props.returnPath, '/courses/financial-accounting/formulas')
      const child = gated.props.children('page-token')
      return renderToStaticMarkup(await child.type(child.props))
    } })
  } finally {
    Module._load = load
    if (tsx) Module._extensions['.tsx'] = tsx; else delete Module._extensions['.tsx']
    for (const key of Object.keys(require.cache)) if (!cache.has(key)) delete require.cache[key]
  }
}

test('each guide topic with formulas is one closed section, in topic order, titled as the guide titles it', async () => page(async ({ render }) => {
  const html = await render()
  assert.match(html, /<h1[^>]*>Formulas<\/h1>/)
  assert.match(text(html), /ACC-CM201 · Financial Accounting/)
  const sections = [...html.matchAll(/<details class="student-formula-topic"(\s+open="")?>([\s\S]*?)<\/details>/g)]
  assert.deepEqual(sections.map(match => text(match[2].match(/<summary[\s\S]*?<\/summary>/)[0])),
    [`1 ${topics[0].title} 1 formula`, `4 ${topics[1].title} 2 formulas`])
  assert.ok(sections.every(match => match[1] === undefined), 'two topics: each opens on its own')
  // A formula: its name, its box, and an explanation and example only where given.
  const [first, second] = [...sections[1][2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(match => match[1])
  assert.match(first, /<b>Break-even point<\/b>/)
  assert.match(first, /<code>/)
  assert.match(text(first), /Fixed cost over unit contribution\. Example FC = ₦1,000,000; P − v = ₦2,000 → 500 units/)
  assert.equal(text(second).replace(/\s/g, ''), 'MarginofsafetyMOS=Actual−BEQ'.replace(/\s/g, ''))
  assert.doesNotMatch(html, /Example<\/[^>]*>[^<]*<\/[^>]*><\/li><\/ul><\/details><\/li><\/ol>[\s\S]*Margin/, 'no empty example')
  assert.doesNotMatch(html, /\\\(|\\frac|katex|<script/)
}))

test('one topic opens on arrival; formulas that name no topic are one plain list', async () => page(async ({ state, render }) => {
  state.result = result([margin, breakEven])
  let html = await render()
  assert.equal((html.match(/<details class="student-formula-topic" open="">/g) ?? []).length, 1)
  state.result = result([loose, breakEven])
  html = await render()
  assert.match(html, /<ul class="student-formula-list student-formula-loose" aria-label="Formulas"><li><b>Gross profit<\/b>/)
  assert.equal((html.match(/<details class="student-formula-topic">/g) ?? []).length, 1, 'with a list above, the topic stays closed')
  // A topic the guide does not publish keeps its number.
  state.result = result([{ ...margin, topic: 9 }])
  assert.match(text(await render()), /9 Topic 9 1 formula/)
}))

test('a course without formulas has no Formulas page', async () => page(async ({ state, render }) => {
  for (const sheet of [null, []]) {
    state.result = result(sheet)
    await assert.rejects(render(), /notFound/)
  }
}))

test('the formulas page is styled: no disclosure marker, the chevron turns when open, the plain list keeps the list width', () => {
  const css = fs.readFileSync(path.join(root, 'styles/student-app.css'), 'utf8')
  assert.match(css, /\.student-formula-topic\[open\] \.student-formula-topic-go \{[^}]*rotate/)
  assert.match(css, /\.student-formula-topic > summary\.student-topic-row \{[^}]*list-style: none/)
  assert.match(css, /\.student-formula-topic > summary::-webkit-details-marker \{ display: none; \}/)
  assert.match(css, /\.student-formula-loose \{ max-width: 720px;/, 'the plain list is held to the topic list width')
})
