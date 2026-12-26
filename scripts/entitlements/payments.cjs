// scripts/entitlements/payments.cjs — Payment commands for ops.cjs. Same conventions: --actor and --reason on every
// change, audited by the database function it calls; no student email, card or bank detail is printed. Commands that ask
// the payment provider (payment-verify, payment-fulfil, refund --confirm, refund-retry, reconcile-now) reuse the
// server's code in lib/payments, so they run with the TypeScript loader:
//   node -r ./lib/auth/test-loader.cjs scripts/entitlements/ops.cjs <command> ...
// and read BACHS_API_KEY from the environment (a live key only with NODE_ENV=production). See docs/payments-operations.md.
// A card refund Bachs can't make is paid by hand only once it is routed by hand (refund-retry), with the owner's written
// approval (--approved-by owner) and the account checked against the cardholder's name. Nothing from Bachs' payment
// record is printed except whether it can take a refund.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFUND_CLASSES = /^(standard|our-fault|duplicate|excess)$/
const COURSE_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
// A promo code as students type it; the database takes it in capitals (20261212120000_promo_codes.sql).
const PROMO_CODE = /^[A-Za-z0-9]{3,32}$/
const REPORT_INBOX = /^[^\s@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+$/
const REPORT_REMOVAL_WAIT_MS = 125_000
const REPORT_REMOVAL_POLL_MS = 2_000
const AUTH_TIMEOUT_MS = 30_000
// Operator writes may wait behind account locks: 15 seconds (lib/payments/timeouts.ts OPERATOR_WRITE_TIMEOUT_MS). A write
// that times out may still have been recorded: check payment-status, then refund-retry (docs/payments-operations.md).
const OPERATOR_WRITE_TIMEOUT_MS = 15_000
const operatorWrite = () => ({ signal: AbortSignal.timeout(OPERATOR_WRITE_TIMEOUT_MS) })
// Only the owner approves a card refund paid by hand; their written approval is kept in the student's support thread.
const APPROVER = /^owner$/i

function paymentsLib() {
  if (!require.extensions['.ts']) {
    throw new Error('this command asks the payment provider: run it as node -r ./lib/auth/test-loader.cjs ' +
      'scripts/entitlements/ops.cjs ...')
  }
  return { config: require('../../lib/payments/config.ts'), verify: require('../../lib/payments/verify.ts'),
    refunds: require('../../lib/payments/refunds.ts') }
}

function isoTime(value, name) {
  if (Number.isNaN(Date.parse(value))) throw new Error(`${name} must be an ISO time`)
  return new Date(value).toISOString()
}

function reportTo(value) {
  if (value === 'none') return []
  const to = value.split(',').map(address => address.trim().toLowerCase())
  if (to.length > 5 || to.some(address => address.length > 254 || !REPORT_INBOX.test(address))
      || new Set(to).size !== to.length) throw new Error('--to needs up to five distinct email addresses, or none')
  return to
}

/** One command also handles removal during a send: wait for its bounded lease, then replace the list atomically. */
async function setReportTo(rpc, body) {
  const deadline = Date.now() + REPORT_REMOVAL_WAIT_MS
  while (true) {
    const result = await rpc('admin_set_promo_report_to', body, operatorWrite())
    if (result?.state !== 'sending') return result
    if (Date.now() >= deadline) throw new Error('a report is still sending; addresses are unchanged; repeat promo-report-to')
    await new Promise(resolve => setTimeout(resolve, REPORT_REMOVAL_POLL_MS))
  }
}

/** The order as the service role sees it (admin_payment_status): its student id (null once the account is gone) and
 *  its payments. */
async function readOrderRecord(rpc, orderId) {
  const status = await rpc('admin_payment_status', { p_user_id: null, p_order_id: orderId })
  const order = status && Array.isArray(status.orders) ? status.orders[0] : undefined
  if (!order) throw new Error('order not found')
  return order
}

/** The payment a refund would be for: the named one, or the order's plan payment. */
function refundPayment(order, paymentId) {
  const payments = Array.isArray(order.payments) ? order.payments : []
  return payments.find(item => paymentId ? item.id === paymentId : item.outcome !== 'extra-payment') ?? null
}

/** --manual-reference with the account's last four digits and the operator's confirmations, or null. Checked against
 *  the payment before anything is recorded: a card refund is paid by hand only once routed by hand, with the owner's
 *  approval and the cardholder's name checked. */
function manualSettlement(opts, order, paymentId, routedByHand = false) {
  if (opts['manual-reference'] === undefined) {
    if (opts['approved-by'] !== undefined || opts['account-name-confirmed'] === true) {
      throw new Error('--approved-by and --account-name-confirmed go with --manual-reference')
    }
    return null
  }
  const approvedBy = opts['approved-by'] === undefined ? null : String(opts['approved-by']).trim()
  if (approvedBy !== null && !APPROVER.test(approvedBy)) {
    throw new Error('--approved-by must be owner: only the owner approves a card refund paid by hand')
  }
  const manual = { reference: String(opts['manual-reference']), accountLast4: String(opts['account-last4'] ?? ''),
    destinationConfirmed: opts['destination-confirmed'] === true, accountNameConfirmed: opts['account-name-confirmed'] === true,
    approvedBy: approvedBy === null ? null : approvedBy.toLowerCase() }
  const payment = refundPayment(order, paymentId)
  paymentsLib().refunds.checkManualSettlement(payment ? payment.method : 'unknown', manual,
    { routedByHand, actor: typeof opts.actor === 'string' ? opts.actor : '' })
  return manual
}

/** Whether Bachs says this card payment can take a refund, for the dry run only: nothing else from its payment record is
 *  read or printed. Asked only for the payment's first refund of its kind, the one the answer decides. */
async function cardCheck(ctx, order, payment, refundClass) {
  if (!payment || payment.method !== 'card' || refundClass === 'excess') return undefined
  const earlier = (Array.isArray(order.refunds) ? order.refunds : []).some(item => item.payment_id === payment.id
    && (item.refund_class === 'excess') === (refundClass === 'excess'))
  if (earlier) return undefined
  const provider = providers(ctx)(payment.provider)
  const refundable = provider && provider.paymentRefundable ? await provider.paymentRefundable(payment.provider_payment_id) : null
  if (refundable === true) return { bachs_will_refund: true }
  if (refundable === false) {
    return { bachs_will_refund: false, next: 'Bachs won\'t refund this card. Ask the student for a bank account in the ' +
      'cardholder\'s name. The owner approves before any transfer.' }
  }
  return { bachs_will_refund: 'unknown', next: 'Couldn\'t check. The refund goes to Bachs as today.' }
}

/** Bachs' refusal as recorded with a failed refund. */
function bachsRefusal(failed) {
  return { status: failed.bachs.status, code: failed.bachs.code, message: failed.bachs.message }
}

/** Refund identity: keyed hashes of the student's confirmed email (never printed), or the order alone when the account
 *  is gone, which cannot take a standard refund. */
async function refundIdentity(ctx, order, refundClass) {
  const { refunds } = paymentsLib()
  const orderId = order.id
  const userId = typeof order.user_id === 'string' ? order.user_id : null
  if (userId === null) {
    if (refundClass === 'standard') throw new Error('the account is deleted: a standard refund cannot be checked; use our-fault or duplicate')
    return refunds.orphanOrderIdentity(orderId)
  }
  const response = await ctx.authAdmin(`/auth/v1/admin/users/${userId}`)
  const email = response && typeof response.email === 'string' ? response.email : null
  if (email === null) throw new Error('the student\'s email could not be read')
  const hashes = refunds.refundIdentityHashes(email, ctx.env)
  if (hashes === null) throw new Error('ENTITLEMENT_CLAIM_HASH_KEYS is missing or invalid')
  return hashes
}

function providers(ctx) {
  return paymentsLib().config.readPaymentsConfig(ctx.env).providerFor
}

async function refund(opts, ctx) {
  const { required, note } = ctx.helpers
  const orderId = required(opts, 'order', UUID)
  const refundClass = required(opts, 'class', REFUND_CLASSES)
  const requestedAt = opts['requested-at'] ? isoTime(opts['requested-at'], '--requested-at') : undefined
  // A second payment on one order (extra-payment) is refunded by naming that payment's id from payment-status.
  const paymentId = opts.payment !== undefined ? required(opts, 'payment', UUID) : null
  const payment = paymentId !== null ? { p_payment_id: paymentId } : {}
  if (opts['by-hand'] === true) throw new Error('--by-hand is a refund-retry option')
  const order = await readOrderRecord(ctx.rpc, orderId)
  paymentsLib().refunds.checkRefundMethod(refundClass, refundPayment(order, paymentId)?.method ?? 'unknown')
  const manual = manualSettlement(opts, order, paymentId)
  const identity = await refundIdentity(ctx, order, refundClass)
  if (opts.confirm !== true) {
    // Dry run: what the database would decide, with every count, and for a card's first refund whether Bachs can make
    // it. Nothing is written and no money moves.
    const eligibility = await ctx.rpc('refund_eligibility', { p_order_id: orderId,
      p_identity_hashes: identity, ...(requestedAt ? { p_requested_at: requestedAt } : {}), ...payment })
    const card = await cardCheck(ctx, order, refundPayment(order, paymentId), refundClass)
    return { dryRun: true, eligibility, ...(card ? { card } : {}) }
  }
  const { refunds } = paymentsLib()
  const recorded = await ctx.rpc('refund_order', { p_order_id: orderId, p_class: refundClass,
    p_request_id: required(opts, 'request', UUID), p_identity_hashes: identity, ...note(),
    ...(requestedAt ? { p_requested_at: requestedAt } : {}), ...payment }, operatorWrite())
  const pending = refunds.pendingRefund.safeParse(recorded)
  if (!pending.success) return { refund: recorded }
  return { refund: recorded, settlement: await refunds.settleRefund({ rpc: ctx.rpc, providerFor: providers(ctx) },
    pending.data, { manual, actor: note().p_actor, reason: note().p_reason }) }
}

async function refundRetry(opts, ctx) {
  const { required, note } = ctx.helpers
  const orderId = required(opts, 'order', UUID)
  const { refunds } = paymentsLib()
  const plan = await refunds.planRefundRetry(ctx.rpc, orderId)
  const deps = { rpc: ctx.rpc, providerFor: providers(ctx) }
  const order = await readOrderRecord(ctx.rpc, orderId)
  const paymentId = plan.state === 'resend' || plan.state === 'by-hand' ? plan.refund.payment_id ?? null
    : plan.state === 'renew' ? plan.failed.paymentId : null
  if (plan.state === 'resend' || plan.state === 'by-hand') refunds.checkRefundMethod(plan.refund.refund_class, plan.refund.method)
  if (plan.state === 'renew') refunds.checkRefundMethod(plan.failed.refundClass, plan.failed.method)
  const byHand = opts['by-hand'] === true
  const manual = manualSettlement(opts, order, paymentId, plan.state === 'by-hand')
  const settle = (pending, routedByHand = false) => refunds.settleRefund(deps, pending,
    { manual, actor: note().p_actor, reason: note().p_reason, routedByHand })
  if (plan.state === 'by-hand') {
    // Routed by hand: never sent to Bachs. A person pays it, then records it here with the owner's approval.
    if (byHand) throw new Error('this refund is already routed by hand: pay it, then record it with --manual-reference')
    const refund = { refund_id: plan.refund.refund_id, amount_kobo: plan.refund.amount_kobo, reason: plan.reason }
    if (manual === null) return { state: 'by-hand', ...refund }
    if (opts.confirm !== true) return { dryRun: true, settle: refund, approved_by: manual.approvedBy }
    return { settled: 'by-hand', settlement: await settle(plan.refund, true) }
  }
  if (byHand) {
    if (plan.state !== 'renew' || plan.failed.method !== 'card') {
      throw new Error('--by-hand is only for a card refund Bachs refused or failed')
    }
    const renew = { class: plan.failed.refundClass, payment_id: plan.failed.paymentId }
    if (opts.confirm !== true) {
      return { dryRun: true, renew, bachs: bachsRefusal(plan.failed), by_hand_allowed: plan.failed.byHandAllowed }
    }
    if (!plan.failed.byHandAllowed) {
      throw new Error('Bachs didn\'t refuse this refund (a 400) or fail it after accepting it: run refund-retry without ' +
        '--by-hand first')
    }
  }
  if (plan.state === 'resend') return { retried: 'resend', settlement: await settle(plan.refund) }
  if (plan.state !== 'renew') return plan
  const identity = await refundIdentity(ctx, order, plan.failed.refundClass)
  // Same class, payment and time the student first asked; a stable request id, so repeating this replays it.
  const recorded = await ctx.rpc('refund_order', { p_order_id: orderId, p_class: plan.failed.refundClass,
    p_request_id: plan.failed.requestId, p_identity_hashes: identity, ...note(), p_requested_at: plan.failed.requestedAt,
    p_payment_id: plan.failed.paymentId }, operatorWrite())
  const pending = refunds.pendingRefund.safeParse(recorded)
  if (!pending.success) return { refund: recorded }
  if (!byHand) return { retried: 'renew', refund: recorded, settlement: await settle(pending.data) }
  // Routed by hand and never sent: only a refund this call has just created, as the database checks again.
  const route = await ctx.rpc('route_refund', { p_refund_id: pending.data.refund_id, p_route: 'by-hand', p_refundable: null,
    p_created: pending.data.refund_status === undefined, p_actor: note().p_actor }, operatorWrite())
  return { retried: 'renew', refund: recorded, route }
}

/** The payment command for ops.cjs, or null when the command is not a payment command. */
function paymentCommand(command, opts, ctx) {
  const { required, integer, note } = ctx.helpers
  switch (command) {
    case 'payment-status': {
      const order = opts.order !== undefined ? required(opts, 'order', UUID) : null
      const user = order === null ? required(opts, 'user', UUID) : null
      return async () => ctx.rpc('admin_payment_status', { p_user_id: user, p_order_id: order })
    }
    case 'payments-health': return async () => ctx.rpc('admin_payments_health', {})
    // Payments at Bachs that our records don't account for (20261226055628_payments_unmatched.sql). The daily check that
    // finds them is off, so the list is empty until it is released and switched on.
    case 'payments-unmatched': {
      const state = opts.state === undefined ? 'open' : required(opts, 'state', /^(open|closed)$/)
      return async () => ctx.rpc('admin_unmatched_payments', { p_state: state })
    }
    case 'payments-unmatched-close': {
      const resolution = required(opts, 'as', /^(matched|returned|returned-by-bachs|nothing-due)$/)
      const returned = resolution === 'returned'
      if (!returned && (opts['manual-reference'] !== undefined || opts['account-last4'] !== undefined)) {
        throw new Error('--manual-reference and --account-last4 go with --as returned')
      }
      const body = { p_case_id: required(opts, 'case', UUID), p_resolution: resolution,
        p_manual_reference: returned ? required(opts, 'manual-reference') : null,
        p_account_last4: returned ? required(opts, 'account-last4', /^[0-9]{4}$/) : null, ...note() }
      return async () => ctx.rpc('admin_close_unmatched_payment', body, operatorWrite())
    }
    case 'open-sales': return async () => ctx.rpc('admin_set_sales_open', { p_open: true, ...note() })
    case 'close-sales': return async () => ctx.rpc('admin_set_sales_open', { p_open: false, ...note() })
    // OPay at checkout, off until switched on for the site (20261223140000_opay_switch.sql). A change applies to the next
    // checkout and page load; a checkout already open keeps the methods it was opened with.
    case 'opay-status': return async () => ctx.rpc('admin_opay_status', {})
    case 'opay-switch': return async () => ctx.rpc('admin_set_opay', {
      p_enabled: required(opts, 'state', /^(on|off)$/) === 'on', ...note() })
    // A promo code on or off for new orders (orders already made keep their price), and its paid uses for the report.
    case 'promo-code': return async () => ctx.rpc('admin_set_promo_code', {
      p_code: required(opts, 'code', PROMO_CODE).toUpperCase(), p_active: required(opts, 'state', /^(on|off)$/) === 'on',
      ...note() })
    case 'promo-uses': return async () => ctx.rpc('admin_promo_code_uses', {
      p_code: required(opts, 'code', PROMO_CODE).toUpperCase() })
    case 'promo-report-to': {
      const body = { p_code: required(opts, 'code', PROMO_CODE).toUpperCase(),
        p_to: reportTo(required(opts, 'to')), ...note() }
      return () => setReportTo(ctx.rpc, body)
    }
    case 'promo-report-exclude': {
      const body = { p_order_id: required(opts, 'order', UUID), ...note() }
      return () => ctx.rpc('admin_exclude_promo_report_order', body, operatorWrite())
    }
    case 'campus-bot-model': return async () => ctx.rpc('admin_set_campus_bot_model', {
      p_model: required(opts, 'model', /^[a-z][a-z0-9-]{0,39}$/), p_price_weight: integer(opts, 'weight'), ...note() })
    case 'campus-bot-cap': return async () => ctx.rpc('admin_set_campus_bot_request_cap', {
      p_step: required(opts, 'step', /^(writing|check|explain|explain-check|chat)$/),
      p_read_tokens_max: opts.read !== undefined ? integer(opts, 'read') : null,
      p_written_tokens_max: opts.written !== undefined ? integer(opts, 'written') : null, ...note() })
    case 'campus-bot-writer': return async () => ctx.rpc('admin_set_campus_bot_writing_model', {
      p_model: required(opts, 'model', /^[a-z][a-z0-9-]{0,39}$/), ...note() })
    // Campus Bot Explain and Ask Campus Bot (20261117100000_campus_bot_explain_ask.sql), topic sets, and the Campus
    // Bot page's course chats (20261214100000_campus_bot_page.sql). A course is named by its content key, the last part
    // of its address on the site.
    case 'campus-bot-feature': return async () => ctx.rpc('admin_set_campus_bot_feature', {
      p_feature: required(opts, 'feature', /^(explain|ask|topic-sets|course-chat)$/),
      p_enabled: required(opts, 'state', /^(on|off)$/) === 'on',
      ...note() })
    case 'campus-bot-reply-limits': {
      // The free pass's explanations and messages, the platform's day for each, and undelivered tries per student
      // per day. Unnamed settings are unchanged.
      const setting = name => opts[name] !== undefined ? integer(opts, name) : null
      const args = { p_pass_explanations: setting('pass-explanations'), p_pass_chat_messages: setting('pass-messages'),
        p_daily_explanations: setting('daily-explanations'), p_daily_chat_messages: setting('daily-messages'),
        p_undelivered_per_day: setting('undelivered-per-day') }
      if (Object.values(args).every(value => value === null)) {
        throw new Error('campus-bot-reply-limits needs --pass-explanations, --pass-messages, --daily-explanations, ' +
          '--daily-messages or --undelivered-per-day')
      }
      return async () => ctx.rpc('admin_set_campus_bot_reply_limits', { ...args, ...note() })
    }
    case 'campus-bot-checker': return async () => ctx.rpc('admin_set_campus_bot_checker', {
      p_model: required(opts, 'model', /^[a-z][a-z0-9-]{0,39}$/), ...note() })
    // Quiz me on this topic (20261117110000_campus_bot_topic_sets.sql): the model that checks a topic set on a
    // calculation course. Its switch is campus-bot-feature --feature topic-sets.
    case 'campus-bot-set-checker': return async () => ctx.rpc('admin_set_campus_bot_set_checker', {
      p_model: required(opts, 'model', /^[a-z][a-z0-9-]{0,39}$/), ...note() })
    case 'campus-bot-course': return async () => ctx.rpc('admin_set_campus_bot_course', {
      p_content_key: required(opts, 'course', COURSE_KEY),
      p_calculation: required(opts, 'calculation', /^(on|off)$/) === 'on', ...note() })
    case 'campus-bot-clear-explanations': {
      // Every saved explanation of the course is written again when a student next asks for it.
      const course = required(opts, 'course', COURSE_KEY)
      if (opts.confirm !== true) throw new Error('this removes every saved explanation of the course: add --confirm')
      return async () => ctx.rpc('admin_clear_campus_bot_explanations', { p_content_key: course, ...note() })
    }
    case 'campus-bot-status': return async () => ctx.rpc('admin_campus_bot_status', {})
    case 'campus-bot-explanations': return async () => ctx.rpc('admin_campus_bot_explanations', {
      p_content_key: required(opts, 'course', COURSE_KEY), p_limit: opts.limit !== undefined ? integer(opts, 'limit') : 50 })
    case 'campus-bot-refill': {
      // A refill starts fresh session and week windows at the student's next request; nothing is deleted.
      const everyone = opts.everyone === true
      if (everyone === (opts.user !== undefined)) throw new Error('campus-bot-refill needs --user <uuid> or --everyone')
      if (everyone && opts.confirm !== true) throw new Error('--everyone refills every student: add --confirm')
      const user = everyone ? null : required(opts, 'user', UUID)
      return async () => ctx.rpc('admin_campus_bot_refill', { p_user_id: user, ...note() })
    }
    case 'ai-limits': {
      // The platform's AI sets per UTC day, the part of them kept for paying students, and each student's undelivered
      // tries per day. Unnamed settings are unchanged.
      const setting = name => opts[name] !== undefined ? integer(opts, name) : null
      const args = { p_daily_generations: setting('daily'), p_paid_reserve: setting('paid-reserve'),
        p_undelivered_per_day: setting('undelivered-per-day') }
      if (Object.values(args).every(value => value === null)) {
        throw new Error('ai-limits needs --daily, --paid-reserve or --undelivered-per-day')
      }
      return async () => ctx.rpc('admin_set_ai_limits', { ...args, ...note() })
    }
    case 'payment-verify':
    case 'payment-fulfil': {
      if (opts['manual-evidence'] !== undefined) {
        throw new Error('manual-evidence fulfilment is not available: a grant needs a payment verified with the provider. ' +
          'Use payment-verify, or payment-fulfil --provider-ref <checkout id> once the provider shows the payment')
      }
      const orderId = required(opts, 'order', UUID)
      const checkoutId = command === 'payment-fulfil' ? required(opts, 'provider-ref', /^[A-Za-z0-9_.:-]{1,128}$/) : null
      const { p_actor: actor } = note()
      return async () => paymentsLib().verify.verifyOrder({ rpc: ctx.rpc, providerFor: providers(ctx) }, orderId,
        'operator', `operator:${actor}`.slice(0, 120), { checkoutId })
    }
    case 'refund': return () => refund(opts, ctx)
    case 'refund-retry': return () => refundRetry(opts, ctx)
    case 'reconcile-now': return async () => paymentsLib().verify.reconcileOrders(
      { rpc: ctx.rpc, providerFor: providers(ctx) }, { includeLate: true })
    default: return null
  }
}

/** A read of Supabase Auth's admin API with the same secret key, used only to read one student's email. */
function authAdminReader(env, transport) {
  const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL || '')
  const key = env.SUPABASE_SECRET_KEY || ''
  return async path => {
    const response = await transport(new URL(path, url), { method: 'GET', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS), headers: { apikey: key,
        ...(!key.startsWith('sb_secret_') ? { Authorization: `Bearer ${key}` } : {}) } })
    if (!response.ok) throw new Error(`student account read refused (${response.status})`)
    return response.json()
  }
}

module.exports = { paymentCommand, authAdminReader }
