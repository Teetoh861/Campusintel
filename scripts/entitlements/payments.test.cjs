// scripts/entitlements/payments.test.cjs — Payment operator commands as dry runs against a stubbed transport: the RPCs
// and arguments they send, refunds as dry runs by default, identity hashes instead of email, manual-evidence refused,
// manual settlement for bank transfers, OPay and cards routed by hand only, refund-retry keeping the payment it retries,
// and provider calls only on the local fake.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { run } = require('./ops.cjs')
const paymentConfig = require('../../lib/payments/config.ts')
const { localFakeProvider } = paymentConfig
const { fakeCheckoutId } = require('../../lib/payments/fake.ts')

const ORDER = '9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5e'
const USER = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const REQUEST = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'
const EMAIL = 'ada.obi@example.test'
const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://znwluaiylogqapansuht.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_fixture', NODE_ENV: 'test',
  PAYMENTS_PROVIDER: 'fake', ENTITLEMENT_CLAIM_HASH_KEYS: `1:${'k'.repeat(40)}` }
const NOTE = ['--actor', 'ops', '--reason', 'support ticket 42']

const orderStatus = (extra = {}) => ({ policy: { checkout_minutes: 60 }, orders: [{ id: ORDER, user_id: USER,
  provider: 'fake', status: 'pending', amount_kobo: 400000, currency: 'NGN', checkout_id: fakeCheckoutId(ORDER),
  checkout_expires_at: null, expires_at: '2026-11-02T13:00:00Z', created_at: '2026-11-02T12:00:00Z', payments: [],
  refunds: [], ...extra }] })
const PAYMENT = 'd4e5f6a7-b8c9-4d0e-8f1a-3b4c5d6e7f80'
const EXTRA = 'e5f6a7b8-c9d0-4e1f-8a2b-4c5d6e7f8091'
const payment = (method = 'card', extra = {}) => ({ id: PAYMENT, provider: 'fake', provider_payment_id: 'ch_1', method,
  outcome: 'fulfilled', amount_kobo: 400000, currency: 'NGN', ...extra })
const pending = (method = 'card') => ({ state: 'refund-pending', refund_id: 'c3d4e5f6-a7b8-4c9d-8e0f-2a3b4c5d6e7f',
  order_id: ORDER, refund_class: 'standard', amount_kobo: 400000, currency: 'NGN', method, provider: 'fake',
  provider_payment_id: 'ch_1', idempotency_key: REQUEST })

function harness(replies = {}) {
  const requests = []
  const transport = async (url, init) => {
    const path = new URL(url).pathname
    if (init.method === 'GET') {
      requests.push({ fn: path })
      return new Response(JSON.stringify({ id: USER, email: EMAIL }), { status: 200 })
    }
    const fn = path.replace('/rest/v1/rpc/', '')
    const body = JSON.parse(init.body)
    requests.push({ fn, body })
    const reply = replies[fn]
    return new Response(JSON.stringify(typeof reply === 'function' ? reply(body) : reply ?? { state: 'ok' }), { status: 200 })
  }
  const output = []
  return { requests, output, run: async args => {
    // Only the transport target is hosted-shaped. Provider behavior is a local injected fixture; no real money moves.
    const read = paymentConfig.readPaymentsConfig
    paymentConfig.readPaymentsConfig = () => ({ providerFor: id => id === 'fake' ? localFakeProvider() : null })
    try { return await run([...args, '--project', 'test'], ENV, transport, text => output.push(text)) }
    finally { paymentConfig.readPaymentsConfig = read }
  },
    printed: () => JSON.parse(output.at(-1)) }
}

test('status, health, the sales switch and Campus Bot settings call narrow functions with actor and reason', async () => {
  const h = harness()
  await h.run(['payment-status', '--order', ORDER])
  await h.run(['payment-status', '--user', USER])
  await h.run(['payments-health'])
  await h.run(['open-sales', ...NOTE])
  await h.run(['close-sales', ...NOTE])
  await h.run(['campus-bot-model', '--model', 'sonnet', '--weight', '20', ...NOTE])
  await h.run(['campus-bot-cap', '--step', 'check', '--read', '3000', ...NOTE])
  assert.deepEqual(h.requests, [
    { fn: 'admin_payment_status', body: { p_user_id: null, p_order_id: ORDER } },
    { fn: 'admin_payment_status', body: { p_user_id: USER, p_order_id: null } },
    { fn: 'admin_payments_health', body: {} },
    { fn: 'admin_set_sales_open', body: { p_open: true, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_sales_open', body: { p_open: false, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_campus_bot_model', body: { p_model: 'sonnet', p_price_weight: 20, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_campus_bot_request_cap', body: { p_step: 'check', p_read_tokens_max: 3000, p_written_tokens_max: null,
      p_actor: 'ops', p_reason: 'support ticket 42' } },
  ])
  await assert.rejects(h.run(['open-sales']), /--actor is required/)
  await assert.rejects(h.run(['campus-bot-cap', '--step', 'reading', ...NOTE]), /--step is required/)
  await assert.rejects(h.run(['payment-status']), /--user is required/)
})

test('the OPay switch: shown without a note; on or off needs a state, an actor and a reason', async () => {
  const h = harness({ admin_opay_status: { opay_enabled: true, last_change: { at: '2026-12-24T09:00:00+00:00', by: 'operator:ops' } } })
  await h.run(['opay-status'])
  assert.deepEqual(h.printed(), { opay_enabled: true, last_change: { at: '2026-12-24T09:00:00+00:00', by: 'operator:ops' },
    project: 'test' })
  await h.run(['opay-switch', '--state', 'on', ...NOTE])
  await h.run(['opay-switch', '--state', 'off', ...NOTE])
  assert.deepEqual(h.requests, [
    { fn: 'admin_opay_status', body: {} },
    { fn: 'admin_set_opay', body: { p_enabled: true, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_opay', body: { p_enabled: false, p_actor: 'ops', p_reason: 'support ticket 42' } },
  ])
  for (const state of [[], ['--state', 'true'], ['--state', 'On']]) {
    await assert.rejects(h.run(['opay-switch', ...state, ...NOTE]), /--state is required/)
  }
  await assert.rejects(h.run(['opay-switch', '--state', 'on', '--reason', 'support ticket 42']), /--actor is required/)
  await assert.rejects(h.run(['opay-switch', '--state', 'on', '--actor', 'ops']), /--reason is required/)
  assert.equal(h.requests.length, 3, 'a refused command sends nothing')
})

test('the promo switch and its report call narrow functions; the switch needs on or off, an actor and a reason', async () => {
  const h = harness()
  await h.run(['promo-code', '--code', 'legacy500', '--state', 'off', ...NOTE])
  await h.run(['promo-code', '--code', 'LEGACY500', '--state', 'on', ...NOTE])
  await h.run(['promo-uses', '--code', 'Legacy500'])
  assert.deepEqual(h.requests, [
    { fn: 'admin_set_promo_code', body: { p_code: 'LEGACY500', p_active: false, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_promo_code', body: { p_code: 'LEGACY500', p_active: true, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_promo_code_uses', body: { p_code: 'LEGACY500' } },
  ])
  await assert.rejects(h.run(['promo-code', '--code', 'LEGACY500', '--state', 'off']), /--actor is required/)
  await assert.rejects(h.run(['promo-code', '--code', 'LEGACY500', '--state', 'paused', ...NOTE]), /--state is required/)
  await assert.rejects(h.run(['promo-code', '--state', 'off', ...NOTE]), /--code is required/)
  await assert.rejects(h.run(['promo-uses', '--code', 'LEGACY-500']), /--code is required/)
  assert.equal(h.requests.length, 3, 'a refused command sends nothing')
})

test('report recipients replace the list; exclusions and recipient changes need valid input, actor and reason', async () => {
  const h = harness()
  await h.run(['promo-report-to', '--code', 'legacy500', '--to', 'TEAM@EXAMPLE.TEST, association@example.test', ...NOTE])
  await h.run(['promo-report-to', '--code', 'LEGACY500', '--to', 'none', ...NOTE])
  await h.run(['promo-report-exclude', '--order', ORDER, ...NOTE])
  assert.deepEqual(h.requests, [
    { fn: 'admin_set_promo_report_to', body: { p_code: 'LEGACY500', p_to: ['team@example.test', 'association@example.test'],
      p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_promo_report_to', body: { p_code: 'LEGACY500', p_to: [], p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_exclude_promo_report_order', body: { p_order_id: ORDER, p_actor: 'ops', p_reason: 'support ticket 42' } },
  ])
  for (const to of ['', 'a@example.test,a@EXAMPLE.TEST', 'none,a@example.test', 'a@', 'x\n@example.test',
    'Name <a@example.test>', ',a@example.test', 'a@example.test,', Array.from({ length: 6 }, (_, i) => `a${i}@example.test`).join(',')]) {
    await assert.rejects(h.run(['promo-report-to', '--code', 'LEGACY500', '--to', to, ...NOTE]), /--to/)
  }
  for (const command of [['promo-report-to', '--code', 'LEGACY500', '--to', 'team@example.test'],
    ['promo-report-exclude', '--order', ORDER]]) {
    await assert.rejects(h.run(command), /--actor/)
    await assert.rejects(h.run([...command, '--actor', 'Ops']), /--reason/)
  }
  await assert.rejects(h.run(['promo-report-exclude', '--order', 'bad', ...NOTE]), /--order/)
  await assert.rejects(h.run(['promo-report-to', '--code', 'bad-code', '--to', 'none', ...NOTE]), /--code/)
  assert.equal(h.requests.length, 3, 'invalid commands make no request')
})

test('one recipient command waits for an admitted send before replacing the list', async () => {
  let tries = 0
  const h = harness({ admin_set_promo_report_to: () => ({ state: ++tries === 1 ? 'sending' : 'changed' }) })
  await h.run(['promo-report-to', '--code', 'LEGACY500', '--to', 'none', ...NOTE])
  assert.equal(h.requests.length, 2)
  assert.deepEqual(h.requests[0], h.requests[1])
  assert.equal(h.printed().state, 'changed')
})

test('refund is a dry run by default: eligibility with keyed identity hashes, no email anywhere, nothing written', async () => {
  const h = harness({ admin_payment_status: orderStatus(), refund_eligibility: { standard_allowed: true } })
  await h.run(['refund', '--order', ORDER, '--class', 'standard', '--requested-at', '2026-11-02T12:30:00Z', ...NOTE])
  assert.deepEqual(h.requests.map(request => request.fn), ['admin_payment_status', `/auth/v1/admin/users/${USER}`,
    'refund_eligibility'])
  const eligibility = h.requests[2].body
  assert.equal(eligibility.p_order_id, ORDER)
  assert.equal(eligibility.p_requested_at, '2026-11-02T12:30:00.000Z')
  assert.equal(eligibility.p_identity_hashes.length, 1)
  assert.match(eligibility.p_identity_hashes[0], /^[0-9a-f]{64}$/)
  assert.deepEqual(h.printed(), { dryRun: true, eligibility: { standard_allowed: true }, project: 'test' })
  assert.doesNotMatch(JSON.stringify(h.requests) + h.output.join(''), /ada\.obi/)
  // The same email always gives the same identity; case and spaces do not make a second person.
  const again = harness({ admin_payment_status: orderStatus() })
  await again.run(['refund', '--order', ORDER, '--class', 'standard', ...NOTE])
  assert.deepEqual(again.requests[2].body.p_identity_hashes, eligibility.p_identity_hashes)
  assert.equal('p_requested_at' in again.requests[2].body, false)
})

test('refund --confirm records first, then settles: manual bank transfer, bank transfer, or the provider by our key', async () => {
  const manual = harness({ admin_payment_status: orderStatus({ payments: [payment('bank_transfer')] }),
    refund_order: pending('bank_transfer'), record_refund_result: { state: 'recorded', refund_status: 'refunded' } })
  await manual.run(['refund', '--order', ORDER, '--class', 'standard', '--request', REQUEST, '--confirm',
    '--manual-reference', 'GTB-REF-0091', '--account-last4', '0091', '--destination-confirmed', ...NOTE])
  assert.deepEqual(manual.requests.map(request => request.fn).slice(-2), ['refund_order', 'record_refund_result'])
  assert.deepEqual(manual.requests.at(-1).body, { p_refund_id: pending().refund_id, p_outcome: 'refunded',
    p_provider_refund_id: null, p_manual_reference: 'GTB-REF-0091', p_actor: 'ops', p_account_last4: '0091' })
  const transfer = harness({ admin_payment_status: orderStatus(), refund_order: pending('bank_transfer') })
  await transfer.run(['refund', '--order', ORDER, '--class', 'standard', '--request', REQUEST, '--confirm', ...NOTE])
  assert.deepEqual(transfer.printed().settlement, { state: 'manual-required', reason: 'bank-transfer' })
  const card = harness({ admin_payment_status: orderStatus(), refund_order: pending('card'), route_refund: { state: 'send' } })
  const fake = localFakeProvider()
  const before = fake.calls.refund
  await card.run(['refund', '--order', ORDER, '--class', 'standard', '--request', REQUEST, '--confirm', ...NOTE])
  assert.equal(fake.calls.refund, before + 1)
  assert.deepEqual(card.printed().settlement, { state: 'pending', providerRefundId: `fref_${REQUEST}` })
  // The route is decided before Bachs is asked; Bachs' acceptance is recorded, so the student hears it's on its way.
  assert.deepEqual(card.requests.map(request => request.fn).slice(-3), ['refund_order', 'route_refund', 'record_refund_result'])
  assert.deepEqual(card.requests.at(-2).body, { p_refund_id: pending().refund_id, p_route: 'bachs', p_refundable: true,
    p_created: true, p_actor: 'ops' })
  assert.deepEqual(card.requests.at(-1).body, { p_refund_id: pending().refund_id, p_outcome: 'accepted',
    p_provider_refund_id: `fref_${REQUEST}`, p_manual_reference: null, p_actor: 'ops' })
  await assert.rejects(card.run(['refund', '--order', ORDER, '--class', 'standard', '--confirm', ...NOTE]), /--request is required/)
  await assert.rejects(card.run(['refund', '--order', ORDER, '--class', 'partial', ...NOTE]), /--class is required/)
  const extra = harness({ admin_payment_status: orderStatus() })
  await extra.run(['refund', '--order', ORDER, '--class', 'duplicate', '--payment', PAYMENT, ...NOTE])
  assert.equal(extra.requests.at(-1).body.p_payment_id, PAYMENT)
})

test('a card refund that keeps Bachs\' processing fee names its amount; the whole payment is left to Bachs', async () => {
  const fake = localFakeProvider()
  // [class, amount refunded, amount paid (absent: unknown), amount asked of Bachs (undefined: its full balance)]
  const cases = [['standard', 400000, 408000, 400000], ['our-fault', 408000, 408000, undefined],
    ['standard', 400000, undefined, 400000]]
  for (const [refundClass, amount, paid, asked] of cases) {
    const key = randomUUID()
    const recorded = { ...pending('card'), refund_class: refundClass, amount_kobo: amount, idempotency_key: key,
      ...(paid === undefined ? {} : { payment_amount_kobo: paid }) }
    const h = harness({ admin_payment_status: orderStatus({ payments: [payment('card', { amount_kobo: 408000 })] }),
      refund_order: recorded, route_refund: { state: 'send' } })
    await h.run(['refund', '--order', ORDER, '--class', refundClass, '--request', key, '--confirm', ...NOTE])
    assert.ok(fake.refundAmounts.has(key), `${refundClass}: Bachs was asked`)
    assert.equal(fake.refundAmounts.get(key), asked, `${refundClass}, paid ${paid}`)
  }
})

test('a deleted account cannot take a standard refund; our-fault uses the order alone as identity', async () => {
  const h = harness({ admin_payment_status: orderStatus({ user_id: null }) })
  await assert.rejects(h.run(['refund', '--order', ORDER, '--class', 'standard', ...NOTE]), /account is deleted/)
  await h.run(['refund', '--order', ORDER, '--class', 'our-fault', ...NOTE])
  assert.equal(h.requests.some(request => request.fn.startsWith('/auth/')), false)
  assert.match(h.requests.at(-1).body.p_identity_hashes[0], /^[0-9a-f]{64}$/)
})

test('payment-verify asks the provider and fulfils as the operator; manual evidence is refused', async () => {
  localFakeProvider().setCheckout(fakeCheckoutId(ORDER), { status: 'completed', reference: ORDER, payment: { id: 'ch_77',
    status: 'succeeded', amountKobo: 408000, requestedKobo: 408000, currency: 'NGN', method: 'card',
    paidAt: '2026-11-02T12:10:00Z' } })
  const h = harness({ admin_payment_status: orderStatus(), fulfil_payment: { state: 'recorded', outcome: 'fulfilled',
    order_status: 'paid' } })
  await h.run(['payment-verify', '--order', ORDER, ...NOTE])
  assert.deepEqual(h.requests.at(-1), { fn: 'fulfil_payment', body: { p_order_id: ORDER, p_provider: 'fake',
    p_provider_payment_id: 'ch_77', p_provider_status: 'succeeded', p_amount_kobo: 408000, p_requested_kobo: 408000,
    p_currency: 'NGN', p_method: 'card', p_provider_paid_at: '2026-11-02T12:10:00Z', p_source: 'operator',
    p_actor: 'operator:ops' } })
  await assert.rejects(h.run(['payment-fulfil', '--order', ORDER, '--manual-evidence', 'screenshot', '--confirm', ...NOTE]),
    /manual-evidence fulfilment is not available/)
  await assert.rejects(h.run(['payment-fulfil', '--order', ORDER, ...NOTE]), /--provider-ref is required/)
  const settled = harness({ admin_payment_status: orderStatus({ status: 'paid' }) })
  await settled.run(['payment-verify', '--order', ORDER, ...NOTE])
  assert.deepEqual(settled.printed(), { state: 'settled', orderStatus: 'paid', project: 'test' })
})

test('reconcile-now runs one bounded batch through the same fulfil path', async () => {
  const h = harness({ claim_payment_checks: [] })
  await h.run(['reconcile-now'])
  assert.equal(h.requests.length, 1)
  assert.equal(h.requests[0].fn, 'claim_payment_checks')
  assert.equal(h.requests[0].body.p_limit, 50)
  assert.equal(h.requests[0].body.p_include_late, true)
  assert.match(h.requests[0].body.p_lease_token, /^[0-9a-f-]{36}$/)
  assert.equal(h.printed().checked, 0)
})

test('manual settlement: refused for card payments and without the paying account, before anything is recorded', async () => {
  const card = harness({ admin_payment_status: orderStatus({ payments: [payment('card')] }), refund_order: pending('card') })
  await assert.rejects(card.run(['refund', '--order', ORDER, '--class', 'our-fault', '--request', REQUEST, '--confirm',
    '--manual-reference', 'GTB-1', '--account-last4', '1234', '--destination-confirmed', ...NOTE]),
  /a card refund is paid by hand only once it is routed by hand/)
  assert.equal(card.requests.some(request => request.fn === 'refund_order'), false, 'nothing recorded, no access revoked')
  const transfer = harness({ admin_payment_status: orderStatus({ payments: [payment('bank_transfer')] }) })
  await assert.rejects(transfer.run(['refund', '--order', ORDER, '--class', 'our-fault', '--request', REQUEST, '--confirm',
    '--manual-reference', 'GTB-1', '--destination-confirmed', ...NOTE]), /--account-last4/)
  await assert.rejects(transfer.run(['refund', '--order', ORDER, '--class', 'our-fault', '--request', REQUEST, '--confirm',
    '--manual-reference', 'GTB-1', '--account-last4', '1234', ...NOTE]), /--destination-confirmed/)
  assert.equal(transfer.requests.some(request => request.fn === 'refund_order'), false)
})

test('an OPay refund goes by hand to the OPay account that paid: checked before anything is recorded, never sent to Bachs', async () => {
  const fake = localFakeProvider()
  const before = { refund: fake.calls.refund, refundable: fake.calls.refundable }
  const opay = (extra = {}, replies = {}) => harness({ admin_payment_status: orderStatus({ payments: [payment('opay')], ...extra }),
    refund_eligibility: { standard_allowed: true }, refund_order: pending('opay'),
    record_refund_result: { state: 'recorded', refund_status: 'refunded' }, ...replies })
  const refund = ['refund', '--order', ORDER, '--class', 'standard']
  const confirm = [...refund, '--request', REQUEST, '--confirm']
  const paid = ['--manual-reference', 'GTB-REF-0091', '--account-last4', '0091', '--destination-confirmed',
    '--account-name-confirmed']
  // The dry run has no card to ask Bachs about.
  const dry = opay()
  await dry.run([...refund, ...NOTE])
  assert.deepEqual(dry.printed(), { dryRun: true, eligibility: { standard_allowed: true }, project: 'test' })
  // Without our transfer reference the refund is recorded, access ends, and the money is left to the team.
  const waiting = opay()
  await waiting.run([...confirm, ...NOTE])
  assert.deepEqual(waiting.printed().settlement, { state: 'manual-required', reason: 'opay' })
  assert.equal(waiting.requests.at(-1).fn, 'refund_order', 'no card route')
  // Every check comes before refund_order, so a refused command ends nobody's access.
  for (const [args, refusal] of [[paid.filter(arg => arg !== '--account-name-confirmed'), /--account-name-confirmed is required/],
    [paid.filter(arg => arg !== '--destination-confirmed'), /--destination-confirmed is required/],
    [[...paid.slice(0, 2), ...paid.slice(4)], /--account-last4/],
    [[...paid, '--approved-by', 'owner'], /--approved-by is for card refunds paid by hand/]]) {
    const h = opay()
    await assert.rejects(h.run([...confirm, ...args, ...NOTE]), refusal)
    assert.equal(h.requests.some(request => request.fn === 'refund_order'), false, String(refusal))
  }
  const settled = { fn: 'record_refund_result', body: { p_refund_id: pending().refund_id, p_outcome: 'refunded',
    p_provider_refund_id: null, p_manual_reference: 'GTB-REF-0091', p_actor: 'ops', p_account_last4: '0091' } }
  const byHand = opay()
  await byHand.run([...confirm, ...paid, ...NOTE])
  assert.deepEqual(byHand.requests.slice(-1), [settled])
  assert.deepEqual(byHand.printed().settlement, { state: 'refunded' })
  // Recorded earlier: refund-retry leaves it to the team, then records the transfer with the same checks.
  const recorded = { status: 'refund-pending', refunds: [failedCard({ status: 'pending', route: null, provider_error_status: null,
    provider_error_code: null, provider_error_message: null })] }
  const retry = opay(recorded)
  await retry.run(['refund-retry', '--order', ORDER, ...NOTE])
  assert.deepEqual(retry.printed().settlement, { state: 'manual-required', reason: 'opay' })
  const retried = opay(recorded)
  await retried.run(['refund-retry', '--order', ORDER, ...paid, ...NOTE])
  assert.deepEqual(retried.requests.slice(-1), [settled])
  await assert.rejects(opay(recorded).run(['refund-retry', '--order', ORDER, '--by-hand', '--confirm', ...NOTE]),
    /only for a card refund Bachs refused or failed/)
  assert.deepEqual({ refund: fake.calls.refund, refundable: fake.calls.refundable }, before, 'Bachs is never asked')
})

const REFUND = pending().refund_id
const failedCard = (extra = {}) => ({ id: REFUND, payment_id: PAYMENT, refund_class: 'standard', request_id: REQUEST,
  amount_kobo: 400000, requested_at: '2026-11-02T12:20:00Z', status: 'failed', reason: 'changed course',
  created_at: '2026-11-02T12:21:00Z', route: 'bachs', by_hand_reason: null, provider_refund_id: null,
  provider_accepted_at: null, provider_error_status: 400, provider_error_code: 'BAD_REQUEST',
  provider_error_message: 'Refunds are not supported for this charge', approved_by: null, ...extra })
const byHandCard = (extra = {}) => failedCard({ status: 'pending', route: 'by-hand', by_hand_reason: 'not-refundable',
  provider_error_status: null, provider_error_code: null, provider_error_message: null, ...extra })
const SETTLE = ['--manual-reference', 'GTB-REF-0091', '--account-last4', '0091', '--destination-confirmed',
  '--account-name-confirmed', '--approved-by', 'owner']

test('refund dry run: for a card\'s first refund, whether Bachs can refund it, and nothing else from Bachs', async t => {
  const fake = localFakeProvider()
  t.after(() => fake.setRefundable(true))
  const dryRun = async (refundable, extra = {}) => {
    fake.setRefundable(refundable)
    const h = harness({ admin_payment_status: orderStatus({ payments: [payment('card')], ...extra }),
      refund_eligibility: { standard_allowed: true } })
    await h.run(['refund', '--order', ORDER, '--class', 'standard', ...NOTE])
    assert.equal(h.requests.some(request => ['refund_order', 'route_refund'].includes(request.fn)), false, 'nothing written')
    return h.printed()
  }
  assert.deepEqual((await dryRun(true)).card, { bachs_will_refund: true })
  assert.deepEqual((await dryRun(false)).card, { bachs_will_refund: false, next: 'Bachs won\'t refund this card. Ask the ' +
    'student for a bank account in the cardholder\'s name. The owner approves before any transfer.' })
  assert.deepEqual((await dryRun(null)).card, { bachs_will_refund: 'unknown',
    next: 'Couldn\'t check. The refund goes to Bachs as today.' })
  // A later refund of the same payment isn't decided by it: no card block, and Bachs isn't asked.
  const asked = fake.calls.refundable
  assert.equal('card' in await dryRun(false, { refunds: [failedCard()] }), false)
  assert.equal(fake.calls.refundable, asked)
  // A bank transfer has no card to ask about.
  const transfer = harness({ admin_payment_status: orderStatus({ payments: [payment('bank_transfer')] }),
    refund_eligibility: { standard_allowed: true } })
  await transfer.run(['refund', '--order', ORDER, '--class', 'standard', ...NOTE])
  assert.equal('card' in transfer.printed(), false)
})

test('refund --confirm on a card Bachs can\'t refund: routed by hand, and Bachs is never asked for a refund', async t => {
  const fake = localFakeProvider()
  t.after(() => fake.setRefundable(true))
  fake.setRefundable(false)
  const before = fake.calls.refund
  const h = harness({ admin_payment_status: orderStatus({ payments: [payment('card')] }), refund_order: pending('card'),
    route_refund: body => body.p_refundable === false ? { state: 'by-hand', reason: 'not-refundable' } : { state: 'send' } })
  await h.run(['refund', '--order', ORDER, '--class', 'standard', '--request', REQUEST, '--confirm', ...NOTE])
  assert.equal(fake.calls.refund, before)
  assert.deepEqual(h.printed().settlement, { state: 'manual-required', reason: 'card-by-hand' })
  assert.deepEqual(h.requests.at(-1), { fn: 'route_refund', body: { p_refund_id: REFUND, p_route: 'bachs',
    p_refundable: false, p_created: true, p_actor: 'ops' } })
  assert.equal(h.requests.some(request => request.fn === 'record_refund_result'), false)
})

test('a Bachs refusal is recorded and printed with its status, code and words', async t => {
  const fake = localFakeProvider()
  t.after(() => fake.setRefundOutcome('pending'))
  fake.setRefundOutcome('refused')
  const key = randomUUID()
  const h = harness({ admin_payment_status: orderStatus({ payments: [payment('card')] }),
    refund_order: { ...pending('card'), idempotency_key: key }, route_refund: { state: 'send' },
    record_refund_result: { state: 'recorded', refund_status: 'failed' } })
  await h.run(['refund', '--order', ORDER, '--class', 'standard', '--request', key, '--confirm', ...NOTE])
  const bachs = { status: 400, code: 'BAD_REQUEST', message: 'Refunds are not supported for this charge' }
  assert.deepEqual(h.printed().settlement, { state: 'failed', bachs })
  assert.deepEqual(h.requests.at(-1).body, { p_refund_id: REFUND, p_outcome: 'failed', p_provider_refund_id: null,
    p_manual_reference: null, p_actor: 'ops', p_error_code: 'BAD_REQUEST', p_error_status: 400,
    p_error_message: 'Refunds are not supported for this charge' })
})

test('refund-retry --by-hand: a dry run shows the refusal; --confirm renews the refund routed by hand, never sent', async () => {
  const reply = { admin_payment_status: orderStatus({ status: 'refund-failed', payments: [payment('card')],
    refunds: [failedCard()] }), refund_order: body => ({ ...pending('card'), refund_id: '0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6',
    idempotency_key: body.p_request_id }), route_refund: { state: 'routed', reason: 'bachs-refused' } }
  const fake = localFakeProvider()
  const before = { refund: fake.calls.refund, refundable: fake.calls.refundable }
  const dry = harness(reply)
  await dry.run(['refund-retry', '--order', ORDER, '--by-hand', ...NOTE])
  assert.deepEqual(dry.printed(), { dryRun: true, renew: { class: 'standard', payment_id: PAYMENT },
    bachs: { status: 400, code: 'BAD_REQUEST', message: 'Refunds are not supported for this charge' }, by_hand_allowed: true,
    project: 'test' })
  assert.equal(dry.requests.some(request => ['refund_order', 'route_refund'].includes(request.fn)), false, 'nothing written')
  const confirmed = harness(reply)
  await confirmed.run(['refund-retry', '--order', ORDER, '--by-hand', '--confirm', ...NOTE])
  assert.deepEqual(confirmed.requests.map(request => request.fn).slice(-2), ['refund_order', 'route_refund'])
  assert.deepEqual(confirmed.requests.at(-1).body, { p_refund_id: '0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6', p_route: 'by-hand',
    p_refundable: null, p_created: true, p_actor: 'ops' })
  assert.deepEqual(confirmed.printed().route, { state: 'routed', reason: 'bachs-refused' })
  assert.deepEqual({ refund: fake.calls.refund, refundable: fake.calls.refundable }, before, 'Bachs is never asked')
  // A 409 (another refund holds the payment), a 401 or a refusal without a status: not by hand, nothing renewed.
  for (const extra of [{ provider_error_status: 409, provider_error_code: 'CONFLICT' }, { provider_error_status: 401 },
    { provider_error_status: null, provider_error_code: null, provider_error_message: null }]) {
    const refused = harness({ ...reply, admin_payment_status: orderStatus({ status: 'refund-failed',
      payments: [payment('card')], refunds: [failedCard(extra)] }) })
    await assert.rejects(refused.run(['refund-retry', '--order', ORDER, '--by-hand', '--confirm', ...NOTE]),
      /run refund-retry without --by-hand first/, JSON.stringify(extra))
    assert.equal(refused.requests.some(request => request.fn === 'refund_order'), false)
  }
  // Failed after Bachs accepted it: by hand is allowed.
  const accepted = harness({ ...reply, admin_payment_status: orderStatus({ status: 'refund-failed', payments: [payment('card')],
    refunds: [failedCard({ provider_error_status: null, provider_error_code: null, provider_error_message: null,
      provider_refund_id: 'rfnd_1' })] }) })
  await accepted.run(['refund-retry', '--order', ORDER, '--by-hand', '--confirm', ...NOTE])
  assert.equal(accepted.requests.at(-1).fn, 'route_refund')
  // Bank transfers are paid by hand already; --by-hand is a card option, and a refund option nowhere else.
  const transfer = harness({ ...reply, admin_payment_status: orderStatus({ status: 'refund-failed',
    payments: [payment('bank_transfer')], refunds: [failedCard()] }) })
  await assert.rejects(transfer.run(['refund-retry', '--order', ORDER, '--by-hand', '--confirm', ...NOTE]),
    /only for a card refund Bachs refused or failed/)
  await assert.rejects(harness(reply).run(['refund', '--order', ORDER, '--class', 'standard', '--by-hand', ...NOTE]),
    /--by-hand is a refund-retry option/)
})

test('a refund routed by hand: refund-retry never sends it; paying it needs the owner\'s approval and both checks', async () => {
  const reply = { admin_payment_status: orderStatus({ status: 'refund-pending', payments: [payment('card')],
    refunds: [byHandCard()] }), record_refund_result: { state: 'recorded', refund_status: 'refunded' } }
  const fake = localFakeProvider()
  const before = { refund: fake.calls.refund, refundable: fake.calls.refundable }
  const waiting = harness(reply)
  await waiting.run(['refund-retry', '--order', ORDER, ...NOTE])
  assert.deepEqual(waiting.printed(), { state: 'by-hand', refund_id: REFUND, amount_kobo: 400000, reason: 'not-refundable',
    project: 'test' })
  const dry = harness(reply)
  await dry.run(['refund-retry', '--order', ORDER, ...SETTLE, ...NOTE])
  assert.deepEqual(dry.printed(), { dryRun: true, settle: { refund_id: REFUND, amount_kobo: 400000, reason: 'not-refundable' },
    approved_by: 'owner', project: 'test' })
  assert.equal(dry.requests.some(request => request.fn === 'record_refund_result'), false)
  const paid = harness(reply)
  await paid.run(['refund-retry', '--order', ORDER, ...SETTLE, '--confirm', ...NOTE])
  assert.deepEqual(paid.requests.at(-1), { fn: 'record_refund_result', body: { p_refund_id: REFUND, p_outcome: 'refunded',
    p_provider_refund_id: null, p_manual_reference: 'GTB-REF-0091', p_actor: 'ops', p_account_last4: '0091',
    p_approved_by: 'owner' } })
  assert.deepEqual(paid.printed().settlement, { state: 'refunded' })
  assert.deepEqual({ refund: fake.calls.refund, refundable: fake.calls.refundable }, before, 'Bachs is never asked')
  const without = (flag, count = 1) => {
    const at = SETTLE.indexOf(flag)
    return [...SETTLE.slice(0, at), ...SETTLE.slice(at + count)]
  }
  for (const [args, refusal] of [[without('--approved-by', 2), /--approved-by is required/],
    [without('--account-name-confirmed'), /--account-name-confirmed is required/],
    [without('--destination-confirmed'), /--destination-confirmed is required/],
    [[...without('--approved-by', 2), '--approved-by', 'finance'], /--approved-by must be owner/],
    [without('--account-last4', 2), /--account-last4/]]) {
    const h = harness(reply)
    await assert.rejects(h.run(['refund-retry', '--order', ORDER, ...args, '--confirm', ...NOTE]), refusal)
    assert.equal(h.requests.some(request => request.fn === 'record_refund_result'), false, String(refusal))
  }
  // The owner can't approve their own refund.
  const own = harness(reply)
  await assert.rejects(own.run(['refund-retry', '--order', ORDER, ...SETTLE, '--confirm', '--actor', 'Owner', '--reason', 'ticket']),
    /--approved-by must be someone other than --actor/)
  await assert.rejects(harness(reply).run(['refund-retry', '--order', ORDER, '--by-hand', '--confirm', ...NOTE]),
    /already routed by hand/)
  // Bank transfers keep their own checks: no approver, no cardholder name.
  const transfer = harness({ admin_payment_status: orderStatus({ payments: [payment('bank_transfer')] }),
    refund_order: pending('bank_transfer') })
  await assert.rejects(transfer.run(['refund', '--order', ORDER, '--class', 'standard', '--request', REQUEST, '--confirm',
    ...SETTLE, ...NOTE]), /--approved-by and --account-name-confirmed are for card refunds paid by hand/)
  await assert.rejects(transfer.run(['refund', '--order', ORDER, '--class', 'standard', '--approved-by', 'owner', ...NOTE]),
    /go with --manual-reference/)
  assert.equal(transfer.requests.some(request => request.fn === 'refund_order'), false)
})

for (const refundClass of ['duplicate', 'our-fault']) {
  test(`refund-retry of a failed ${refundClass} refund of an extra payment re-requests that payment`, async () => {
    const failed = { id: 'f6a7b8c9-d0e1-4f2a-8b3c-5d6e7f809102', payment_id: EXTRA, refund_class: refundClass,
      request_id: REQUEST, amount_kobo: 400000, requested_at: '2026-11-02T12:20:00Z', status: 'failed',
      reason: 'second payment', created_at: '2026-11-02T12:21:00Z' }
    const h = harness({ admin_payment_status: orderStatus({ status: 'paid', payments: [payment('card'),
      payment('card', { id: EXTRA, provider_payment_id: 'ch_2', outcome: 'extra-payment' })], refunds: [failed] }),
      refund_order: body => ({ ...pending('card'), payment_id: body.p_payment_id, refund_class: refundClass }) })
    await h.run(['refund-retry', '--order', ORDER, ...NOTE])
    const renewed = h.requests.find(request => request.fn === 'refund_order').body
    assert.equal(renewed.p_payment_id, EXTRA)
    assert.equal(renewed.p_class, refundClass)
    assert.equal(renewed.p_requested_at, failed.requested_at)
  })
}

test('campus-bot-refill: one student, or everyone only with --confirm; ai-limits names only what changes; the writer', async () => {
  const h = harness()
  await h.run(['campus-bot-refill', '--user', USER, ...NOTE])
  await h.run(['campus-bot-refill', '--everyone', '--confirm', ...NOTE])
  await h.run(['ai-limits', '--daily', '800', '--paid-reserve', '250', ...NOTE])
  await h.run(['ai-limits', '--undelivered-per-day', '12', ...NOTE])
  await h.run(['campus-bot-writer', '--model', 'haiku', ...NOTE])
  assert.deepEqual(h.requests, [
    { fn: 'admin_campus_bot_refill', body: { p_user_id: USER, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_campus_bot_refill', body: { p_user_id: null, p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_ai_limits', body: { p_daily_generations: 800, p_paid_reserve: 250, p_undelivered_per_day: null,
      p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_ai_limits', body: { p_daily_generations: null, p_paid_reserve: null, p_undelivered_per_day: 12,
      p_actor: 'ops', p_reason: 'support ticket 42' } },
    { fn: 'admin_set_campus_bot_writing_model', body: { p_model: 'haiku', p_actor: 'ops', p_reason: 'support ticket 42' } },
  ])
  await assert.rejects(h.run(['campus-bot-refill', '--everyone', ...NOTE]), /add --confirm/)
  await assert.rejects(h.run(['campus-bot-refill', ...NOTE]), /--user <uuid> or --everyone/)
  await assert.rejects(h.run(['campus-bot-refill', '--user', USER, '--everyone', '--confirm', ...NOTE]), /--user <uuid> or --everyone/)
  await assert.rejects(h.run(['campus-bot-refill', '--user', USER]), /--actor is required/)
  await assert.rejects(h.run(['ai-limits', ...NOTE]), /needs --daily/)
  await assert.rejects(h.run(['ai-limits', '--daily', 'many', ...NOTE]), /must be an integer/)
  await assert.rejects(h.run(['campus-bot-writer', ...NOTE]), /--model is required/)
  assert.equal(h.requests.length, 5, 'refused commands send nothing')
})

test('Campus Bot Explain and Ask: switches, limits, the checker, calculation courses and saved explanations', async () => {
  const h = harness()
  await h.run(['campus-bot-feature', '--feature', 'explain', '--state', 'on', ...NOTE])
  await h.run(['campus-bot-feature', '--feature', 'ask', '--state', 'off', ...NOTE])
  await h.run(['campus-bot-feature', '--feature', 'topic-sets', '--state', 'on', ...NOTE])
  await h.run(['campus-bot-feature', '--feature', 'course-chat', '--state', 'off', ...NOTE])
  await h.run(['campus-bot-reply-limits', '--pass-explanations', '6', '--daily-messages', '12000', ...NOTE])
  await h.run(['campus-bot-checker', '--model', 'sonnet', ...NOTE])
  await h.run(['campus-bot-course', '--course', 'business-mathematics', '--calculation', 'on', ...NOTE])
  await h.run(['campus-bot-cap', '--step', 'explain-check', '--written', '2500', ...NOTE])
  await h.run(['campus-bot-clear-explanations', '--course', 'business-statistics', '--confirm', ...NOTE])
  await h.run(['campus-bot-status'])
  await h.run(['campus-bot-explanations', '--course', 'business-statistics', '--limit', '20'])
  const said = { p_actor: 'ops', p_reason: 'support ticket 42' }
  assert.deepEqual(h.requests, [
    { fn: 'admin_set_campus_bot_feature', body: { p_feature: 'explain', p_enabled: true, ...said } },
    { fn: 'admin_set_campus_bot_feature', body: { p_feature: 'ask', p_enabled: false, ...said } },
    { fn: 'admin_set_campus_bot_feature', body: { p_feature: 'topic-sets', p_enabled: true, ...said } },
    { fn: 'admin_set_campus_bot_feature', body: { p_feature: 'course-chat', p_enabled: false, ...said } },
    { fn: 'admin_set_campus_bot_reply_limits', body: { p_pass_explanations: 6, p_pass_chat_messages: null,
      p_daily_explanations: null, p_daily_chat_messages: 12000, p_undelivered_per_day: null, ...said } },
    { fn: 'admin_set_campus_bot_checker', body: { p_model: 'sonnet', ...said } },
    { fn: 'admin_set_campus_bot_course', body: { p_content_key: 'business-mathematics', p_calculation: true, ...said } },
    { fn: 'admin_set_campus_bot_request_cap', body: { p_step: 'explain-check', p_read_tokens_max: null,
      p_written_tokens_max: 2500, ...said } },
    { fn: 'admin_clear_campus_bot_explanations', body: { p_content_key: 'business-statistics', ...said } },
    { fn: 'admin_campus_bot_status', body: {} },
    { fn: 'admin_campus_bot_explanations', body: { p_content_key: 'business-statistics', p_limit: 20 } },
  ])
  await assert.rejects(h.run(['campus-bot-feature', '--feature', 'sets', '--state', 'on', ...NOTE]), /--feature is required/)
  await assert.rejects(h.run(['campus-bot-feature', '--feature', 'chat', '--state', 'on', ...NOTE]), /--feature is required/)
  await assert.rejects(h.run(['campus-bot-feature', '--feature', 'ask', '--state', 'yes', ...NOTE]), /--state is required/)
  await assert.rejects(h.run(['campus-bot-feature', '--feature', 'ask', '--state', 'on']), /--actor is required/)
  await assert.rejects(h.run(['campus-bot-reply-limits', ...NOTE]), /needs --pass-explanations/)
  await assert.rejects(h.run(['campus-bot-course', '--course', 'Business Maths', '--calculation', 'on', ...NOTE]), /--course is required/)
  await assert.rejects(h.run(['campus-bot-clear-explanations', '--course', 'business-statistics', ...NOTE]), /add --confirm/)
  await assert.rejects(h.run(['campus-bot-cap', '--step', 'reply', '--read', '1', ...NOTE]), /--step is required/)
  assert.equal(h.requests.length, 11, 'refused commands send nothing')
})

test('Quiz me on this topic: the model that checks a topic set on a calculation course', async () => {
  const h = harness()
  await h.run(['campus-bot-set-checker', '--model', 'sonnet', ...NOTE])
  assert.deepEqual(h.requests, [{ fn: 'admin_set_campus_bot_set_checker',
    body: { p_model: 'sonnet', p_actor: 'ops', p_reason: 'support ticket 42' } }])
  await assert.rejects(h.run(['campus-bot-set-checker', '--model', 'GPT 5', ...NOTE]))
  await assert.rejects(h.run(['campus-bot-set-checker', '--model', 'sonnet']), 'every change names its actor and reason')
  assert.equal(h.requests.length, 1, 'refused commands send nothing')
})

test('card excess is refused before refund_order, even on a dry run; a transfer or OPay excess is allowed', async () => {
  const card = harness({ admin_payment_status: orderStatus({ payments: [payment('card')] }) })
  for (const extra of [[], ['--request', REQUEST, '--confirm']]) {
    await assert.rejects(card.run(['refund', '--order', ORDER, '--class', 'excess', ...extra, ...NOTE]), /Bachs support/)
  }
  assert.equal(card.requests.some(request => request.fn === 'refund_order' || request.fn === 'refund_eligibility'), false)
  for (const method of ['bank_transfer', 'opay']) {
    const bank = harness({ admin_payment_status: orderStatus({ payments: [payment(method)] }) })
    await bank.run(['refund', '--order', ORDER, '--class', 'excess', ...NOTE])
    assert.equal(bank.requests.at(-1).fn, 'refund_eligibility', method)
  }
})
