// lib/payments/payment-case-alerts.test.cjs — Alerts for payments that gave no plan or were overpaid (20261225130000), as
// the reconcile job queues and sends them. The database decides what is a case (supabase/tests/payment_case_alerts.test.sql);
// here: the job asks once a run, after the checks and before sending; a failure to queue, or a database without the
// migration, never stops a plan being added or a refund alert; and the email holds the kind, the payment reference and
// the command only. No network: every send goes to a recorded fetch.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { alertEmail, queuePaymentCaseAlerts, sendPaymentAlerts } = require('./alerts.ts')
const { handleReconcile, handleWebhook } = require('./routes.ts')
const { PaymentStoreError } = require('./rpc.ts')
const { createFakeProvider, fakeCheckoutId } = require('./fake.ts')

const ORDER = '3f2c9a1b-7d4e-4c2a-9b1f-0123456789ab'
const CRON = 'c'.repeat(40)
const CASES = {
  'payment-unfulfilled': 'Paid but no plan given',
  'payment-duplicate': 'Plan paid for twice',
  'payment-extra': 'Extra payment on a paid order',
  'payment-overpaid': 'Overpaid',
  'payment-amount-mismatch': 'Wrong amount paid',
}
const REFUND_KINDS = ['refund-failed', 'refund-needs-person', 'refund-conflict']
const alert = (n, kind) => ({ alert_id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, kind, order_id: ORDER,
  refund_id: null, attempts: 1 })
const run = deps => handleReconcile(new Request('https://campusintell.test/api/payments/reconcile',
  { headers: { authorization: `Bearer ${CRON}` } }), deps)

/** Route dependencies with the database stubbed: `queue` answers queue_payment_case_alerts. */
function job(queue) {
  const calls = []
  const rpc = async fn => {
    calls.push(fn)
    if (fn === 'queue_payment_case_alerts') return queue()
    return []
  }
  const provider = createFakeProvider()
  return { calls, deps: { rpc, checkoutProvider: provider, providerFor: () => provider, origin: 'https://campusintell.test',
    resolveStudent: async () => 'signed-out', cronSecret: CRON,
    sendAlerts: async (_deadline, cases) => { calls.push(cases ? 'send all' : 'send refunds')
      return { state: 'sent', sent: 1, failed: 0 } },
    sendPromoReports: async () => ({ state: 'sent', queued: 0, sent: 0, failed: 0 }) } }
}

test('each case has its own email: the kind, the payment reference and the command, and nothing personal', () => {
  for (const [kind, subject] of Object.entries(CASES)) {
    const email = alertEmail({ kind, order_id: ORDER }, 'production')
    assert.equal(email.subject, `${subject}: payment 3F2C9A1B7D`)
    assert.ok(email.text.endsWith('Check it with:\n\nnode -r ./lib/auth/test-loader.cjs scripts/entitlements/ops.cjs ' +
      `payment-status --project production --order ${ORDER}\n`), kind)
    // No amount, address, long number, or anything Bachs said.
    assert.doesNotMatch((email.subject + email.text).replace(ORDER, ''), /₦|NGN|kobo|@|[0-9]{7}|bachs/i, kind)
    // The same alert always gives the same email, as a reused idempotency key requires.
    assert.deepEqual(alertEmail({ kind, order_id: ORDER }, 'production'), email)
  }
  assert.equal(new Set(Object.keys(CASES).map(kind => alertEmail({ kind, order_id: ORDER }, 'test').text)).size, 5)
})

test('a payment case is sent exactly as a refund alert is, once the claim names every kind this app reads', async () => {
  const queue = Object.keys(CASES).map((kind, n) => alert(n + 1, kind))
  const sent = []
  const finished = []
  const claims = []
  const rpc = async (fn, args) => {
    if (fn === 'claim_payment_alerts') { claims.push(args); return queue.length === 0 ? [] : [queue.shift()] }
    finished.push([fn, args.p_alert_id, args.p_sent])
    return { state: 'sent' }
  }
  const fetch = async (_url, init) => {
    sent.push([init.headers['Idempotency-Key'], JSON.parse(init.body)])
    return new Response('{}', { status: 200 })
  }
  const settings = { apiKey: 're_fixture_only_0000000001', to: ['team@example.test'], project: 'production' }
  assert.deepEqual(await sendPaymentAlerts({ rpc, settings, fetch, paymentCases: true }, Date.now() + 60_000),
    { state: 'sent', sent: 5, failed: 0 })
  assert.ok(claims.every(args => args.p_kinds.join() === [...REFUND_KINDS, ...Object.keys(CASES)].join()))
  assert.deepEqual(sent.map(([key]) => key), [1, 2, 3, 4, 5].map(n => alert(n).alert_id))
  assert.deepEqual(sent.map(([, body]) => body.subject), Object.values(CASES).map(subject => `${subject}: payment 3F2C9A1B7D`))
  assert.ok(sent.every(([, body]) => Object.keys(body).sort().join() === 'from,subject,text,to'))
  assert.deepEqual(finished, [1, 2, 3, 4, 5].map(n => ['finish_payment_alert', alert(n).alert_id, true]))
  // Otherwise the claim is the one every database has, with no kinds at all.
  claims.length = 0
  await sendPaymentAlerts({ rpc, settings, fetch }, Date.now() + 60_000)
  assert.deepEqual(claims.map(args => Object.keys(args)), [['p_limit', 'p_lease_token']])
})

test('the job queues once a run, after the checks and before sending, and says how many', async () => {
  const { calls, deps } = job(() => 3)
  const response = await run(deps)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual(body.payment_cases, { state: 'queued', queued: 3 })
  assert.deepEqual(body.alerts, { state: 'sent', sent: 1, failed: 0 })
  assert.deepEqual(calls, ['claim_payment_checks', 'queue_payment_case_alerts', 'send all'])
})

test('a failure to queue never stops the refund alerts or the run, and logs no detail', async t => {
  const logged = []
  t.mock.method(console, 'error', (...parts) => logged.push(parts.join(' ')))
  // A database error, one without the function yet (the app released first), and an answer that can't be read.
  for (const queue of [() => { throw new Error('PRIVATE database words') }, () => undefined, () => ({ queued: 1 }), () => -1]) {
    const { calls, deps } = job(queue)
    const response = await run(deps)
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(body.payment_cases, { state: 'unavailable' })
    assert.deepEqual(body.alerts, { state: 'sent', sent: 1, failed: 0 })
    assert.equal(calls.at(-1), 'send refunds', 'refund alerts only: the claim every database has')
  }
  assert.equal(logged.length, 4)
  assert.doesNotMatch(logged.join('\n'), /PRIVATE/)
})

test('released before the migration, the job still adds a plan and sends the refund alerts', async t => {
  t.mock.method(console, 'error', () => {})
  const provider = createFakeProvider()
  const checkoutId = fakeCheckoutId(ORDER)
  provider.setCheckout(checkoutId, { status: 'completed', reference: ORDER, payment: { id: 'pay_1', status: 'succeeded',
    amountKobo: 406_000, requestedKobo: 406_000, currency: 'NGN', method: 'bank_transfer', paidAt: null } })
  const missing = fn => { throw new PaymentStoreError(`${fn} refused (PGRST202)`) }
  const due = [{ order_id: ORDER, action: 'check' }]
  const refunds = [alert(1, 'refund-failed'), alert(2, 'refund-conflict')]
  const calls = []
  // The database from before the migration: no queue function, and a claim that takes two arguments only.
  const rpc = async (fn, args) => {
    calls.push(fn)
    switch (fn) {
      case 'claim_payment_checks': return due.splice(0)
      case 'admin_payment_status': return { policy: { checkout_minutes: 60 }, orders: [{ id: ORDER, provider: 'fake',
        status: 'pending', amount_kobo: 400_000, currency: 'NGN', checkout_id: checkoutId, checkout_expires_at: null,
        expires_at: new Date().toISOString(), created_at: new Date().toISOString(), payments: [], refunds: [] }] }
      case 'fulfil_payment': return { state: 'recorded', outcome: 'fulfilled', order_status: 'paid' }
      case 'record_payment_check': return { state: 'recorded' }
      case 'claim_payment_alerts': return 'p_kinds' in args ? missing(fn) : refunds.splice(0, 1)
      case 'finish_payment_alert': return { state: 'sent' }
      default: return missing(fn)
    }
  }
  const sent = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    sent.push(JSON.parse(init.body).subject)
    return new Response('{}', { status: 200 })
  })
  const { deps } = job(() => 0)
  // The route's own sender, with this deployment's settings.
  delete deps.sendAlerts
  const saved = { key: process.env.PAYMENT_ALERTS_RESEND_KEY, to: process.env.PAYMENT_ALERTS_TO }
  process.env.PAYMENT_ALERTS_RESEND_KEY = 're_fixture_only_0000000001'
  process.env.PAYMENT_ALERTS_TO = 'team@example.test'
  t.after(() => {
    for (const [name, value] of [['PAYMENT_ALERTS_RESEND_KEY', saved.key], ['PAYMENT_ALERTS_TO', saved.to]]) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
  const response = await run({ ...deps, rpc, providerFor: () => provider })
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual([body.checked, body.fulfilled, body.failed], [1, 1, 0], 'the plan is added')
  assert.ok(calls.indexOf('fulfil_payment') < calls.indexOf('queue_payment_case_alerts'), 'before any alert work')
  assert.deepEqual(body.payment_cases, { state: 'unavailable' })
  assert.deepEqual(body.alerts, { state: 'sent', sent: 2, failed: 0 })
  assert.deepEqual(sent, ['Refund failed: payment 3F2C9A1B7D', 'Refund conflict: payment 3F2C9A1B7D'])
})

test('queueing stays inside the alerts\' slot: without time for the database call, the next run does it', async () => {
  const calls = []
  const rpc = async fn => { calls.push(fn); return 1 }
  assert.deepEqual(await queuePaymentCaseAlerts({ rpc, now: () => 7_001 }, 10_000), { state: 'deferred' })
  assert.deepEqual(calls, [])
  assert.deepEqual(await queuePaymentCaseAlerts({ rpc, now: () => 7_000 }, 10_000), { state: 'queued', queued: 1 })
  assert.deepEqual(calls, ['queue_payment_case_alerts'])
})

test('a webhook delivery never queues or sends an alert', async () => {
  const provider = createFakeProvider()
  const { calls, deps } = job(() => 1)
  const { body, headers } = provider.signedDelivery({ id: 'evt_1', type: 'collection.succeeded', data: {} })
  await handleWebhook(new Request('https://campusintell.test/api/payments/webhooks/bachs', { method: 'POST', headers, body }), deps)
  assert.ok(calls.includes('record_payment_event'))
  assert.ok(!calls.includes('queue_payment_case_alerts') && !calls.some(call => call.startsWith('send')))
})
