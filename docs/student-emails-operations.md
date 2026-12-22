# Student payment emails operations

Two kinds of email go to students about their paid plan, from `CampusIntell <hello@campusintell.com>` with
`Reply-To: hello@campusintell.com` (EST's rule, 11 Dec 2026: student emails come from the support address), each as
plain text and simple HTML (no images, style sheets, tracking pixels or click tracking). Refund alerts and promo
reports to the team keep `no-reply@auth.campusintell.com`.

| Email | When | Subject |
| --- | --- | --- |
| Confirmation | Within minutes of a paid order getting its plan, once per order | You’re subscribed: Standard · Semester |
| 7-day reminder | 09:00 Lagos, 7 days before the plan's last day (may go until 20:00, 3 days before) | Your plan’s last day is Mon, 8 Mar 2027 |
| Day-before reminder | 09:00 Lagos the day before the last day (may go until 20:00 that day) | Tomorrow is the last day of your plan |

The confirmation repeats the receipt (plan, amount paid, paid time, payment reference) with the student's courses and
the plan's dates, a View receipt button and a Go to Dashboard link. The reminders name the plan and its last day, say
what stays free, and link to Plan & Access and the Dashboard. No email has a price to pay or a buying line. The code is
in `lib/student-emails/`; the database side is `supabase/migrations/20261221120000_student_payment_emails.sql`.

## Who gets what

- **Confirmations**: orders paid after confirmations were first switched on (`starts_from`, which never moves). There
  is no backfill. A confirmation not sent within 48 hours of payment is dropped as `late`.
- **Reminders**: every paid plan, whenever it was paid. A Semester plan's reminders are for its semester's last day; a
  Session plan's are for its Second Semester's last day, and there are none while that semester is still to be entered.
  None goes out within 48 hours of the payment, or when other full access (another plan, free access, a support grant,
  a seven-day trial or tester access) runs on past the plan's end. When the last day moves (a department extension), a
  queued reminder for the old day is dropped as `end-moved` and a corrected one goes for the new day.
- **Never**: a refunded or not-paid order, a revoked plan, a deleted account or one with a deletion job, or an address
  that is not confirmed. An email queued for an address the account no longer has is dropped as `address-changed`, and
  one goes to the new address instead.
- Reminders are sent between 08:00 and 20:00 Lagos only. Confirmations go at any hour.

## Setup

No new setting. The run uses what is already there:

| Name | Use here |
| --- | --- |
| `PAYMENT_ALERTS_RESEND_KEY` | The sending key. Without a valid key nothing is queued or sent (the run answers `not-configured`), as on the test site. `PAYMENT_ALERTS_TO` is not needed. |
| `CRON_SECRET` | Vercel Cron's bearer secret for `GET /api/student-emails`, shared with the reconcile and the AI practice cleanup. |
| `NEXT_PUBLIC_SITE_URL` | The address the links use (`/access/receipts/<order>`, `/access`, `/dashboard`). |

`vercel.json` runs `/api/student-emails` every five minutes (`*/5 * * * *`), like the reconcile, which needs Vercel
Pro. Vercel Cron does not retry and may run twice; the queue makes a repeat harmless.

In Resend, before switching either kind on:

- **Verify `campusintell.com` as a sending domain.** The sender is on the main domain, not on `auth.campusintell.com`,
  which only the team alerts and Auth use. Add only the records Resend asks for and leave the existing MX records for
  `hello@campusintell.com` as they are. Until it is verified Resend refuses every student email (403); the run records
  `not-taken` with `http-403:validation_error`, stops, and retries later. Nothing is sent twice and payments are not
  affected, but a confirmation still unsent 48 hours after payment, or a reminder past its window, is dropped.
- **Let the key send from it.** If `PAYMENT_ALERTS_RESEND_KEY` is limited to one domain, add `campusintell.com` or the
  alerts and reports keep working while every student email is refused.
- **Keep open and click tracking off** for `campusintell.com`. These emails must not carry tracking.

**Release order.** Apply the migration before the app. Until the database has it, the route answers 503 and nothing
else changes; payments never depend on it. Both kinds start off after the migration.

## Operator commands

In `scripts/entitlements/ops.cjs`, with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` set. Changes need
`--actor` and `--reason` and are audited (`student-email.settings`).

```sh
# Switch on (or off). The first switch-on of confirmations records starts_from.
node scripts/entitlements/ops.cjs student-emails-switch --project production --kind confirmations --state on \
  --actor <name> --reason 'Confirmations go live'
node scripts/entitlements/ops.cjs student-emails-switch --project production --kind reminders --state on \
  --actor <name> --reason 'Reminders go live'
# Pause both: queued emails wait, and payments made during a pause (within 48 hours) are confirmed after it.
node scripts/entitlements/ops.cjs student-emails-switch --project production --kind all --state off \
  --actor <name> --reason 'Pause'
# The daily cap: emails whose first attempt starts on one Lagos day. 50 on Resend's paid plan.
node scripts/entitlements/ops.cjs student-emails-switch --project production --daily-cap 50 \
  --actor <name> --reason 'Cap'
# Status: the settings, today's count, waiting and held emails, and the last 7 days (or one order, or up to 90 days).
node scripts/entitlements/ops.cjs student-emails --project production [--order <uuid>] [--days 30]
```

The status shows kinds, order ids, dates, attempts, Resend's email id and short error codes. It never shows a
student's address, name, subject or email text.

## How a run works

Each run reads the emails due now (up to 20; confirmations first), renders each one, and queues it only if the
database still gives exactly the same snapshot under an email-only lock. The recipient, subject, plain text and HTML
are frozen together when queued and sent unchanged on every attempt. Queueing stops after 15 seconds.

Then queued emails are leased one at a time (a two-minute lease, `FOR UPDATE SKIP LOCKED`) and sent: at most 40 a run,
starts at least 250 ms apart, and no send starts with less than 9 seconds left of the run's 50 seconds. Each database
call has a two-second timeout (three for the due read) and each send five seconds, including its answer. Just before
the lease, the reasons above are checked again; an email that must never go is cancelled, and one that may go later
(paused, outside reminder hours, or over the daily cap) waits.

| Resend answers | Recorded as | Next |
| --- | --- | --- |
| 2xx | sent, with Resend's id | Done |
| 400, 422 | refused | Cancelled (`refused`); check the code in the status |
| 401, 403, 404, 405, 429 | not taken | Retried later under a fresh key; the run stops (key, quota or rate limit) |
| 409, 5xx, timeout, network | uncertain | Retried later under the same key; two in a row stop the run |

Retries wait five minutes per attempt, up to an hour. The Resend `Idempotency-Key` is `<email id>:<key version>`. The
version goes up only after an answer that proves Resend did not take the email, and never once any attempt was
uncertain, so an email Resend may have taken is never sent again under a new key. A lease that runs out without an
answer counts as uncertain.

**Held emails.** Resend keeps idempotency keys for 24 hours. An uncertain email not confirmed within 23 hours is held
(`delivery-unknown`) and never resent automatically. Look it up in Resend by its time and recipient, privately. If
it was delivered, nothing more is needed; if not, the student can be told by support. A held email stays in the status
until the 90-day purge.

## Retention and deletion

Rows in `private.student_emails` (address, first name in the text, plan, amount, payment reference and dates) are
removed 90 days after they were queued by the daily `campusintell-student-email-purge` (03:37 UTC), and at once when
the account is deleted (`on delete cascade`). Payment records are not touched. Copies at Resend follow Resend's own
retention; see `docs/account-deletion-operations.md`.

## Test site and previews

The test site has no sending key, so nothing is queued or sent there, and no cron needs to run. To see the emails,
call `renderStudentEmail` (`lib/student-emails/render.ts`) with example snapshots only (never a real student's data):
it needs no database and calls no one. `lib/student-emails/render.test.cjs` builds such snapshots for every variant.
