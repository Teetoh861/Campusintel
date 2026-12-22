// lib/student-emails/route.test.cjs — The cron answer: Vercel Cron's bearer secret (missing, short, wrong, right), the
// service key and site address read only after it, a private answer with counts only, a failed run answering 503 with
// nothing from the error, and the schedule in vercel.json.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { handleStudentEmails, STUDENT_EMAIL_RUN_BUDGET_MS } = require('./route.ts')

const CRON = 'c'.repeat(64)
const URL_ = 'https://campusintell.test/api/student-emails'
const request = authorization => new Request(URL_, authorization === undefined ? {} : { headers: { authorization } })

function deps(extra = {}) {
  const seen = { runDeps: 0, runs: [] }
  return { seen, deps: { cronSecret: CRON, now: () => 1_000,
    runDeps: () => { seen.runDeps += 1; return { rpc: async () => [], apiKey: null, origin: 'https://campusintell.com' } },
    run: async (runDeps, deadline) => {
      seen.runs.push({ runDeps, deadline })
      return { state: 'done', queued: 1, skipped: 0, sent: 1, failed: 0 }
    }, ...extra } }
}

test('only the cron secret runs it; nothing is read or sent for any other caller', async () => {
  for (const [header, secret] of [[undefined, CRON], ['Bearer ', CRON], [`Bearer ${'x'.repeat(64)}`, CRON],
    [`Bearer ${CRON}x`, CRON], [CRON, CRON], [`Bearer ${'s'.repeat(16)}`, 's'.repeat(16)], [`Bearer ${CRON}`, undefined]]) {
    const { seen, deps: d } = deps({ cronSecret: secret })
    const response = await handleStudentEmails(request(header), d)
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { status: 'unauthorized' })
    assert.deepEqual([seen.runDeps, seen.runs.length], [0, 0])
  }
})

test('an authorised run answers its counts privately, within a 50-second budget', async () => {
  const { seen, deps: d } = deps()
  const response = await handleStudentEmails(request(`Bearer ${CRON}`), d)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'ok', state: 'done', queued: 1, skipped: 0, sent: 1, failed: 0 })
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(seen.runs[0].deadline, 1_000 + STUDENT_EMAIL_RUN_BUDGET_MS)
  assert.equal(STUDENT_EMAIL_RUN_BUDGET_MS, 50_000)
  assert.equal(seen.runs[0].runDeps.now(), 1_000)
})

test('a failed run answers 503 with nothing from the error, and only the error’s name is logged', async () => {
  const logged = []
  const original = console.error
  console.error = (...args) => logged.push(args)
  try {
    for (const failing of [{ run: async () => { throw new TypeError('student@example.test PRIVATE') } },
      { runDeps: () => { throw new Error('NEXT_PUBLIC_SITE_URL PRIVATE') } }]) {
      const { deps: d } = deps(failing)
      const response = await handleStudentEmails(request(`Bearer ${CRON}`), d)
      assert.equal(response.status, 503)
      assert.deepEqual(await response.json(), { status: 'unavailable' })
    }
  } finally {
    console.error = original
  }
  assert.deepEqual(logged, [['student emails: run failed', 'TypeError'], ['student emails: run failed', 'Error']])
  assert.doesNotMatch(JSON.stringify(logged), /PRIVATE|@/)
})

test('Vercel Cron calls it every five minutes, on the Node.js runtime, for up to 60 seconds', () => {
  const crons = JSON.parse(readFileSync(join(__dirname, '..', '..', 'vercel.json'), 'utf8')).crons
  assert.deepEqual(crons.filter(cron => cron.path === '/api/student-emails'),
    [{ path: '/api/student-emails', schedule: '*/5 * * * *' }])
  // The schedules already there are unchanged.
  assert.deepEqual(crons.filter(cron => cron.path !== '/api/student-emails'), [
    { path: '/api/payments/reconcile', schedule: '*/5 * * * *' },
    { path: '/api/ai-practice/cleanup', schedule: '17 * * * *' }])
  const route = readFileSync(join(__dirname, '..', '..', 'app', 'api', 'student-emails', 'route.ts'), 'utf8')
  assert.match(route, /^export const runtime = 'nodejs'$/m)
  assert.match(route, /^export const dynamic = 'force-dynamic'$/m)
  assert.match(route, /^export const maxDuration = 60$/m)
  assert.match(route, /^export async function GET\(request: Request\)/m)
  assert.doesNotMatch(route, /export (async )?function (POST|PUT|PATCH|DELETE)/)
})
