// lib/student-emails/run.test.cjs — One run of the student payment emails against a fake database and a fake Resend:
// nothing without the key, frozen text queued once and sent verbatim, the same Idempotency-Key on every retry the
// database allows, the answers that stop a run, spacing, the per-run cap and the deadline. No network.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { renderStudentEmail } = require('./render.ts')
const { readStudentEmailKey } = require('./send.ts')
const { runStudentEmails, STUDENT_EMAILS_PER_RUN, SEND_SPACING_MS, SEND_SLOT_MS } = require('./run.ts')

const ORIGIN = 'https://campusintell.com'
const KEY = 're_fixture_only_0000000001'
const ORDER = '3f9a1c2b-7d4e-4a5b-8c6d-0e1f2a3b4c5d'
const USER = '11111111-1111-4111-8111-111111111111'
const id = n => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const snapshot = (extra = {}) => ({ email_key: `confirmation:${ORDER}`, kind: 'confirmation', order_id: ORDER, plan_part: 1,
  user_id: USER, last_day: null, recipient: 'student@example.test', send_before: '2026-12-23T13:05:00+00:00',
  content: { first_name: 'Ada', tier: 'standard', period: 'semester', amount_kobo: 400000,
    paid_at: '2026-12-21T13:05:00+00:00', session_label: '2026/2027', department: 'Accounting', level: '200L',
    first_period: 'First Semester', first_ends_at: '2027-03-08T23:00:00+00:00', second_period: null,
    second_starts_at: null, second_ends_at: null }, ...extra })
const claimedEmail = (n = 1, version = 1) => ({ email_id: id(n), idempotency_key: `${id(n)}:${version}`,
  recipient: 'student@example.test', subject: 'Frozen subject', body_text: 'Frozen text\n', body_html: '<p>Frozen</p>' })

function harness({ due = [snapshot()], emails = [claimedEmail()], answer = async () => Response.json({ id: 'email_1' }),
  override } = {}) {
  const calls = [], sends = [], sleeps = []
  const pending = [...emails]
  const rpc = async (fn, args, options) => {
    calls.push({ fn, args, options })
    if (override) { const value = await override(fn, args, options); if (value !== undefined) return value }
    if (fn === 'due_student_emails') return due
    if (fn === 'queue_student_email') return { state: 'queued' }
    if (fn === 'claim_student_email') return pending.length ? [pending.shift()] : []
    return { state: args.p_outcome === 'sent' ? 'sent' : args.p_outcome === 'refused' ? 'refused' : 'retry' }
  }
  const fetch = async (url, init) => {
    sends.push({ url, init, body: JSON.parse(init.body) })
    return answer(sends.length, init.signal)
  }
  return { calls, sends, sleeps, deps: { rpc, apiKey: KEY, origin: ORIGIN, fetch,
    sleep: async ms => { sleeps.push(ms) } } }
}
const finishes = h => h.calls.filter(call => call.fn === 'finish_student_email').map(call => call.args)

test('no key: nothing is queued, claimed or sent; the key is the payment alerts’ key, checked the same way', async () => {
  const h = harness()
  assert.deepEqual(await runStudentEmails({ ...h.deps, apiKey: null }, Date.now() + 50_000),
    { state: 'not-configured', queued: 0, skipped: 0, sent: 0, failed: 0 })
  assert.equal(h.calls.length, 0)
  assert.equal(h.sends.length, 0)
  assert.equal(readStudentEmailKey({ PAYMENT_ALERTS_RESEND_KEY: KEY }), KEY)
  for (const key of [undefined, '', ` ${KEY}`, 'bad', 're_short']) {
    assert.equal(readStudentEmailKey({ PAYMENT_ALERTS_RESEND_KEY: key }), null)
  }
})

test('queue the rendered email, then claim, send exactly the frozen email under its key, and record it sent', async () => {
  const h = harness()
  assert.deepEqual(await runStudentEmails(h.deps, Date.now() + 50_000),
    { state: 'done', queued: 1, skipped: 0, sent: 1, failed: 0 })
  assert.deepEqual(h.calls.map(call => call.fn), ['due_student_emails', 'queue_student_email', 'claim_student_email',
    'finish_student_email', 'claim_student_email'])
  const rendered = renderStudentEmail(snapshot(), ORIGIN)
  assert.deepEqual(h.calls[1].args, { p_snapshot: snapshot(), p_subject: rendered.subject, p_text: rendered.text,
    p_html: rendered.html })
  assert.equal(h.calls[0].args.p_limit, 20)
  const { url, init, body } = h.sends[0]
  assert.equal(url, 'https://api.resend.com/emails')
  assert.equal(init.method, 'POST')
  assert.equal(init.redirect, 'error')
  assert.equal(init.headers.Authorization, `Bearer ${KEY}`)
  assert.equal(init.headers['Idempotency-Key'], `${id(1)}:1`)
  // Only the frozen text: never the snapshot, the order or the account.
  assert.deepEqual(body, { from: 'CampusIntell <hello@campusintell.com>', reply_to: 'hello@campusintell.com',
    to: ['student@example.test'], subject: 'Frozen subject', text: 'Frozen text\n', html: '<p>Frozen</p>' })
  assert.deepEqual(finishes(h), [{ p_email_id: id(1), p_lease_token: h.calls[2].args.p_lease_token, p_outcome: 'sent',
    p_provider_email_id: 'email_1' }])
  assert.ok(h.calls.every(call => call.options.signal instanceof AbortSignal))
})

test('an unreadable snapshot is skipped and never queued; the others still go', async () => {
  const h = harness({ due: [{ ...snapshot(), content: { ...snapshot().content, card_last4: '4242' } }, snapshot()] })
  const run = await runStudentEmails(h.deps, Date.now() + 50_000)
  assert.deepEqual([run.skipped, run.queued], [1, 1])
  assert.equal(h.calls.filter(call => call.fn === 'queue_student_email').length, 1)
  assert.doesNotMatch(JSON.stringify(h.calls), /4242/)
  const stale = harness({ override: async fn => fn === 'queue_student_email' ? { state: 'changed' } : undefined })
  assert.equal((await runStudentEmails(stale.deps, Date.now() + 50_000)).queued, 0)
})

test('Resend’s answers: refused cancels and goes on; 429, 401 and 403 stop the run; short codes only', async () => {
  for (const [response, outcome, code, stop] of [
    [Response.json({ name: 'validation_error', message: 'student@example.test is invalid' }, { status: 422 }), 'refused',
      'http-422:validation_error', false],
    [Response.json({ name: 'validation_error' }, { status: 400 }), 'refused', 'http-400:validation_error', false],
    [Response.json({ name: 'rate_limit_exceeded', message: 'PRIVATE' }, { status: 429 }), 'not-taken',
      'http-429:rate_limit_exceeded', true],
    [Response.json({ name: 'daily_quota_exceeded' }, { status: 429 }), 'not-taken', 'http-429:daily_quota_exceeded', true],
    [Response.json({ name: 'missing_api_key' }, { status: 401 }), 'not-taken', 'http-401:missing_api_key', true],
    [Response.json({ name: 'PRIVATE MESSAGE' }, { status: 403 }), 'not-taken', 'http-403', true],
    [Response.json({ name: 'concurrent_idempotent_requests' }, { status: 409 }), 'uncertain',
      'http-409:concurrent_idempotent_requests', false],
    [new Response('<html>PRIVATE MESSAGE</html>', { status: 502 }), 'uncertain', 'http-502', false]]) {
    const h = harness({ due: [], emails: [claimedEmail(1), claimedEmail(2)], answer: async n =>
      n === 1 ? response.clone() : Response.json({ id: 'email_2' }) })
    const run = await runStudentEmails(h.deps, Date.now() + 50_000)
    assert.deepEqual(finishes(h)[0], { p_email_id: id(1), p_lease_token: finishes(h)[0].p_lease_token, p_outcome: outcome,
      p_error: code }, code)
    if (stop) {
      assert.deepEqual([run.state, run.stop, h.sends.length], ['stopped', code, 1], code)
    } else {
      assert.deepEqual([run.state, run.sent, run.failed, h.sends.length], ['done', 1, 1, 2], code)
    }
    assert.doesNotMatch(JSON.stringify(h.calls), /student@example\.test is|PRIVATE/)
  }
})

test('a lost answer retries under the same key (the database keeps it); two uncertain answers in a row stop the run', async () => {
  const h = harness({ due: [], emails: [claimedEmail(1), claimedEmail(2), claimedEmail(3)], answer: async () => {
    throw new TypeError('lost answer: student@example.test')
  } })
  const run = await runStudentEmails(h.deps, Date.now() + 50_000)
  assert.deepEqual([run.state, run.stop, run.failed, h.sends.length], ['stopped', 'uncertain', 2, 2])
  assert.deepEqual(finishes(h).map(args => [args.p_outcome, args.p_error]), [['uncertain', 'network'], ['uncertain', 'network']])
  assert.doesNotMatch(JSON.stringify(h.calls), /student@example\.test/)
  // The key is whatever the database leased: a retry of the same email arrives with the same key.
  const retry = harness({ due: [], emails: [claimedEmail(1, 1), claimedEmail(1, 1)], answer: async n => {
    if (n === 1) throw new TypeError('lost')
    return Response.json({ id: 'same_email' })
  } })
  await runStudentEmails(retry.deps, Date.now() + 50_000)
  assert.equal(retry.sends[0].init.headers['Idempotency-Key'], retry.sends[1].init.headers['Idempotency-Key'])
  assert.deepEqual(retry.sends[0].body, retry.sends[1].body)
  // One uncertain answer then a sent one: the run goes on.
  const recovered = harness({ due: [], emails: [claimedEmail(1), claimedEmail(2), claimedEmail(3)], answer: async n => {
    if (n === 1) throw new TypeError('lost')
    return Response.json({ id: `email_${n}` })
  } })
  assert.deepEqual(await runStudentEmails(recovered.deps, Date.now() + 50_000),
    { state: 'done', queued: 0, skipped: 0, sent: 2, failed: 1 })
})

test('sends start at least 250 ms apart, at most 40 a run, and never without room to finish before the deadline', async () => {
  let clock = 0
  const many = harness({ due: [], emails: Array.from({ length: 50 }, (_, n) => claimedEmail(n + 1)) })
  many.deps.now = () => clock
  many.deps.sleep = async ms => { many.sleeps.push(ms); clock += ms }
  const run = await runStudentEmails(many.deps, 600_000)
  assert.equal(run.sent, STUDENT_EMAILS_PER_RUN)
  assert.equal(many.sleeps.length, STUDENT_EMAILS_PER_RUN - 1)
  assert.ok(many.sleeps.every(ms => ms === SEND_SPACING_MS))
  // A deadline too close for one claim, send and record: nothing is claimed.
  const late = harness({ due: [] })
  assert.deepEqual(await runStudentEmails({ ...late.deps, now: () => 0 }, SEND_SLOT_MS - 1),
    { state: 'deferred', queued: 0, skipped: 0, sent: 0, failed: 0 })
  assert.equal(late.calls.length, 0)
  // Time spent queueing leaves no room: the queue goes on to the next run and no email is claimed.
  let slow = 0
  const tight = harness({ due: [snapshot()], override: async fn => { if (fn === 'due_student_emails') slow = 5_000 } })
  await runStudentEmails({ ...tight.deps, now: () => slow }, SEND_SLOT_MS + 4_000)
  assert.equal(tight.calls.some(call => call.fn === 'claim_student_email'), false)
  assert.equal(tight.sends.length, 0)
})

test('hanging transports and response bodies are bounded, and a hanging database stops the run without a send', async () => {
  for (const answer of [() => new Promise(() => {}), async () => ({ ok: false, status: 500, json: () => new Promise(() => {}) })]) {
    const h = harness({ due: [], emails: [claimedEmail(1)], answer })
    const start = Date.now()
    const run = await runStudentEmails(h.deps, start + 50_000)
    assert.equal(run.failed, 1)
    assert.ok(Date.now() - start < 6_500)
    assert.deepEqual([finishes(h)[0].p_outcome, finishes(h)[0].p_error], ['uncertain', 'timeout'])
  }
  const h = harness({ override: () => new Promise(() => {}) })
  await assert.rejects(runStudentEmails(h.deps, Date.now() + SEND_SLOT_MS + 500), { name: 'PaymentTimeoutError' })
  assert.equal(h.sends.length, 0)
})

test('a site address that is not the site’s own refuses the run before anything is read', async () => {
  const h = harness()
  await assert.rejects(runStudentEmails({ ...h.deps, origin: 'http://campusintell.com' }, Date.now() + 50_000))
  assert.equal(h.calls.length, 0)
})
