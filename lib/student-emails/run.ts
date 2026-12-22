// lib/student-emails/run.ts — One run of the student payment emails: queue what is due (rendered once, frozen in the
// database), then lease and send queued emails one at a time within the run's budget. Payments are only read; nothing
// here can change a payment, a grant or a check, and a failure here never reaches them.
import 'server-only'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { call } from '@/lib/payments/rpc'
import type { PaymentRpc } from '@/lib/payments/rpc'
import { withPaymentTimeout } from '@/lib/payments/timeouts'
import { studentEmailSnapshot } from './content'
import { emailOrigin, renderStudentEmail } from './render'
import { STUDENT_EMAIL_SEND_TIMEOUT_MS, sendStudentEmail } from './send'
import type { ClaimedEmail, SendOutcome } from './send'

export const STUDENT_EMAILS_PER_RUN = 40
export const STUDENT_EMAILS_DUE_LIMIT = 20
// Resend allows 10 requests a second for the whole team; one student email starts at most every 250 ms.
export const SEND_SPACING_MS = 250
const QUEUE_BUDGET_MS = 15_000
const DUE_TIMEOUT_MS = 3_000
const RPC_TIMEOUT_MS = 2_000
// Room to claim, send and record one email: a send never starts without it.
export const SEND_SLOT_MS = RPC_TIMEOUT_MS + STUDENT_EMAIL_SEND_TIMEOUT_MS + RPC_TIMEOUT_MS
// Two uncertain answers in a row: Resend is unwell, so the rest wait for the next run.
const UNCERTAIN_IN_A_ROW = 2

const queued = z.object({ state: z.enum(['queued', 'changed']) })
const claimed = z.array(z.object({ email_id: z.string().uuid(), idempotency_key: z.string().regex(/^[0-9a-f-]{36}:\d{1,6}$/),
  recipient: z.string().min(3).max(254), subject: z.string().min(1).max(200), body_text: z.string().min(1),
  body_html: z.string().min(1) }).strict())
const finished = z.object({ state: z.enum(['sent', 'retry', 'refused', 'lease-lost']) })

export type StudentEmailRun = { state: 'done' | 'not-configured' | 'deferred' | 'stopped'; queued: number;
  skipped: number; sent: number; failed: number; stop?: string }
export type StudentEmailDeps = { rpc: PaymentRpc; apiKey: string | null; origin: string; fetch?: typeof fetch;
  now?: () => number; sleep?: (ms: number) => Promise<void> }

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** Queue due emails and send queued ones until the deadline. Without the key nothing is queued or sent. */
export async function runStudentEmails(deps: StudentEmailDeps, deadline: number): Promise<StudentEmailRun> {
  const now = deps.now ?? Date.now
  const sleep = deps.sleep ?? wait
  const result: StudentEmailRun = { state: 'done', queued: 0, skipped: 0, sent: 0, failed: 0 }
  // Without a key an email queued now could only go out late, so nothing is queued.
  if (deps.apiKey === null) return { ...result, state: 'not-configured' }
  const apiKey = deps.apiKey
  const origin = emailOrigin(deps.origin)
  if (now() + SEND_SLOT_MS > deadline) return { ...result, state: 'deferred' }
  return withPaymentTimeout(async signal => {
    const rpc: PaymentRpc = (fn, args, options) => {
      signal.throwIfAborted()
      return deps.rpc(fn, args, { ...options, signal: options?.signal ? AbortSignal.any([signal, options.signal]) : signal })
    }
    const queueUntil = Math.min(now() + QUEUE_BUDGET_MS, deadline - SEND_SLOT_MS)
    const due = await call(rpc, 'due_student_emails', { p_limit: STUDENT_EMAILS_DUE_LIMIT }, z.array(z.unknown()),
      { timeoutMs: DUE_TIMEOUT_MS })
    for (const item of due) {
      if (now() + RPC_TIMEOUT_MS > queueUntil) break
      const snapshot = studentEmailSnapshot.safeParse(item)
      // One unreadable snapshot never holds up the others; it is never queued, so nothing unchecked is sent.
      if (!snapshot.success) { result.skipped += 1; continue }
      const email = renderStudentEmail(snapshot.data, origin)
      const answer = await call(rpc, 'queue_student_email', { p_snapshot: snapshot.data, p_subject: email.subject,
        p_text: email.text, p_html: email.html }, queued, { timeoutMs: RPC_TIMEOUT_MS })
      if (answer.state === 'queued') result.queued += 1
    }

    const lease = randomUUID()
    let lastStart = Number.NEGATIVE_INFINITY
    let uncertainInARow = 0
    while (result.sent + result.failed < STUDENT_EMAILS_PER_RUN) {
      const gap = lastStart + SEND_SPACING_MS - now()
      if (gap > 0) await sleep(gap)
      if (now() + SEND_SLOT_MS > deadline) break
      const [email] = await call(rpc, 'claim_student_email', { p_lease_token: lease }, claimed,
        { timeoutMs: RPC_TIMEOUT_MS }) as ClaimedEmail[]
      if (email === undefined) break
      lastStart = now()
      signal.throwIfAborted()
      const answer: SendOutcome = await sendStudentEmail(apiKey, email, deps.fetch ?? fetch, signal)
      signal.throwIfAborted()
      const completion = await call(rpc, 'finish_student_email', answer.outcome === 'sent'
        ? { p_email_id: email.email_id, p_lease_token: lease, p_outcome: 'sent', p_provider_email_id: answer.providerEmailId }
        : { p_email_id: email.email_id, p_lease_token: lease, p_outcome: answer.outcome, p_error: answer.error },
      finished, { timeoutMs: RPC_TIMEOUT_MS })
      if (answer.outcome === 'sent' && completion.state === 'sent') { result.sent += 1; uncertainInARow = 0; continue }
      result.failed += 1
      if (answer.outcome === 'sent') continue
      uncertainInARow = answer.outcome === 'uncertain' ? uncertainInARow + 1 : 0
      if (answer.stop || uncertainInARow >= UNCERTAIN_IN_A_ROW) {
        return { ...result, state: 'stopped', stop: answer.stop ? answer.error : 'uncertain' }
      }
    }
    return result
  }, Math.max(1, deadline - now()))
}
