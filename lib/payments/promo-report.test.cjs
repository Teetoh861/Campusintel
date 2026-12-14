const { test } = require('node:test')
const assert = require('node:assert/strict')
const { promoReportEmail, readPromoReportKey, sendPromoReports, PROMO_REPORTS_PER_RUN } = require('./promo-report.ts')

const ID = '10000000-0000-4000-8000-000000000001'
const KEY = 're_fixture_only_0000000001'
const rows = [
  { day: '2026-12-14', plan: 'standard_semester', amount_kobo: 350000 },
  { day: '2026-12-16', plan: 'plus_semester', amount_kobo: 550000 },
  { day: '2026-12-19', plan: 'standard_session', amount_kobo: 650000 },
]
const content = (extra = {}) => ({ code: 'LEGACY500', department: 'Accounting', week_start: '2026-12-14',
  started_on: '2026-12-12', first_report: false, week_count: 3, total_count: 12, week_discount_kobo: 150000,
  total_discount_kobo: 600000, earlier_refunded: 0, earlier_removed: 0, payments: rows, ...extra })
const NORMAL = `LEGACY500 weekly report
14–20 December 2026

This week: 3 Accounting students paid with LEGACY500.
Total so far: 12 students, since LEGACY500 started on 12 December 2026.
Discount given: ₦1,500 this week, ₦6,000 in total.

Payments this week
14 Dec, Standard · Semester, ₦3,500
16 Dec, Plus · Semester, ₦5,500
19 Dec, Standard · Session, ₦6,500

Replies to this email reach the CampusIntell team.
`

test('exact plain text for a normal, empty and first week, with Lagos dates and the shared plan and money labels', () => {
  assert.deepEqual(promoReportEmail(content()), { subject: 'LEGACY500 weekly report: 14–20 Dec 2026', text: NORMAL })
  assert.equal(promoReportEmail(content({ week_count: 0, week_discount_kobo: 0, payments: [] })).text,
    NORMAL.replace('3 Accounting students', 'no Accounting students').replace('₦1,500 this week', '₦0 this week')
      .replace('\nPayments this week\n14 Dec, Standard · Semester, ₦3,500\n16 Dec, Plus · Semester, ₦5,500\n19 Dec, Standard · Session, ₦6,500\n', ''))
  const earlier = Array.from({ length: 9 }, () => ({ day: '2026-12-12', plan: 'plus_session', amount_kobo: 1050000 }))
  const first = promoReportEmail(content({ first_report: true, payments: [...earlier, ...rows] }))
  assert.equal(first.text, NORMAL.replace('Payments this week\n', 'Payments since 12 December 2026\n' +
    '12 Dec, Plus · Session, ₦10,500\n'.repeat(9)))
})

test('month/year boundaries, singulars, all-students code and anonymous corrections', () => {
  const nextYear = promoReportEmail(content({ week_start: '2026-12-28', week_count: 1, total_count: 1, department: null,
    earlier_refunded: 1, earlier_removed: 1, payments: [] }))
  assert.equal(nextYear.subject, 'LEGACY500 weekly report: 28 Dec 2026 – 3 Jan 2027')
  assert.match(nextYear.text, /^LEGACY500 weekly report\n28 December 2026 – 3 January 2027\n/)
  assert.match(nextYear.text, /This week: 1 student paid/)
  assert.match(nextYear.text, /Total so far: 1 student,/)
  assert.match(nextYear.text, /1 earlier payment was refunded, so it no longer counts\.\n1 earlier payment was removed from the count\./)
  const plural = promoReportEmail(content({ earlier_refunded: 2, earlier_removed: 3 })).text
  assert.match(plural, /2 earlier payments were refunded, so they no longer count\./)
  assert.match(plural, /3 earlier payments were removed from the count\./)
  assert.match(promoReportEmail(content({ department: null, week_count: 0, payments: [] })).text, /no students paid/)
  assert.match(promoReportEmail(content({ week_start: '2026-11-30' })).subject, /30 Nov 2026 – 6 Dec 2026$/)
})

test('no identity, level, time or provider field is admitted to the rendered content', () => {
  for (const identity of [{ name: 'Ada Obi' }, { email: 'ada.obi@example.test' }, { student_id: ID },
    { order_id: ID }, { level: 200 }, { used_at: '2026-12-14T12:34:56Z' }, { bachs: 'ch_PRIVATE' }]) {
    assert.throws(() => promoReportEmail({ ...content(), ...identity }))
    assert.throws(() => promoReportEmail(content({ payments: [{ ...rows[0], ...identity }] })))
  }
  const email = JSON.stringify(promoReportEmail(content()))
  assert.doesNotMatch(email, /Ada|Obi|@|[0-9a-f]{8}-[0-9a-f-]{27}|200 Level|\d\d:\d\d|bachs|ch_PRIVATE/i)
})

const snapshot = () => ({ code: 'LEGACY500', recipient: 'association@example.test', week_start: '2026-12-14',
  previous_report_id: null, counted_use_ids: [1, 2, 3], content: content() })
const report = (id = ID) => ({ report_id: id, recipient: 'association@example.test', subject: 'Frozen subject',
  body: 'Frozen text\n' })
function harness({ candidates = [snapshot()], reports = [report()], answer = async () => Response.json({ id: 'email_1' }),
  override } = {}) {
  const calls = [], sends = []
  const pending = [...reports]
  const rpc = async (fn, args, options) => {
    calls.push({ fn, args, options })
    if (override) { const value = await override(fn, args, options); if (value !== undefined) return value }
    if (fn === 'due_promo_reports') return candidates
    if (fn === 'queue_promo_report') return { state: 'queued' }
    if (fn === 'claim_promo_report') return pending.length ? [pending.shift()] : []
    return { state: args.p_sent ? 'sent' : 'retry' }
  }
  const fetch = async (url, init) => {
    sends.push({ url, init, body: JSON.parse(init.body) })
    return answer(sends.length, init.signal)
  }
  return { calls, sends, deps: { rpc, apiKey: KEY, fetch } }
}

test('queue frozen text, claim, send only stored text and mark sent, using the id and approved email headers', async () => {
  const h = harness()
  assert.deepEqual(await sendPromoReports(h.deps, Date.now() + 6000), { state: 'sent', queued: 1, sent: 1, failed: 0 })
  assert.deepEqual(h.calls.map(call => call.fn), ['due_promo_reports', 'queue_promo_report', 'claim_promo_report',
    'finish_promo_report', 'claim_promo_report'])
  assert.equal(h.calls[1].args.p_body, NORMAL)
  assert.equal(h.calls[1].args.p_subject, 'LEGACY500 weekly report: 14–20 Dec 2026')
  assert.equal(h.sends[0].url, 'https://api.resend.com/emails')
  const { init, body } = h.sends[0]
  assert.equal(init.redirect, 'error')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers.Authorization, `Bearer ${KEY}`)
  assert.equal(init.headers['Idempotency-Key'], ID)
  assert.deepEqual(body, { from: 'CampusIntell <no-reply@auth.campusintell.com>', reply_to: 'hello@campusintell.com',
    to: ['association@example.test'], subject: 'Frozen subject', text: 'Frozen text\n' })
  assert.equal('html' in body, false)
  assert.ok(h.calls.every(call => call.options.signal instanceof AbortSignal && call.options.timeoutMs === 1000))
  assert.deepEqual(h.calls[3].args, { p_report_id: ID, p_lease_token: h.calls[2].args.p_lease_token, p_sent: true })
})

test('missing key still queues without claiming, regardless of PAYMENT_ALERTS_TO; key validation matches alerts', async () => {
  const h = harness()
  assert.deepEqual(await sendPromoReports({ ...h.deps, apiKey: null }, Date.now() + 6000),
    { state: 'not-configured', queued: 1, sent: 0, failed: 0 })
  assert.deepEqual(h.calls.map(call => call.fn), ['due_promo_reports', 'queue_promo_report'])
  assert.equal(h.sends.length, 0)
  assert.equal(readPromoReportKey({ PAYMENT_ALERTS_RESEND_KEY: KEY }), KEY)
  for (const key of [undefined, '', ` ${KEY}`, 'bad', 're_short']) assert.equal(readPromoReportKey({ PAYMENT_ALERTS_RESEND_KEY: key }), null)
})

test('a lost send answer retries the same report id and text; short errors never contain the provider message', async () => {
  const retry = harness({ candidates: [], reports: [report(), report()], answer: async n => {
    if (n === 1) throw new TypeError('lost answer: ada.obi@example.test')
    return Response.json({ id: 'same_email' })
  } })
  await sendPromoReports(retry.deps, Date.now() + 6000)
  assert.deepEqual(retry.sends[0].body, retry.sends[1].body)
  assert.equal(retry.sends[0].init.headers['Idempotency-Key'], retry.sends[1].init.headers['Idempotency-Key'])
  assert.equal(retry.calls.find(call => call.fn === 'finish_promo_report').args.p_error, 'network')
  for (const [response, code] of [[Response.json({ name: 'validation_error', message: 'ada.obi@example.test' }, { status: 422 }),
    'http-422:validation_error'], [Response.json({ name: 'PRIVATE MESSAGE' }, { status: 429 }), 'http-429'],
    [new Response('<html>PRIVATE MESSAGE</html>', { status: 502 }), 'http-502']]) {
    const h = harness({ candidates: [], answer: async () => response })
    assert.equal((await sendPromoReports(h.deps, Date.now() + 6000)).failed, 1)
    assert.equal(h.calls.find(call => call.fn === 'finish_promo_report').args.p_error, code)
    assert.doesNotMatch(JSON.stringify(h.calls), /ada\.obi|PRIVATE MESSAGE/)
  }
})

test('a stale candidate is skipped; a malformed snapshot stops before it can be queued or sent', async () => {
  const stale = harness({ reports: [], override: async fn => fn === 'queue_promo_report' ? { state: 'changed' } : undefined })
  assert.equal((await sendPromoReports(stale.deps, Date.now() + 6000)).queued, 0)
  const h = harness({ candidates: [{ ...snapshot(), content: { ...content(), student_name: 'Ada' } }] })
  await assert.rejects(sendPromoReports(h.deps, Date.now() + 6000), /unexpected answer/)
  assert.deepEqual(h.calls.map(call => call.fn), ['due_promo_reports'])
  assert.equal(h.sends.length, 0)
})

test('deadline admission and five-send cap leave work for the next run', async () => {
  const empty = harness()
  assert.deepEqual(await sendPromoReports({ ...empty.deps, now: () => 100 }, 100),
    { state: 'deferred', queued: 0, sent: 0, failed: 0 })
  assert.equal(empty.calls.length, 0)
  const many = harness({ candidates: [], reports: Array.from({ length: 8 }, (_, i) =>
    report(`10000000-0000-4000-8000-${String(i).padStart(12, '0')}`)) })
  assert.equal((await sendPromoReports({ ...many.deps, now: () => 0 }, 6000)).sent, PROMO_REPORTS_PER_RUN)
  let clock = 0
  const slow = harness({ candidates: [], override: async fn => { if (fn === 'claim_promo_report') clock = 4001 } })
  await sendPromoReports({ ...slow.deps, now: () => clock }, 6000)
  assert.equal(slow.sends.length, 0, 'a slow claim cannot start a send without room to finish')
})

test('hanging transports and response bodies are bounded, even when they ignore abort', async () => {
  for (const answer of [() => new Promise(() => {}), async () => ({ ok: false, status: 500, json: () => new Promise(() => {}) })]) {
    const h = harness({ candidates: [], answer })
    const start = Date.now()
    assert.equal((await sendPromoReports(h.deps, start + 6000)).failed, 1)
    assert.ok(Date.now() - start < 3500)
    assert.equal(h.calls.find(call => call.fn === 'finish_promo_report').args.p_error, 'timeout')
  }
  const h = harness({ override: () => new Promise(() => {}) })
  await assert.rejects(sendPromoReports(h.deps, Date.now() + 6000), { name: 'PaymentTimeoutError' })
  assert.equal(h.sends.length, 0)
})
