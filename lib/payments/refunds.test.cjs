// lib/payments/refunds.test.cjs — The refund identity: keyed hashes of the canonical email, so tags, Gmail dots and
// googlemail never make a second person for the one-standard-refund rule. Then the card route (20261213100000): the
// database routes each card refund before Bachs is asked, a refusal is kept with Bachs' words, and a card refund is paid
// by hand only once routed there, with another person's approval and the cardholder's name checked. Bank transfers and
// OPay (20261222100000) are always paid by hand, to the account that paid; for OPay the name on it is checked too.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { checkManualSettlement, orphanOrderIdentity, planRefundRetry, refundIdentityHashes, settleRefund } =
  require('./refunds.ts')
const { createFakeProvider } = require('./fake.ts')

const ENV = { ENTITLEMENT_CLAIM_HASH_KEYS: `2:${'b'.repeat(40)},1:${'a'.repeat(40)}` }

test('aliases of one address give the same identity under every key; another address does not', () => {
  const base = refundIdentityHashes('ada.obi@gmail.com', ENV)
  assert.equal(base.length, 2)
  for (const alias of ['AdaObi@gmail.com', ' ada.o.bi+refund@googlemail.com ', 'adaobi+x@GMAIL.COM']) {
    assert.deepEqual(refundIdentityHashes(alias, ENV), base, alias)
  }
  assert.deepEqual(refundIdentityHashes('ada+shop@example.test', ENV), refundIdentityHashes('ada@example.test', ENV))
  assert.notDeepEqual(refundIdentityHashes('a.da@example.test', ENV), refundIdentityHashes('ada@example.test', ENV),
    'dots matter outside Gmail')
  assert.notDeepEqual(refundIdentityHashes('bola@gmail.com', ENV), base)
  assert.equal(refundIdentityHashes('ada@gmail.com', {}), null, 'no keys, no identity')
})

test('a deleted account\'s order is its own identity, matching nothing else', () => {
  const one = orphanOrderIdentity('9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5e')
  assert.equal(one.length, 1)
  assert.match(one[0], /^[0-9a-f]{64}$/)
  assert.notDeepEqual(orphanOrderIdentity('9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5f'), one)
})

const ORDER = '9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5e'
const REFUND = 'c3d4e5f6-a7b8-4c9d-8e0f-2a3b4c5d6e7f'
const PAYMENT = 'd4e5f6a7-b8c9-4d0e-8f1a-3b4c5d6e7f80'
const KEY = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'
// refund_order's first answer: no refund_status, so this call has just created the refund.
const created = (method = 'card', extra = {}) => ({ state: 'refund-pending', refund_id: REFUND, order_id: ORDER,
  payment_id: PAYMENT, refund_class: 'standard', amount_kobo: 400000, currency: 'NGN', method, provider: 'fake',
  provider_payment_id: 'ch_1', idempotency_key: KEY, ...extra })

function setup(replies = {}) {
  const calls = []
  const rpc = async (fn, args) => {
    calls.push({ fn, args })
    const reply = replies[fn]
    return typeof reply === 'function' ? reply(args) : reply ?? { state: 'recorded' }
  }
  const fake = createFakeProvider()
  return { calls, fake, deps: { rpc, providerFor: id => id === 'fake' ? fake : null } }
}
const OPTIONS = { actor: 'ops', reason: 'ticket 42' }

test('card route: not refundable is routed by hand and never posted; true or unknown is posted', async () => {
  const notRefundable = setup({ route_refund: args => args.p_refundable === false
    ? { state: 'by-hand', reason: 'not-refundable' } : { state: 'send' } })
  notRefundable.fake.setRefundable(false)
  assert.deepEqual(await settleRefund(notRefundable.deps, created(), OPTIONS), { state: 'manual-required', reason: 'card-by-hand' })
  assert.equal(notRefundable.fake.calls.refund, 0)
  assert.deepEqual(notRefundable.calls.map(call => call.fn), ['route_refund'])
  assert.deepEqual(notRefundable.calls[0].args, { p_refund_id: REFUND, p_route: 'bachs', p_refundable: false,
    p_created: true, p_actor: 'ops' })
  for (const refundable of [true, null]) {
    const h = setup({ route_refund: { state: 'send' } })
    h.fake.setRefundable(refundable)
    assert.deepEqual(await settleRefund(h.deps, created(), OPTIONS), { state: 'pending', providerRefundId: `fref_${KEY}` })
    assert.equal(h.fake.calls.refund, 1, String(refundable))
    assert.equal(h.calls[0].args.p_refundable, refundable)
    // Bachs accepted it: recorded, so the student is told their money is on its way.
    assert.deepEqual(h.calls[1], { fn: 'record_refund_result', args: { p_refund_id: REFUND, p_outcome: 'accepted',
      p_provider_refund_id: `fref_${KEY}`, p_manual_reference: null, p_actor: 'ops' } })
  }
  // A final answer is recorded as itself.
  const paid = setup({ route_refund: { state: 'send' } })
  paid.fake.setRefundOutcome('refunded')
  assert.equal((await settleRefund(paid.deps, created(), OPTIONS)).state, 'refunded')
  assert.equal(paid.calls[1].args.p_outcome, 'refunded')
})

test('card route: a resend never asks whether the card can take a refund', async () => {
  const h = setup({ route_refund: { state: 'send' } })
  await settleRefund(h.deps, created('card', { refund_status: 'pending' }), OPTIONS)
  assert.equal(h.fake.calls.refundable, 0)
  assert.deepEqual(h.calls[0].args, { p_refund_id: REFUND, p_route: 'bachs', p_refundable: null, p_created: false,
    p_actor: 'ops' })
  assert.equal(h.fake.calls.refund, 1)
})

test('card route: any answer but send keeps the refund from Bachs', async () => {
  for (const [answer, outcome] of [[{ state: 'already-final', refund_status: 'refunded' }, { state: 'already-final' }],
    [{ state: 'bank-transfer' }, { state: 'not-sent', route: 'bank-transfer' }],
    [{ state: 'not-found' }, { state: 'not-sent', route: 'not-found' }]]) {
    const h = setup({ route_refund: answer })
    assert.deepEqual(await settleRefund(h.deps, created(), OPTIONS), outcome)
    assert.equal(h.fake.calls.refund, 0, answer.state)
  }
})

test('a Bachs refusal is recorded with its status, code and cleaned words', async () => {
  const h = setup({ route_refund: { state: 'send' } })
  h.fake.setRefundOutcome('refused')
  const bachs = { status: 400, code: 'BAD_REQUEST', message: 'Refunds are not supported for this charge' }
  assert.deepEqual(await settleRefund(h.deps, created(), OPTIONS), { state: 'failed', bachs })
  assert.deepEqual(h.calls.at(-1), { fn: 'record_refund_result', args: { p_refund_id: REFUND, p_outcome: 'failed',
    p_provider_refund_id: null, p_manual_reference: null, p_actor: 'ops', p_error_code: 'BAD_REQUEST', p_error_status: 400,
    p_error_message: 'Refunds are not supported for this charge' } })
  // A refusal without any of them sends none: a database from before them takes the same call.
  const bare = setup({ route_refund: { state: 'send' } })
  bare.fake.refund = async () => { throw new (require('./provider.ts').ProviderRejectedError)('refused') }
  assert.deepEqual(await settleRefund(bare.deps, created(), OPTIONS), { state: 'failed',
    bachs: { status: null, code: null, message: null } })
  assert.deepEqual(Object.keys(bare.calls.at(-1).args).sort(), ['p_actor', 'p_manual_reference', 'p_outcome',
    'p_provider_refund_id', 'p_refund_id'])
})

test('a card refund is paid by hand only once routed there, with another approver and the cardholder\'s name', async () => {
  const manual = { reference: 'GTB-REF-0091', accountLast4: '0091', destinationConfirmed: true, accountNameConfirmed: true,
    approvedBy: 'owner' }
  const routed = { routedByHand: true, actor: 'ops' }
  assert.doesNotThrow(() => checkManualSettlement('card', manual, routed))
  for (const [change, context, refusal] of [
    [{}, { actor: 'ops' }, /only once it is routed by hand/],
    [{ approvedBy: null }, routed, /--approved-by is required/],
    [{ approvedBy: '  ' }, routed, /--approved-by is required/],
    [{ approvedBy: 'OPS' }, routed, /someone other than --actor/],
    [{ accountNameConfirmed: false }, routed, /cardholder's name/],
    [{ destinationConfirmed: false }, routed, /the account the student gave/],
    [{ accountLast4: '91' }, routed, /--account-last4/]]) {
    assert.throws(() => checkManualSettlement('card', { ...manual, ...change }, context), refusal, JSON.stringify(change))
  }
  // Bank transfers: the paying account, confirmed, and neither card check.
  const transfer = { reference: 'GTB-REF-0091', accountLast4: '0091', destinationConfirmed: true }
  assert.doesNotThrow(() => checkManualSettlement('bank_transfer', transfer))
  assert.throws(() => checkManualSettlement('bank_transfer', { ...transfer, approvedBy: 'owner' }), /for card refunds paid by hand/)
  assert.throws(() => checkManualSettlement('bank_transfer', { ...transfer, accountNameConfirmed: true }),
    /for card refunds paid by hand/)
  assert.throws(() => checkManualSettlement('bank_transfer', { ...transfer, destinationConfirmed: false }),
    /the account Bachs shows as the sender/)
  // Recorded with the approver, never posted to Bachs.
  const h = setup({ record_refund_result: { state: 'recorded', refund_status: 'refunded' } })
  assert.deepEqual(await settleRefund(h.deps, created('card', { refund_status: 'pending' }),
    { ...OPTIONS, manual, routedByHand: true }), { state: 'refunded' })
  assert.deepEqual(h.calls, [{ fn: 'record_refund_result', args: { p_refund_id: REFUND, p_outcome: 'refunded',
    p_provider_refund_id: null, p_manual_reference: 'GTB-REF-0091', p_actor: 'ops', p_account_last4: '0091',
    p_approved_by: 'owner' } }])
  assert.equal(h.fake.calls.refund + h.fake.calls.refundable, 0)
  await assert.rejects(settleRefund(h.deps, created('card', { refund_status: 'pending' }), { ...OPTIONS, manual }),
    /only once it is routed by hand/)
  assert.equal(h.calls.length, 1, 'refused before anything is recorded')
})

test('OPay: Bachs is never asked for the refund; it is paid by hand, to the OPay account that paid, once its name is checked', async () => {
  const waiting = setup()
  assert.deepEqual(await settleRefund(waiting.deps, created('opay'), OPTIONS), { state: 'manual-required', reason: 'opay' })
  assert.deepEqual(waiting.calls, [], 'no card route is decided')
  const manual = { reference: 'GTB-REF-0091', accountLast4: '0091', destinationConfirmed: true, accountNameConfirmed: true,
    approvedBy: null }
  assert.doesNotThrow(() => checkManualSettlement('opay', manual, { actor: 'ops' }))
  for (const [change, refusal] of [
    [{ accountNameConfirmed: false }, /^Error: --account-name-confirmed is required: the OPay account must be in the buyer's name$/],
    [{ accountNameConfirmed: undefined }, /--account-name-confirmed is required/],
    [{ destinationConfirmed: false }, /^Error: --destination-confirmed is required: the transfer must go to the OPay account that paid$/],
    [{ accountLast4: '' }, /--account-last4/],
    [{ accountLast4: '91' }, /--account-last4/],
    [{ approvedBy: 'owner' }, /^Error: --approved-by is for card refunds paid by hand$/]]) {
    const h = setup()
    assert.throws(() => checkManualSettlement('opay', { ...manual, ...change }, { actor: 'ops' }), refusal, JSON.stringify(change))
    await assert.rejects(settleRefund(h.deps, created('opay'), { ...OPTIONS, manual: { ...manual, ...change } }), refusal)
    assert.deepEqual(h.calls, [], 'refused before anything is recorded')
  }
  assert.throws(() => checkManualSettlement('unknown', manual, { actor: 'ops' }),
    /^Error: --manual-reference is for bank transfers, OPay payments and card refunds routed by hand$/)
  // Recorded with our reference and the last four digits, and no approver.
  const h = setup({ record_refund_result: { state: 'recorded', refund_status: 'refunded' } })
  assert.deepEqual(await settleRefund(h.deps, created('opay', { refund_status: 'pending' }), { ...OPTIONS, manual }),
    { state: 'refunded' })
  assert.deepEqual(h.calls, [{ fn: 'record_refund_result', args: { p_refund_id: REFUND, p_outcome: 'refunded',
    p_provider_refund_id: null, p_manual_reference: 'GTB-REF-0091', p_actor: 'ops', p_account_last4: '0091' } }])
  assert.equal(waiting.fake.calls.refund + waiting.fake.calls.refundable + h.fake.calls.refund + h.fake.calls.refundable, 0,
    'Bachs is never asked')
})

test('refund-retry plan: a refund routed by hand stays by hand; a failed one names whether it may go by hand', async () => {
  const refund = (extra = {}) => ({ id: REFUND, payment_id: PAYMENT, refund_class: 'standard', request_id: KEY,
    amount_kobo: 400000, requested_at: '2026-11-02T12:20:00Z', status: 'failed', reason: 'changed course',
    created_at: '2026-11-02T12:21:00Z', ...extra })
  const plan = async (refunds, method = 'card') => planRefundRetry(async () => ({ policy: { checkout_minutes: 60 },
    orders: [{ id: ORDER, provider: 'fake', status: 'refund-failed', amount_kobo: 400000, currency: 'NGN', checkout_id: null,
      checkout_expires_at: null, expires_at: '2026-11-02T13:00:00Z', created_at: '2026-11-02T12:00:00Z',
      payments: [{ id: PAYMENT, provider: 'fake', provider_payment_id: 'ch_1', method, outcome: 'fulfilled',
        amount_kobo: 400000, currency: 'NGN' }], refunds }] }), ORDER)
  const byHand = await plan([refund({ status: 'pending', route: 'by-hand', by_hand_reason: 'not-refundable' })])
  assert.equal(byHand.state, 'by-hand')
  assert.equal(byHand.reason, 'not-refundable')
  assert.equal(byHand.refund.refund_id, REFUND)
  assert.equal((await plan([refund({ status: 'pending', route: 'bachs' })])).state, 'resend')
  // From a database before the route: no route at all, still a resend.
  assert.equal((await plan([refund({ status: 'pending' })])).state, 'resend')
  for (const [extra, allowed] of [[{ provider_error_status: 400, provider_error_code: 'BAD_REQUEST' }, true],
    [{ provider_refund_id: 'rfnd_1' }, true], [{ provider_error_status: 409, provider_error_code: 'CONFLICT' }, false],
    [{ provider_error_status: 401 }, false], [{}, false]]) {
    const renew = await plan([refund(extra)])
    assert.equal(renew.state, 'renew')
    assert.equal(renew.failed.byHandAllowed, allowed, JSON.stringify(extra))
  }
  const refused = await plan([refund({ provider_error_status: 400, provider_error_code: 'BAD_REQUEST',
    provider_error_message: 'Refunds are not supported for this charge' })])
  assert.deepEqual(refused.failed.bachs, { status: 400, code: 'BAD_REQUEST',
    message: 'Refunds are not supported for this charge' })
  for (const method of ['bank_transfer', 'opay']) {
    assert.equal((await plan([refund({ provider_error_status: 400 })], method)).failed.byHandAllowed, false, method)
  }
  // A pending OPay refund is still read, and paying it is left to the team as before.
  const opay = await plan([refund({ status: 'pending' })], 'opay')
  assert.deepEqual([opay.state, opay.refund.method], ['resend', 'opay'])
})
