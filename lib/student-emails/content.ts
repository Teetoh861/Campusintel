// lib/student-emails/content.ts — The snapshot the database gives for one due student payment email
// (20261221120000_student_payment_emails.sql). Strict: a field the email does not show is refused, not carried.
import { z } from 'zod'
import { PLAN_PERIODS, PLAN_TIERS } from '@/lib/entitlements/contract'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const uuid = z.string().regex(UUID)
const instant = z.string().min(1).max(40).refine(value => Number.isFinite(Date.parse(value)))
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const label = z.string().min(1).max(120)
// profiles.first_name: 1-80 characters, trimmed; inner line breaks and markup are possible and are cleaned on render.
const firstName = z.string().max(200).nullable()
const plan = { tier: z.enum(PLAN_TIERS), period: z.enum(PLAN_PERIODS) }
// The address check the queue table makes.
export const EMAIL_ADDRESS = /^[^\s@,<>"()]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$/
const address = z.string().max(254).regex(EMAIL_ADDRESS)

/** The receipt's rows and the plan's dates, as Plan & Access shows them. */
export const confirmationContent = z.object({ first_name: firstName, ...plan,
  amount_kobo: z.number().int().positive().safe(), paid_at: instant, session_label: z.string().regex(/^\d{4}\/\d{4}$/),
  department: label, level: label.nullable(), first_period: label, first_ends_at: instant.nullable(),
  second_period: label.nullable(), second_starts_at: instant.nullable(), second_ends_at: instant.nullable() }).strict()

/** The plan and its end: a reminder shows nothing else. */
export const reminderContent = z.object({ first_name: firstName, ...plan, ends_at: instant }).strict()

const confirmation = z.object({ email_key: z.string(), kind: z.literal('confirmation'), order_id: uuid,
  plan_part: z.literal(1), user_id: uuid, last_day: z.null(), recipient: address, send_before: instant,
  content: confirmationContent }).strict()
const reminder = z.object({ email_key: z.string(), kind: z.enum(['ending-7d', 'ending-1d']), order_id: uuid,
  plan_part: z.union([z.literal(1), z.literal(2)]), user_id: uuid, last_day: day, recipient: address, send_before: instant,
  content: reminderContent }).strict()

export const studentEmailSnapshot = z.union([
  confirmation.refine(s => s.email_key === `confirmation:${s.order_id}`),
  reminder.refine(s => s.email_key === `${s.kind}:${s.order_id}:${s.plan_part}:${s.last_day}`),
])
export type StudentEmailSnapshot = z.infer<typeof studentEmailSnapshot>
export type ConfirmationSnapshot = z.infer<typeof confirmation>
export type ReminderSnapshot = z.infer<typeof reminder>
export type StudentEmailKind = StudentEmailSnapshot['kind']
