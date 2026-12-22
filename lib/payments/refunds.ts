// lib/payments/refunds.ts — Refunds after part 1's refund_order has recorded the refund (and, for a plan refund, revoked
// every grant) in its own transaction, before any money moves. Here: the provider refund, keyed by our refund request id
// so a retry can never refund twice. Cards keep their one Bachs refund for a plan refund; card excess goes through
// Bachs support. Bank-transfer and OPay refunds are sent from our bank to the account that paid,
// and recorded with our transfer reference and that account's last four digits.
// A card refund Bachs can't make is paid by hand, once route_refund (20261213100000) has routed it there: Bachs said the
// card can't take the payment's first refund before being asked, or Bachs refused or failed it. The route is decided
// once in the database, so a refund sent to Bachs never goes by hand and a by-hand refund is never sent.
import 'server-only'
import { createHash, createHmac } from 'node:crypto'
import { z } from 'zod'
import { normalizeClaimEmail, readClaimHashKeys } from '@/lib/entitlements/claim-hash'
import { ProviderRejectedError, ProviderUnavailableError } from './provider'
import type { PaymentProvider } from './provider'
import { call, readOrder } from './rpc'
import { OPERATOR_WRITE_TIMEOUT_MS } from './timeouts'
import type { PaymentRpc } from './rpc'

type Env = Readonly<Record<string, string | undefined>>
// Domain-separated from Discovery Pass claims: the same keys, a different purpose, so neither hash reveals the other.
const PURPOSE = 'campusintell:payment-refund-identity:v1'
const MAX_IDENTITY_HASHES = 4

/** Keyed hashes of the student's confirmed email, one per configured key (current first), so a deleted and
 *  re-registered account is still the same person for the one-standard-refund rule. Null without valid keys. */
export function refundIdentityHashes(email: string, env: Env = process.env): string[] | null {
  const keys = readClaimHashKeys(env)
  if (keys === null) return null
  const normalized = normalizeClaimEmail(email)
  return keys.all.slice(0, MAX_IDENTITY_HASHES)
    .map(({ key }) => createHmac('sha256', key).update(`${PURPOSE}:${normalized}`, 'utf8').digest('hex'))
}

/** For an order whose account is gone there is no email: a hash of the order itself, which matches nothing else. */
export function orphanOrderIdentity(orderId: string): string[] {
  return [createHash('sha256').update(`${PURPOSE}:order:${orderId}`, 'utf8').digest('hex')]
}

export const pendingRefund = z.object({ state: z.literal('refund-pending'), refund_id: z.string().uuid(),
  order_id: z.string().uuid(), refund_class: z.string(), amount_kobo: z.number(), currency: z.string(),
  method: z.enum(['card', 'bank_transfer', 'opay']), provider: z.string(), provider_payment_id: z.string(),
  idempotency_key: z.string().uuid(), refund_status: z.string().optional(), payment_id: z.string().uuid().optional(),
  payment_amount_kobo: z.number().optional() })
  .passthrough()
export type PendingRefund = z.infer<typeof pendingRefund>
const settled = z.object({ state: z.string(), refund_status: z.string().optional() }).passthrough()
const routed = z.object({ state: z.string(), reason: z.string().nullable().optional() }).passthrough()

export type RefundDeps = { rpc: PaymentRpc; providerFor(id: string): PaymentProvider | null }

/** A refund paid by hand: our bank transfer reference and the last four digits of the account it was sent to. For a bank
 *  transfer, the operator has confirmed that account is the sender Bachs shows for this payment. For an OPay payment, the
 *  operator has confirmed it is the OPay account that paid and checked it is in the buyer's name. For a card (only once
 *  routed by hand), the operator has also checked the account is in the cardholder's name, and approvedBy approved it in
 *  writing; never the operator who records it. */
export type ManualSettlement = { reference: string; accountLast4: string; destinationConfirmed: boolean;
  accountNameConfirmed?: boolean; approvedBy?: string | null }

/** Refuses a manual settlement the database would refuse, before anything is recorded: a card refund not routed by hand,
 *  or without another person's approval and the cardholder's-name check; a bank transfer without the paying account's
 *  last four digits and the operator's confirmation. The database can't check the name on an OPay account, so an OPay
 *  refund without the operator's name check is refused here. */
export function checkManualSettlement(method: string, manual: ManualSettlement | null,
  context: { routedByHand?: boolean; actor?: string } = {}): void {
  if (manual === null) return
  const approver = manual.approvedBy?.trim() ?? ''
  if (method === 'card') {
    if (context.routedByHand !== true) {
      throw new Error('a card refund is paid by hand only once it is routed by hand: see refund-retry in docs/payments-operations.md')
    }
    if (approver === '') throw new Error('--approved-by is required: the owner approves a card refund paid by hand')
    if (approver.toLowerCase() === (context.actor ?? '').trim().toLowerCase()) {
      throw new Error('--approved-by must be someone other than --actor')
    }
    if (manual.accountNameConfirmed !== true) {
      throw new Error('--account-name-confirmed is required: the account must be in the cardholder\'s name')
    }
  } else if (method === 'opay') {
    if (approver !== '') throw new Error('--approved-by is for card refunds paid by hand')
    if (manual.accountNameConfirmed !== true) {
      throw new Error('--account-name-confirmed is required: the OPay account must be in the buyer\'s name')
    }
  } else if (method !== 'bank_transfer') {
    throw new Error('--manual-reference is for bank transfers, OPay payments and card refunds routed by hand')
  } else if (approver !== '' || manual.accountNameConfirmed === true) {
    throw new Error('--approved-by and --account-name-confirmed are for card refunds paid by hand')
  }
  if (!/^[0-9]{4}$/.test(manual.accountLast4)) throw new Error('--account-last4 must be the paying account\'s last four digits')
  if (!manual.destinationConfirmed) {
    throw new Error(method === 'card'
      ? '--destination-confirmed is required: the transfer must go to the account the student gave'
      : method === 'opay' ? '--destination-confirmed is required: the transfer must go to the OPay account that paid'
      : '--destination-confirmed is required: the transfer must go to the account Bachs shows as the sender')
  }
}
/** Card excess is handled by Bachs support, preserving the card's single provider refund for a plan refund. */
export function checkRefundMethod(refundClass: string, method: string): void {
  if (refundClass === 'excess' && method === 'card') throw new Error('Card excess refunds go through Bachs support')
}
/** Bachs' refusal as the team reads it: its status, code and cleaned words. */
export type BachsRefusal = { status: number | null; code: string | null; message: string | null }
export type RefundOutcome =
  | { state: 'refunded' | 'pending'; providerRefundId?: string }
  | { state: 'failed'; providerRefundId?: string; bachs?: BachsRefusal }
  | { state: 'manual-required'; reason: 'bank-transfer' | 'opay' | 'no-refund-api' | 'card-by-hand' }
  | { state: 'provider-unavailable' | 'already-final' }
  // route_refund kept it from Bachs for another reason (an unknown refund, or not a card after all).
  | { state: 'not-sent'; route: string }

/** Move money for a recorded refund, or record a manual one. Safe to repeat: same key, same refund. */
export async function settleRefund(deps: RefundDeps, refund: PendingRefund, options: { manual?: ManualSettlement | null;
  actor: string; reason: string; routedByHand?: boolean }): Promise<RefundOutcome> {
  if (refund.refund_status !== undefined && refund.refund_status !== 'pending') return { state: 'already-final' }
  checkRefundMethod(refund.refund_class, refund.method)
  const manual = options.manual ?? null
  checkManualSettlement(refund.method, manual, { routedByHand: options.routedByHand, actor: options.actor })
  if (manual !== null) {
    const result = await call(deps.rpc, 'record_refund_result', { p_refund_id: refund.refund_id, p_outcome: 'refunded',
      p_provider_refund_id: null, p_manual_reference: manual.reference, p_actor: options.actor,
      p_account_last4: manual.accountLast4, ...(refund.method === 'card' ? { p_approved_by: manual.approvedBy } : {}) },
    settled, { timeoutMs: OPERATOR_WRITE_TIMEOUT_MS })
    return result.state === 'recorded' || result.state === 'unchanged' ? { state: 'refunded' } : { state: 'already-final' }
  }
  // Bachs refunds cards only: any other payment's refund is sent by the team, and Bachs is never asked.
  if (refund.method !== 'card') return { state: 'manual-required', reason: refund.method === 'opay' ? 'opay' : 'bank-transfer' }
  const provider = deps.providerFor(refund.provider)
  if (provider === null) return { state: 'provider-unavailable' }
  if (provider.refund === undefined) return { state: 'manual-required', reason: 'no-refund-api' }
  // Only the call that has just created this refund knows Bachs has never seen it: refund_order's first answer has no
  // refund_status, and a replay or a resend does. Only then is Bachs asked whether the card can take it.
  const created = refund.refund_status === undefined
  const refundable = created && provider.paymentRefundable !== undefined
    ? await provider.paymentRefundable(refund.provider_payment_id) : null
  const route = await call(deps.rpc, 'route_refund', { p_refund_id: refund.refund_id, p_route: 'bachs',
    p_refundable: refundable, p_created: created, p_actor: options.actor }, routed, { timeoutMs: OPERATOR_WRITE_TIMEOUT_MS })
  if (route.state === 'by-hand') return { state: 'manual-required', reason: 'card-by-hand' }
  if (route.state === 'already-final') return { state: 'already-final' }
  if (route.state !== 'send') return { state: 'not-sent', route: route.state }
  // Less than the whole payment (a standard refund keeps Bachs' processing fee) names its amount; the whole payment is
  // left to Bachs, which then refunds the full remaining balance. A refund without the payment's amount names its own.
  const partial = refund.payment_amount_kobo === undefined || refund.amount_kobo < refund.payment_amount_kobo
  let answer
  try {
    answer = await provider.refund({ paymentId: refund.provider_payment_id, reference: refund.refund_id,
      idempotencyKey: refund.idempotency_key, reason: options.reason,
      ...(partial ? { amountKobo: refund.amount_kobo } : {}) })
  } catch (error) {
    // Uncertain: the refund stays pending (access is already gone) until refund-retry or a webhook.
    if (error instanceof ProviderUnavailableError) return { state: 'provider-unavailable' }
    // Refused: recorded with Bachs' status, code and cleaned words, which say whether it may be paid by hand.
    if (error instanceof ProviderRejectedError) {
      const bachs: BachsRefusal = { status: error.status, code: error.code, message: error.detail }
      await call(deps.rpc, 'record_refund_result', { p_refund_id: refund.refund_id, p_outcome: 'failed',
        p_provider_refund_id: null, p_manual_reference: null, p_actor: options.actor,
        ...(bachs.code !== null ? { p_error_code: bachs.code } : {}),
        ...(bachs.status !== null ? { p_error_status: bachs.status } : {}),
        ...(bachs.message !== null ? { p_error_message: bachs.message } : {}) }, settled,
      { timeoutMs: OPERATOR_WRITE_TIMEOUT_MS })
      return { state: 'failed', bachs }
    }
    throw error
  }
  // Pending: Bachs accepted it, which tells the student their money is on its way. Final: paid or failed.
  await call(deps.rpc, 'record_refund_result', { p_refund_id: refund.refund_id,
    p_outcome: answer.status === 'pending' ? 'accepted' : answer.status, p_provider_refund_id: answer.refundId,
    p_manual_reference: null, p_actor: options.actor }, settled, { timeoutMs: OPERATOR_WRITE_TIMEOUT_MS })
  return { state: answer.status, providerRefundId: answer.refundId }
}

/** A stable request id for retrying one failed refund, so repeating refund-retry replays instead of refunding twice. */
export function retryRequestId(failedRefundId: string): string {
  const hex = createHash('sha256').update(`campusintell:refund-retry:${failedRefundId}`, 'utf8').digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export type RetryPlan =
  | { state: 'nothing-to-retry' | 'not-found' }
  | { state: 'resend'; refund: PendingRefund }
  // Routed by hand: never sent to Bachs; a person pays it and records it.
  | { state: 'by-hand'; refund: PendingRefund; reason: string | null }
  | { state: 'renew'; failed: { id: string; refundClass: string; requestedAt: string; reason: string; requestId: string;
      paymentId: string; method: string; bachs: BachsRefusal; byHandAllowed: boolean } }

/** What refund-retry should do for an order: resend a pending refund (same key), or re-request a failed one for the same
 *  payment. Each payment carries a plan refund and an excess refund separately; the most recent unfinished one is retried
 *  (a later refund of the same payment and kind replaces an earlier failed one). A failed card refund may be renewed by
 *  hand only when Bachs refused it (400) or accepted it and then failed it, as route_refund decides. */
export async function planRefundRetry(rpc: PaymentRpc, orderId: string): Promise<RetryPlan> {
  const { order } = await readOrder(rpc, orderId)
  if (order === null) return { state: 'not-found' }
  const newestFirst = [...order.refunds].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const seen = new Set<string>()
  const current = newestFirst.filter(refund => {
    const kind = `${refund.payment_id}:${refund.refund_class === 'excess'}`
    if (seen.has(kind)) return false
    seen.add(kind)
    return true
  })
  const latest = current.find(refund => refund.status !== 'refunded')
  if (latest === undefined) return { state: 'nothing-to-retry' }
  const payment = order.payments.find(item => item.id === latest.payment_id)
  if (payment === undefined) return { state: 'nothing-to-retry' }
  if (latest.status === 'failed') {
    const bachs: BachsRefusal = { status: latest.provider_error_status ?? null, code: latest.provider_error_code ?? null,
      message: latest.provider_error_message ?? null }
    return { state: 'renew', failed: { id: latest.id, refundClass: latest.refund_class, requestedAt: latest.requested_at,
      reason: latest.reason, requestId: retryRequestId(latest.id), paymentId: latest.payment_id, method: payment.method,
      bachs, byHandAllowed: payment.method === 'card' && (bachs.status === 400 || (latest.provider_refund_id ?? null) !== null) } }
  }
  const refund = pendingRefund.parse({ state: 'refund-pending', refund_id: latest.id,
    order_id: order.id, payment_id: latest.payment_id, refund_class: latest.refund_class, amount_kobo: latest.amount_kobo,
    payment_amount_kobo: payment.amount_kobo, currency: payment.currency,
    method: payment.method, provider: payment.provider, provider_payment_id: payment.provider_payment_id,
    idempotency_key: latest.request_id, refund_status: 'pending' })
  if (latest.route === 'by-hand') return { state: 'by-hand', refund, reason: latest.by_hand_reason ?? null }
  return { state: 'resend', refund }
}
