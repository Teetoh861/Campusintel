// lib/student-emails/send.ts — One frozen student email to Resend, and what its answer means for the queue. Only a
// status and Resend's short error name are kept: never its message, which can repeat the address.
import 'server-only'
import { z } from 'zod'
import { CONTACT_EMAIL } from '@/lib/contact'
import { PaymentTimeoutError, withPaymentTimeout } from '@/lib/payments/timeouts'

const RESEND_EMAILS = 'https://api.resend.com/emails'
/** Student emails come from the support address (EST's rule, 11 Dec 2026). Refund alerts and promo reports keep
 * their own sender, `no-reply@auth.campusintell.com`. Resend must have campusintell.com verified for it. */
export const STUDENT_EMAIL_FROM = 'CampusIntell <hello@campusintell.com>'
const RESEND_KEY = /^re_[A-Za-z0-9_-]{8,200}$/
const RESEND_ERROR_NAME = /^[a-z_]{1,40}$/
const PROVIDER_ID = /^[A-Za-z0-9_-]{1,100}$/
export const STUDENT_EMAIL_SEND_TIMEOUT_MS = 5_000

export type ClaimedEmail = { email_id: string; idempotency_key: string; recipient: string; subject: string;
  body_text: string; body_html: string }

/**
 * sent: Resend took it. refused: Resend will never take it (cancelled). not-taken: Resend definitely did not take it
 * (retried under a fresh key). uncertain: it may have (retried under the same key, held after 23 hours).
 * `stop` ends the run: the key, the quota or the rate limit will refuse the next email too.
 */
export type SendOutcome =
  | { outcome: 'sent'; providerEmailId: string | null }
  | { outcome: 'refused' | 'not-taken' | 'uncertain'; error: string; stop: boolean }

/** The sending key the payment alerts already use: no new secret. */
export function readStudentEmailKey(env: Readonly<Record<string, string | undefined>> = process.env): string | null {
  const key = env.PAYMENT_ALERTS_RESEND_KEY ?? ''
  return RESEND_KEY.test(key) ? key : null
}

function failure(status: number, name: string | null): SendOutcome {
  const error = `http-${status}${name === null ? '' : `:${name}`}`
  if (status === 400 || status === 422) return { outcome: 'refused', error, stop: false }
  if ([401, 403, 404, 405, 429].includes(status)) return { outcome: 'not-taken', error, stop: true }
  // 409 (the same key still in flight) and every server error: Resend may have taken it.
  return { outcome: 'uncertain', error, stop: false }
}

export async function sendStudentEmail(key: string, email: ClaimedEmail, send: typeof fetch, parent: AbortSignal):
  Promise<SendOutcome> {
  try {
    return await withPaymentTimeout(async signal => {
      const response = await send(RESEND_EMAILS, { method: 'POST', cache: 'no-store', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
          'Idempotency-Key': email.idempotency_key },
        body: JSON.stringify({ from: STUDENT_EMAIL_FROM, reply_to: CONTACT_EMAIL, to: [email.recipient],
          subject: email.subject, text: email.body_text, html: email.body_html }) })
      const data: unknown = await response.json().catch(() => null)
      if (response.ok) {
        const id = z.object({ id: z.string().regex(PROVIDER_ID) }).safeParse(data)
        return { outcome: 'sent', providerEmailId: id.success ? id.data.id : null } as const
      }
      const name = z.object({ name: z.string().regex(RESEND_ERROR_NAME) }).safeParse(data)
      return failure(response.status, name.success ? name.data.name : null)
    }, STUDENT_EMAIL_SEND_TIMEOUT_MS, parent)
  } catch (error) {
    if (parent.aborted) throw parent.reason
    return { outcome: 'uncertain', error: error instanceof PaymentTimeoutError ? 'timeout' : 'network', stop: false }
  }
}
