// lib/payments/payments-server.database.test.cjs — The payment server code against a LOCAL database through PostgREST
// (the production call path), on the fake provider: design §7 rows 1–13, 21–25 and 30–33, server side, including the
// concurrent ones. No network beyond the local stack. Opt in, one file at a time, on an isolated stack:
//   PAYMENTS_SERVER_DB_TEST=1 PAYMENTS_DB_CONTAINER=supabase_db_<project> SUPABASE_WORKDIR=<stack dir> \
//     node -r ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/payments/payments-server.database.test.cjs
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes, randomUUID } = require('node:crypto')
const { spawnSync } = require('node:child_process')

const enabled = process.env.PAYMENTS_SERVER_DB_TEST === '1'
const container = process.env.PAYMENTS_DB_CONTAINER
if (enabled) assert.ok(container?.startsWith('supabase_db_') && container !== 'supabase_db_Campusintel',
  'set PAYMENTS_DB_CONTAINER to the isolated test stack')
const BUA = '10000000-0000-4000-8000-000000000002'
const L200 = '20000000-0000-4000-8000-000000000002'
const FIRST = '30000000-0000-4000-8000-000000000001'
const ORIGIN = 'https://campusintell.test'
const users = []
let rpc
let lib

function sql(statement) {
  const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-XAtq', '-v',
    'ON_ERROR_STOP=1'], { input: statement, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}

function student({ profile = true, department = BUA } = {}) {
  const user = randomUUID()
  const session = randomUUID()
  users.push(user)
  sql(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000','${user}','authenticated',
    'authenticated','pay-server-${user}@example.test','fixture-only',now(),'{}','{}',now(),now());
    insert into auth.sessions(id,user_id,created_at,updated_at) values('${session}','${user}',now(),now());
    ${profile ? `update public.profiles set first_name='Ada',department_id='${department}',academic_level_id='${L200}',
      academic_period_id='${FIRST}' where id='${user}';` : ''}`)
  return { user, session, revision: Number(sql(`select revision from public.profiles where id='${user}'`)) }
}

const fakeProvider = () => lib.fake.createFakeProvider()
const deps = provider => ({ rpc, provider, origin: ORIGIN, providerFor: id => id === 'fake' ? provider : null })
const checkout = (provider, p, plan = 'standard_semester', extra = {}) => lib.checkout.startCheckout(deps(provider), p.session,
  { plan, expectedRevision: p.revision, requestId: randomUUID(), returnPath: '/access', ...extra })
const paid = (provider, orderId, kobo = 400000, status = 'succeeded', method = 'card') =>
  provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'completed', reference: orderId, payment: {
    id: `ch_${orderId.replaceAll('-', '')}`, status, amountKobo: kobo, currency: 'NGN', method, paidAt: new Date().toISOString() } })
const webhook = (provider, orderId, type = 'collection.succeeded', id = `evt_${randomUUID()}`) => {
  const signed = provider.signedDelivery({ id, type, data: { checkout_id: lib.fake.fakeCheckoutId(orderId), reference: orderId,
    customer: { email: 'ada@example.test' } } })
  return lib.webhook.handleDelivery({ rpc, provider, providerFor: () => provider },
    new Request(`${ORIGIN}/api/payments/webhooks/bachs`, { method: 'POST', body: signed.body, headers: signed.headers }))
}
const verify = (provider, orderId, source = 'return', options) =>
  lib.verify.verifyOrder({ rpc, providerFor: () => provider }, orderId, source, `system:${source}`, options)
const orderRow = id => JSON.parse(sql(`select to_jsonb(o) from private.payment_orders o where id='${id}'`))
const count = (table, where) => Number(sql(`select count(*) from ${table} where ${where}`))
const grants = id => count('public.entitlement_grants', `order_id='${id}' and revoked_at is null`)
const identity = () => [randomBytes(32).toString('hex')]
// LEGACY500 is for Accounting, found by its department key as the migration finds it.
const accounting = () => sql(`select id from public.departments where key = 'accounting'`)

before(() => {
  if (!enabled) return
  lib = { checkout: require('./checkout.ts'), fake: require('./fake.ts'), verify: require('./verify.ts'),
    webhook: require('./webhook.ts'), refunds: require('./refunds.ts') }
  const status = spawnSync('supabase', ['status', '--output', 'json'], { encoding: 'utf8' })
  assert.equal(status.status, 0, 'supabase status (set SUPABASE_WORKDIR to the isolated stack)')
  const config = JSON.parse(status.stdout)
  assert.equal(new URL(config.API_URL).hostname, '127.0.0.1', 'never contact hosted Supabase')
  const { createClient } = require('@supabase/supabase-js')
  const client = createClient(config.API_URL, config.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  rpc = async (fn, args, options) => {
    const request = client.rpc(fn, args)
    const { data, error } = await (options?.signal ? request.abortSignal(options.signal) : request)
    if (error) throw new Error(`${fn} refused (${error.code}): ${error.message}`)
    return data
  }
  sql(`update private.payment_policy set sales_open = true`)
})
after(() => {
  if (!enabled) return
  sql(`update private.payment_policy set sales_open = false`)
  const ids = users.map(id => `'${id}'`).join(',')
  // Deleting the students (some with plan use) clears their links and keeps the payment records; the fixture's own
  // records are then removed in replica mode, which skips the append-only guards.
  if (users.length) assert.equal(sql(`create temporary table server_orders as select id from private.payment_orders where user_id in (${ids});
    delete from auth.users where id in (${ids});
    set session_replication_role = replica;
    delete from private.payment_events where order_id in (select id from server_orders);
    delete from private.plan_use_events where order_id in (select id from server_orders);
    delete from private.promo_code_uses where order_id in (select id from server_orders);
    delete from private.payment_alerts where order_id in (select id from server_orders);
    delete from private.payment_refunds where order_id in (select id from server_orders);
    delete from private.payment_fulfilments where order_id in (select id from server_orders);
    delete from private.payment_orders where id in (select id from server_orders);
    set session_replication_role = origin;
    select count(*) from private.payment_orders where id in (select id from server_orders);`), '0')
})

test('rows 1, 7: webhook first, replayed five times at once: one fulfilment, one grant set, one stored delivery', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const started = await checkout(provider, p)
  assert.equal(started.state, 'redirect')
  assert.equal(started.url, `https://checkout.fake.invalid/c/${started.orderId}`)
  paid(provider, started.orderId)
  const event = `evt_${randomUUID()}`
  const answers = await Promise.all(Array.from({ length: 5 }, () => webhook(provider, started.orderId, 'collection.succeeded', event)))
  assert.deepEqual(answers.map(answer => answer.status), [200, 200, 200, 200, 200])
  assert.equal(answers.filter(answer => answer.body.duplicate === false).length, 1)
  assert.equal(orderRow(started.orderId).status, 'paid')
  assert.equal(grants(started.orderId), 1)
  assert.equal(count('private.payment_fulfilments', `order_id='${started.orderId}'`), 1)
  assert.equal(count('private.payment_events', `order_id='${started.orderId}' and event='provider.delivery'`), 1)
  // The return page then reads a settled order without asking the provider again.
  const reads = provider.calls.read
  assert.equal((await verify(provider, started.orderId)).state, 'settled')
  assert.equal(provider.calls.read, reads)
})

test('row 2: the return page fulfils first; the late webhook changes nothing; a Session plan writes two grants', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const started = await checkout(provider, p, 'standard_session')
  paid(provider, started.orderId, 700000)
  const result = await verify(provider, started.orderId)
  assert.equal(result.state, 'fulfilment')
  assert.equal(result.outcome, 'fulfilled')
  assert.equal(grants(started.orderId), 2)
  assert.equal((await webhook(provider, started.orderId, 'checkout.completed')).body.result, 'settled')
  assert.equal(count('private.payment_fulfilments', `order_id='${started.orderId}'`), 1)
})

test('rows 3, 4, 11: a decline keeps the order open; a double tap gets one order and one link; a cancel ends it', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const request = randomUUID()
  const taps = await Promise.all([0, 1, 2].map(() => checkout(provider, p, 'standard_semester', { requestId: request })))
  assert.equal(new Set(taps.map(tap => tap.orderId)).size, 1)
  assert.equal(new Set(taps.map(tap => tap.url)).size, 1)
  const orderId = taps[0].orderId
  provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'open', payment: { id: 'ch_declined', status: 'failed',
    amountKobo: 400000, currency: 'NGN', method: 'card', paidAt: null } })
  assert.equal((await webhook(provider, orderId, 'collection.failed')).body.result, 'waiting')
  assert.equal(orderRow(orderId).status, 'pending')
  // Another try while the link is valid reuses the same order and link (the student can pay on the same page).
  assert.equal((await checkout(provider, p)).url, taps[0].url)
  provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'cancelled', payment: null })
  assert.equal((await verify(provider, orderId)).state, 'ended')
  assert.equal(orderRow(orderId).status, 'cancelled')
  assert.equal(grants(orderId), 0)
})

test('rows 5, 6: reconcile fulfils a late success, expires a silent order, and the late check still fulfils it', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const late = student()
  const lateOrder = (await checkout(provider, late)).orderId
  const silent = student()
  const silentOrder = (await checkout(provider, silent)).orderId
  sql(`update private.payment_orders set created_at = now() - interval '10 minutes' where id = '${lateOrder}';
    update private.payment_orders set created_at = now() - interval '49 hours', expires_at = now() - interval '48 hours',
      checkout_expires_at = now() - interval '48 hours' where id = '${silentOrder}'`)
  paid(provider, lateOrder, 400000, 'succeeded', 'bank_transfer')
  const deps = { rpc, providerFor: () => provider }
  const first = await lib.verify.reconcileOrders(deps, { includeLate: false })
  assert.ok(first.fulfilled >= 1 && first.expired >= 1, JSON.stringify(first))
  assert.equal(orderRow(lateOrder).status, 'paid')
  assert.equal(orderRow(silentOrder).status, 'expired')
  paid(provider, silentOrder)
  assert.equal(orderRow(silentOrder).status, 'expired', 'nothing without the late check')
  // Each check sets the next one: the expired order's late check is due an hour later. Bring it forward.
  assert.ok(sql(`select next_check_at > now() + interval '50 minutes' from private.payment_orders where id = '${silentOrder}'`)
    .startsWith('t'), 'the expiry check scheduled the late check')
  sql(`update private.payment_orders set next_check_at = now() - interval '1 second' where id = '${silentOrder}'`)
  await lib.verify.reconcileOrders(deps, { includeLate: true })
  assert.equal(orderRow(silentOrder).status, 'paid')
  assert.equal(grants(silentOrder), 1)
})

test('rows 8, 9: refused deliveries write nothing; an amount below the order is a mismatch with no grant', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const orderId = (await checkout(provider, p)).orderId
  const before = count('private.payment_events', `order_id='${orderId}'`)
  const forged = provider.signedDelivery({ id: 'evt_forged', type: 'collection.succeeded', data: { reference: orderId } })
  const answer = await lib.webhook.handleDelivery({ rpc, provider, providerFor: () => provider }, new Request(`${ORIGIN}/w`,
    { method: 'POST', body: forged.body.replace('collection', 'collectionX'), headers: forged.headers }))
  assert.equal(answer.status, 400)
  assert.equal(count('private.payment_events', `order_id='${orderId}'`), before)
  paid(provider, orderId, 4000)
  assert.equal((await webhook(provider, orderId)).status, 200)
  assert.equal(orderRow(orderId).status, 'amount-mismatch')
  assert.equal(grants(orderId), 0)
})

test('rows 10, 12: two orders for one semester paid at once: one grants, one is a duplicate; then no new checkout', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const a = (await checkout(provider, p, 'standard_semester', { returnPath: '/access' })).orderId
  const b = (await checkout(provider, p, 'standard_semester', { returnPath: '/courses' })).orderId
  assert.notEqual(a, b)
  paid(provider, a)
  paid(provider, b)
  await Promise.all([webhook(provider, a), webhook(provider, b)])
  assert.deepEqual([orderRow(a).status, orderRow(b).status].sort(), ['paid', 'paid-duplicate'])
  assert.equal(grants(a) + grants(b), 1)
  assert.deepEqual(await checkout(provider, p), { state: 'refused', reason: 'already-paid' })
})

test('row 13: unconfirmed or changed selection is refused before checkout; a change after checkout still grants, flagged', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  assert.deepEqual(await checkout(provider, p, 'standard_semester', { expectedRevision: p.revision - 1 }),
    { state: 'refused', reason: 'selection-changed' })
  const orderId = (await checkout(provider, p)).orderId
  sql(`update public.profiles set first_name = 'Adaeze' where id = '${p.user}'`)
  paid(provider, orderId)
  await webhook(provider, orderId)
  assert.equal(orderRow(orderId).status, 'paid')
  assert.equal(grants(orderId), 1)
  assert.deepEqual(await checkout(provider, student({ profile: false })), { state: 'refused', reason: 'needs-selection' })
})

test('rows 21, 25: a standard refund revokes access first, then the provider refunds once; a replay changes nothing', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const orderId = (await checkout(provider, p)).orderId
  paid(provider, orderId)
  await webhook(provider, orderId)
  const request = randomUUID()
  const ids = identity()
  const refundCall = () => rpc('refund_order', { p_order_id: orderId, p_class: 'standard', p_request_id: request,
    p_identity_hashes: ids, p_actor: 'Ops', p_reason: 'student asked within the window' })
  const recorded = lib.refunds.pendingRefund.parse(await refundCall())
  assert.equal(grants(orderId), 0, 'access ends before any money moves')
  const deps = { rpc, providerFor: () => provider }
  assert.equal((await lib.refunds.settleRefund(deps, recorded, { actor: 'Ops', reason: 'standard' })).state, 'pending')
  const replay = lib.refunds.pendingRefund.parse(await refundCall())
  assert.equal(replay.refund_id, recorded.refund_id)
  await lib.refunds.settleRefund(deps, replay, { actor: 'Ops', reason: 'standard' })
  assert.equal(provider.calls.refund, 2)
  assert.equal(count('private.payment_refunds', `order_id='${orderId}'`), 1)
  // Bachs reports the refund paid; the webhook confirms it with Bachs before recording it.
  const signed = provider.signedDelivery({ id: `evt_${randomUUID()}`, type: 'refund.paid', data: {
    refund_id: `fref_${recorded.idempotency_key}`, reference: recorded.refund_id } })
  provider.setRefundOutcome('refunded')
  const fakeRefund = provider.getRefund
  provider.getRefund = async id => ({ ...(await fakeRefund(id)), status: 'refunded' })
  assert.equal((await lib.webhook.handleDelivery({ rpc, provider, providerFor: () => provider }, new Request(`${ORIGIN}/w`,
    { method: 'POST', body: signed.body, headers: signed.headers }))).status, 200)
  assert.equal(orderRow(orderId).status, 'refunded')
})

test('rows 22, 23, 24: use, the window and the one-per-identity limit refuse a standard refund; our-fault is allowed', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const used = student()
  const usedOrder = (await checkout(provider, used)).orderId
  paid(provider, usedOrder)
  await webhook(provider, usedOrder)
  sql(`select private.mark_plan_use('${used.user}', 'campus-bot-reply', null, 'reply-1')`)
  const eligibility = await rpc('refund_eligibility', { p_order_id: usedOrder, p_identity_hashes: identity() })
  assert.equal(eligibility.standard_allowed, false)
  assert.ok(eligibility.standard_refused.includes('campus-bot'))
  const old = student()
  const oldOrder = (await checkout(provider, old)).orderId
  paid(provider, oldOrder)
  await webhook(provider, oldOrder)
  sql(`update private.payment_fulfilments set created_at = now() - interval '49 hours' where order_id = '${oldOrder}';
    update private.payment_orders set paid_at = now() - interval '49 hours' where id = '${oldOrder}'`)
  const late = await rpc('refund_eligibility', { p_order_id: oldOrder, p_identity_hashes: identity() })
  assert.equal(late.standard_allowed, false)
  assert.ok(late.classes_allowed.includes('our-fault'))
  const ids = identity()
  const first = student()
  const second = student()
  for (const [index, p] of [first, second].entries()) {
    const orderId = (await checkout(provider, p)).orderId
    paid(provider, orderId)
    await webhook(provider, orderId)
    const answer = await rpc('refund_order', { p_order_id: orderId, p_class: 'standard', p_request_id: randomUUID(),
      p_identity_hashes: ids, p_actor: 'Ops', p_reason: 'same person, second account' })
    assert.equal(answer.state, index === 0 ? 'refund-pending' : 'refused')
  }
})

test('row 25: a refund the provider refuses is recorded failed, and refund-retry renews it once', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const orderId = (await checkout(provider, p)).orderId
  paid(provider, orderId)
  await webhook(provider, orderId)
  const deps = { rpc, providerFor: () => provider }
  const recorded = lib.refunds.pendingRefund.parse(await rpc('refund_order', { p_order_id: orderId, p_class: 'our-fault',
    p_request_id: randomUUID(), p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'wrong course list' }))
  const refuse = provider.refund
  provider.refund = async () => { throw new (require('./provider.ts').ProviderRejectedError)('refused', 'NOT_REFUNDABLE', 400) }
  assert.equal((await lib.refunds.settleRefund(deps, recorded, { actor: 'Ops', reason: 'x' })).state, 'failed')
  assert.equal(orderRow(orderId).status, 'refund-failed')
  assert.equal(sql(`select provider_error_status || ',' || provider_error_code from private.payment_refunds
    where id='${recorded.refund_id}'`), '400,NOT_REFUNDABLE', 'the refusal is saved')
  assert.equal(count('private.payment_alerts', `order_id='${orderId}' and kind='refund-failed'`), 1, 'and the team alerted')
  provider.refund = refuse
  provider.setRefundOutcome('refunded')
  const plan = await lib.refunds.planRefundRetry(rpc, orderId)
  assert.equal(plan.state, 'renew')
  const renew = () => rpc('refund_order', { p_order_id: orderId, p_class: plan.failed.refundClass,
    p_request_id: plan.failed.requestId, p_identity_hashes: identity(), p_actor: 'Ops', p_reason: plan.failed.reason,
    p_requested_at: plan.failed.requestedAt })
  const renewed = lib.refunds.pendingRefund.parse(await renew())
  assert.equal((await lib.refunds.settleRefund(deps, renewed, { actor: 'Ops', reason: 'retry' })).state, 'refunded')
  assert.equal(lib.refunds.pendingRefund.parse(await renew()).refund_id, renewed.refund_id, 'retrying again replays')
  assert.equal(orderRow(orderId).status, 'refunded')
})

test('row 25 by hand: Bachs refuses; the renewal is routed by hand and paid with the owner\'s approval; a late paid for the refused one is a conflict',
  { skip: !enabled }, async () => {
    const provider = fakeProvider()
    const p = student()
    const orderId = (await checkout(provider, p)).orderId
    paid(provider, orderId)
    await webhook(provider, orderId)
    const deps = { rpc, providerFor: () => provider }
    const recorded = lib.refunds.pendingRefund.parse(await rpc('refund_order', { p_order_id: orderId, p_class: 'our-fault',
      p_request_id: randomUUID(), p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'wrong course list' }))
    provider.setRefundOutcome('refused')
    const refused = await lib.refunds.settleRefund(deps, recorded, { actor: 'Ops', reason: 'x' })
    assert.deepEqual(refused, { state: 'failed', bachs: { status: 400, code: 'BAD_REQUEST',
      message: 'Refunds are not supported for this charge' } })
    provider.setRefundOutcome('refunded')
    const plan = await lib.refunds.planRefundRetry(rpc, orderId)
    assert.equal(plan.state, 'renew')
    assert.equal(plan.failed.byHandAllowed, true)
    // refund-retry --by-hand --confirm: renewed, then routed by hand; Bachs is never asked.
    const before = { refund: provider.calls.refund, refundable: provider.calls.refundable }
    const renewed = lib.refunds.pendingRefund.parse(await rpc('refund_order', { p_order_id: orderId,
      p_class: plan.failed.refundClass, p_request_id: plan.failed.requestId, p_identity_hashes: identity(), p_actor: 'Ops',
      p_reason: plan.failed.reason, p_requested_at: plan.failed.requestedAt, p_payment_id: plan.failed.paymentId }))
    assert.deepEqual(await rpc('route_refund', { p_refund_id: renewed.refund_id, p_route: 'by-hand', p_refundable: null,
      p_created: renewed.refund_status === undefined, p_actor: 'Ops' }), { state: 'by-hand', reason: 'bachs-refused' })
    const byHand = await lib.refunds.planRefundRetry(rpc, orderId)
    assert.equal(byHand.state, 'by-hand')
    assert.equal(byHand.refund.refund_id, renewed.refund_id)
    // A plain retry never sends it.
    assert.deepEqual(await lib.refunds.settleRefund(deps, byHand.refund, { actor: 'Ops', reason: 'retry' }),
      { state: 'manual-required', reason: 'card-by-hand' })
    assert.deepEqual({ refund: provider.calls.refund, refundable: provider.calls.refundable }, before, 'Bachs is never asked')
    // Paid by hand, approved by the owner, to an account in the cardholder's name.
    const manual = { reference: 'GTB-HAND-25', accountLast4: '2525', destinationConfirmed: true, accountNameConfirmed: true,
      approvedBy: 'owner' }
    assert.deepEqual(await lib.refunds.settleRefund(deps, byHand.refund, { actor: 'Ops', reason: 'by hand', manual,
      routedByHand: true }), { state: 'refunded' })
    assert.equal(sql(`select status || ',' || approved_by || ',' || manual_reference || ',' || manual_account_last4
      from private.payment_refunds where id='${renewed.refund_id}'`), 'refunded,owner,GTB-HAND-25,2525')
    assert.equal(orderRow(orderId).status, 'refunded')
    // Bachs later says the refused refund was paid after all: a conflict, never a second record.
    provider.getRefund = async refundId => ({ refundId, reference: recorded.refund_id, status: 'refunded',
      chargeId: `ch_${orderId.replaceAll('-', '')}` })
    const signed = provider.signedDelivery({ id: `evt_${randomUUID()}`, type: 'refund.paid', data: { refund_id: 'rfnd_late',
      reference: recorded.refund_id } })
    assert.equal((await lib.webhook.handleDelivery({ rpc, provider, providerFor: () => provider }, new Request(`${ORIGIN}/w`,
      { method: 'POST', body: signed.body, headers: signed.headers }))).status, 200)
    assert.equal(sql(`select status || ',' || coalesce(provider_refund_id, '-') from private.payment_refunds
      where id='${recorded.refund_id}'`), 'failed,-', 'the refused refund is unchanged')
    assert.equal(count('private.payment_refunds', `order_id='${orderId}' and status='refunded'`), 1, 'one refund paid')
    assert.ok(orderRow(orderId).flags.includes('refund-conflict'), 'the order is flagged')
    assert.equal(count('private.payment_alerts', `order_id='${orderId}' and kind='refund-conflict'`), 1, 'one alert')
    assert.deepEqual(await lib.refunds.planRefundRetry(rpc, orderId), { state: 'nothing-to-retry' },
      'refund-retry then does nothing')
    const health = await rpc('admin_payments_health', {})
    assert.equal(health.refunds_need_person.some(row => row.order_id === orderId), false, 'nothing left for a person')
  })

test('Bachs\' processing fee: paying what Bachs asked is no overpayment; a standard card refund keeps the fee, our-fault returns it', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  // NGN 4,000 with Bachs' 2% card fee on top: exactly what Bachs asked for.
  const paidWithFee = orderId => provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'completed',
    reference: orderId, payment: { id: `ch_${orderId.replaceAll('-', '')}`, status: 'succeeded', amountKobo: 408000,
      requestedKobo: 408000, currency: 'NGN', method: 'card', paidAt: new Date().toISOString() } })
  const refund = (orderId, refundClass) => rpc('refund_order', { p_order_id: orderId, p_class: refundClass,
    p_request_id: randomUUID(), p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'processing fee check' })
  const refundDeps = { rpc, providerFor: () => provider }
  const standard = (await checkout(provider, student())).orderId
  paidWithFee(standard)
  await webhook(provider, standard)
  assert.equal(orderRow(standard).status, 'paid')
  assert.deepEqual(orderRow(standard).flags, [], 'the fee is not an overpayment')
  assert.equal(sql(`select requested_kobo from private.payment_fulfilments where order_id = '${standard}'`), '408000')
  const health = await rpc('admin_payments_health', {})
  assert.equal(health.card_excess_contact_bachs_support.some(row => row.order_id === standard), false,
    'and not a card excess')
  const kept = lib.refunds.pendingRefund.parse(await refund(standard, 'standard'))
  assert.equal(kept.amount_kobo, 400000, 'a standard refund returns the plan price')
  await lib.refunds.settleRefund(refundDeps, kept, { actor: 'Ops', reason: 'standard' })
  assert.equal(provider.refundAmounts.get(kept.idempotency_key), 400000, 'and asks Bachs for that amount only')
  const fault = (await checkout(provider, student())).orderId
  paidWithFee(fault)
  await webhook(provider, fault)
  const everything = lib.refunds.pendingRefund.parse(await refund(fault, 'our-fault'))
  assert.equal(everything.amount_kobo, 408000, 'an our-fault refund returns everything paid, fee included')
  await lib.refunds.settleRefund(refundDeps, everything, { actor: 'Ops', reason: 'our fault' })
  assert.ok(provider.refundAmounts.has(everything.idempotency_key))
  assert.equal(provider.refundAmounts.get(everything.idempotency_key), undefined,
    'the whole payment is left to Bachs, which refunds its full balance')
})

test('Pay with OPay: the webhook opens the plan; the refund is paid by hand to the account that paid, and Bachs is never asked', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const orderId = (await checkout(provider, student())).orderId
  // NGN 4,000 with Bachs' 1.5% on top, approved in OPay: exactly what Bachs asked for.
  provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'completed', reference: orderId, payment: {
    id: `ch_${orderId.replaceAll('-', '')}`, status: 'succeeded', amountKobo: 406000, requestedKobo: 406000, currency: 'NGN',
    method: 'opay', paidAt: new Date().toISOString() } })
  assert.equal((await webhook(provider, orderId)).status, 200)
  assert.equal(orderRow(orderId).status, 'paid')
  assert.deepEqual(orderRow(orderId).flags, [], 'the fee is not an overpayment')
  assert.equal(grants(orderId), 1)
  assert.equal(sql(`select method || ',' || amount_kobo || ',' || requested_kobo from private.payment_fulfilments
    where order_id = '${orderId}'`), 'opay,406000,406000')
  const recorded = lib.refunds.pendingRefund.parse(await rpc('refund_order', { p_order_id: orderId, p_class: 'standard',
    p_request_id: randomUUID(), p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'student asked within the window' }))
  assert.deepEqual([recorded.method, recorded.amount_kobo], ['opay', 400000])
  assert.equal(grants(orderId), 0, 'access ends before any money moves')
  const refundDeps = { rpc, providerFor: () => provider }
  assert.deepEqual(await lib.refunds.settleRefund(refundDeps, recorded, { actor: 'Ops', reason: 'standard' }),
    { state: 'manual-required', reason: 'opay' })
  const plan = await lib.refunds.planRefundRetry(rpc, orderId)
  assert.equal(plan.state, 'resend')
  const manual = { reference: 'GTB-OPAY-1', accountLast4: '4321', destinationConfirmed: true, accountNameConfirmed: true }
  assert.deepEqual(await lib.refunds.settleRefund(refundDeps, plan.refund, { actor: 'Ops', reason: 'by hand', manual }),
    { state: 'refunded' })
  assert.equal(sql(`select status || ',' || manual_reference || ',' || manual_account_last4 || ',' || coalesce(approved_by, '-')
    from private.payment_refunds where id = '${recorded.refund_id}'`), 'refunded,GTB-OPAY-1,4321,-')
  assert.equal(orderRow(orderId).status, 'refunded')
  assert.deepEqual([provider.calls.refund, provider.calls.refundable], [0, 0], 'Bachs is never asked')
})

test('the app released before the fee fix still fulfils: fulfil_payment without the requested amount', { skip: !enabled }, async () => {
  const orderId = (await checkout(fakeProvider(), student())).orderId
  const answer = await rpc('fulfil_payment', { p_order_id: orderId, p_provider: 'fake',
    p_provider_payment_id: `ch_${orderId.replaceAll('-', '')}`, p_provider_status: 'succeeded', p_amount_kobo: 400000,
    p_currency: 'NGN', p_method: 'card', p_provider_paid_at: new Date().toISOString(), p_source: 'reconcile',
    p_actor: 'system:reconcile' })
  assert.equal(answer.outcome, 'fulfilled')
  assert.equal(sql(`select coalesce(requested_kobo::text, 'none') from private.payment_fulfilments
    where order_id = '${orderId}'`), 'none')
})

test('LEGACY500: another department is refused with nothing created; an Accounting student pays NGN 3,500, once', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const asked = []
  const create = provider.createCheckout
  provider.createCheckout = input => { asked.push(input.amountKobo); return create(input) }
  const other = student()
  assert.deepEqual(await checkout(provider, other, 'standard_semester', { promoCode: 'LEGACY500' }),
    { state: 'refused', reason: 'promo-not-for-department' }, 'a Business Administration student is refused')
  assert.equal(count('private.payment_orders', `user_id='${other.user}'`), 0, 'nothing is created')
  assert.deepEqual(asked, [], 'and Bachs is never asked')
  const p = student({ department: accounting() })
  const started = await checkout(provider, p, 'standard_semester', { promoCode: 'LEGACY500' })
  assert.equal(started.state, 'redirect')
  assert.deepEqual(asked, [350000], 'Bachs is asked for the price less NGN 500')
  const row = orderRow(started.orderId)
  assert.deepEqual([row.amount_kobo, row.list_price_kobo, row.promo_discount_kobo, row.promo_code],
    [350000, 400000, 50000, 'LEGACY500'])
  // A bank transfer of what Bachs asked: NGN 3,500 and its 1.5% fee.
  provider.setCheckout(lib.fake.fakeCheckoutId(started.orderId), { status: 'completed', reference: started.orderId,
    payment: { id: `ch_${started.orderId.replaceAll('-', '')}`, status: 'succeeded', amountKobo: 355250,
      requestedKobo: 355250, currency: 'NGN', method: 'bank_transfer', paidAt: new Date().toISOString() } })
  await webhook(provider, started.orderId)
  assert.deepEqual([orderRow(started.orderId).status, orderRow(started.orderId).flags], ['paid', []])
  assert.equal(grants(started.orderId), 1)
  assert.equal(count('private.promo_code_uses', `order_id='${started.orderId}' and user_id='${p.user}'`), 1, 'one use')
  const refunded = lib.refunds.pendingRefund.parse(await rpc('refund_order', { p_order_id: started.orderId,
    p_class: 'standard', p_request_id: randomUUID(), p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'promo check' }))
  assert.equal(refunded.amount_kobo, 350000, 'a standard refund returns the NGN 3,500 paid for the plan')
  const again = await checkout(provider, p, 'standard_semester', { promoCode: 'LEGACY500' })
  assert.deepEqual(again, { state: 'refused', reason: 'promo-used' }, 'the code is used up, refund or not')
  const full = await checkout(provider, p, 'standard_semester')
  assert.equal(full.state, 'redirect', 'the full price is still open to them')
  assert.deepEqual(asked, [350000, 400000])
  assert.equal(count('private.promo_code_uses', `user_id='${p.user}'`), 1)
})

test('rows 30, 32, 33: operator fulfilment by checkout id then the webhook: one grant set; deletion; the sales switch', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const p = student()
  const orderId = (await checkout(provider, p)).orderId
  // The attach step was lost: only the operator knows the checkout id. Still verified with the provider.
  sql(`update private.payment_orders set status = 'created', checkout_id = null, checkout_url = null,
    checkout_expires_at = null where id = '${orderId}'`)
  paid(provider, orderId)
  assert.equal((await verify(provider, orderId, 'operator', { checkoutId: lib.fake.fakeCheckoutId(orderId) })).outcome, 'fulfilled')
  await webhook(provider, orderId)
  assert.equal(grants(orderId), 1)
  assert.equal(count('private.payment_fulfilments', `order_id='${orderId}'`), 1)

  const leaving = student()
  const pending = (await checkout(provider, leaving)).orderId
  sql(`insert into private.account_deletion_jobs(user_id, requested_at, deadline, retry_at)
    values ('${leaving.user}', now(), now() + interval '720 hours', now() + interval '720 hours')`)
  // A scheduled deletion ends the live session itself, so no new checkout starts.
  assert.deepEqual(await checkout(provider, leaving, 'standard_semester', { returnPath: '/courses' }),
    { state: 'refused', reason: 'signed-out' })
  paid(provider, pending)
  await webhook(provider, pending)
  assert.equal(orderRow(pending).status, 'paid', 'money taken: still fulfilled')
  assert.ok(orderRow(pending).flags.includes('account-deletion'))

  const shopper = student()
  // The operator's switch, through the API as ops.cjs calls it.
  assert.equal((await rpc('admin_set_sales_open', { p_open: false, p_actor: 'Ops', p_reason: 'switch test' })).sales_open, false)
  assert.deepEqual(await checkout(provider, shopper), { state: 'refused', reason: 'sales-closed' })
  assert.equal((await rpc('admin_set_sales_open', { p_open: true, p_actor: 'Ops', p_reason: 'switch test' })).sales_open, true)
  assert.equal((await checkout(provider, shopper)).state, 'redirect')
})


test('two overlapping reconcile runs claim disjoint orders: one provider read and one grant set per order',
  { skip: !enabled }, async () => {
    const provider = fakeProvider()
    const ids = []
    for (let i = 0; i < 3; i++) {
      const id = (await checkout(provider, student())).orderId
      paid(provider, id)
      sql(`update private.payment_orders set created_at=now()-interval '10 minutes' where id='${id}'`)
      ids.push(id)
    }
    const originalRead = provider.getCheckout
    let reached
    const entered = new Promise(resolve => { reached = resolve })
    let release
    const gate = new Promise(resolve => { release = resolve })
    const reads = new Map()
    provider.getCheckout = async (id, options) => {
      reads.set(id, (reads.get(id) ?? 0) + 1)
      reached()
      await gate
      return originalRead(id, options)
    }
    const run = () => lib.verify.reconcileOrders(deps(provider), { includeLate: true })
    const first = run()
    try {
      await entered
      const second = await run()
      assert.equal(second.checked, 0, 'all three orders are leased by the first run')
    } finally { release() }
    const summary = await first
    assert.equal(summary.fulfilled, 3)
    for (const id of ids) {
      assert.equal(reads.get(lib.fake.fakeCheckoutId(id)), 1, 'one Bachs-equivalent verification read')
      assert.equal(grants(id), 1, 'one grant set')
      assert.equal(orderRow(id).check_count, 1, 'one recorded completion')
    }
  })

test('an unfinished final late check is reclaimed after lease expiry, fulfilled once, and fenced from the old owner',
  { skip: !enabled }, async () => {
    const provider = fakeProvider()
    const id = (await checkout(provider, student())).orderId
    sql(`update private.payment_orders set status='expired',created_at=now()-interval '15 days',
      next_check_at=now()-interval '7 hours' where id='${id}'`)
    const stale = randomUUID()
    const rows = await rpc('claim_payment_checks', { p_limit: 50, p_include_late: true, p_lease_token: stale })
    assert.ok(rows.some(row => row.order_id === id), 'past day 14, the old due check is retained')
    assert.equal((await rpc('admin_payments_health', {})).checks_overdue_6h, 1)
    sql(`update private.payment_orders set check_lease_until=now()-interval '1 second' where id='${id}'`)
    paid(provider, id)
    assert.equal((await lib.verify.reconcileOrders(deps(provider), { includeLate: true })).fulfilled, 1)
    assert.equal(provider.calls.read, 1)
    assert.equal(grants(id), 1)
    assert.equal((await rpc('record_payment_check', { p_order_id: id, p_result: 'waiting', p_lease_token: stale })).state,
      'lease-lost')
    assert.equal((await rpc('admin_payments_health', {})).checks_overdue_6h, 0)
  })


test('a provider failure after day 14 is recorded, backs off, stays overdue, and the final check still runs', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const id = (await checkout(provider, student())).orderId
  sql(`update private.payment_orders set status='expired',created_at=now()-interval '15 days',
    next_check_at=now()-interval '7 hours' where id='${id}'`)
  provider.failNextRead()
  const first = await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
  assert.equal(first.failed, 1)
  const waiting = orderRow(id)
  assert.equal(waiting.check_count, 0, 'a failure is not a completed check')
  assert.equal(waiting.late_check_finished_at, null)
  assert.equal(waiting.check_lease_token, null, 'the failure is recorded and the lease released')
  assert.equal(waiting.last_check_result, 'provider-unavailable')
  assert.equal(waiting.check_failures, 1)
  assert.equal(sql(`select round(extract(epoch from next_check_at - now()) / 60) from private.payment_orders where id='${id}'`), '5')
  assert.equal((await rpc('admin_payments_health', {})).checks_overdue_6h, 1, 'still counted as overdue')
  sql(`update private.payment_orders set next_check_at=now()-interval '1 second' where id='${id}'`)
  const retried = await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
  assert.equal(retried.checked, 1)
  assert.ok(orderRow(id).late_check_finished_at, 'the completed final check ends late checks')
  assert.equal((await rpc('admin_payments_health', {})).checks_overdue_6h, 0)
})

test('failed checks back off 5, then 15 minutes; a checkout Bachs does not know goes to review and stops', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const failing = (await checkout(provider, student())).orderId
  sql(`update private.payment_orders set created_at=now()-interval '10 minutes', next_check_at=now()-interval '1 second'
    where id='${failing}'`)
  const minutesToNext = () => Number(sql(`select round(extract(epoch from next_check_at - now()) / 60) from private.payment_orders
    where id='${failing}'`))
  provider.failNextRead()
  await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
  assert.equal(minutesToNext(), 5)
  sql(`update private.payment_orders set next_check_at=now()-interval '1 second' where id='${failing}'`)
  provider.failNextRead()
  await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
  assert.equal(minutesToNext(), 15)
  assert.equal(orderRow(failing).check_failures, 2)

  const unknown = (await checkout(provider, student())).orderId
  sql(`update private.payment_orders set checkout_id='fchk_unknown_${unknown.replaceAll('-', '')}',
    created_at=now()-interval '10 minutes', next_check_at=now()-interval '1 second' where id='${unknown}'`)
  await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
  const stopped = orderRow(unknown)
  assert.equal(stopped.last_check_result, 'review')
  assert.ok(stopped.checks_stopped_at, 'checks stop')
  assert.ok((await rpc('admin_payments_health', {})).checks_stopped_for_review.some(row => row.order_id === unknown),
    'listed for review')
  const checkedAt = sql(`select last_checked_at from private.payment_orders where id='${unknown}'`)
  sql(`update private.payment_orders set next_check_at=now()-interval '1 day' where id='${unknown}'`)
  await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
  assert.equal(sql(`select last_checked_at from private.payment_orders where id='${unknown}'`), checkedAt,
    'a stopped order is never checked again, even when long due')
})

test('a single-order claim processes the longest-waiting due check before newer orders', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const [newer, older, late] = [(await checkout(provider, student())).orderId, (await checkout(provider, student())).orderId,
    (await checkout(provider, student())).orderId]
  sql(`update private.payment_orders set created_at=now()-interval '5 minutes', next_check_at=now()-interval '1 minute'
      where id='${newer}';
    update private.payment_orders set created_at=now()-interval '20 minutes', next_check_at=now()-interval '1 minute'
      where id='${older}';
    update private.payment_orders set status='expired', created_at=now()-interval '3 days', next_check_at=now()-interval '3 days'
      where id='${late}'`)
  const order = []
  const originalRead = provider.getCheckout
  provider.getCheckout = async (id, options) => { order.push(id); return originalRead(id, options) }
  await lib.verify.reconcileOrders(deps(provider), { includeLate: true, limit: 1 })
  const ours = order.filter(id => [newer, older, late].map(lib.fake.fakeCheckoutId).includes(id))
  assert.deepEqual(ours, [late, newer, older].map(lib.fake.fakeCheckoutId))
})

test('reserved overdue checks are processed before the run deadline cuts off fresh orders', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const template = (await checkout(provider, student())).orderId
  const fresh = Array.from({ length: 60 }, () => randomUUID())
  const overdue = Array.from({ length: 12 }, () => randomUUID())
  const rows = [...fresh.map((id, n) => `('${id}'::uuid,false,${n})`),
    ...overdue.map((id, n) => `('${id}'::uuid,true,${n})`)].join(',')
  // Insert the longest waiters last and in reverse due order: heap/update order must not determine processing order.
  // All rows belong to the template's fixture student, so the file's after hook removes them too.
  sql(`insert into private.payment_orders
    select (jsonb_populate_record(null::private.payment_orders, to_jsonb(t) || jsonb_build_object(
      'id', x.id, 'request_id', gen_random_uuid(), 'checkout_id', 'fchk_' || x.id,
      'checkout_url', 'https://checkout.fake.invalid/c/' || x.id,
      'status', case when x.late then 'expired' else 'pending' end,
      'created_at', case when x.late then clock_timestamp()-interval '15 days'
        else clock_timestamp()-interval '10 minutes'+make_interval(secs=>x.n) end,
      'next_check_at', case when x.late then clock_timestamp()-interval '2 days'+make_interval(mins=>x.n)
        else clock_timestamp()-interval '1 minute' end))).*
    from private.payment_orders t cross join (values ${rows}) x(id,late,n)
    where t.id='${template}' order by x.late,x.n desc`)
  for (const id of [...fresh, ...overdue]) {
    provider.setCheckout(lib.fake.fakeCheckoutId(id), { status: 'open', reference: id, payment: null })
  }
  paid(provider, overdue[0])
  const reads = []
  let clock = 0
  const originalRead = provider.getCheckout
  provider.getCheckout = async (id, options) => {
    const result = await originalRead(id, options)
    reads.push(id)
    // Simulate four seconds per check without wall-clock sleeps or a loaded-machine race.
    clock += 4_000
    return result
  }
  const summary = await lib.verify.reconcileOrders(deps(provider), { includeLate: true, now: () => clock })
  assert.equal(summary.checked, 10)
  assert.equal(summary.skipped, 40, 'the deadline cuts off the rest of the claimed batch')
  assert.deepEqual(reads, overdue.slice(0, 10).map(lib.fake.fakeCheckoutId), 'the reserved checks run in due order')
  assert.equal(summary.fulfilled, 1, 'the overdue payment is verified and fulfilled before the cutoff')
  assert.equal(grants(overdue[0]), 1)
  for (const id of overdue.slice(0, 10)) assert.equal(orderRow(id).check_count, 1)
  assert.equal(count('private.payment_orders', `id in (${fresh.map(id => `'${id}'`).join(',')}) and check_count<>0`), 0,
    'fresh checks remain unfinished for a later run')
})

// ---------------------------------------------------------------------------------------------------------------------
// A second payment on an order that already has one, and a paid charge on a checkout that never completed.
// ---------------------------------------------------------------------------------------------------------------------
const chargeId = (orderId, n) => `ch${n}_${orderId.replaceAll('-', '')}`
const bankTransfer = (orderId, n, minutes = 0) => ({ id: chargeId(orderId, n), status: 'succeeded', amountKobo: 406000,
  requestedKobo: 406000, currency: 'NGN', method: 'bank_transfer', paidAt: new Date(Date.now() - minutes * 60_000).toISOString() })
/** Bachs has made these payments for the order; its checkout names the first of them. */
const paidTwice = (provider, orderId, ...numbers) => {
  provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'completed', reference: orderId,
    payment: bankTransfer(orderId, numbers[0]) })
  for (const n of numbers) provider.setPayment({ reference: orderId, checkoutId: lib.fake.fakeCheckoutId(orderId),
    payment: bankTransfer(orderId, n) })
}
const collected = (provider, orderId, n, id = `evt_${randomUUID()}`) => {
  const signed = provider.signedDelivery({ id, type: 'collection.succeeded', data: { charge_id: chargeId(orderId, n),
    checkout_id: lib.fake.fakeCheckoutId(orderId), reference: orderId, customer: { email: 'ada@example.test' } } })
  return lib.webhook.handleDelivery({ rpc, provider, providerFor: () => provider },
    new Request(`${ORIGIN}/w`, { method: 'POST', body: signed.body, headers: signed.headers }))
}
const outcomes = orderId => JSON.parse(sql(`select coalesce(json_object_agg(provider_payment_id, outcome), '{}')
  from private.payment_fulfilments where order_id='${orderId}'`))
const everGiven = orderId => count('public.entitlement_grants', `order_id='${orderId}'`)

test('a second payment, delivered ten times at once: one extra payment, no second plan, one alert, a refund that keeps the plan',
  { skip: !enabled }, async () => {
    const provider = fakeProvider()
    const orderId = (await checkout(provider, student())).orderId
    paidTwice(provider, orderId, 1, 2)
    // The first payment, by both its events: as before, and Bachs is not asked for it by its id.
    assert.equal((await collected(provider, orderId, 1)).body.result, 'fulfilment')
    assert.equal((await webhook(provider, orderId, 'checkout.completed')).body.result, 'settled')
    assert.deepEqual([provider.calls.payment, everGiven(orderId)], [0, 1])
    const event = `evt_${randomUUID()}`
    const answers = await Promise.all(Array.from({ length: 10 }, (_, n) => collected(provider, orderId, 2, n < 5 ? event : undefined)))
    assert.ok(answers.every(answer => answer.status === 200), JSON.stringify(answers))
    assert.deepEqual(outcomes(orderId), { [chargeId(orderId, 1)]: 'fulfilled', [chargeId(orderId, 2)]: 'extra-payment' })
    assert.equal(everGiven(orderId), 1)
    assert.equal(count('private.payment_events', `order_id='${orderId}' and event='payment.extra-payment'`), 1)
    assert.deepEqual([orderRow(orderId).status, orderRow(orderId).flags], ['paid', ['extra-payment']])
    await Promise.all([1, 2, 3].map(() => rpc('queue_payment_case_alerts', {})))
    assert.equal(count('private.payment_alerts', `order_id='${orderId}'`), 1)
    assert.equal(count('private.payment_alerts', `order_id='${orderId}' and kind='payment-extra'`), 1)
    // The refund command's own calls: the extra payment by its id, then our transfer.
    const extra = sql(`select id from private.payment_fulfilments where provider_payment_id='${chargeId(orderId, 2)}'`)
    const refund = await rpc('refund_order', { p_order_id: orderId, p_class: 'duplicate', p_request_id: randomUUID(),
      p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'paid twice', p_payment_id: extra })
    assert.deepEqual([refund.state, refund.amount_kobo, refund.revoked_grant_ids], ['refund-pending', 406000, []])
    const settled = await lib.refunds.settleRefund(deps(provider), lib.refunds.pendingRefund.parse(refund), { actor: 'Ops',
      reason: 'paid twice', manual: { reference: 'GTB-1', accountLast4: '0123', destinationConfirmed: true } })
    assert.equal(settled.state, 'refunded')
    assert.deepEqual([orderRow(orderId).status, grants(orderId)], ['paid', 1])
    // A redelivery after the refund still changes nothing.
    assert.equal((await collected(provider, orderId, 2)).status, 200)
    assert.equal(count('private.payment_fulfilments', `order_id='${orderId}'`), 2)
  })

test('both payments race the webhook, the return page and the scheduled check: one plan and one extra payment, every time',
  { skip: !enabled }, async () => {
    for (let round = 0; round < 8; round += 1) {
      const provider = fakeProvider()
      const orderId = (await checkout(provider, student())).orderId
      paidTwice(provider, orderId, 1, 2)
      sql(`update private.payment_orders set created_at=now()-interval '10 minutes', next_check_at=now()-interval '1 second'
        where id='${orderId}'`)
      const racers = [() => collected(provider, orderId, 1), () => collected(provider, orderId, 2),
        () => webhook(provider, orderId, 'checkout.completed'), () => verify(provider, orderId),
        () => lib.verify.reconcileOrders(deps(provider), { includeLate: true }), () => collected(provider, orderId, 2)]
      // A different one starts first each round.
      const answers = await Promise.all([...racers.slice(round % 6), ...racers.slice(0, round % 6)].map(race => race()))
      assert.ok(answers.every(answer => answer.status === undefined || answer.status === 200), JSON.stringify(answers))
      assert.deepEqual(Object.values(outcomes(orderId)).sort(), ['extra-payment', 'fulfilled'], `round ${round}`)
      assert.deepEqual([everGiven(orderId), orderRow(orderId).status], [1, 'paid'], `round ${round}`)
    }
  })

test('a second payment after the plan was refunded is extra too: no plan comes back', { skip: !enabled }, async () => {
  const provider = fakeProvider()
  const orderId = (await checkout(provider, student())).orderId
  paidTwice(provider, orderId, 1, 2)
  await collected(provider, orderId, 1)
  const refund = await rpc('refund_order', { p_order_id: orderId, p_class: 'our-fault', p_request_id: randomUUID(),
    p_identity_hashes: identity(), p_actor: 'Ops', p_reason: 'our mistake' })
  assert.equal(refund.state, 'refund-pending')
  assert.equal((await collected(provider, orderId, 2)).body.second_payment, 'recorded')
  assert.equal(outcomes(orderId)[chargeId(orderId, 2)], 'extra-payment')
  assert.deepEqual([everGiven(orderId), grants(orderId), orderRow(orderId).status], [1, 0, 'refund-pending'])
})

test('a paid charge on a checkout that never completed goes to review, not to a plan; if it completes, the plan is given',
  { skip: !enabled }, async () => {
    const provider = fakeProvider()
    const orderId = (await checkout(provider, student())).orderId
    const unfinished = minutes => provider.setCheckout(lib.fake.fakeCheckoutId(orderId), { status: 'expired', reference: orderId,
      payment: bankTransfer(orderId, 1, minutes) })
    const due = () => sql(`update private.payment_orders set created_at=now()-interval '49 hours', next_check_at=now()-interval '1 second'
      where id='${orderId}'`)
    provider.setPayment({ reference: orderId, checkoutId: null, payment: bankTransfer(orderId, 1, 30) })
    unfinished(30)
    // Its message changes nothing: no payment, no plan, and the order has not ended.
    assert.equal((await collected(provider, orderId, 1)).body.result, 'review')
    assert.deepEqual([orderRow(orderId).status, outcomes(orderId), everGiven(orderId)], ['pending', {}, 0])
    // The scheduled check, even past the window where an unpaid order expires: review, listed for the team.
    due()
    await lib.verify.reconcileOrders(deps(provider), { includeLate: true })
    const row = orderRow(orderId)
    assert.deepEqual([row.status, row.last_check_result, row.checks_stopped_at !== null], ['pending', 'review', true])
    assert.ok((await rpc('admin_payments_health', {})).checks_stopped_for_review.some(item => item.order_id === orderId))
    assert.deepEqual([outcomes(orderId), everGiven(orderId)], [{}, 0])
    // Bachs completes it after all: the usual message gives the plan, once.
    paidTwice(provider, orderId, 1)
    assert.equal((await webhook(provider, orderId, 'checkout.completed')).body.result, 'fulfilment')
    assert.deepEqual([orderRow(orderId).status, everGiven(orderId)], ['paid', 1])
  })
