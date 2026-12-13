// lib/payments/alerts.ts — Refund alerts for the team (20261213100000). The database queues one alert per event in the
// same transaction as the refund event; the 5-minute reconcile job sends them here, by email through Resend's API.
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

const RESEND_EMAILS = 'https://api.resend.com/emails'
// The approved transactional sender (docs/transactional-email-release.md).
const FROM = 'CampusIntell <no-reply@auth.campusintell.com>'
export const ALERT_SEND_TIMEOUT_MS = 5_000
export const ALERTS_PER_RUN = 10
const RESEND_ERROR_NAME = /^[a-z_]{1,40}$/

const ALERT_KINDS = ['refund-failed', 'refund-needs-person', 'refund-conflict'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
const claimed = z.array(z.object({ alert_id: z.string().uuid(), kind: z.enum(ALERT_KINDS), order_id: z.string().uuid(),
  refund_id: z.string().uuid().nullable(), attempts: z.number().int() }))
const finished = z.object({ state: z.string() }).passthrough()

const SUBJECT: Record<AlertKind, string> = {
  'refund-failed': 'Refund failed',
  'refund-needs-person': 'Refund needs a person',
  'refund-conflict': 'Refund conflict',
}
const LINE: Record<AlertKind, string> = {
  'refund-failed': 'Bachs refused or failed a refund.',
  'refund-needs-person': 'Bachs can’t refund this card. The refund needs paying by hand, with the owner’s approval.',
  'refund-conflict': 'Bachs reported a refund that doesn’t match our record. Nothing was changed.',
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

export type AlertDeps = { rpc: PaymentRpc; settings: AlertSettings | null; fetch?: typeof fetch; now?: () => number }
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
    const [alert] = await call(deps.rpc, 'claim_payment_alerts', { p_limit: 1, p_lease_token: lease }, claimed)
    if (alert === undefined) break
    const result = await sendOne(deps.settings, alert, send)
    await call(deps.rpc, 'finish_payment_alert', { p_alert_id: alert.alert_id, p_lease_token: lease, p_sent: result.sent,
      ...(result.sent ? {} : { p_error: result.error }) }, finished)
    if (result.sent) sent += 1
    else failed += 1
  }
  return { state: 'sent', sent, failed }
}
