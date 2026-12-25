// lib/payments/routes.test.cjs — The payment routes' HTTP contract on the fake provider, with the database stubbed:
// origin and form checks, 303 targets, webhook 400/413/503 and duplicate handling, cron auth, and the owner-only order
// read. The database rules themselves run against a real stack in payments-server.database.test.cjs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { handleCheckout, handleOrderRead, handleReconcile, handleWebhook } = require('./routes.ts')
const { createFakeProvider, fakeCheckoutId } = require('./fake.ts')

const ORIGIN = 'https://campusintell.test'
const ORDER = '7c2e9b63-4d5e-4f60-9b7c-8d9e0f1a2b3c'
const REQUEST = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const CRON = 'c'.repeat(40)
const order = (extra = {}) => ({ id: ORDER, status: 'created', amount_kobo: 400000, currency: 'NGN', provider: 'fake',
  expires_at: new Date(Date.now() + 3_600_000).toISOString(), checkout_id: null, checkout_url: null,
  checkout_expires_at: null, return_path: '/access', ...extra })

function deps({ answers = {}, student = { userId: 'u1', sessionId: 's1', readOwnOrder: async () => ({ state: 'confirming' }) },
  provider = createFakeProvider() } = {}) {
  const calls = []
  const rpc = async (fn, args) => {
    calls.push([fn, args])
    const answer = answers[fn]
    if (answer instanceof Error) throw answer
    if (fn === 'due_promo_reports' && answer === undefined) return []
    return typeof answer === 'function' ? answer(args, calls) : answer
  }
  return { calls, provider, deps: { rpc, checkoutProvider: provider, providerFor: id => id === 'fake' ? provider : null,
    origin: ORIGIN, resolveStudent: async () => student, cronSecret: CRON } }
}

const form = (fields, headers = {}) => new Request(`${ORIGIN}/api/payments/checkout`, { method: 'POST',
  headers: { origin: ORIGIN, 'sec-fetch-site': 'same-origin', 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams({ plan: 'standard_semester', expected_profile_revision: '3', request_id: REQUEST,
    return_path: '/access', continuity: 'token', ...fields }).toString() })
const status = order => ({ policy: { checkout_minutes: 60 }, orders: order ? [{ created_at: new Date().toISOString(),
  payments: [], refunds: [], ...order }] : [] })

test('checkout: cross-site and malformed requests are refused before any database call', async () => {
  const { calls, deps: d } = deps()
  assert.equal((await handleCheckout(form({}, { origin: 'https://evil.example' }), d)).status, 403)
  assert.equal((await handleCheckout(form({}, { 'sec-fetch-site': 'cross-site' }), d)).status, 403)
  for (const fields of [{ request_id: 'nope' }, { expected_profile_revision: '-1' },
    { return_path: '//evil.example' }, { return_path: 'https://evil.example' }, { return_path: '/a\\b' }, { continuity: '' }]) {
    const response = await handleCheckout(form(fields), d)
    assert.equal(response.status, 303)
    // The plan stays in the address, so the confirm screen shows the reason instead of bouncing to Plan & Access.
    assert.equal(response.headers.get('location'), `${ORIGIN}/access/checkout?plan=standard_semester&status=invalid-request`,
      JSON.stringify(fields))
  }
  // A plan we don't sell can't be kept, and neither can one from a body we never read as a form (below).
  const unknownPlan = await handleCheckout(form({ plan: 'gold' }), d)
  assert.equal(unknownPlan.status, 303)
  assert.equal(unknownPlan.headers.get('location'), `${ORIGIN}/access/checkout?status=invalid-request`)
  // An amount in the form is not a field we read: the price can only come from the order.
  const json = new Request(`${ORIGIN}/api/payments/checkout`, { method: 'POST', headers: { origin: ORIGIN,
    'content-type': 'application/json' }, body: JSON.stringify({ plan: 'standard_semester', amount: 1 }) })
  assert.equal((await handleCheckout(json, d)).headers.get('location'), `${ORIGIN}/access/checkout?status=invalid-request`)
  assert.equal(calls.length, 0)
})

test('checkout: signed out goes back to the confirm screen; a created order goes to the hosted page with 303', async () => {
  const signedOut = deps({ student: 'signed-out' })
  assert.equal((await handleCheckout(form({}), signedOut.deps)).headers.get('location'),
    `${ORIGIN}/access/checkout?plan=standard_semester&status=signed-out`)
  const { calls, provider, deps: d } = deps({ answers: {
    create_payment_order: { state: 'created', order: order() },
    admin_payment_status: status(order()),
    attach_payment_checkout: args => ({ state: 'pending', order: order({ status: 'pending', checkout_id: args.p_checkout_id,
      checkout_url: args.p_checkout_url, checkout_expires_at: args.p_checkout_expires_at }) }),
  } })
  const response = await handleCheckout(form({ amount: '1' }), d)
  assert.equal(response.status, 303)
  assert.equal(response.headers.get('location'), `https://checkout.fake.invalid/c/${ORDER}`)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(calls[0], ['create_payment_order', { p_session_id: 's1', p_plan: 'standard_semester',
    p_expected_profile_revision: 3, p_request_id: REQUEST, p_return_path: '/access', p_provider: 'fake' }])
  assert.equal(provider.calls.create, 1)
})

test('checkout: refusals and provider outages land on the confirm screen with the reason', async () => {
  for (const state of ['sales-closed', 'already-paid', 'needs-selection', 'selection-changed', 'signed-out']) {
    const { deps: d } = deps({ answers: { create_payment_order: { state } } })
    assert.equal((await handleCheckout(form({}), d)).headers.get('location'),
      `${ORIGIN}/access/checkout?plan=standard_semester&status=${state}`)
  }
  const provider = createFakeProvider()
  provider.createCheckout = async () => { throw new (require('./provider.ts').ProviderUnavailableError)('down') }
  const { deps: d } = deps({ provider, answers: { create_payment_order: { state: 'created', order: order() },
    admin_payment_status: status(order()) } })
  assert.equal((await handleCheckout(form({}), d)).headers.get('location'),
    `${ORIGIN}/access/checkout?plan=standard_semester&status=unavailable`)
  const broken = deps({ answers: { create_payment_order: new Error('database down') } })
  assert.equal((await handleCheckout(form({}), broken.deps)).headers.get('location'),
    `${ORIGIN}/access/checkout?plan=standard_semester&status=unavailable`)
})

test('checkout: an applied promo code goes to the order; a refusal keeps it unless the code is the reason', async () => {
  const promo = { promo_code: 'LEGACY500' }
  const discounted = (extra = {}) => order({ amount_kobo: 350000, ...extra })
  const { calls, deps: d } = deps({ answers: {
    create_payment_order: { state: 'created', order: discounted() },
    admin_payment_status: status(discounted()),
    attach_payment_checkout: args => ({ state: 'pending', order: discounted({ status: 'pending', checkout_id: args.p_checkout_id,
      checkout_url: args.p_checkout_url, checkout_expires_at: args.p_checkout_expires_at }) }),
  } })
  assert.equal((await handleCheckout(form(promo), d)).headers.get('location'), `https://checkout.fake.invalid/c/${ORDER}`)
  assert.deepEqual(calls[0], ['create_payment_order', { p_session_id: 's1', p_plan: 'standard_semester',
    p_expected_profile_revision: 3, p_request_id: REQUEST, p_return_path: '/access', p_provider: 'fake',
    p_promo_code: 'LEGACY500' }])
  for (const state of ['promo-invalid', 'promo-ended', 'promo-used', 'promo-not-for-plan']) {
    const { deps: refused } = deps({ answers: { create_payment_order: { state } } })
    assert.equal((await handleCheckout(form(promo), refused)).headers.get('location'),
      `${ORIGIN}/access/checkout?plan=standard_semester&status=${state}`, `${state}: the refused code leaves the address`)
  }
  // Refused for the student's department: the code stays, so the page checks it again and opens at the field, which
  // names the department the code is for.
  const { deps: department } = deps({ answers: { create_payment_order: { state: 'promo-not-for-department' } } })
  assert.equal((await handleCheckout(form(promo), department)).headers.get('location'),
    `${ORIGIN}/access/checkout?plan=standard_semester&code=LEGACY500&status=promo-not-for-department#promo`)
  for (const state of ['sales-closed', 'selection-changed']) {
    const { deps: refused } = deps({ answers: { create_payment_order: { state } } })
    assert.equal((await handleCheckout(form(promo), refused)).headers.get('location'),
      `${ORIGIN}/access/checkout?plan=standard_semester&code=LEGACY500&status=${state}`, `${state}: the code stays applied`)
  }
  const signedOut = deps({ student: 'signed-out' })
  assert.equal((await handleCheckout(form(promo), signedOut.deps)).headers.get('location'),
    `${ORIGIN}/access/checkout?plan=standard_semester&code=LEGACY500&status=signed-out`)
  const broken = deps({ answers: { create_payment_order: new Error('database down') } })
  assert.equal((await handleCheckout(form(promo), broken.deps)).headers.get('location'),
    `${ORIGIN}/access/checkout?plan=standard_semester&code=LEGACY500&status=unavailable`)
  // Our page sends only a code the database gave it, in capitals: anything else is a malformed request.
  for (const code of ['legacy500', 'LEGACY-500', 'AB', 'A'.repeat(33), '']) {
    const { calls: none, deps: strict } = deps()
    assert.equal((await handleCheckout(form({ promo_code: code }), strict)).headers.get('location'),
      `${ORIGIN}/access/checkout?plan=standard_semester&status=invalid-request`, JSON.stringify(code))
    assert.equal(none.length, 0)
  }
})

test('checkout: a refused Bachs answer logs only its fixed failed check, never any answer value', async t => {
  const { createBachsProvider } = require('./bachs.ts')
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const valid = { checkout_id: 'chk_PRIVATE_ID', checkout_url: 'https://sandbox-checkout.bachs.io/c/PRIVATE_URL',
    expires_at: '2026-11-02T13:00:00Z', reference: ORDER }
  for (const [check, answer] of [
    ['origin', { checkout_url: 'https://PRIVATE_HOST.example/PRIVATE_PATH' }],
    ['reference', { reference: 'PRIVATE_REFERENCE' }],
    ['expiry', { expires_at: 'PRIVATE_EXPIRY' }],
    ['id', { checkout_id: 'PRIVATE INVALID ID' }],
    ['length', { checkout_url: valid.checkout_url + '?PRIVATE_QUERY=' + 'x'.repeat(2048) }],
  ]) {
    logs.length = 0
    const provider = createBachsProvider({ apiKey: 'sk_sandbox_unit_test_key_only', webhookSecrets: [],
      fetch: async () => Response.json({ ...valid, ...answer }, { status: 201 }) })
    const { calls, deps: d } = deps({ provider, answers: {
      create_payment_order: { state: 'created', order: order({ provider: 'bachs' }) },
      admin_payment_status: status(order({ provider: 'bachs' })), opay_enabled: false,
    } })
    const response = await handleCheckout(form({}), d)
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), `${ORIGIN}/access/checkout?plan=standard_semester&status=unavailable`)
    assert.deepEqual(logs, [['payments: checkout not created', `Bachs checkout answer did not match the request: ${check}`]])
    assert.doesNotMatch(JSON.stringify(logs), /PRIVATE_|https?:|sk_sandbox_|sk_live_|whsec_|6b1f8a52|7c2e9b63/)
    assert.equal(calls.some(([fn]) => fn === 'attach_payment_checkout'), false)
  }
})

test('webhook: bad signature 400, stale 400, oversized 413, nothing stored', async () => {
  const { calls, provider, deps: d } = deps()
  const event = { id: 'evt_1', type: 'checkout.completed', data: { checkout_id: fakeCheckoutId(ORDER), reference: ORDER } }
  const signed = provider.signedDelivery(event)
  const real = signed.headers.get('x-bachs-signature-v2')
  // Always a different first digit: a fixed replacement is a no-op when the real digest already starts with it.
  const forgedHeader = real.replace(/v1=(.)/, (_match, first) => `v1=${first === '0' ? '1' : '0'}`)
  assert.notEqual(forgedHeader, real)
  const forged = new Request(`${ORIGIN}/api/payments/webhooks/bachs`, { method: 'POST', body: signed.body,
    headers: { 'x-bachs-signature-v2': forgedHeader } })
  assert.equal((await handleWebhook(forged, d)).status, 400)
  const stale = provider.signedDelivery(event, Math.floor(Date.now() / 1000) - 301)
  assert.equal((await handleWebhook(new Request(`${ORIGIN}/w`, { method: 'POST', body: stale.body, headers: stale.headers }), d)).status, 400)
  const big = JSON.stringify({ ...event, padding: 'x'.repeat(1024 * 1024) })
  const huge = provider.signedDelivery(JSON.parse(big))
  assert.equal((await handleWebhook(new Request(`${ORIGIN}/w`, { method: 'POST', body: huge.body, headers: huge.headers }), d)).status, 413)
  assert.equal(calls.length, 0)
})

test('webhook: stored once, re-verified with the provider, 2xx; our own failure is 5xx so Bachs retries', async () => {
  const pending = order({ status: 'pending', checkout_id: fakeCheckoutId(ORDER) })
  const { calls, provider, deps: d } = deps({ answers: {
    record_payment_event: (_args, log) => ({ state: log.filter(([fn]) => fn === 'record_payment_event').length > 1 ? 'duplicate' : 'recorded' }),
    admin_payment_status: status(pending),
  } })
  const event = { id: 'evt_1', type: 'collection.succeeded', data: { checkout_id: fakeCheckoutId(ORDER), reference: ORDER,
    amount: '4000.00', status: 'SUCCEEDED', customer: { email: 'ada@example.test' } } }
  provider.setCheckout(fakeCheckoutId(ORDER), { status: 'open', reference: ORDER })
  const delivery = () => { const signed = provider.signedDelivery(event)
    return new Request(`${ORIGIN}/w`, { method: 'POST', body: signed.body, headers: signed.headers }) }
  // The body says SUCCEEDED, but Bachs (the fake) still reports the checkout open: nothing is fulfilled.
  const first = await handleWebhook(delivery(), d)
  assert.equal(first.status, 200)
  assert.deepEqual(await first.json(), { received: true, duplicate: false, result: 'waiting' })
  assert.equal(calls.some(([fn]) => fn === 'fulfil_payment'), false)
  const stored = calls.find(([fn]) => fn === 'record_payment_event')[1]
  assert.match(stored.p_body_hash, /^[0-9a-f]{64}$/)
  assert.doesNotMatch(JSON.stringify(calls), /ada@example/)
  // A redelivery is stored as a duplicate and verified again (fulfilment returns its first answer).
  assert.deepEqual(await (await handleWebhook(delivery(), d)).json(), { received: true, duplicate: true, result: 'waiting' })
  provider.failNextRead()
  assert.equal((await handleWebhook(delivery(), d)).status, 503)
  const down = deps({ answers: { record_payment_event: new Error('db down') } })
  const signed = down.provider.signedDelivery(event)
  assert.equal((await handleWebhook(new Request(`${ORIGIN}/w`, { method: 'POST', body: signed.body, headers: signed.headers }),
    down.deps)).status, 503)
})

test('a confirmed payment not charged at the price plus our fee: one log line with the order and both amounts, nothing else changes', async t => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args.join(' ')))
  const pending = order({ status: 'pending', checkout_id: fakeCheckoutId(ORDER) })
  const confirm = async (payment, fulfilled = { state: 'recorded', outcome: 'fulfilled', order_status: 'paid' }, amount_kobo = 400000) => {
    logs.length = 0
    const { calls, provider, deps: d } = deps({ answers: { record_payment_event: { state: 'recorded' },
      admin_payment_status: status({ ...pending, amount_kobo }), fulfil_payment: fulfilled } })
    provider.setCheckout(fakeCheckoutId(ORDER), { status: 'completed', reference: ORDER, payment: { id: 'ch_1',
      status: 'succeeded', currency: 'NGN', method: 'bank_transfer', paidAt: null, ...payment } })
    const signed = provider.signedDelivery({ id: 'evt_9', type: 'checkout.completed', data: { checkout_id: fakeCheckoutId(ORDER), reference: ORDER } })
    const response = await handleWebhook(new Request(`${ORIGIN}/w`, { method: 'POST', body: signed.body, headers: signed.headers }), d)
    assert.equal(response.status, 200)
    const sent = calls.filter(([fn]) => fn === 'fulfil_payment')
    assert.equal(sent.length, 1, 'fulfilled once, whatever was charged')
    assert.equal(sent[0][1].p_amount_kobo, payment.amountKobo)
    return [...logs]
  }
  const line = (charged, expected) => [`payments: charged amount differs from price plus fee order=${ORDER} charged_kobo=${charged} expected_kobo=${expected}`]
  // What our page showed: silent, with a promo price too.
  assert.deepEqual(await confirm({ amountKobo: 406000, requestedKobo: 406000 }), [])
  assert.deepEqual(await confirm({ amountKobo: 355250, requestedKobo: 355250 }, undefined, 350000), [])
  // A different fee.
  assert.deepEqual(await confirm({ amountKobo: 408000, requestedKobo: 408000 }), line(408000, 406000))
  // An overpayment was charged at the right amount: more arrived, which the overpaid flag already says.
  assert.deepEqual(await confirm({ status: 'overpaid', amountKobo: 450000, requestedKobo: 406000 }), [])
  // Bachs didn't say what it asked for: a succeeded payment is what it asked for; any other says nothing.
  assert.deepEqual(await confirm({ amountKobo: 400000, requestedKobo: null }), line(400000, 406000))
  assert.deepEqual(await confirm({ status: 'overpaid', amountKobo: 450000, requestedKobo: null }), [])
  // No plan granted: not a confirmed payment.
  assert.deepEqual(await confirm({ amountKobo: 300000, requestedKobo: 300000 },
    { state: 'recorded', outcome: 'amount-mismatch', order_status: 'amount-mismatch' }), [])
})

test('webhook refunds: accepted is recorded as accepted, a result as itself; a refund not ours goes to the foreign check',
  async () => {
    const REFUND = '2b3c4d5e-6f70-4182-9d9e-0f1a2b3c4d5e'
    const run = async (snapshot, answers = {}) => {
      const { calls, provider, deps: d } = deps({ answers: { record_payment_event: { state: 'recorded' },
        record_refund_result: { state: 'recorded' }, record_foreign_refund: { state: 'flagged' }, ...answers } })
      provider.getRefund = async refundId => ({ refundId, ...snapshot })
      const signed = provider.signedDelivery({ id: `evt_${Math.random()}`, type: 'refund.created',
        data: { refund_id: 'rfnd_1', reference: snapshot.reference } })
      const response = await handleWebhook(new Request(`${ORIGIN}/w`, { method: 'POST', body: signed.body,
        headers: signed.headers }), d)
      assert.equal(response.status, 200)
      return calls.filter(([fn]) => fn !== 'record_payment_event')
    }
    assert.deepEqual(await run({ reference: REFUND, status: 'pending', chargeId: 'ch_1' }), [['record_refund_result',
      { p_refund_id: REFUND, p_outcome: 'accepted', p_provider_refund_id: 'rfnd_1', p_manual_reference: null,
        p_actor: 'system:webhook' }]])
    assert.equal((await run({ reference: REFUND, status: 'refunded', chargeId: 'ch_1' }))[0][1].p_outcome, 'refunded')
    // Someone else's reference, or none: whether the payment is ours is the database's call, by Bachs' charge id.
    for (const reference of ['someone-else', null]) {
      assert.deepEqual(await run({ reference, status: 'refunded', chargeId: 'ch_1' }), [['record_foreign_refund',
        { p_provider: 'fake', p_provider_payment_id: 'ch_1', p_provider_refund_id: 'rfnd_1', p_outcome: 'refunded' }]])
    }
    // Our reference shape, but no refund of ours: the same check.
    assert.deepEqual((await run({ reference: REFUND, status: 'failed', chargeId: 'ch_1' },
      { record_refund_result: { state: 'not-found' } })).map(([fn]) => fn), ['record_refund_result', 'record_foreign_refund'])
    // Without a charge id there is nothing to match: no call.
    assert.deepEqual(await run({ reference: null, status: 'refunded', chargeId: null }), [])
  })

test('reconcile: the cron bearer only', async () => {
  const { calls, deps: d } = deps({ answers: { claim_payment_checks: [] } })
  for (const header of [undefined, 'Bearer wrong', `Basic ${CRON}`, `Bearer ${CRON}x`]) {
    const response = await handleReconcile(new Request(`${ORIGIN}/api/payments/reconcile`,
      { headers: header ? { authorization: header } : {} }), d)
    assert.equal(response.status, 401, String(header))
  }
  assert.equal(calls.length, 0)
  const ok = await handleReconcile(new Request(`${ORIGIN}/api/payments/reconcile`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).checked, 0)
  const short = deps({ answers: { claim_payment_checks: [] } })
  short.deps.cronSecret = 'short'
  assert.equal((await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: 'Bearer short' } }), short.deps)).status, 401)
})

test('order read: signed out 401, unknown or foreign 404, our state only, no-store, verify at most every 10 s', async () => {
  assert.equal((await handleOrderRead(new Request(`${ORIGIN}/o`), ORDER, deps({ student: 'signed-out' }).deps)).status, 401)
  const foreign = deps({ student: { userId: 'u2', sessionId: 's2', readOwnOrder: async () => ({ state: 'not-found' }) } })
  assert.equal((await handleOrderRead(new Request(`${ORIGIN}/o`), ORDER, foreign.deps)).status, 404)
  assert.equal((await handleOrderRead(new Request(`${ORIGIN}/o`), 'not-a-uuid', foreign.deps)).status, 404)
  const id = '8d3f0c74-5e6f-4071-8c8d-9e0f1a2b3c4d'
  const { calls, deps: d } = deps({ answers: { admin_payment_status: status(order({ id, status: 'pending',
    checkout_id: fakeCheckoutId(id) })) },
  student: { userId: 'u1', sessionId: 's1', readOwnOrder: async () => ({ state: 'confirming', order_id: id }) } })
  d.providerFor = () => { const fake = createFakeProvider(); fake.setCheckout(fakeCheckoutId(id), { status: 'open', reference: id }); return fake }
  const response = await handleOrderRead(new Request(`${ORIGIN}/o?status=success`), id, d)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), { state: 'confirming', order_id: id })
  await handleOrderRead(new Request(`${ORIGIN}/o`), id, d)
  assert.equal(calls.filter(([fn]) => fn === 'admin_payment_status').length, 1, 'one provider check per 10 seconds')
})

// A stand-in for claim_payment_checks and record_payment_check: due orders in the database's order, each check
// moving the order's next check later. Every order here is already paid, so a check asks the provider nothing.
function dueOrders(count, now = Date.now) {
  const due = Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
  const recorded = new Map()
  const leased = new Map()
  const answers = {
    claim_payment_checks: ({ p_limit }) => {
      const selected = due.filter(id => !recorded.has(id) && (!leased.has(id) || leased.get(id) <= now())).slice(0, p_limit)
      selected.forEach(id => leased.set(id, now() + 60_000))
      return selected.map(id => ({ order_id: id, action: 'check' }))
    },
    record_payment_check: ({ p_order_id, p_result }) => { recorded.set(p_order_id, p_result); return { state: 'recorded' } },
    admin_payment_status: ({ p_order_id }) => status(order({ id: p_order_id, status: 'paid' })),
  }
  return { due, recorded, answers }
}

test('reconcile: more candidates than one query (500) and one batch (50) are all checked, once each, and recorded', async () => {
  const { due, recorded, answers } = dueOrders(612)
  const { calls, deps: d } = deps({ answers })
  const ok = await handleReconcile(new Request(`${ORIGIN}/api/payments/reconcile`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  const summary = await ok.json()
  assert.equal(summary.checked, 612)
  assert.equal(summary.batches, 13)
  assert.equal(recorded.size, 612)
  assert.ok(due.every(id => recorded.get(id) === 'settled'))
  const queries = calls.filter(([fn]) => fn === 'claim_payment_checks')
  assert.ok(queries.every(([, args]) => args.p_limit === 50 && args.p_include_late === true
    && /^[0-9a-f-]{36}$/.test(args.p_lease_token)))
  assert.equal(new Set(queries.map(([, args]) => args.p_lease_token)).size, 1, 'one lease owner per run')
})

test('reconcile: unfinished leases expire before the next five-minute cron checks the remaining due orders', async () => {
  let clock = 0
  const { due, recorded, answers } = dueOrders(120, () => clock)
  const { deps: d } = deps({ answers })
  d.now = () => { clock += 1000; return clock }
  // About 50 seconds of budget at one second per clock read: the first run stops part way.
  const run = async () => (await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)).json()
  const first = await run()
  assert.ok(first.checked > 0 && first.checked < 120, JSON.stringify(first))
  assert.equal(recorded.size, first.checked)
  let runs = 1
  while (recorded.size < due.length && runs < 10) { clock += 5 * 60_000; await run(); runs += 1 }
  assert.equal(recorded.size, 120, 'every candidate is checked within a bounded number of runs')
})

test('reconcile: failed operations are recorded as failures (they back off), never as completed checks', async () => {
  const { recorded, answers } = dueOrders(3)
  answers.admin_payment_status = ({ p_order_id }) => {
    if (p_order_id.endsWith('1')) throw new Error('database down')
    return status(order({ id: p_order_id, status: 'pending', checkout_id: fakeCheckoutId(p_order_id) }))
  }
  const { deps: d } = deps({ answers })
  d.providerFor = () => null
  const summary = await (await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)).json()
  assert.equal(summary.checked, 3)
  assert.equal(summary.failed, 3)
  assert.deepEqual([...recorded.values()].sort(), ['error', 'provider-unavailable', 'provider-unavailable'],
    'each failure is recorded as such: the database backs it off without completing the check')
})

test('reconcile: refund alerts after the checks, in their own slot; a failure there never fails the run', async () => {
  const deadlines = []
  const { deps: d } = deps({ answers: { claim_payment_checks: [] } })
  let clock = 1_000_000
  d.now = () => clock
  d.sendAlerts = async deadline => { deadlines.push(deadline); return { state: 'sent', sent: 2, failed: 1 } }
  const ok = await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  assert.equal(ok.status, 200)
  assert.deepEqual((await ok.json()).alerts, { state: 'sent', sent: 2, failed: 1 })
  assert.deepEqual(deadlines, [clock + 10_000])
  // Checks that used their whole 40 s still leave the alerts their slot, ending 50 s after the start at the latest.
  d.rpc = async fn => { if (fn === 'claim_payment_checks') clock += 45_000; return [] }
  await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  assert.equal(deadlines[1], 1_000_000 + 50_000)
  d.rpc = async () => []
  d.sendAlerts = async () => { throw new Error('resend down') }
  const failed = await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  assert.equal(failed.status, 200)
  assert.deepEqual((await failed.json()).alerts, { state: 'unavailable' })
  // Without settings nothing is sent: the alerts wait.
  delete d.sendAlerts
  const waiting = await handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  assert.deepEqual((await waiting.json()).alerts, { state: 'not-configured', sent: 0, failed: 0 })
})

test('reconcile: reports follow alerts in a separate slot, capped at 56 seconds; failures preserve both results', async () => {
  const events = []
  let clock = 1_000_000
  const { deps: d } = deps({ answers: { claim_payment_checks: () => { events.push('checks'); return [] } } })
  const alerts = { state: 'sent', sent: 2, failed: 1 }
  const reports = { state: 'sent', queued: 2, sent: 1, failed: 1 }
  d.now = () => clock
  d.sendAlerts = async deadline => { events.push(['alerts', deadline]); return alerts }
  d.sendPromoReports = async deadline => { events.push(['reports', deadline]); return reports }
  const run = () => handleReconcile(new Request(`${ORIGIN}/r`, { headers: { authorization: `Bearer ${CRON}` } }), d)
  const first = await (await run()).json()
  assert.deepEqual(events, ['checks', ['alerts', clock + 10_000], ['reports', clock + 6000]])
  assert.deepEqual(first.alerts, alerts)
  assert.deepEqual(first.promo_reports, reports)
  d.sendPromoReports = async () => { throw new Error('PRIVATE failure') }
  const failed = await run()
  assert.equal(failed.status, 200)
  const failure = await failed.json()
  assert.deepEqual(failure, { ...first, promo_reports: { state: 'unavailable' } })
  d.sendAlerts = async () => { throw new Error('alert failure') }
  d.sendPromoReports = async () => reports
  assert.deepEqual((await (await run()).json()).promo_reports, reports, 'alert failure does not stop reports')
  d.rpc = async () => { clock += 45_000; return [] }
  d.sendAlerts = async () => { clock += 8000; return alerts }
  d.sendPromoReports = async deadline => { assert.equal(deadline, 1_000_000 + 56_000); return reports }
  await run()
})
