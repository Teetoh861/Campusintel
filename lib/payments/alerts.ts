// lib/payments/alerts.ts — Payment and refund alerts for the team. A refund alert is queued by the database in the same
// transaction as the refund event (20261213100000). A payment that gave no plan or was overpaid is queued by the 5-minute
// reconcile job, which reads what is already recorded (20261225130000), so nothing is added where payments are recorded.
// The same job then sends them all here, by email through Resend's API.
// Each send carries the alert's id as Resend's Idempotency-Key (Resend keeps a key for 24 hours), so a retry after a lost
// answer never sends the same alert twice. An alert names its kind, the payment reference and the command to run:
// never a name, email, amount, bank detail or Bachs' words. Without both settings nothing is sent and the alerts wait,
// listed by payments-health.
import 'server-only'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { paymentReference } from '@/lib/entitlements/presentation'
import { call } from './rpc'
import type { AlertSettings } from './config'
import type { PaymentRpc } from './rpc'
import { PAYMENT_DATABASE_TIMEOUT_MS } from './timeouts'

const RESEND_EMAILS = 'https://api.resend.com/emails'
// The approved transactional sender (docs/transactional-email-release.md).
const FROM = 'CampusIntell <no-reply@auth.campusintell.com>'
export const ALERT_SEND_TIMEOUT_MS = 5_000
export const ALERTS_PER_RUN = 10
const RESEND_ERROR_NAME = /^[a-z_]{1,40}$/

const ALERT_KINDS = ['refund-failed', 'refund-needs-person', 'refund-conflict', 'payment-unfulfilled', 'payment-duplicate',
  'payment-extra', 'payment-overpaid', 'payment-amount-mismatch'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
const claimed = z.array(z.object({ alert_id: z.string().uuid(), kind: z.enum(ALERT_KINDS), order_id: z.string().uuid(),
  refund_id: z.string().uuid().nullable(), attempts: z.number().int() }))
const finished = z.object({ state: z.string() }).passthrough()
const queuedCases = z.number().int().nonnegative()

const SUBJECT: Record<AlertKind, string> = {
  'refund-failed': 'Refund failed',
  'refund-needs-person': 'Refund needs a person',
  'refund-conflict': 'Refund conflict',
  'payment-unfulfilled': 'Paid but no plan given',
  'payment-duplicate': 'Plan paid for twice',
  'payment-extra': 'Extra payment on a paid order',
  'payment-overpaid': 'Overpaid',
  'payment-amount-mismatch': 'Wrong amount paid',
}
const LINE: Record<AlertKind, string> = {
  'refund-failed': 'Bachs refused or failed a refund.',
  'refund-needs-person': 'Bachs can’t refund this card. The refund needs paying by hand, with the owner’s approval.',
  'refund-conflict': 'Bachs reported a refund that doesn’t match our record. Nothing was changed.',
  'payment-unfulfilled': 'This payment came after the semester ended or the account was deleted. It needs refunding.',
  'payment-duplicate': 'This semester already had a plan from another order. This payment needs refunding.',
  'payment-extra': 'This order was already paid. The extra payment needs refunding.',
  'payment-overpaid': 'The plan was given, but more was paid than the checkout asked for. The extra needs returning.',
  'payment-amount-mismatch': 'Less than the plan price was paid, or another currency, so no plan was given. It needs refunding in full.',
}

/** The email for one alert: the same text every time it is tried, as Resend's idempotency key requires. */
export function alertEmail(alert: { kind: AlertKind; order_id: string }, project: AlertSettings['project']):
  { subject: string; text: string } {
  const command = `node -r ./lib/auth/test-loader.cjs scripts/entitlements/ops.cjs payment-status --project ${
    project ?? '<project>'} --order ${alert.order_id}`
  return { subject: `${SUBJECT[alert.kind]}: payment ${paymentReference(alert.order_id)}`,
    text: `${LINE[alert.kind]} Check it with:\n\n${command}\n` }
}

/** One send: true once Resend has taken it; otherwise a short code (timeout, network, or the HTTP status and Resend's
 *  error name), never its message. */
async function sendOne(settings: AlertSettings, alert: { alert_id: string; kind: AlertKind; order_id: string },
  send: typeof fetch): Promise<{ sent: true } | { sent: false; error: string }> {
  const { subject, text } = alertEmail(alert, settings.project)
  let response: Response
  try {
    response = await send(RESEND_EMAILS, { method: 'POST', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(ALERT_SEND_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json',
        'Idempotency-Key': alert.alert_id },
      body: JSON.stringify({ from: FROM, to: settings.to, subject, text }) })
  } catch (error) {
    return { sent: false, error: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network' }
  }
  if (response.ok) return { sent: true }
  const body = await response.json().catch(() => null) as Record<string, unknown> | null
  const name = body !== null && typeof body.name === 'string' && RESEND_ERROR_NAME.test(body.name) ? body.name : null
  return { sent: false, error: name === null ? `http-${response.status}` : `http-${response.status}:${name}` }
}

export type CaseAlertRun = { state: 'queued'; queued: number } | { state: 'deferred' | 'unavailable' }

/** Queue an alert for each recorded payment that gave no plan or was overpaid and has none yet: one short database call
 *  inside the alerts' slot, whether or not this deployment can send. It never throws: a failure, or a database without
 *  20261225130000, is logged and the run goes on; the cases wait for the next one. */
export async function queuePaymentCaseAlerts(deps: { rpc: PaymentRpc; now?: () => number }, deadline: number):
  Promise<CaseAlertRun> {
  if ((deps.now ?? Date.now)() + PAYMENT_DATABASE_TIMEOUT_MS > deadline) return { state: 'deferred' }
  try {
    return { state: 'queued', queued: await call(deps.rpc, 'queue_payment_case_alerts', {}, queuedCases) }
  } catch (error) {
    console.error('payments: payment cases not queued', error instanceof Error ? error.name : 'unknown')
    return { state: 'unavailable' }
  }
}

/** paymentCases: also claim the payment kinds, by naming every kind this app can read. Only for a run whose cases were
 *  queued, which shows the database has that claim. Without it the claim is the one every database has, and it returns
 *  refund alerts only. */
export type AlertDeps = { rpc: PaymentRpc; settings: AlertSettings | null; fetch?: typeof fetch; now?: () => number;
  paymentCases?: boolean }
export type AlertRun = { state: 'sent' | 'not-configured'; sent: number; failed: number }

/** Send due alerts until none is left, ten are done, or a send could not finish before the deadline. Each is claimed
 *  alone (a 2-minute lease), sent, then marked sent or failed (tried again after 5 minutes per attempt, at most 1 hour). */
export async function sendPaymentAlerts(deps: AlertDeps, deadline: number): Promise<AlertRun> {
  if (deps.settings === null) return { state: 'not-configured', sent: 0, failed: 0 }
  const now = deps.now ?? Date.now
  const send = deps.fetch ?? fetch
  const lease = randomUUID()
  let sent = 0
  let failed = 0
  while (sent + failed < ALERTS_PER_RUN && now() + ALERT_SEND_TIMEOUT_MS <= deadline) {
    const [alert] = await call(deps.rpc, 'claim_payment_alerts', { p_limit: 1, p_lease_token: lease,
      ...(deps.paymentCases ? { p_kinds: [...ALERT_KINDS] } : {}) }, claimed)
    if (alert === undefined) break
    const result = await sendOne(deps.settings, alert, send)
    await call(deps.rpc, 'finish_payment_alert', { p_alert_id: alert.alert_id, p_lease_token: lease, p_sent: result.sent,
      ...(result.sent ? {} : { p_error: result.error }) }, finished)
    if (result.sent) sent += 1
    else failed += 1
  }
  return { state: 'sent', sent, failed }
}
