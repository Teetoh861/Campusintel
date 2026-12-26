// lib/payments/bachs.ts — Bachs adapter: plain fetch and node:crypto, no SDK (docs.bachs.io, read 2 November 2026).
// Checkout: POST /v1/checkout-sessions priced from our order (never the client) as an exact NGN decimal string,
// bank transfer and, while the site's switch is on, OPay, our order id as the reference (unique for good on Bachs' side)
// and in metadata, and an Idempotency-Key tied to the order, so a retry or a double tap gets the same session. Verify:
// GET the session; a second payment on an order, which its session doesn't name, by GET /v1/payments/{id}. The session,
// both webhooks, the payment read and the payments list all give a payment the same id (sandbox, 26 December 2026).
// Refund: POST /v1/refunds, one per payment; bank transfers and OPay cannot be refunded there. Before a card's first
// refund, GET /v1/payments/{id} says whether it can take one: only its is_refundable is read, and the rest of that body
// (cardholder, customer and account details) is dropped unread. Error messages carry Bachs' error_code only: response
// bodies can hold customer details and are never logged. A refusal's reason (detail) is cleaned and kept with the refund.
import 'server-only'
import { decimalToKobo, koboToDecimal } from './money'
import { parseEventEnvelope, ProviderRejectedError, ProviderUnavailableError, safeProviderMessage } from './provider'
import type { CheckoutRequest, CheckoutSnapshot, CreatedCheckout, PaymentMethod, PaymentProvider, PaymentSnapshot,
  ProviderPayment, RefundRequest, RefundSnapshot, WebhookCheck } from './provider'
import { CANCELLED_PARAM, CANCELLED_VALUE } from './paths'
import { SIGNATURE_HEADER, verifySignature } from './signature'
import { bachsCheckoutOrigin } from './checkout-origin.cjs'

export { BACHS_CHECKOUT_ORIGIN } from './checkout-origin.cjs'
const LIVE_API = 'https://api.bachs.io'
const SANDBOX_API = 'https://sandbox-api.bachs.io'
const OPAQUE_ID = /^[A-Za-z0-9_.:-]{1,128}$/
// The webhook must answer within Bachs' 10 seconds, so its verification read is short; writes may take longer.
const TIMEOUTS = { read: 4_000, checkout: 8_000, refund: 10_000 }
// What every checkout offers. OPay, at the same fee, joins it only while the site's switch is on (opay_enabled,
// 20261223140000). Cards are paused (18 December 2026): Bachs can't refund naira card payments yet, and card payers land
// on an error page after their bank's code. Cards come back by adding 'NGN_CARD' here and restoring the card wording in
// lib/entitlements/presentation.ts. Card payments made before the pause are still read and refunded.
const CHECKOUT_METHODS = ['NGN_BANK_TRANSFER'] as const
const OPAY_METHOD = 'NGN_OPAY'

type Fetch = typeof fetch
export type BachsOptions = { apiKey: string; webhookSecrets: readonly string[]; fetch?: Fetch; now?: () => number }

/** The API base for a key: live keys reach production, sandbox keys the sandbox. Anything else is refused. */
export function bachsApiBase(apiKey: string): string | null {
  if (/^sk_live_[A-Za-z0-9_-]{8,}$/.test(apiKey)) return LIVE_API
  if (/^sk_sandbox_[A-Za-z0-9_-]{8,}$/.test(apiKey)) return SANDBOX_API
  return null
}

function opaque(value: unknown): string | null {
  return typeof value === 'string' && OPAQUE_ID.test(value) ? value : null
}

/** Where Bachs sends a student who cancels or abandons the checkout: the same return page, told so. */
function cancelUrlFor(returnUrl: string): string {
  const url = new URL(returnUrl)
  url.searchParams.set(CANCELLED_PARAM, CANCELLED_VALUE)
  return url.toString()
}

function rejectCheckoutAnswer(check: 'origin' | 'reference' | 'expiry' | 'id' | 'length'): never {
  throw new ProviderRejectedError(`Bachs checkout answer did not match the request: ${check}`)
}

// Bachs reports cards as CARD and other methods by corridor; a general request can come back as BANK_TRANSFER.
function methodOf(value: unknown): PaymentMethod | 'other' | null {
  if (value === null || value === undefined) return null
  if (value === 'CARD' || value === 'NGN_CARD' || value === 'USD_CARD') return 'card'
  if (value === 'NGN_BANK_TRANSFER' || value === 'BANK_TRANSFER') return 'bank_transfer'
  if (value === OPAY_METHOD) return 'opay'
  return 'other'
}

/** A Bachs payment (a session's charge, or one read by its id) reduced to what is recorded. The rest of the object holds
 *  customer and account details, and is dropped here unread. */
function paymentFrom(charge: Record<string, unknown>, sessionMethod?: unknown): ProviderPayment {
  const id = opaque(charge.payment_id)
  if (id === null) throw new ProviderRejectedError('Bachs charge without a usable id')
  const status = typeof charge.status === 'string' ? charge.status.toLowerCase() : 'unknown'
  // What arrived, not what was asked: an overpayment is granted and flagged, an underpayment is not granted.
  const received = typeof charge.amount_paid === 'string' ? charge.amount_paid : status === 'succeeded' ? charge.amount : null
  // What was asked: the charge's "Requested amount", Bachs' processing fee included (read 12 December 2026).
  // Only a payment above it is an overpayment.
  return { id, status, amountKobo: decimalToKobo(received), requestedKobo: decimalToKobo(charge.amount),
    currency: typeof charge.currency === 'string' && /^[A-Z]{3}$/.test(charge.currency) ? charge.currency : null,
    method: methodOf(charge.payment_method ?? sessionMethod),
    paidAt: typeof charge.completed_at === 'string' && !Number.isNaN(Date.parse(charge.completed_at)) ? charge.completed_at : null }
}

function refundStatus(value: unknown): RefundSnapshot['status'] {
  if (value === 'success' || value === 'paid' || value === 'succeeded') return 'refunded'
  if (value === 'failed') return 'failed'
  return 'pending'
}

export function createBachsProvider(options: BachsOptions): PaymentProvider {
  const configuredBase = bachsApiBase(options.apiKey)
  if (configuredBase === null) throw new Error('Bachs configuration unavailable')
  const base: string = configuredBase
  const checkoutOrigin = bachsCheckoutOrigin(options.apiKey)
  const send = options.fetch ?? fetch
  const now = options.now ?? Date.now

  async function request(method: 'GET' | 'POST', path: string, timeoutMs: number,
    body?: Record<string, unknown>, idempotencyKey?: string, signal?: AbortSignal): Promise<{ status: number; json: Record<string, unknown> }> {
    let response: Response
    try {
      response = await send(new URL(path, base), {
        method, cache: 'no-store', redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${options.apiKey}`, Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw new ProviderUnavailableError(`Bachs ${method} unavailable`)
    }
    const json = await response.json().catch(() => null) as Record<string, unknown> | null
    const code = json && typeof json.error_code === 'string' ? json.error_code.slice(0, 80) : null
    if (response.ok && json !== null) return { status: response.status, json }
    if (response.status === 408 || response.status === 429 || response.status >= 500 || code === 'IDEMPOTENCY_IN_PROGRESS') {
      throw new ProviderUnavailableError(`Bachs ${method} ${response.status}${code ? ` ${code}` : ''}`)
    }
    if (response.ok) throw new ProviderUnavailableError(`Bachs ${method} returned an unreadable body`)
    throw new ProviderRejectedError(`Bachs ${method} refused (${response.status}${code ? ` ${code}` : ''})`, code, response.status,
      safeProviderMessage(json?.detail))
  }

  function refundSnapshot(json: Record<string, unknown>): RefundSnapshot {
    const refundId = opaque(json.refund_id)
    if (refundId === null) throw new ProviderRejectedError('Bachs refund without a usable id')
    return { refundId, reference: typeof json.reference === 'string' ? json.reference : null, status: refundStatus(json.status),
      chargeId: opaque(json.charge_id) }
  }

  return {
    id: 'bachs',
    async createCheckout(input: CheckoutRequest): Promise<CreatedCheckout> {
      const minutes = Math.min(1440, Math.max(1, Math.trunc(input.expiresInMinutes)))
      const { json } = await request('POST', '/v1/checkout-sessions', TIMEOUTS.checkout, {
        pricing: { currency: input.currency, amount: koboToDecimal(input.amountKobo), price_type: 'fixed' },
        payment_method_types: input.offerOpay ? [...CHECKOUT_METHODS, OPAY_METHOD] : CHECKOUT_METHODS,
        reference: input.orderId,
        metadata: { order_id: input.orderId },
        expires_in_minutes: minutes,
        success_url: input.returnUrl,
        cancel_url: cancelUrlFor(input.returnUrl),
      }, `checkout-${input.orderId}`)
      const checkoutId = opaque(json.checkout_id)
      const checkoutUrl = typeof json.checkout_url === 'string' ? json.checkout_url : ''
      const expiresAt = typeof json.expires_at === 'string' && !Number.isNaN(Date.parse(json.expires_at)) ? json.expires_at : null
      let origin = ''
      try { origin = new URL(checkoutUrl).origin } catch { origin = '' }
      // Only Bachs' own hosted page, the one origin the CSP lets a form redirect to, for this order.
      if (checkoutId === null) rejectCheckoutAnswer('id')
      if (origin !== checkoutOrigin) rejectCheckoutAnswer('origin')
      if (checkoutUrl.length > 2048) rejectCheckoutAnswer('length')
      if (expiresAt === null) rejectCheckoutAnswer('expiry')
      if (json.reference !== input.orderId) rejectCheckoutAnswer('reference')
      return { checkoutId, checkoutUrl, expiresAt }
    },

    verifyWebhook(rawBody: string, headers: Headers): WebhookCheck {
      const check = verifySignature(headers.get(SIGNATURE_HEADER), rawBody, options.webhookSecrets, Math.floor(now() / 1000))
      if (!check.ok) return check
      const event = parseEventEnvelope(rawBody)
      return event === null ? { ok: false, reason: 'malformed' } : { ok: true, event }
    },

    async getCheckout(checkoutId: string, options?: { signal?: AbortSignal }): Promise<CheckoutSnapshot> {
      if (opaque(checkoutId) === null) throw new ProviderRejectedError('Invalid checkout id')
      const { json } = await request('GET', `/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`, TIMEOUTS.read,
        undefined, undefined, options?.signal)
      const status = typeof json.status === 'string' ? json.status.toLowerCase() : ''
      if (json.checkout_id !== checkoutId || !['open', 'completed', 'expired', 'cancelled'].includes(status)) {
        throw new ProviderRejectedError('Bachs checkout answer did not match the request')
      }
      const charge = typeof json.charge === 'object' && json.charge !== null ? json.charge as Record<string, unknown> : null
      return { checkoutId, status: status as CheckoutSnapshot['status'],
        reference: typeof json.reference === 'string' ? json.reference : null,
        payment: charge === null ? null : paymentFrom(charge, json.payment_method) }
    },

    async getPayment(paymentId: string, options?: { signal?: AbortSignal }): Promise<PaymentSnapshot> {
      if (opaque(paymentId) === null) throw new ProviderRejectedError('Invalid payment id')
      const { json } = await request('GET', `/v1/payments/${encodeURIComponent(paymentId)}`, TIMEOUTS.read,
        undefined, undefined, options?.signal)
      const payment = paymentFrom(json)
      if (payment.id !== paymentId) throw new ProviderRejectedError('Bachs payment answer did not match the request')
      return { reference: typeof json.reference === 'string' ? json.reference : null, checkoutId: opaque(json.checkout_id),
        payment }
    },

    async refund(input: RefundRequest): Promise<RefundSnapshot> {
      try {
        const { json } = await request('POST', '/v1/refunds', TIMEOUTS.refund, { charge_id: input.paymentId,
          reference: input.reference, reason: input.reason.slice(0, 500), idempotency_key: input.idempotencyKey,
          ...(input.amountKobo !== undefined ? { amount: koboToDecimal(input.amountKobo) } : {}) },
        input.idempotencyKey)
        return refundSnapshot(json)
      } catch (error) {
        // A refund this payment already carries (an earlier try whose answer was lost): read it back, ours or nothing.
        if (!(error instanceof ProviderRejectedError) || error.status !== 409) throw error
        const { json } = await request('GET', `/v1/refunds/by-charge/${encodeURIComponent(input.paymentId)}`, TIMEOUTS.read)
        const existing = refundSnapshot(json)
        // Another refund already holds this payment: kept as a 409 CONFLICT, which never opens the by-hand route.
        if (existing.reference !== input.reference) {
          throw new ProviderRejectedError('This payment already has another refund', 'CONFLICT', 409, error.detail)
        }
        return existing
      }
    },

    async getRefund(refundId: string): Promise<RefundSnapshot> {
      if (opaque(refundId) === null) throw new ProviderRejectedError('Invalid refund id')
      return refundSnapshot((await request('GET', `/v1/refunds/${encodeURIComponent(refundId)}`, TIMEOUTS.read)).json)
    },

    // True or false only when Bachs says so; any other answer, a refusal or a timeout is null (the refund goes to Bachs).
    async paymentRefundable(paymentId: string): Promise<boolean | null> {
      if (opaque(paymentId) === null) return null
      try {
        const { json } = await request('GET', `/v1/payments/${encodeURIComponent(paymentId)}`, TIMEOUTS.read)
        return typeof json.is_refundable === 'boolean' ? json.is_refundable : null
      } catch {
        return null
      }
    },
  }
}
