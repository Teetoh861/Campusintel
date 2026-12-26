// lib/payments/second-payment.test.cjs — A second payment on an order that already has one: named by collection.succeeded,
// confirmed with Bachs by its own id, and handed to fulfil_payment once, whatever is replayed. A paid charge on a checkout
// that isn't completed goes to review, never to a plan. First payments make exactly the calls they made before. The
// database is stubbed; its own rules are in supabase/tests/second_payment.test.sql, and both together, with real races, at
// the end of payments-server.database.test.cjs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createBachsProvider } = require('./bachs.ts')
const { createFakeProvider, fakeCheckoutId } = require('./fake.ts')
const { decideCheckout, decideSecondPayment, ProviderRejectedError } = require('./provider.ts')
const { reconcileOrders, recordSecondPayment } = require('./verify.ts')
const { handleDelivery } = require('./webhook.ts')

const ORDER = '3f2c9a1b-7d4e-4c2a-9b1f-0123456789ab'
const OTHER = '9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5e'
const CHECKOUT = fakeCheckoutId(ORDER)
const KEY = 'sk_sandbox_test_key_for_unit_tests'
const minutesAgo = n => new Date(Date.now() - n * 60_000).toISOString()
const charge = (id, extra = {}) => ({ id, status: 'succeeded', amountKobo: 406_000, requestedKobo: 406_000, currency: 'NGN',
  method: 'bank_transfer', paidAt: minutesAgo(1), ...extra })
const named = (id, extra = {}, names = {}) => ({ reference: ORDER, checkoutId: CHECKOUT, payment: charge(id, extra), ...names })

/** The webhook on a stubbed database that keeps payments as fulfil_payment does: one row per payment id, the order's
 *  first one its own, every later one extra. */
function setup({ payments = [], status = payments.length > 0 ? 'paid' : 'pending' } = {}) {
  const provider = createFakeProvider()
  const calls = []
  const order = { id: ORDER, provider: 'fake', status, amount_kobo: 400_000, currency: 'NGN', checkout_id: CHECKOUT,
    checkout_expires_at: null, expires_at: minutesAgo(-60), created_at: minutesAgo(5), refunds: [],
    payments: payments.map(id => row(id, 'fulfilled')) }
  function row(id, outcome) {
    return { id: `00000000-0000-4000-8000-${String(calls.length).padStart(12, '0')}`, provider: 'fake', provider_payment_id: id,
      method: 'bank_transfer', outcome, amount_kobo: 406_000, currency: 'NGN' }
  }
  const events = new Set()
  const rpc = async (fn, args) => {
    calls.push([fn, args])
    if (fn === 'record_payment_event') {
      const seen = events.has(args.p_provider_event_id)
      events.add(args.p_provider_event_id)
      return { state: seen ? 'duplicate' : 'recorded' }
    }
    if (fn === 'admin_payment_status') return structuredClone({ policy: { checkout_minutes: 60 }, orders: [order] })
    if (fn === 'fulfil_payment') {
      let kept = order.payments.find(payment => payment.provider_payment_id === args.p_provider_payment_id)
      if (!kept) {
        kept = row(args.p_provider_payment_id, order.payments.length === 0 ? 'fulfilled' : 'extra-payment')
        order.payments.push(kept)
        if (kept.outcome === 'fulfilled') order.status = 'paid'
      }
      return { state: 'recorded', outcome: kept.outcome, order_status: order.status }
    }
    return { state: 'recorded', order_status: order.status }
  }
  let n = 0
  const deliver = async (type, data = {}, id = `evt_${n += 1}`) => {
    const signed = provider.signedDelivery({ id, type, data: { checkout_id: CHECKOUT, reference: ORDER,
      customer: { email: 'ada@example.test', name: 'Ada Obi' }, ...data } })
    return handleDelivery({ rpc, provider, providerFor: () => provider }, new Request('https://campusintell.test/w',
      { method: 'POST', body: signed.body, headers: signed.headers }))
  }
  const names = () => calls.map(([fn]) => fn)
  return { provider, calls, order, deliver, names, recorded: () => calls.filter(([fn]) => fn === 'fulfil_payment') }
}
const quiet = t => { const lines = []; t.mock.method(console, 'error', (...parts) => lines.push(parts.join(' '))); return lines }

test('Bachs: one payment by its id gives the same reading as its checkout does, and no personal detail', async () => {
  const body = { payment_id: 'ch_2', status: 'succeeded', amount: '4060.00', amount_paid: '4060.00', currency: 'NGN',
    payment_method: 'NGN_BANK_TRANSFER', completed_at: '2026-12-26T05:00:00Z', reference: ORDER, checkout_id: 'chk_1',
    customer: { name: 'Ada Obi', email: 'ada@example.test' }, narration: 'rent from Ada',
    payment_method_details: { bank_transfer: { sender_name: 'ADA OBI', sender_account_number: '2294879124' } } }
  const answers = { '/v1/payments/ch_2': [200, body], '/v1/payments/ch_3': [200, body],
    '/v1/payments/ch_4': [404, { error_code: 'NOT_FOUND', detail: 'no payment for ada@example.test' }],
    '/v1/checkout-sessions/chk_1': [200, { checkout_id: 'chk_1', status: 'completed', reference: ORDER, charge: body }] }
  const asked = []
  const provider = createBachsProvider({ apiKey: KEY, webhookSecrets: ['whsec_unit_test_secret_value_0001'],
    fetch: async (url, init) => {
      asked.push(`${init.method} ${url.pathname}`)
      const [status, json] = answers[url.pathname]
      return new Response(JSON.stringify(json), { status })
    } })
  const read = await provider.getPayment('ch_2')
  assert.deepEqual(read, { reference: ORDER, checkoutId: 'chk_1', payment: { id: 'ch_2', status: 'succeeded',
    amountKobo: 406_000, requestedKobo: 406_000, currency: 'NGN', method: 'bank_transfer', paidAt: '2026-12-26T05:00:00Z' } })
  assert.deepEqual(read.payment, (await provider.getCheckout('chk_1')).payment)
  assert.doesNotMatch(JSON.stringify(read), /ada|obi|2294879124|rent/i)
  await assert.rejects(provider.getPayment('ch_3'), ProviderRejectedError, 'an answer about another payment')
  await assert.rejects(provider.getPayment('ch_4'), error => error.status === 404 && !/ada/.test(error.message))
  await assert.rejects(provider.getPayment('../v1/refunds'), ProviderRejectedError)
  assert.deepEqual(asked, ['GET /v1/payments/ch_2', 'GET /v1/checkout-sessions/chk_1', 'GET /v1/payments/ch_3',
    'GET /v1/payments/ch_4'])
})

test('only collection.succeeded names a payment; every other event reads as it did', () => {
  const provider = createFakeProvider()
  const read = (type, data) => {
    const signed = provider.signedDelivery({ id: 'evt_1', type, data: { checkout_id: 'chk_1', reference: ORDER, ...data } })
    return provider.verifyWebhook(signed.body, signed.headers).event
  }
  const before = type => ({ id: 'evt_1', type, checkoutId: 'chk_1', reference: ORDER, refundId: null })
  assert.deepEqual(read('collection.succeeded', { charge_id: 'ch_2' }), { ...before('collection.succeeded'), chargeId: 'ch_2' })
  for (const charge_id of [null, undefined, '', 'a b', 7]) {
    assert.deepEqual(read('collection.succeeded', { charge_id }), before('collection.succeeded'), String(charge_id))
  }
  for (const type of ['checkout.completed', 'checkout.expired', 'collection.failed', 'collection.underpaid']) {
    assert.deepEqual(read(type, { charge_id: 'ch_2', charge: { id: 'ch_2' } }), before(type), type)
  }
})

test('a paid charge on a checkout that is not completed: a short wait, then review; never a plan or an ending', () => {
  for (const status of ['open', 'expired', 'cancelled']) for (const paid of ['succeeded', 'accepted', 'overpaid']) {
    const decide = (paidAt, reference = ORDER) => decideCheckout({ checkoutId: CHECKOUT, status, reference,
      payment: charge('ch_1', { status: paid, paidAt }) }, ORDER)
    assert.deepEqual(decide(minutesAgo(9)), { action: 'wait', providerStatus: paid }, `${status} ${paid}`)
    assert.deepEqual(decide(minutesAgo(11)), { action: 'review', reason: 'checkout-not-completed' }, `${status} ${paid}`)
    assert.deepEqual(decide(null), { action: 'review', reason: 'checkout-not-completed' }, 'no time given')
    assert.deepEqual(decide(minutesAgo(11), OTHER), { action: 'review', reason: 'reference-mismatch' })
  }
  // Unpaid, everything is as it was.
  assert.equal(decideCheckout({ checkoutId: CHECKOUT, status: 'expired', reference: ORDER,
    payment: charge('ch_1', { status: 'failed' }) }, ORDER).action, 'outcome')
  assert.equal(decideCheckout({ checkoutId: CHECKOUT, status: 'completed', reference: ORDER, payment: charge('ch_1') },
    ORDER).action, 'fulfil')
})

test('another payment must name this order, or its checkout when it names none, and must have arrived', () => {
  const order = { id: ORDER, checkout_id: CHECKOUT }
  const paidAt = '2026-12-26T05:00:00Z'
  const decide = (extra, names) => decideSecondPayment(named('ch_2', { paidAt, ...extra }, names), order)
  assert.deepEqual(decide({}), { action: 'fulfil', paymentId: 'ch_2', status: 'succeeded', amountKobo: 406_000,
    requestedKobo: 406_000, currency: 'NGN', method: 'bank_transfer', paidAt })
  assert.equal(decide({}, { reference: null }).action, 'fulfil')
  for (const names of [{ reference: OTHER }, { reference: null, checkoutId: 'chk_other' }, { reference: null, checkoutId: null }]) {
    assert.deepEqual(decide({}, names), { action: 'review', reason: 'reference-mismatch' })
  }
  for (const status of ['failed', 'expired', 'cancelled', 'incomplete', 'refunded', 'auto_refunded']) {
    assert.deepEqual(decide({ status }), { action: 'none' }, status)
  }
  for (const status of ['created', 'open', 'processing']) assert.deepEqual(decide({ status }), { action: 'wait' }, status)
  for (const status of ['underpaid', 'partially_refunded', 'on_hold']) {
    assert.deepEqual(decide({ status }), { action: 'review', reason: 'unknown-status' }, status)
  }
  assert.deepEqual(decide({ method: 'other' }), { action: 'review', reason: 'unsupported-method' })
  assert.deepEqual(decide({ amountKobo: null }), { action: 'review', reason: 'unreadable-amount' })
})

test('a second payment is confirmed with Bachs, then recorded once; duplicates and new events for it change nothing', async () => {
  const h = setup({ payments: ['ch_1'] })
  h.provider.setPayment(named('ch_2', { amountKobo: 812_000, requestedKobo: 406_000, status: 'overpaid', method: 'opay' }))
  const first = await h.deliver('collection.succeeded', { charge_id: 'ch_2' }, 'evt_second')
  assert.deepEqual(first, { status: 200, body: { received: true, duplicate: false, result: 'settled', second_payment: 'recorded' } })
  // What is recorded is Bachs' answer, not the message's.
  const [, sent] = h.recorded()[0]
  assert.deepEqual({ ...sent, p_provider_paid_at: null }, { p_order_id: ORDER, p_provider: 'fake', p_provider_payment_id: 'ch_2',
    p_provider_status: 'overpaid', p_amount_kobo: 812_000, p_requested_kobo: 406_000, p_currency: 'NGN', p_method: 'opay',
    p_provider_paid_at: null, p_source: 'webhook', p_actor: 'system:webhook' })
  assert.deepEqual(h.order.payments.map(payment => payment.outcome), ['fulfilled', 'extra-payment'])
  // The same event again, and another event for the same payment: known already, so Bachs is not asked.
  assert.deepEqual((await h.deliver('collection.succeeded', { charge_id: 'ch_2' }, 'evt_second')).body,
    { received: true, duplicate: true, result: 'settled' })
  assert.equal((await h.deliver('collection.succeeded', { charge_id: 'ch_2' })).status, 200)
  assert.equal(h.recorded().length, 1)
  assert.equal(h.provider.calls.payment, 1)
  // A third payment is another extra one.
  h.provider.setPayment(named('ch_3'))
  assert.equal((await h.deliver('collection.succeeded', { charge_id: 'ch_3' })).body.second_payment, 'recorded')
  assert.deepEqual(h.order.payments.map(payment => payment.outcome), ['fulfilled', 'extra-payment', 'extra-payment'])
  assert.doesNotMatch(JSON.stringify(h.calls), /ada@|Ada Obi/)
})

test('the message alone records nothing: Bachs must confirm this payment, for this order', async t => {
  const logged = quiet(t)
  const cases = [
    [undefined, 200, 'review', /unknown-payment/],
    [named('ch_2', {}, { reference: OTHER }), 200, 'review', /reference-mismatch/],
    [named('ch_2', { method: 'other' }), 200, 'review', /unsupported-method/],
    [named('ch_2', { amountKobo: null }), 200, 'review', /unreadable-amount/],
    [named('ch_2', { status: 'refunded' }), 200, undefined, null],
    // Bachs' own record isn't there yet: the delivery is refused, so Bachs sends it again.
    [named('ch_2', { status: 'processing' }), 503, undefined, /ProviderUnavailableError/]]
  for (const [answer, status, second, line] of cases) {
    logged.length = 0
    const h = setup({ payments: ['ch_1'] })
    if (answer) h.provider.setPayment(answer)
    const response = await h.deliver('collection.succeeded', { charge_id: 'ch_2' })
    assert.equal(response.status, status)
    assert.equal(response.body.second_payment, second)
    assert.equal(h.recorded().length, 0)
    if (line === null) assert.deepEqual(logged, [])
    else assert.match(logged.join('\n'), line)
  }
  // Sent again once Bachs has it: recorded.
  const h = setup({ payments: ['ch_1'] })
  h.provider.setPayment(named('ch_2', { status: 'processing' }))
  assert.equal((await h.deliver('collection.succeeded', { charge_id: 'ch_2' }, 'evt_again')).status, 503)
  h.provider.setPayment(named('ch_2'))
  assert.equal((await h.deliver('collection.succeeded', { charge_id: 'ch_2' }, 'evt_again')).body.second_payment, 'recorded')
})

test('a first payment makes the calls it made before, and Bachs is never asked for it twice', async () => {
  const h = setup()
  h.provider.setCheckout(CHECKOUT, { status: 'completed', reference: ORDER, payment: charge('ch_1') })
  assert.deepEqual(await h.deliver('checkout.completed', { charge: { id: 'ch_1' } }),
    { status: 200, body: { received: true, duplicate: false, result: 'fulfilment' } })
  assert.deepEqual(h.names(), ['record_payment_event', 'admin_payment_status', 'fulfil_payment'])
  // Its other event, before or after: the same answer, and one more read of our own order.
  h.calls.length = 0
  assert.deepEqual(await h.deliver('collection.succeeded', { charge_id: 'ch_1' }),
    { status: 200, body: { received: true, duplicate: false, result: 'settled' } })
  assert.deepEqual(h.names(), ['record_payment_event', 'admin_payment_status', 'admin_payment_status'])
  const other = setup()
  other.provider.setCheckout(CHECKOUT, { status: 'completed', reference: ORDER, payment: charge('ch_1') })
  assert.deepEqual((await other.deliver('collection.succeeded', { charge_id: 'ch_1' })).body,
    { received: true, duplicate: false, result: 'fulfilment' })
  assert.equal(other.recorded().length, 1)
  assert.deepEqual([h.provider.calls.payment, other.provider.calls.payment], [0, 0])
  // One that names no payment (Bachs' test tool) reads nothing more.
  h.calls.length = 0
  await h.deliver('collection.succeeded', { charge_id: null })
  assert.deepEqual(h.names(), ['record_payment_event', 'admin_payment_status'])
})

test('both payments made before either was recorded: the checkout\'s is the plan\'s, the other is extra', async () => {
  const h = setup()
  h.provider.setCheckout(CHECKOUT, { status: 'completed', reference: ORDER, payment: charge('ch_1') })
  h.provider.setPayment(named('ch_2'))
  assert.deepEqual((await h.deliver('collection.succeeded', { charge_id: 'ch_2' })).body,
    { received: true, duplicate: false, result: 'fulfilment', second_payment: 'recorded' })
  assert.deepEqual(h.order.payments.map(payment => [payment.provider_payment_id, payment.outcome]),
    [['ch_1', 'fulfilled'], ['ch_2', 'extra-payment']])
})

test('an order without a payment is never given one by its message: only its completed checkout does that', async t => {
  quiet(t)
  for (const status of ['open', 'expired', 'cancelled']) {
    const h = setup()
    h.provider.setCheckout(CHECKOUT, { status, reference: ORDER, payment: charge('ch_1', { paidAt: minutesAgo(30) }) })
    h.provider.setPayment(named('ch_1', { paidAt: minutesAgo(30) }))
    const response = await h.deliver('collection.succeeded', { charge_id: 'ch_1' })
    assert.deepEqual(response, { status: 200, body: { received: true, duplicate: false, result: 'review' } }, status)
    assert.deepEqual(h.names(), ['record_payment_event', 'admin_payment_status'], 'no plan, and the order is not ended')
    assert.equal(h.provider.calls.payment, 0)
  }
})

test('recording a second payment, whoever asks: never on an order without a first, and never on an unknown one', async () => {
  const provider = createFakeProvider()
  provider.setPayment(named('ch_2'))
  for (const orders of [[], [setup().order]]) {
    const calls = []
    const rpc = async fn => { calls.push(fn); return { policy: { checkout_minutes: 60 }, orders } }
    assert.equal(await recordSecondPayment({ rpc, providerFor: () => provider }, ORDER, 'ch_2', 'reconcile', 'system:test'), 'none')
    assert.deepEqual(calls, ['admin_payment_status'], 'one read of our own order, and nothing recorded')
  }
  assert.equal(provider.calls.payment, 0)
})

test('the scheduled check sends a paid charge on an unfinished checkout to review, and never expires the order for it', async t => {
  quiet(t)
  for (const action of ['check', 'expire', 'late-check']) for (const [paid, result] of [[30, 'review'], [2, 'waiting']]) {
    if (action === 'expire' && result === 'waiting') continue
    const h = setup({ status: action === 'late-check' ? 'expired' : 'pending' })
    h.provider.setCheckout(CHECKOUT, { status: 'expired', reference: ORDER, payment: charge('ch_1', { paidAt: minutesAgo(paid) }) })
    const due = [{ order_id: ORDER, action }]
    const checks = []
    const rpc = async (fn, args) => {
      if (fn === 'claim_payment_checks') return due.splice(0)
      if (fn === 'admin_payment_status') return { policy: { checkout_minutes: 60 }, orders: [h.order] }
      checks.push([fn, args.p_result ?? args.p_outcome])
      return { state: 'recorded' }
    }
    await reconcileOrders({ rpc, providerFor: () => h.provider }, { includeLate: true })
    assert.deepEqual(checks, [['record_payment_check', result]], `${action} ${paid} minutes after paying`)
  }
})
