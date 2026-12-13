// lib/payments/alerts.test.cjs — Refund alerts from the reconcile job: claimed one at a time, sent through Resend with the
// alert's id as the idempotency key, then marked sent or failed with a short code. No network: every send goes to a
// recorded fetch. Nothing personal is ever in the email, and nothing is sent without both settings.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { ALERTS_PER_RUN, alertEmail, sendPaymentAlerts } = require('./alerts.ts')

const ORDER = '3f2c9a1b-7d4e-4c2a-9b1f-0123456789ab'
const SETTINGS = { apiKey: 're_fixture_only_0000000001', to: ['team@example.test'], project: 'production' }
const alert = (n, kind = 'refund-failed') => ({ alert_id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, kind,
  order_id: ORDER, refund_id: null, attempts: 1 })

function setup({ queue = [alert(1)], answer = () => new Response(JSON.stringify({ id: 'email_1' }), { status: 200 }) } = {}) {
  const calls = []
  const sends = []
  const pending = [...queue]
  const rpc = async (fn, args) => {
    calls.push({ fn, args })
    if (fn === 'claim_payment_alerts') return pending.length === 0 ? [] : [pending.shift()]
    return { state: args.p_sent ? 'sent' : 'retry' }
  }
  const fetch = async (url, init) => {
    sends.push({ url, init, body: JSON.parse(init.body) })
    return answer(sends.length)
  }
  return { calls, sends, deps: { rpc, settings: SETTINGS, fetch } }
}

test('claim, send with the alert id as Resend\'s idempotency key, then mark sent', async () => {
  const h = setup({ queue: [alert(1), alert(2, 'refund-conflict')] })
  assert.deepEqual(await sendPaymentAlerts(h.deps, Date.now() + 60_000), { state: 'sent', sent: 2, failed: 0 })
  assert.deepEqual(h.calls.map(call => call.fn), ['claim_payment_alerts', 'finish_payment_alert', 'claim_payment_alerts',
    'finish_payment_alert', 'claim_payment_alerts'])
  const lease = h.calls[0].args.p_lease_token
  assert.match(lease, /^[0-9a-f-]{36}$/)
  assert.deepEqual(h.calls[0].args, { p_limit: 1, p_lease_token: lease })
  assert.deepEqual(h.calls[1].args, { p_alert_id: alert(1).alert_id, p_lease_token: lease, p_sent: true })
  const [first] = h.sends
  assert.equal(first.url, 'https://api.resend.com/emails')
  assert.equal(first.init.method, 'POST')
  assert.equal(first.init.redirect, 'error')
  assert.equal(first.init.headers.Authorization, `Bearer ${SETTINGS.apiKey}`)
  assert.equal(first.init.headers['Idempotency-Key'], alert(1).alert_id)
  assert.deepEqual(first.body, { from: 'CampusIntell <no-reply@auth.campusintell.com>', to: ['team@example.test'],
    subject: 'Refund failed: payment 3F2C9A1B7D', text: 'Bachs refused or failed a refund. Check it with:\n\n' +
      `node -r ./lib/auth/test-loader.cjs scripts/entitlements/ops.cjs payment-status --project production --order ${ORDER}\n` })
  assert.equal(h.sends[1].init.headers['Idempotency-Key'], alert(2).alert_id)
  assert.equal(h.sends[1].body.subject, 'Refund conflict: payment 3F2C9A1B7D')
})

test('the email names the kind, the payment reference and the command: never a person, amount or Bachs\' words', () => {
  for (const kind of ['refund-failed', 'refund-needs-person', 'refund-conflict']) {
    const { subject, text } = alertEmail({ kind, order_id: ORDER }, 'test')
    assert.match(subject, /: payment 3F2C9A1B7D$/)
    assert.match(text, new RegExp(`--project test --order ${ORDER}\\n$`))
    assert.doesNotMatch((subject + text).replace(ORDER, ''), /₦|kobo|@|[0-9]{7}/i)
    // The same alert always gives the same email, as a reused idempotency key requires.
    assert.deepEqual(alertEmail({ kind, order_id: ORDER }, 'test'), { subject, text })
  }
  assert.equal(alertEmail({ kind: 'refund-needs-person', order_id: ORDER }, null).subject,
    'Refund needs a person: payment 3F2C9A1B7D')
  assert.match(alertEmail({ kind: 'refund-needs-person', order_id: ORDER }, null).text, /--project <project> --order/)
})

test('a failed send keeps a short code, never Resend\'s message, and is tried again later', async () => {
  for (const [answer, code] of [
    [() => new Response(JSON.stringify({ name: 'validation_error', message: 'to: team@example.test is invalid' }),
      { status: 422 }), 'http-422:validation_error'],
    [() => new Response(JSON.stringify({ name: 'Rate Limit!', message: 'x' }), { status: 429 }), 'http-429'],
    [() => new Response('<html>bad gateway</html>', { status: 502 }), 'http-502'],
    [() => { throw new TypeError('fetch failed') }, 'network'],
    [() => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError') }, 'timeout']]) {
    const h = setup({ answer })
    assert.deepEqual(await sendPaymentAlerts(h.deps, Date.now() + 60_000), { state: 'sent', sent: 0, failed: 1 })
    const finish = h.calls.find(call => call.fn === 'finish_payment_alert').args
    assert.deepEqual([finish.p_sent, finish.p_error], [false, code])
    assert.doesNotMatch(JSON.stringify(h.calls), /team@example|bad gateway|invalid/)
  }
})

test('without both settings nothing is claimed or sent: the alerts wait', async () => {
  const h = setup()
  assert.deepEqual(await sendPaymentAlerts({ ...h.deps, settings: null }, Date.now() + 60_000),
    { state: 'not-configured', sent: 0, failed: 0 })
  assert.equal(h.calls.length + h.sends.length, 0)
})

test('sending stops before the deadline, and at ten a run', async () => {
  let clock = 0
  const slow = setup({ queue: [alert(1), alert(2), alert(3), alert(4)], answer: () => {
    clock += 4_000
    return new Response('{}', { status: 200 })
  } })
  // A send may take 5 s: one starts only with 5 s left. 0 → 4 s → 8 s; at 8 s only 4 s remain of 12.
  assert.deepEqual(await sendPaymentAlerts({ ...slow.deps, now: () => clock }, 12_000), { state: 'sent', sent: 2, failed: 0 })
  assert.equal(slow.calls.filter(call => call.fn === 'claim_payment_alerts').length, 2)
  assert.deepEqual(await sendPaymentAlerts({ ...setup().deps, now: () => 0 }, 4_999), { state: 'sent', sent: 0, failed: 0 })
  const many = setup({ queue: Array.from({ length: 15 }, (_, n) => alert(n + 1)) })
  assert.equal((await sendPaymentAlerts(many.deps, Date.now() + 60_000)).sent, ALERTS_PER_RUN)
  assert.equal(many.sends.length, 10)
})
