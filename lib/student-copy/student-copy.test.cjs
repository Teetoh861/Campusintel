// lib/student-copy/student-copy.test.cjs — Copy guard: no word or phrase from docs/student-copy.md rule 2 reaches a
// student. Checks rendered text (JSX text, visible attributes, sentence-like strings), never code names or comments.
// Rule 2 has one exception, below; any other match fails, and so does the exception if it is not used exactly once.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { BANNED, bannedPhrases, studentFiles, visibleTextIn } = require('./scan.cjs')

const ROOT = process.cwd()

// Owner, 6 Dec 2026: "Early Access" is the plan's name in the Dashboard's Plan field, and only there. The exception is
// that one text, whole, in the card that draws the field.
const EXCEPTION = { file: 'components/dashboard/StudentIdentity.tsx', label: 'Early Access', text: 'Early Access' }
const isException = ({ file, label, text }) => file === EXCEPTION.file && label === EXCEPTION.label && text === EXCEPTION.text
const describe = breach => `${breach.file}:${breach.line} [${breach.label}] ${breach.text}`

test('old support and study guide labels cannot return, while student uploads still use notes', () => {
  const samples = ['Help & Support', 'Help &amp; Support', 'Notes', 'Notes | CampusIntell', 'Notes · Practice', 'Open notes', 'Notes by topic',
    'Notes topic', 'Choose a notes topic', 'Open your notes topic', 'notes topics',
    'A complete notes topic from one of your courses', 'Full access to your courses, notes and practice',
    'Made by Campus Bot from this topic’s notes.', "Made by Campus Bot from this topic's notes.", 'From the notes:']
  for (const text of samples) {
    assert.ok(BANNED.some(({ pattern }) => pattern.test(text)), text)
  }
  for (const text of ['Study guide', 'Contact & Support', 'Upload your notes', 'Made by Campus Bot from your notes.',
    'From your notes:', 'Notes to the financial statements', 'Choose a study guide topic',
    'Full access to your courses, study guides and practice', 'From past papers and class notes']) {
    assert.equal(BANNED.some(({ pattern }) => pattern.test(text)), false, text)
  }
})

test('no student-facing text uses a word or phrase from rule 2, but for its one exception, used once', () => {
  const breaches = bannedPhrases(studentFiles(ROOT))
  assert.deepEqual(breaches.filter(breach => !isException(breach)).map(describe), [])
  // Used exactly once: a second "Early Access" in that file is a breach too, and so is losing the one there is.
  assert.deepEqual(breaches.filter(isException).map(({ file, label, text }) => `${file} [${label}] ${text}`),
    ['components/dashboard/StudentIdentity.tsx [Early Access] Early Access'])
})

test('rule 2\'s exception is the Plan field\'s name alone: not a sentence, not another file, not another phrase', () => {
  const breachesIn = (source, file) => visibleTextIn(source, file).flatMap(({ line, text }) =>
    BANNED.filter(({ pattern }) => pattern.test(text)).map(({ label }) => ({ file, line, label, text })))
  assert.deepEqual(breachesIn("const EARLY_ACCESS_PLAN = 'Early Access'", EXCEPTION.file).map(isException), [true])
  for (const [source, file] of [
    ["const EARLY_ACCESS_PLAN = 'Early Access'", 'components/dashboard/PrimaryCards.tsx'],
    ["const NAME = 'Early Access'", 'app/access/page.tsx'],
    ["const NAME = 'Early Access'", 'lib/entitlements/presentation.ts'],
    ['export function Plan() { return <p>Your Early Access ends 20 Dec</p> }', EXCEPTION.file],
    ["const NAME = 'early access'", EXCEPTION.file],
    ["const NAME = 'Free month'", EXCEPTION.file],
  ]) {
    const found = breachesIn(source, file)
    assert.equal(found.length, 1, `${file}: ${source}`)
    assert.equal(isException(found[0]), false, `${file}: ${source}`)
  }
  // Only the Dashboard renders that card, so the name cannot reach another screen through it.
  const importers = studentFiles(ROOT).filter(file => /['"][^'"]*\/StudentIdentity['"]/.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
  assert.deepEqual(importers, ['app/dashboard/page.tsx'])
})

test('the guard rejects Something went wrong in student text, including its old retry message', () => {
  const phrase = BANNED.find(({ label }) => label === 'Something went wrong')
  assert.ok(phrase)
  const source = `const COPY = "Something went wrong. Try again."
    export function View() { return <h1>Something went wrong.</h1> }`
  assert.equal(visibleTextIn(source, 'view.tsx').filter(({ text }) => phrase.pattern.test(text)).length, 2)
  assert.ok(phrase.pattern.test('something went wrong'))
})

test('the guard rejects free month where a student reads it, and leaves its code names and comments alone', () => {
  const phrase = BANNED.find(({ label }) => label === 'free month')
  assert.ok(phrase)
  const source = `
    // Claim your free month: a comment may name it.
    /* What a free month gives */
    import { FreeMonthCard } from './FreeMonthCard'
    export const COPY = { error: 'Couldn’t start your free month. Try again.' }
    export function FreeMonthOffer({ on, post }) {
      const claim = () => post({ action: 'claim-free-month' })
      return <section data-free-month="offer" aria-labelledby="free-month-title" className="free-month">
        <h2 id="free-month-title">Your free month</h2>
        <FreeMonthCard title={on ? 'Free month' : 'Free pass'} description="What your free month gives, and when it ends." />
        <a href="/access#claim-free-month" onClick={claim}>{COPY.error}</a>
      </section>
    }`
  // Caught in a sentence literal, JSX text, a title prop and a description prop; nothing else in the source is read as text.
  const found = visibleTextIn(source, 'view.tsx').map(({ text }) => text)
  assert.deepEqual(found, ['Couldn’t start your free month. Try again.', 'Your free month', 'Free month', 'Free pass',
    'What your free month gives, and when it ends.'])
  assert.deepEqual(found.filter(text => phrase.pattern.test(text)), ['Couldn’t start your free month. Try again.',
    'Your free month', 'Free month', 'What your free month gives, and when it ends.'])
  // The internal names never read as the phrase, wherever they are written.
  for (const name of ['claim-free-month', 'data-free-month', 'FreeMonthCard', 'freeMonth', 'free_month', 'FREE_MONTH_COPY']) {
    assert.equal(phrase.pattern.test(name), false, name)
  }
  assert.ok(phrase.pattern.test('two free months'))
})

test('the guard reads the screens students use', () => {
  const files = studentFiles(ROOT)
  for (const file of ['app/courses/[slug]/theory/SelfAssessment.tsx', 'app/courses/[slug]/quiz/IntroScreen.tsx',
    'app/courses/ai-practice/[courseId]/PersonalPractice.tsx', 'app/access/page.tsx', 'app/login/LoginForm.tsx',
    'components/dashboard/PrimaryCards.tsx', 'lib/landing/content.ts', 'lib/entitlements/presentation.ts',
    'lib/ai-practice/contract.ts']) assert.ok(files.includes(file), file)
  assert.equal(files.some(file => /(?:^|\/)admin\/|^lib\/data\/|\.test\./.test(file)), false)
})

test('visible text is caught wherever a student reads it', () => {
  const source = `
    const TITLE = 'Model answer'
    export const COPY = { lede: 'AI questions for you' }
    export function View({ tone }) {
      return <section aria-label="Server status">
        <h2>{tone === 'a' ? 'Your self-assessment' : 'Done'}</h2>
        <p>Your work is saved to CampusIntell.</p>
        <p>{\`\${1} graded answers\`}</p>
      </section>
    }`
  const labels = visibleTextIn(source, 'view.tsx')
    .flatMap(({ text }) => BANNED.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label))
  assert.deepEqual([...new Set(labels)].sort(),
    ['AI', 'graded', 'model answer', 'saved or sent to CampusIntell', 'self-assessment', 'server'].sort())
})

test('a short literal rendered as JSX text is checked too, such as {\'AI\'}', () => {
  const source = `export function View({ on }) {
      return <p>{'AI'} {on ? 'AI' : 'Campus Bot'} {on && 'AI'} {('AI')} <>{'AI'}</></p>
    }`
  const found = visibleTextIn(source, 'view.tsx').filter(({ text }) => BANNED.find(b => b.label === 'AI').pattern.test(text))
  assert.equal(found.length, 5)
})

test('attributes and props a student reads are checked however their value is written', () => {
  const source = `export function View({ on, n }) {
      return <form aria-label={'AI'} title={on ? 'graded' : 'Search'}>
        <img alt={on && 'database'} src="/x.png" />
        <input placeholder={(\`\${n} server\`)} />
        <Notice title={'unverified'} description={on ? 'Done' : 'self-assessed'} />
        <Card aria-label="AI" />
      </form>
    }
    export const LINKS = [{ title: 'AI', description: 'graded', href: '/server', label: 'database', id: 'ai-link' }]`
  const labels = visibleTextIn(source, 'view.tsx')
    .flatMap(({ text }) => BANNED.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label))
  assert.deepEqual(labels.sort(), ['AI', 'AI', 'AI', 'database', 'database', 'graded', 'graded', 'self-assessment', 'server',
    'unverified'].sort())
})

test('hidden attributes and object keys stay ignored under the attribute check', () => {
  const source = `export function View({ on }) {
      return <a className={on ? 'ai' : 'server'} href={'/database'} data-state={'graded'} id={'ai'}>Open</a>
    }
    export const MAP = { 'title': 1, graded: { label: 'Ready' } }`
  assert.deepEqual(visibleTextIn(source, 'view.tsx').map(entry => entry.text), ['Open', 'Ready'])
})

test('code names, comments, imports and non-visible values are ignored', () => {
  const source = `
    // The server grades the attempt; AI output is unverified.
    /* model answer and database notes */
    import { serverClient } from '@/lib/supabase/server'
    import 'server-only'
    type Status = 'graded' | 'unverified'
    const graded = useRef(false)
    if (outcome.status === 'graded') finish()
    const map = { graded: 1, 'database': 2 }
    console.error('database unavailable')
    throw new Error('AI provider error')
    export function View() {
      return <div className="server-card" data-state="graded" id="ai-heading">Ready</div>
    }`
  assert.deepEqual(visibleTextIn(source, 'view.tsx').map(entry => entry.text), ['Ready'])
})

test('Campus Bot sets carry the one label from rule 6', () => {
  const { PERSONAL_PRACTICE_DISCLAIMER } = require('../ai-practice/contract.ts')
  assert.equal(PERSONAL_PRACTICE_DISCLAIMER, 'Made by Campus Bot from your notes.')
})
