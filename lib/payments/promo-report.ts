// Anonymous weekly reports. Only the allowlisted snapshot is rendered; queued text is sent verbatim on every retry.
import 'server-only'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { CONTACT_EMAIL } from '@/lib/contact'
import { naira, planName } from '@/lib/entitlements/presentation'
import { call } from './rpc'
import type { PaymentRpc } from './rpc'
import { PaymentTimeoutError, withPaymentTimeout } from './timeouts'

const RESEND_EMAILS = 'https://api.resend.com/emails'
const FROM = 'CampusIntell <no-reply@auth.campusintell.com>'
const RESEND_KEY = /^re_[A-Za-z0-9_-]{8,200}$/
const RESEND_ERROR_NAME = /^[a-z_]{1,40}$/
const RPC_TIMEOUT_MS = 1_000
export const PROMO_REPORT_SEND_TIMEOUT_MS = 2_000
const SEND_SLOT_MS = RPC_TIMEOUT_MS * 2 + PROMO_REPORT_SEND_TIMEOUT_MS
export const PROMO_REPORTS_PER_RUN = 5
const DAY_MS = 86_400_000
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value =>
  Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().startsWith(value))
const count = z.number().int().nonnegative().safe()
const payment = z.object({ day, plan: z.enum(['standard_semester', 'standard_session', 'plus_semester', 'plus_session']),
  amount_kobo: count }).strict()
// Strict objects refuse accidental identity fields rather than silently accepting them. No times or ids are needed.
const contentSchema = z.object({ code: z.string().regex(/^[A-Z0-9]{3,32}$/),
  department: z.string().min(1).max(120).regex(/^[\p{L}\p{N} &()'’.,/-]+$/u).nullable(),
  week_start: day, started_on: day, first_report: z.boolean(), week_count: count, total_count: count,
  week_discount_kobo: count, total_discount_kobo: count, earlier_refunded: count, earlier_removed: count,
  payments: z.array(payment) }).strict()
export type PromoReportContent = z.infer<typeof contentSchema>
const candidate = z.object({ code: z.string(), recipient: z.string().email(), week_start: day,
  previous_report_id: z.string().uuid().nullable(), counted_use_ids: z.array(count), content: contentSchema }).strict()
const queued = z.object({ state: z.enum(['queued', 'changed']) })
const claimed = z.array(z.object({ report_id: z.string().uuid(), recipient: z.string().email(), subject: z.string(),
  body: z.string() }).strict())
const finished = z.object({ state: z.enum(['sent', 'retry', 'lease-lost']) })
const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short' })
const longDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' })
const month = (style: 'short' | 'long') => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', month: style })

function range(start: Date, end: Date, style: 'short' | 'long'): string {
  const startYear = start.getUTCFullYear()
  const endYear = end.getUTCFullYear()
  const startMonth = month(style).format(start)
  const endMonth = month(style).format(end)
  return startYear === endYear && startMonth === endMonth
    ? `${start.getUTCDate()}–${end.getUTCDate()} ${endMonth} ${endYear}`
    : `${start.getUTCDate()} ${startMonth} ${startYear} – ${end.getUTCDate()} ${endMonth} ${endYear}`
}

function paymentLine(row: z.infer<typeof payment>): string {
  const tier = row.plan.startsWith('plus_') ? 'plus' : 'standard'
  const period = row.plan.endsWith('_session') ? 'session' : 'semester'
  return `${shortDate.format(new Date(`${row.day}T12:00:00Z`))}, ${planName(tier, period)}, ${naira(row.amount_kobo)}`
}

/** The association's plain-text report, rendered before queue insertion from anonymous, date-only database values. */
export function promoReportEmail(input: PromoReportContent): { subject: string; text: string } {
  const c = contentSchema.parse(input)
  const start = new Date(`${c.week_start}T12:00:00Z`)
  const end = new Date(start.getTime() + 6 * DAY_MS)
  const since = longDate.format(new Date(`${c.started_on}T12:00:00Z`))
  const students = c.department === null ? 'students' : `${c.department} students`
  const thisWeek = c.week_count === 0 ? `no ${students}`
    : `${c.week_count} ${c.department === null ? '' : `${c.department} `}${c.week_count === 1 ? 'student' : 'students'}`
  const lines = [`${c.code} weekly report`, range(start, end, 'long'), '',
    `This week: ${thisWeek} paid with ${c.code}.`,
    `Total so far: ${c.total_count} ${c.total_count === 1 ? 'student' : 'students'}, since ${c.code} started on ${since}.`,
    `Discount given: ${naira(c.week_discount_kobo)} this week, ${naira(c.total_discount_kobo)} in total.`]
  if (c.earlier_refunded > 0) lines.push(c.earlier_refunded === 1
    ? '1 earlier payment was refunded, so it no longer counts.'
    : `${c.earlier_refunded} earlier payments were refunded, so they no longer count.`)
  if (c.earlier_removed > 0) lines.push(c.earlier_removed === 1
    ? '1 earlier payment was removed from the count.' : `${c.earlier_removed} earlier payments were removed from the count.`)
  if (c.payments.length > 0) {
    lines.push('', c.first_report ? `Payments since ${since}` : 'Payments this week', ...c.payments.map(paymentLine))
  }
  lines.push('', 'Replies to this email reach the CampusIntell team.', '')
  return { subject: `${c.code} weekly report: ${range(start, end, 'short')}`, text: lines.join('\n') }
}

/** Reports need only the existing sending key: recipients come exclusively from the database. */
export function readPromoReportKey(env: Readonly<Record<string, string | undefined>> = process.env): string | null {
  const key = env.PAYMENT_ALERTS_RESEND_KEY ?? ''
  return RESEND_KEY.test(key) ? key : null
}

async function sendOne(key: string, report: z.infer<typeof claimed>[number], send: typeof fetch,
  parent: AbortSignal): Promise<{ sent: true } | { sent: false; error: string }> {
  try {
    return await withPaymentTimeout(async signal => {
      const response = await send(RESEND_EMAILS, { method: 'POST', cache: 'no-store', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': report.report_id },
        body: JSON.stringify({ from: FROM, reply_to: CONTACT_EMAIL, to: [report.recipient], subject: report.subject,
          text: report.body }) })
      if (response.ok) return { sent: true } as const
      const data: unknown = await response.json().catch(() => null)
      const error = z.object({ name: z.string().regex(RESEND_ERROR_NAME) }).safeParse(data)
      return { sent: false, error: `http-${response.status}${error.success ? `:${error.data.name}` : ''}` } as const
    }, PROMO_REPORT_SEND_TIMEOUT_MS, parent)
  } catch (error) {
    return { sent: false, error: error instanceof PaymentTimeoutError ? 'timeout' : 'network' }
  }
}

export type PromoReportRun = { state: 'sent' | 'not-configured' | 'deferred'; queued: number; sent: number; failed: number }
export type PromoReportDeps = { rpc: PaymentRpc; apiKey: string | null; fetch?: typeof fetch; now?: () => number }

/** Queue only the latest due week, then lease and send frozen reports within an absolute deadline. Every RPC, send and
 * response-body read is cancellable; the outer timeout also bounds transports that ignore cancellation. */
export async function sendPromoReports(deps: PromoReportDeps, deadline: number): Promise<PromoReportRun> {
  const now = deps.now ?? Date.now
  const result: PromoReportRun = { state: 'sent', queued: 0, sent: 0, failed: 0 }
  if (now() >= deadline) return { ...result, state: 'deferred' }
  return withPaymentTimeout(async signal => {
    const rpc: PaymentRpc = (fn, args, options) => {
      signal.throwIfAborted()
      return deps.rpc(fn, args, { ...options, signal: options?.signal ? AbortSignal.any([signal, options.signal]) : signal })
    }
    const snapshots = await call(rpc, 'due_promo_reports', { p_limit: PROMO_REPORTS_PER_RUN }, z.array(candidate),
      { timeoutMs: RPC_TIMEOUT_MS })
    for (const snapshot of snapshots) {
      if (now() + RPC_TIMEOUT_MS > deadline) break
      const email = promoReportEmail(snapshot.content)
      const answer = await call(rpc, 'queue_promo_report', { p_snapshot: snapshot, p_subject: email.subject, p_body: email.text },
        queued, { timeoutMs: RPC_TIMEOUT_MS })
      if (answer.state === 'queued') result.queued += 1
    }
    // Without a key, snapshots still queue and remain visible to ops; no report is leased or attempted.
    if (deps.apiKey === null) return { ...result, state: 'not-configured' }
    const lease = randomUUID()
    while (result.sent + result.failed < PROMO_REPORTS_PER_RUN && now() + SEND_SLOT_MS <= deadline) {
      const [report] = await call(rpc, 'claim_promo_report', { p_lease_token: lease }, claimed, { timeoutMs: RPC_TIMEOUT_MS })
      if (report === undefined) break
      // A slow claim or exhausted deadline must not admit a send. The lease will expire before the next cron.
      if (now() + PROMO_REPORT_SEND_TIMEOUT_MS + RPC_TIMEOUT_MS > deadline) break
      signal.throwIfAborted()
      const answer = await sendOne(deps.apiKey, report, deps.fetch ?? fetch, signal)
      signal.throwIfAborted()
      const completion = await call(rpc, 'finish_promo_report', { p_report_id: report.report_id, p_lease_token: lease,
        p_sent: answer.sent, ...(answer.sent ? {} : { p_error: answer.error }) }, finished, { timeoutMs: RPC_TIMEOUT_MS })
      if (completion.state === 'sent') result.sent += 1
      else result.failed += 1
    }
    return result
  }, Math.max(1, deadline - now()))
}
