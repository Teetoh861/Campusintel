# Payments operations

Every ops command requires `--project test` or `--project production`. The URL must be exactly
`https://znwluaiylogqapansuht.supabase.co` for test or `https://ckhkrognfftrqsjtablr.supabase.co` for
production. A missing or mismatched target is refused before reading the key or sending a request; local URLs
are refused. Every result names the project. Examples below use production unless they explicitly name test.

How plan payments run, how to set them up, and what support does when something goes wrong. The database rules are
in `supabase/migrations/20261102190000_payments.sql` (part 1); the server and Bachs connection are in `lib/payments/`
and `app/api/payments/` (part 2a). Screens come in part 3; Campus Bot enforcement in part 2b.

## How a payment flows

1. The confirm screen posts a form to `POST /api/payments/checkout` with a plan key, the profile revision it showed,
   a request id, a return path and any promo code the page applied. The server never reads an amount from the client.
2. `create_payment_order` checks the session, sales, the course selection and the semester, and copies the price and
   allowances onto the order, less a valid promo code's discount (see Promo codes). The server then creates a Bachs checkout for that order (our order id is the checkout
   reference and the idempotency key) and answers `303` to Bachs' hosted page. A double tap gets the same order and
   link.
3. Bachs sends the student back to `/access/checkout/return?order=<id>`. The page ignores every Bachs query parameter
   and reads `GET /api/payments/orders/<id>`, which answers from our database only and, while the order is still
   confirming, asks Bachs at most once per order per 10 seconds.
4. Bachs posts signed events to `POST /api/payments/webhooks/bachs`. The server checks the signature, stores the
   event once, asks Bachs for the checkout again, and fulfils.
5. Whatever the source (webhook, return page, reconcile, operator), a grant needs a Bachs-verified payment that is
   `succeeded`, `accepted` or `overpaid` on a completed checkout for this order, with the amount and currency
   checked against the order. Part 1's unique keys make every replay, retry or race produce one fulfilment.
6. A payment Bachs made on a checkout that isn't completed never gives a plan. For ten minutes it waits, while the checkout
   may still be completing; after that the scheduled check sends the order to review (`checks_stopped_for_review`).
7. A `collection.succeeded` also names its own payment. When the order already has a payment and this is another one, the
   server reads it from Bachs by its id and records it as `extra-payment`: no second plan, one alert (see Duplicates).

Bachs adds its processing fee on top of the price, so a student who pays what Bachs asked for pays more than the
order amount. That is not an overpayment. Less than the order is `amount-mismatch` (no grant). More than Bachs asked for
is granted and flagged `overpaid`: Bachs reports it as `overpaid` (or an `accepted` overpayment), and the excess is what
was paid above Bachs' requested amount. A bank-transfer excess is refunded separately; a reported card excess goes
through Bachs support (see Overpayments). Card, bank transfer and OPay are the only payment methods; card payments are
paused from 18 December 2026 (`CHECKOUT_METHODS` in lib/payments/bachs.ts), so new checkouts offer bank transfer, and
OPay while the site's OPay switch is on (see OPay at checkout). A student who picks OPay approves the payment in OPay,
so the amount is always exact. Card payments made before the pause are still read and refunded as below.

## Setup

Environment variables (names only; set values in the hosting dashboard, never in git or chat):

| Name | What |
| --- | --- |
| `BACHS_API_KEY` | `sk_sandbox_…` for the sandbox, `sk_live_…` for real money. A live key is allowed only with `VERCEL_ENV=production` and the live Supabase URL (`ckhkrognfftrqsjtablr`). Production builds for the test site, previews and local builds sell nothing with a live key; only the internal log records why. |
| `BACHS_WEBHOOK_SECRET` | The signing secret of the Bachs webhook endpoint. |
| `BACHS_WEBHOOK_SECRET_PREVIOUS` | The previous secret, only while a rotation overlaps. Remove it afterwards. |
| `CRON_SECRET` | Bearer secret for `GET /api/payments/reconcile`, at least 32 random bytes (`openssl rand -hex 32`). Shared with the AI practice cleanup. |
| `ENTITLEMENT_CLAIM_HASH_KEYS` | Already set for the Discovery Pass. Refund commands use it for the refund identity hash. |
| `PAYMENTS_PROVIDER` | Local development and tests only: `fake`. Refused anywhere that is not a verified local environment. |
| `PAYMENT_ALERTS_RESEND_KEY` | A Resend API key with sending access only, for the team's alerts (see Refund alerts and Payment alerts). Without it, or without `PAYMENT_ALERTS_TO`, nothing is sent and the alerts wait in `payments-health`. A malformed value is refused the same way and never logged. |
| `PAYMENT_ALERTS_TO` | The team inbox for those alerts: one address, or up to five separated by commas. |

Without a valid key and at least one webhook secret, nothing is sold (the checkout answers "unavailable").

Payment confirmations and plan-ending reminders to students use the same `PAYMENT_ALERTS_RESEND_KEY` and
`CRON_SECRET` on their own schedule (`/api/student-emails`), and only read payments: see
`docs/student-emails-operations.md`.

In the Bachs Developer Portal:

1. Add a webhook endpoint `https://campusintell.com/api/payments/webhooks/bachs` subscribed to `checkout.completed`,
   `checkout.expired`, `collection.succeeded`, `collection.failed`, `collection.underpaid`, `refund.created`,
   `refund.paid` and `refund.failed`. Copy its signing secret into `BACHS_WEBHOOK_SECRET`.
2. Check that the account has the `NGN_CARD`, `NGN_BANK_TRANSFER` and `NGN_OPAY` corridors (Supported payment methods).
   OPay also has a switch in Bachs, **Pay with OPay**, in Settings > Checkouts. It must be on before `opay-switch
   --state on`: while it is off, Bachs offers bank transfer only, even though our pages would name OPay. To start or stop
   OPay, use our own switch (see OPay at checkout).
3. Rotating the secret: rotate in Bachs (the old secret keeps signing for 24 hours), put the new value in
   `BACHS_WEBHOOK_SECRET` and the old one in `BACHS_WEBHOOK_SECRET_PREVIOUS`, deploy, then remove the previous one
   after the overlap.

The CSP allows forms to redirect to `https://checkout.bachs.io` and nowhere else. Bachs' docs show that origin for
hosted checkouts; if the sandbox hands out a different checkout origin, the checkout is refused rather than
redirected, and the CSP entry needs the owner's decision.

Reconciliation runs every five minutes, which needs Vercel Pro (see Reconcile schedule below).

Opening sales: `open-sales --project production` below. Sales stay closed until then.

## Reconcile schedule

`GET /api/payments/reconcile` (cron bearer) runs **every five minutes** (`*/5 * * * *` in `vercel.json`). That needs
Vercel Pro: the free plan rejects any cron more frequent than daily. The webhook and the return page settle almost
every payment; the run catches the rest. There are no continuation runs; each run is bounded as below.

Due orders are claimed in batches of 50. Ten slots of every batch go to the due checks that have waited longest (since
their due time, or since their first failed check while they back off), so new orders can never starve an overdue
check. The other 40 go to open orders newest first (the most likely to have just been paid), then everything else by
due time, with atomic `FOR UPDATE SKIP LOCKED` claims and a 60-second lease. Cron and `reconcile-now --project production` use the same claims: overlapping runs cannot check the same order. A completion must
carry the current, unexpired lease token. A lost, timed-out or unstarted check keeps its due time and becomes
claimable when its lease ends.

No new check starts after 40 seconds. Each database call has a three-second timeout; each Bachs verification read has
a four-second timeout, including reading the body. The run has a separate 55-second cancellation deadline, leaving
time before the route's 60-second limit. The operator's `reconcile-now --project production` follows these same bounds.

Open orders are first due two minutes after creation and back off through 2, 5, 10 and 30 minutes, then hourly.
Orders beyond the 48-hour reconciliation window are checked once more, then expire. Ended orders back off up to
48 hours. A late check that becomes due is retained across day 14: it gets that final check, then stops. Completed check
results are recorded on the order. A failed check (Bachs unavailable, a timeout, a database error) is recorded too
(`last_check_result`) and retried after 5, then 15, then every 60 minutes, without advancing the normal schedule; the
order stays counted as overdue from when it first became due. A permanent refusal (a checkout Bachs doesn't know, an
answer that can't be this order's, or a payment on a checkout that isn't completed) stops checks and lists the order under `checks_stopped_for_review`; check it in the
Bachs dashboard and use `payment-fulfil --project production --provider-ref` if a payment exists, so late checks can finish.
`payments-health --project production` reports `checks_overdue_6h`, the number of orders due (or failing) for more than six hours; investigate
a nonzero count rather than assuming the schedule drained the queue.

After the checks, the same run queues an alert for each new payment that needs a person (see Payment alerts), then sends
the alerts that are due (see Refund alerts): up to ten a run, in their own slot of at most 10 seconds, starting no later
than 50 seconds after the run began. A failure there never fails the run, and a failure to queue never stops the sending.
The run's answer has `payment_cases` with how many it queued.

## Operator commands

All in `scripts/entitlements/ops.cjs`, with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` set. Every change
needs `--actor <name> --reason <text>` and is audited by the database. Nothing prints an email, card or bank detail.
Commands that ask Bachs reuse the server code and run with the TypeScript loader, with `BACHS_API_KEY` set (and
`VERCEL_ENV=production` and the live Supabase URL for a live key):

```
node -r ./lib/auth/test-loader.cjs scripts/entitlements/ops.cjs <command> --project production ...
```

| Command | Does |
| --- | --- |
| `payment-status --project production --order <uuid>` or `--user <uuid>` | Orders, events, payments, refunds and grants. |
| `payments-health --project production` | Orders pending over 30 minutes, orders needing support (mismatch, duplicate, unfulfilled, refund failed, any flag except `overpaid`), bank-transfer and OPay overpayments whose excess is not yet refunded (`overpaid_excess_due`), card overpayments to raise with Bachs (`card_excess_contact_bachs_support`: contact Bachs support; a payment already refunded in full is not listed), pending refunds, refunds a person must act on (`refunds_need_person`: card refunds routed by hand, and refused or failed refunds not yet renewed, with Bachs' status, code and words), alerts not yet sent (`alerts_unsent`), orders due or failing for more than 6 hours (`checks_overdue_6h`), orders whose checks stopped for review (`checks_stopped_for_review`), paid grants still unbound after 7 days. |
| `payments-unmatched --project production [--state open\|closed]` | Payments at Bachs that our records don't account for (see Unmatched payments): the open cases, oldest first, or the 50 closed last. Shows whether the daily check is on and the last day it completed. |
| `payments-unmatched-close --project production --case <uuid> --as matched\|returned\|returned-by-bachs\|nothing-due --actor --reason [--manual-reference <transfer ref> --account-last4 <4 digits>]` | Closes one case, once. `returned` needs our transfer reference and the account's last four digits; nothing else takes them. |
| `payment-verify --project production --order <uuid> --actor --reason` | Asks Bachs now and fulfils if it confirms the payment. The normal fix. Asks Bachs. |
| `payment-fulfil --project production --order <uuid> --provider-ref <checkout id> --actor --reason` | The same, for an order whose checkout id we never stored. Bachs must still confirm a payment whose checkout reference is this order. Asks Bachs. |
| `refund --project production --order <uuid> --class standard\|our-fault\|duplicate\|excess --actor --reason [--requested-at <ISO>] [--payment <uuid>]` | Dry run: what the database would decide, with every count. For a card payment's first plan refund it also asks Bachs whether the card can take a refund (`card`: `bachs_will_refund` true, false or `unknown`, with what happens next). Nothing changes. |
| `refund --project production ... --request <uuid> --confirm` | Records the refund (a plan refund first revokes every grant of the order, in the same transaction), then decides its route once (`route_refund`) and refunds a card payment through Bachs with the request id as the idempotency key. If Bachs says the card can't take the payment's first refund, it is routed by hand instead and never sent (`manual-required`, `card-by-hand`, with a `refund-needs-person` alert). Asks Bachs. A bank transfer or an OPay payment is left for a manual settlement. |
| `refund --project production ... --request <uuid> --confirm --manual-reference <transfer ref> --account-last4 <4 digits> --destination-confirmed` | Bank transfers and OPay only: the same, settled as a transfer you made from our bank to the account that paid. OPay also needs `--account-name-confirmed`. Refused for card payments, before anything is recorded. Re-running the same `--request` with these settles a refund recorded earlier. |
| `refund-retry --project production --order <uuid> --actor --reason [--manual-reference <ref> --account-last4 <4 digits> --destination-confirmed]` | A pending refund: sends it again with the same key. A failed refund: records a new one for the same payment, class and request time, then refunds. Repeating it never refunds twice. Asks Bachs. A refund routed by hand is never sent: it prints `by-hand` with the amount. For OPay, `--manual-reference` also needs `--account-name-confirmed`. |
| `refund-retry --project production --order <uuid> --by-hand --actor --reason [--confirm]` | A failed card refund that Bachs refused (400) or accepted and then failed: a dry run shows Bachs' answer; `--confirm` records the new refund routed by hand, never sent. Refused for anything else, such as a 409 (another refund already holds the payment). |
| `refund-retry --project production --order <uuid> --manual-reference <ref> --account-last4 <4 digits> --destination-confirmed --account-name-confirmed --approved-by owner --actor --reason [--confirm]` | A card refund routed by hand, paid from our bank: a dry run, then `--confirm` records it. Only the owner approves (`--approved-by owner`, never the `--actor`). See Card refunds paid by hand. |
| `open-sales --project production --actor --reason` / `close-sales --project production --actor --reason` | The sales switch. |
| `opay-status --project production` | Whether this site offers OPay at checkout, and when and by whom that was last changed. |
| `opay-switch --project production --state on\|off --actor --reason` | Offers OPay at checkout, or stops offering it (see OPay at checkout). |
| `promo-code --project production --code <CODE> --state on\|off --actor --reason` | Switches a promo code on or off for new orders. Orders already made keep their price. |
| `promo-uses --project production --code <CODE>` | A promo code's setting and its paid uses, for the report (see Promo codes). |
| `promo-report-to --project production --code <CODE> --to <address>[,<address>]\|none --actor --reason` | Replaces the whole weekly-report recipient list (up to five addresses). `none` stops reports. |
| `promo-report-exclude --project production --order <uuid> --actor --reason` | Permanently leaves an in-house test payment out of report counts. The order must have a recorded promo use. Repeating it changes nothing. |
| `reconcile-now --project production` | A bounded reconcile run now. Asks Bachs. |
| `campus-bot-model --project production --model <name> --weight <n> --actor --reason` | A model's price weight (Haiku = 1). Pending owner approval. |
| `campus-bot-cap --project production --step writing\|check\|explain\|explain-check\|chat [--read <n>] [--written <n>] --actor --reason` | Per-request token caps. Pending owner approval. `explain`, `explain-check` and `chat` are Explain, its check and Ask Campus Bot ([Campus Bot Explain and Ask](campus-bot-explain-ask.md)). |
| `campus-bot-writer --project production --model <name> --actor --reason` | The model that writes Campus Bot sets (Haiku at launch). Each request records the model and weights it is charged at, so a change applies to new sets only. |
| `campus-bot-refill --project production --user <uuid> --actor --reason` | Gives one student fresh Campus Bot limits: new session and week windows start at their next request. Nothing is deleted. |
| `campus-bot-refill --project production --everyone --confirm --actor --reason` | The same for every student. |
| `ai-limits --project production [--daily <n>] [--paid-reserve <n>] [--undelivered-per-day <n>] --actor --reason` | The platform's newly written Campus Bot sets per UTC day, uploads and topic quizzes together (2,000 from `20261117110000`; raise it as paying students grow), how many of them only paying students may use (150), and each student's undelivered tries per day (10). Unnamed settings stay as they are. |
| `campus-bot-feature --project production --feature explain\|ask\|topic-sets\|course-chat --state on\|off --actor --reason` | Switches Explain, Ask Campus Bot, topic sets or the Campus Bot page's course chats on or off for every student. All four are off until the human review signs off ([Campus Bot Explain and Ask](campus-bot-explain-ask.md)); course chats also stay off until the privacy policy is live. |
| `campus-bot-reply-limits --project production [--pass-explanations <n>] [--pass-messages <n>] [--daily-explanations <n>] [--daily-messages <n>] [--undelivered-per-day <n>] --actor --reason` | A free pass's explanations (5) and messages (10), the platform's explanations (3,000) and messages (10,000) per UTC day, and each student's undelivered replies per day (20). |
| `campus-bot-checker --project production --model <name> --actor --reason` | The model that checks explanations on calculation courses (Sonnet at launch), charged at the writer's weight. |
| `campus-bot-set-checker --project production --model <name> --actor --reason` | The model that checks a "Quiz me on this topic" set on a calculation course (Sonnet at launch). Explain's checker is set separately (`campus-bot-checker --project production`). |
| `campus-bot-course --project production --course <course key> --calculation on\|off --actor --reason` | Puts a course on or off the calculation list. Putting it on removes its explanations that were never checked. |
| `campus-bot-clear-explanations --project production --course <course key> --confirm --actor --reason` | Removes every saved explanation of a course; each is written again the next time a student asks for it. |
| `campus-bot-status --project production` | Explain and Ask settings, caps, models, the calculation list, today's requests and what is saved. |
| `campus-bot-explanations --project production --course <course key> [--limit <n>]` | Saved explanations of a course with their questions, newest first, for review. |

`--requested-at` is when the student asked (default now). It must lie between the payment and now. The 48-hour window
is judged at that time; use is counted from the payment until the refund is processed, so use after asking counts.

There is no manual-evidence fulfilment, by decision: a plan is granted only on a payment Bachs confirms.
`payment-fulfil --project production --manual-evidence` is refused.

## OPay at checkout

Each site has its own OPay switch (`opay_enabled` in `private.payment_policy`, `20261223140000_opay_switch.sql`). It is
off until an operator switches it on, on the test site and on production alike.

```
node scripts/entitlements/ops.cjs opay-status --project test
node scripts/entitlements/ops.cjs opay-switch --project test --state on --actor <name> --reason "<why>"
node scripts/entitlements/ops.cjs opay-switch --project test --state off --actor <name> --reason "<why>"
```

- **On**: new checkouts offer bank transfer and OPay, and Plan & Access says "Pay by bank transfer or OPay."
- **Off**, or when the switch can't be read: new checkouts offer bank transfer only, and Plan & Access doesn't mention
  OPay. If it can't be read, the server log says `payments: OPay switch not read`.
- A change applies to the next checkout and the next page load, with no deploy. Payment terms read the same either way.
- **A checkout already open keeps the ways to pay it was opened with** until it expires (`checkout_minutes`, 60 by
  default). After switching off, a student can still pay with OPay on a page they opened before, and going back to the
  same plan opens that page again. Those payments are confirmed, and refunded, like any other OPay payment.
- Every change is in `private.entitlement_events` (`payment.opay-on`, `payment.opay-off`) with the operator, the time and
  the reason. Repeating the current state records nothing.
- Before switching on, check that **Pay with OPay** is on in the Bachs account for that site (Settings > Checkouts).

## Campus Bot limits

Paid plans and Early Access fund Campus Bot sets by tokens, not by a number of sets. A paid plan funds only during the
semester it is bound to (never in the slack after it, and a Session plan's second half only in the Second Semester).
A student with free access (Early Access, claimed on the site) gets Standard limits. With a paid plan, the higher limits apply and are
never added together: paid Plus wins over Early Access Standard; equal Standard tiers keep Early Access funding.
An account with an active paid grant can use the paid platform reserve even when Early Access funds the request.
Early Access alone is unpaid for that reserve. A Discovery Pass keeps its one set, and an older seven-day trial its sets.

- **Limits**: a session (5 hours from the student's first request) and a week (7 days from the first request of that
  week), per tier in `campus_bot_tiers`. Changing a tier applies to everyone at once; a reset time a student has
  already seen never moves.
- **Cost**: tokens from the provider's own report, every prompt token as read plus 5 x every written token, times the
  model's weight (Haiku = 1). Only a delivered set is charged; failures, timeouts, flagged or unusable results cost
  nothing. A set starts only if both limits cover its worst case (60,000 for Haiku), and a started set always finishes,
  even if that takes a limit below zero. The hard source cap is 60,000 characters; `read_tokens_max` is the
  reservation estimate, not an input-token rejection limit. A rare overrun is delivered and charged from the actual
  usage report, and can leave a window below zero.
- **Platform**: 2,000 newly written sets a day across all students (uploads and topic quizzes together), of which the
  last 150 are kept for paying students; each student may have 10 undelivered tries a day (`ai-limits --project production` changes all
  three).
- **Support**: a student out of tokens can be refilled with `campus-bot-refill --project production --user <uuid>`; it starts fresh windows
  at their next request and deletes nothing. Each admission reads the latest applicable refill once and uses that
  same snapshot for both windows; a refill committed afterwards applies to the next admission. A set that finishes
  after the student's access ended is kept and charged.

Admission and `ai-limits --project production` updates take the same platform lock; an admission re-reads the policy after acquiring it,
so a queued start observes a committed daily stop. Every admission timestamp (usage reservation, generation and any
new windows) uses the final wall clock after lock waits, including waits across UTC midnight.

**Abandonment.** The database enforces `reservation_minutes >= 5`. The server bounds admission to 15 seconds,
the provider call (including its retry) to at most 120 seconds, and settlement to 30 seconds. The reservation exceeds
even admission plus two maximum provider calls plus settlement: 15 + 2 x 120 + 30 = 285 seconds < 300 seconds.
Transport cancellation and a server deadline both apply, and the server refuses an admission response with an unsafe
reservation lifetime before calling the provider. Keep this inequality when changing any timeout or adding a check step.
An abandoned result is still discarded and charged 0, including a reply arriving after abandonment; its reservation
and token-request row are released at 0. A live server finishes or times out before abandonment can run.

## Quiz me on this topic

"Quiz me on this topic" writes a new set of five questions from one notes topic: from the topic's Campus Bot area on
its notes page, or on the free pass page for the topic a pass pinned (`20261117110000_campus_bot_topic_sets.sql`).
A quiz is a Campus Bot set in every other way: the same limits, settlement and refund rule as a set from an upload.

- **Switch**: off until the human review signs off: `campus-bot-feature --project production --feature topic-sets --state on|off`. While it
  is off, no new quiz is admitted; a quiz already written still opens on its own page.
- **Who**: a student who can read the topic now (their own courses on a plan or free access, GST courses for
  anyone), or the topic a current free pass pinned. Funding is the plan's session and week windows, or the free pass's
  one set (uploads and quizzes together; its 20,000-character upload limit does not apply). Notes under 150 words
  offer no quiz.
- **Model and charge**: the writing model (`campus-bot-writer --project production`, Haiku) for every funding, at the `writing` step's caps
  (20,000 read / 8,000 written). On a calculation course (`campus-bot-course --project production --calculation on`) the set's checking model
  (`campus-bot-set-checker --project production`, Sonnet) confirms each question at the `check` step's caps (10,000 read / 3,000 written); a
  question it does not confirm is removed, and fewer than three left is no set. Each call's whole prompt stays within
  its read cap: a long topic is sent from its start as far as fits (the set records the passages it was written from),
  and a check's cited passages are shortened from their ends; a set that cannot be checked within its cap is not
  shown. The check is charged at the writer's weight (owner decision). A quiz reserves 60,000 tokens, or 85,000 with
  the check, and is charged from the provider's reports only when delivered, never past what was reserved. A
  delivered quiz on a paid course is plan use, as a set is.
- **Delivery**: a set is delivered only if the student can still read the topic (or their pass still pins it) and the
  grant that funds it is still current; otherwise it is not stored, nothing is charged and its reservation is
  released. A retry of a request is answered only after every check a new quiz passes. There is no exam block (owner
  decision).
- **Repeats**: the student's last ten questions on the topic go with the request, and a repeat is never kept.
- **Records**: `ai_usage_events.feature = 'topic_practice'`; `ai_practice_generations.source_kind = 'notes-topic'` with
  the topic's item and revision; `campus_bot_requests` rows `writing` and, on a calculation course, `check`.

## Plan use for refunds

The standard refund rules count use from the payment until the refund is processed. Exams started and practice answers
come from the attempt tables. The rest is recorded as it happens, once per order, course and item: a notes topic the
student opens, a theory answer revealed (recorded before
the answer is shown; if it cannot be recorded, the answer is not shown), a Campus Bot set delivered (kind
`campus-bot-reply`) and a Campus Bot reply delivered: an Explain explanation or a notes-chat reply (kind
`campus-bot-message`). Sets and replies are counted apart. A set is a delivered question set (from an upload or Quiz me
on this topic) or a delivered set of flashcards from the notes chat (once per request). Sets are `campus_bot_sets` against
`refund_campus_bot_replies_allowed` (0: one set ends the standard refund; reason `campus-bot`). Replies are
`campus_bot_messages` against `refund_campus_bot_messages_allowed` (10: the 11th ends it; reason
`campus-bot-messages`). A chat reply is recorded once per request and an explanation once per explanation shown, so a
retry, a reread or a saved explanation shown again never counts twice. GST courses
are never counted. `refund --project production` dry runs show every count. Ordinary student published-content reads return theory
prompts and feedback availability, with no model answers or rubrics. The theory route gets feedback through the
service-only `reveal_theory_feedback` RPC, which rechecks the published revision and course access and records
`record_plan_use` in the same transaction before returning any answer. A set or reply requested before a payment does
not count toward that payment's refund, even if delivered after the payment.

A notes topic counts as opened only once it has been on screen for 30 seconds in one visit to the course page. On
screen means 60% of the note in view, or the note filling at least 60% of the screen (so long topics on a phone count
too). The time adds up while the student stays on the page, and nothing counts while the tab is hidden. Scrolling past a topic never counts. Each topic is sent at most once per visit (one background request, which
the page does not wait for) and recorded at most once per order.

## Promo codes

`20261212120000_promo_codes.sql`. LEGACY500 takes NGN 500 off any paid plan for Accounting students, once per student
account, until an operator switches it off. It is seeded on. A code can be limited to one department (LEGACY500's is
found by the key `accounting`); a code without one applies to every student. The department is the one on the
student's own profile, read by the database, never sent by the browser.

- On the confirm screen, "Have a promo code?" opens one field. Apply reloads the page with `?code=`, and the database
  checks the code for this student and plan (`promo_code_quote`). A valid code strikes through the catalogue price,
  shows the price to pay and names the promo once, above Pay. Pay sends the code, and `create_payment_order` checks it
  again. The order's `amount_kobo` is the discounted price, so Bachs is asked for that plus its fee. The order also
  keeps the catalogue price (`list_price_kobo`), the code and the discount.
- An unknown code, one switched off, one for another department, one this account has used, or one not for this plan
  refuses the order (`promo-invalid`, `promo-ended`, `promo-not-for-department`, `promo-used`, `promo-not-for-plan`),
  and nothing is created. A student in another department reads "This code is for Accounting students." at the field;
  if Pay is ever refused for it, the page reopens at the field with the code. A checkout without a code is unchanged.
- Switching a code off stops new orders at once. An order made before keeps its price and can still be paid.
- A use is recorded when the payment is fulfilled, in `private.promo_code_uses`. It records the plan, the department and
  level the plan was granted for, the catalogue price, the discount, the amount and the time. A `paid-duplicate` or
  `amount-mismatch` payment records none. Uses can't be changed or deleted. A deleted account's link is cleared, and the
  use stays for the report.
- The return page, receipts and Plan & Access show what the student paid (NGN 3,500), with no promo line.

**The report.** `promo-uses --project production --code LEGACY500` gives the code's department, `use_count` and one row
per paid use: order id, plan, department, level, catalogue price, discount, amount, time and the order's status now, so
refunds show. A code for one department reports only uses in that department. It never includes a student id, name or
email belonging to a student. Additional keys show `report_to`, `report_last_sent` (per address), `reports_unsent`
(attempts, next try and last error), and `report_excluded_uses` (order id and each reason). The original `use_count`
and `uses` remain the support record of paid uses; the email's counts leave out the entries marked in
`report_excluded_uses`.

**Weekly association email.** `20261213200000_promo_weekly_report.sql` adds the report queue. No addresses are seeded:
after releasing the migration and application, an operator sets the team inbox first. The approved support inbox is
shown here; use another verified team inbox if needed:

```sh
node scripts/entitlements/ops.cjs promo-report-to --project production --code LEGACY500 \
  --to hello@campusintell.com --actor <name> --reason 'Check weekly reports before association handover'
```

When the association supplies its address, run the same command with `--to <association-address>`. It replaces the
whole list, so the team inbox stops receiving reports unless explicitly included, separated by a comma. Addresses
are lowercased and format-checked, with no duplicates and at most five. `--to none` stops the report. Every change
requires `--actor` and `--reason` and is audited. Removal cancels everything unsent to that address. If a send already
holds a two-minute lease, this command waits up to 125 seconds before changing the list, so removal cannot overtake
that send. A failed wait leaves the list unchanged; repeat the command. Re-adding an address does not revive cancelled
reports or resend a week already queued for it; it resumes with the next due week.

The existing five-minute reconcile job queues only the most recent week due, Monday–Sunday in Lagos, from Monday
08:00. It never creates an older backlog, and never reports a week ending before the code started. A new address gets
that week on the next run, including every counted payment through Sunday under “Payments since …”; later reports
list that week's payments. Reports continue while addresses are set, even with the code off or no payments. A pending
report stays frozen and is delivered before another week is queued for that address.

Counts use only the code's department (all students for a code without one). Refunded orders (`refunded`) are left out.
Automatic account exclusions cover only operator profiles and tester accounts (including expired/revoked ones).
A deleted operator/tester account keeps its exclusion. Everything else, such as an admin work account or an in-house
test paid from a student account, is left out with `promo-report-exclude`:

```sh
node scripts/entitlements/ops.cjs promo-report-exclude --project production --order <uuid> \
  --actor <name> --reason 'In-house checkout test'
```

This never changes the append-only use, the payment or the refund. Relative to that address's previous sent report,
an earlier counted payment now refunded or otherwise excluded lowers the total and adds an anonymous correction
line. Counts, discounts, payment dates/plans/amounts, subject and plain-text body freeze together when queued; a change
after queueing is reflected in a later report. No name, student email/id, order id, level, time of day or provider
detail enters the stored content or email. Internal use ids for comparing totals are kept separately.

The report uses the existing `PAYMENT_ALERTS_RESEND_KEY` alone, the approved sender
`CampusIntell <no-reply@auth.campusintell.com>`, and `Reply-To: hello@campusintell.com`. No new environment setting or
Vercel change is needed. Without the key, reports queue and wait without an attempt (as on the test site). The report
id is the Resend idempotency key and its stored text never changes on retry. A claim lasts two minutes; failures retry
after five minutes per attempt, capped at one hour. Before Resend's 24-hour idempotency retention ends, an unconfirmed
report is held at 23 hours with `delivery-unknown`. Check Resend privately before deciding what happened; it is never
automatically resent with an expired key. It remains visible in `promo-uses`, and later weeks can proceed from the
last confirmed sent report. This conservative hold avoids duplicate reimbursement evidence.

Reports run after refund alerts in their own cancellable six-second slot, capped at 56 seconds from request entry.
The existing checks and alert budgets and results are unchanged. The reconcile response adds `promo_reports`; a
report failure appears there as `unavailable` and never fails the checks or alerts. An exhausted slot defers work to
the next run. `reconcile-now` retains its existing checks-only behaviour.

**A department change between ordering and paying.** The price was decided when the order was made, so it stays
NGN 3,500, and paying it still grants the plan, for the new department. The order is flagged `selection-changed` and
shows in `payments-health` under `needs_support`, as for any selection changed after ordering. The code is used, and
the use is recorded with the new department, so the report leaves it out and lists it under `other_department_orders`
for support. A change before Pay is refused as `selection-changed`, and the page then checks the code again.

**Refunds.** The order amount is the discounted price. A standard refund returns NGN 3,500 and keeps the fee; an
our-fault refund returns everything paid. The code stays used: once per account, refunded or not.

**Release order.** Push the migration before the app. The app already live keeps working: `create_payment_order` gains
`p_promo_code` (default null), and its old six-argument call reaches the new function. `fulfil_payment` keeps its
arguments. The new app sends a code only when the page applied one.

## Support playbook

**Paid but no plan.** Run `payment-status --project production --user <uuid>`.

- Order `pending` or `created`: run `payment-verify --project production --order <id>`. If Bachs confirms, the plan appears at once.
- Bachs still says open: the payment has not reached Bachs (bank transfers can take a while). The daily reconcile
  and the late check pick it up for 14 days; tell the student it is being confirmed.
- Bachs cannot confirm the payment at all: wait for Bachs, or ask Bachs support to trace it, then fulfil by checkout
  id (`payment-verify --project production`, or `payment-fulfil --project production --provider-ref <checkout id>`). Never grant a plan from a screenshot, a
  receipt image or a bank transfer alert.
- Order shows no checkout id but the student has a Bachs receipt: find the checkout in the Bachs dashboard and run
  `payment-fulfil --project production --order <id> --provider-ref <checkout id>`.
- `amount-mismatch`: the student paid less than the price, or in another currency. No plan was granted. Always
  refund the payment in full with `refund --project production ... --class our-fault`, as the Payment terms promise. The class refunds the
  whole amount and does not count towards the student's refund limit.
- `unfulfilled`: paid after the semester ended or after the account was deleted. Refund it (`our-fault`).

**Refunds.**

When a student asks for a refund, reply with: "We've received your refund request and are looking at it now. Please
don't use your plan while we process it: using it before the refund is processed can mean it no longer qualifies."
Then record when they asked; that time is the `--requested-at` below.

1. Dry run first: `refund --project production --order <id> --class standard --actor <you> --reason "<ticket>" --requested-at <when the
   student asked>`. It shows the window, each use count against its allowance (`counts` and `allowed`: Campus Bot sets
   as `campus_bot_sets`, Campus Bot replies as `campus_bot_messages`, `exams_started`, `practice_answers` with theory
   reveals, `notes_topics`), and the standard refunds already used by this person.
2. If allowed, run it again with `--request <new uuid> --confirm`. Access ends immediately, before the money moves.
3. Card payments are refunded through Bachs; the refund settles when Bachs reports it (`refund.paid`). A card Bachs
   can't refund is paid by hand instead (see Card refunds paid by hand). Bank
   transfers cannot be refunded through Bachs. Open the payment in the Bachs dashboard and note the sender's account.
   Send the money from our bank to that same account, and nowhere else. Then re-run the same command with
   `--manual-reference <our transfer reference> --account-last4 <last four digits of that account>
   --destination-confirmed`. We keep only the reference and the last four digits.
   OPay payments cannot be refunded through Bachs either: see OPay refunds.
4. A refund Bachs refuses shows as `refund-failed` in `payments-health --project production`, under `refunds_need_person`
   with Bachs' status, code and words, and sends a `refund-failed` alert. Fix the cause and run `refund-retry --project production`. If Bachs
   refused it with a 400 (the card can't take it) or accepted it and then failed it, it can be paid by hand: see Card
   refunds paid by hand. A 409 `CONFLICT` means another refund already holds the payment: never pay that by hand; find
   that refund in the Bachs dashboard first.
5. A refund command that times out (operator writes allow 15 seconds) may still have been recorded, with access
   already ended. Run `payment-status --project production --order <id>` first: if the refund is there and pending, run `refund-retry --project production`; if
   it isn't, run the same `refund --project production ... --request <same uuid> --confirm` again.

Our-fault (outage, wrong content, a billing error) and duplicate refunds are allowed at any time and never count
against the student's one standard refund.

**OPay refunds.** The refund goes only to the OPay account that paid, and nowhere else.

1. Open the payment in the Bachs dashboard. If Bachs shows the paying OPay account on the payment, the refund goes only
   to that account. If it doesn't, ask the student for the number of the OPay account they paid from.
2. Before sending, check the name on that OPay account against the buyer's name Bachs shows for the payment. If they
   don't match, don't send it: ask the owner. Never copy the name into a command, a ticket or a chat.
3. Send the money from our bank to that account. Then re-run the same `refund` command with
   `--manual-reference <our transfer reference> --account-last4 <last four digits of that account>
   --destination-confirmed --account-name-confirmed`. We keep only the reference and the last four digits.

**Card refunds paid by hand.** Don't pay a card refund by hand until you can check the cardholder's name in the Bachs
dashboard. Only these are paid by hand: a card Bachs said can't take the refund before we asked
(`refund-needs-person` alert), and a renewal made with `refund-retry --by-hand --confirm`. The route is decided once:
a refund sent to Bachs is never paid by hand, and a refund routed by hand is never sent.

1. Ask the student for a bank account in the cardholder's name.
2. Check that name against the cardholder's name in the Bachs dashboard. Never copy it into a command, a ticket or a
   chat; no command prints it.
3. Only the owner approves a card refund paid by hand. The owner's written approval is kept in the same thread as the
   student's request.
4. Send the refund from our bank to that account.
5. Record it: `refund-retry --project production --order <id> --manual-reference <our transfer reference> --account-last4
   <last four digits> --destination-confirmed --account-name-confirmed --approved-by owner`, first as a dry run, then
   with `--confirm`. The `--actor` is you, never the owner.

Never refund a card from the Bachs dashboard: our record wouldn't know, and Bachs' report of it is flagged as a
conflict.

**`refund-conflict`.** Bachs reported a refund that doesn't match our record: a result for a refund routed by hand,
a different result for a refund already final, another Bachs refund id for one of ours, or a refund on our payment
without our reference. Nothing changes automatically. The order is flagged and shows in
`payments-health --project production` under `needs_support`; `payment-status --project production --order <id>` shows
the `refund.conflict` or `refund.foreign` event. Compare it with the Bachs
dashboard and decide with the owner, especially if the student may have been refunded twice.

**Refund alerts.** The reconcile run emails the team about three things, once each: `Refund failed` (Bachs refused or
failed a refund), `Refund needs a person` (a card Bachs can't refund, routed by hand) and `Refund conflict`. Each email
names the payment reference and the `payment-status` command to run, and nothing else: no name, email, amount or
Bachs' words. Each is sent with its alert id as Resend's idempotency key, so a retry within Resend's 24 hours never
sends it twice. A failed send is tried again 5 minutes later per attempt, at most hourly. Unsent alerts are listed in
`payments-health --project production` under `alerts_unsent`, with the last error; check that list if the settings are
missing or an email didn't arrive.

**Payment alerts.** The same run also emails the team once for each payment recorded without a plan, or for more than Bachs
asked for (`20261225130000_payment_case_alerts.sql`):

| Email | Recorded as | What to do |
| --- | --- | --- |
| `Paid but no plan given` | `unfulfilled` | The semester had ended or the account was deleted. Refund it (`our-fault`). |
| `Plan paid for twice` | `paid-duplicate` | Refund it (see Duplicates). |
| `Extra payment on a paid order` | `extra-payment` | Refund that payment, naming its id (see Duplicates). |
| `Overpaid` | `overpaid` | The plan was given. Return the extra (see Overpayments). |
| `Wrong amount paid` | `amount-mismatch` | Less than the price, or another currency. Refund it in full (`our-fault`). |

They follow the refund alerts' rules: the payment reference and the `payment-status` command, sent once, retried the same
way, and listed under `alerts_unsent` until sent. The run finds these payments by reading what is already recorded, so
nothing is added where a payment is confirmed, and the email arrives at the next run (five minutes). Only payments
recorded after the migration are emailed. Older ones are listed by `payments-health --project production` only.

The app and the migration can be released, or the app rolled back, in either order. An older app is only ever given refund
alerts; payment alerts wait in `alerts_unsent`. Until the database has the migration, or if queueing fails, the run logs
`payments: payment cases not queued`, answers `payment_cases` as `unavailable`, and still checks orders, adds plans and
sends refund alerts.

**Unmatched payments.** A daily check will compare Bachs' payments with our records and list each one we can't account for
as a case (`20261226055628_payments_unmatched.sql`). **It is off**: the check itself isn't released yet, so
`payments-unmatched --project production` answers `daily_check: off` with no cases. The check never records a payment or
gives a plan.

| Case | What it means |
| --- | --- |
| `no-order` | Money that names no order of ours. |
| `not-recorded` | Money that names one of our orders, but we have no record of that payment. |
| `amount-changed` | A payment we recorded, for which Bachs now shows more (`recorded_kobo` is what we had). |
| `stuck` | A payment Bachs has been processing for over a day. |
| `unknown-status` | Bachs gave a status we don't know. |

Look the payment up in the Bachs dashboard by its `provider_payment_id`, settle it, then close the case with
`payments-unmatched-close`:

- `--as matched`: our records now hold the payment. The list shows `recorded_now: true`; until then it is refused
  (`not-recorded`).
- `--as returned`: we sent the money back. Send it only to the account Bachs shows as the sender, then give our transfer
  reference and that account's last four digits.
- `--as returned-by-bachs`: Bachs sent it back itself.
- `--as nothing-due`: there is nothing to return, such as our own test, or a payment that never completed.

Every closing needs `--actor` and `--reason`. Never put a name, an email address or an account number in the reason: an
email address or a number of seven digits or more is refused. Closing a case again the same way changes nothing
(`unchanged`); another way is refused (`already-closed`). A closed case can't be reopened. If Bachs later shows a different
amount for the same payment, that is a new case.

**What to give Bachs in a dispute.** The payment reference (the order id's first ten letters and digits, in capitals),
Bachs' own payment and refund ids from `payment-status --project production`, and the dates. Never the student's email or bank details, and never the
cardholder's name.

**What a refund returns.** A standard refund returns the plan price: Bachs' processing fee isn't refunded (Payment
terms). Our-fault and duplicate refunds return everything the student paid, fee included. Every refund subtracts an
excess already refunded. A card refund of less than the whole payment asks Bachs for that amount; a whole payment is
left to Bachs, which refunds its full remaining balance.

**Overpayments.** A bank-transfer or OPay payment above what Bachs asked for (the price and its processing fee) is granted as
usual and listed in `payments-health --project production` under `overpaid_excess_due` until the excess, or a plan
refund that returned it, has been paid. Refund it with `refund --project production --order <id> --class excess --request <uuid>
--confirm`, at any time: it returns only the amount above what Bachs asked for, never counts toward the student's one
standard refund, and changes no access. Send it by bank transfer to the account that paid, as in step 3 above (for OPay,
as in OPay refunds).

**Payments before the fee fix (migration 20261212110000).** Orders paid from 1 Dec 2026 until that release carry an
`overpaid` flag for Bachs' fee alone. Nothing acts on it: a payment Bachs reports as `succeeded` never has an excess. A
genuine overpayment recorded before that release has no requested amount, so its excess is counted from the order price
and includes the fee; refunding that excess returns the fee too.

**Card excess goes through Bachs support.** Cards are charged the order amount plus Bachs' fee. If Bachs reports
a card excess, contact Bachs support; do not issue an `excess` refund. Both the command and database refuse it before
recording anything. This preserves the card's one Bachs refund for a standard or our-fault plan refund.

**Settle the excess first.** A bank-transfer or OPay plan refund is refused while an excess refund is pending or failed
(`excess-unsettled`), without recording a plan refund or revoking access. Settle a pending excess, or run
`refund-retry --project production` on a failed excess and settle it, before requesting the plan refund. The plan refund then returns only
the payment less the settled excess (and, for a standard refund, less the fee). A plan refund attempted while the excess is pending can be re-run with the same
request id once the excess has settled; keep the student's original `--requested-at` for a standard refund.

**Duplicates.** Two payments for the same semester: the second order becomes `paid-duplicate` (no second grant) and
shows in `payments-health --project production`. Refund it the same day with `refund --project production --order <id> --class duplicate --request <uuid>
--confirm`. A second payment on the same order is recorded as `extra-payment` when its `collection.succeeded` arrives,
flags the order and emails the team; refund that payment the same way, adding `--payment <payment id>` from
`payment-status --project production`. It is recorded only after Bachs confirms it by its own id and it names this order.
If it can't be recorded (another order's reference, an amount or method we can't read, or a payment Bachs doesn't know),
the server log says `payments: second payment needs review` with the reason and the order id, and nothing changes.

**`promo-reused`.** A student opened two promo orders, paid one, had it refunded, then paid the other. The second
payment is granted, because the student paid what we asked, and the order is flagged `promo-reused` with no second
use. It shows in `payments-health --project production` under `needs_support` and in `promo-uses` under
`reused_orders`. Decide with the owner; nothing happens automatically.
