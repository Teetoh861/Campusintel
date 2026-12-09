# Admin site plan

Status: agreed product direction; PR 1 implements isolated calculators only.
Evidence base: `513b0b7d472f7e70ee43ebfd88fefaed93a554c1` on `feat/admin-site`, checked 7 December 2026.

This file is the single source of truth for this work. Every later PR prompt must
refer to `docs/admin-site/PLAN.md`. Later owner decisions update this file before
implementation. The PR numbers below are stable identifiers, not execution order.

Current authorization: save this plan and implement PR 1. No database access or
stack lifecycle commands, migrations, staging, commits, pushes or hosted changes.
Never use the linked-database option. Do not add attribution trailers. Another
agent owns the local Supabase stack. Do not wait for the Mac to charge.

Nothing may change `operator`, authentication shared with orientation, or
orientation behavior before **10 December 2026, Africa/Lagos**. The live event is
9 December. Code analysis is not evidence that a future migration is safe to run.

## 1. Current state and product scope

### Evidence and checks

| Check | Result |
| --- | --- |
| Folder, branch, base and initially clean tree | PASS: this worktree, `feat/admin-site`, identical to local `origin/develop` |
| Remote develop head during analysis | PASS: same evidence-base commit |
| Repository instructions and student-copy rules | PASS: read |
| Source, migration, current function and index inspection | PASS: static inspection |
| PRD 4.7 and 4.8 requirements | PASS: owner supplied the authoritative requirements below; no separate full PRD file located |
| CBN public NFEM page, script and feed | PASS: HTTP read after an initial sandbox DNS failure |
| Initial sandbox CBN probe | FAIL: DNS resolution; approved read-only retry succeeded |
| Anthropic Analytics, pricing, Resend receiving and Supabase MFA documentation | PASS: read during analysis |
| Hosted schema drift, SQL, RLS, concurrency and load tests | NOT RUN: no database permission |
| Browser checks at 375 and 1280 px | NOT RUN: no screens built |

Source references below use the checked commit. Recheck line numbers and current
definitions before each later implementation; do not edit historical migrations.

### Roles and every operator boundary

`profiles.role` currently allows only `student` and `operator`; the role is not
student-editable. See `supabase/migrations/20260911094005_create_profiles.sql:58-83`.
The retired shared-password login/logout handlers return 410
(`app/api/admin/login/route.ts:1-9`, `app/api/admin/logout/route.ts:1-9`).

| Current boundary | Evidence and behavior to preserve |
| --- | --- |
| Application operator authorization | `lib/operator/access.ts:17-20,30-50`: live profile role, live Auth context and render continuity |
| Admin rendering | `app/admin/page.tsx:10-18`, `app/admin/orientation/page.tsx:7-15`, `app/admin/orientation/poster/page.tsx:8-13`: dynamic, guarded rendering |
| Editor GET/POST | `app/api/admin/editor/route.ts:31-72`: independent authorization; POST checks session continuity |
| Database operator guard | `supabase/migrations/20261016110000_account_deletion_access.sql:28-36`: `private.require_live_operator()` checks a live account and the current role |
| Managed-content RPCs | `20261002100000_operator_managed_content.sql:256-452`: create, revise, review, publish, unpublish and list call the guard |
| Idempotent create / provisioning / history | `20261010100000_operator_create_intents.sql:13-19`; `20261002110000_operator_content_editor.sql:5-43`: same guard |
| Reports | `20261009100000_question_reports.sql:118-176`: list, disposition and metrics use the guard |
| Course/practice access | `20261125200000_owner_tester_access.sql:267-278`: `private.course_access_decision()` grants operator access before ordinary academic/plan checks; current course/practice helpers delegate to it |
| Published answers/rubrics | `20261112110000_study_guide_notes.sql:285-314`: `read_published_managed_content()` has an additional operator check |
| Discovery previews | `20261103100000_campus_bot_limits.sql:620-625`: operator receives the full-access branch |
| Tester accounts | `20261125200000_owner_tester_access.sql:185-194`: `admin_set_tester_access()` refuses operators |
| Account deletion | `20261016100000_account_deletion_lifecycle.sql:18-75`: operator/governed history exclusions; `read_student_context` in `20261029163000_student_request_context.sql:25` also derives eligibility from `role = 'student'` |
| Host state | `20261128100300_orientation_host.sql:2-4` guards the implementation later renamed at `20261204100300_orientation_event_projection.sql:174-179`; current wrapper is `20261206120000_orientation_test_reset.sql:12-18` |
| Host commands | `20261206170000_orientation_get_ready_5s.sql:112-115`: live operator guard |
| Orientation import | `20261128100400_orientation_import.sql:2-4`: live operator guard |
| Screen view/commands | `20261204100400_orientation_screen_controls.sql:2-27`: direct role comparison and guarded commands |
| Event staff / prize collection | `20261128100500_orientation_staff.sql:2-8`; `20261204100000_orientation_admission_codes.sql:112-119`: operator or event-specific staff membership |
| Additional orientation helper | `20261128300000_orientation_stored_standings.sql:237-247`: `orientation_operator_viewer()` independently checks session and operator role |
| Application access reason | `lib/courses/access.ts:13,40`; `lib/ai-practice/student-flow.ts:103`: preserve the operator reason / resulting behavior |
| Operational payment timeout | `lib/payments/verify.ts:55-61`: the string `operator` selects a timeout, not authority |

All SQL filenames without a prefix above are in `supabase/migrations/`.
Earlier migrations contain superseded comparisons: the original content guard
(`20261002100000:151`), trial course access (`20261017100000:197`), practice
(`20261025100000:129`), course access (`20261029100000:238`), discovery previews
(`20261021100000:366`, `20261101120000:136`), published reads
(`20261103140000:277`), orientation screen (`20261204100300:154`) and staff claim
(`20261128100500:19`). Extend the current definitions rather than reviving these.

`private.require_operator_note()` only checks actor/reason shape
(`20261017100000_trial_entitlements.sql:1096-1105`). It is not authorization.
Its operational callers depend on service-only grants. New browser operations
must derive their actor from the live dedicated account and enforce capability.

### Existing schema and function evidence

- Payments: `20261102190000_payments.sql:114-169` orders; `228-248`
  provider-verified fulfilments; `256-288` refunds; `190-213` append-only events;
  `294-320` plan-use records. Payment orders quote prices; fulfilments hold actual
  receipts. Duplicate, extra and unfulfilled verified receipts still count as cash.
- `payment_orders.paid_at` is confirmation time, whereas
  `payment_fulfilments.provider_paid_at` is the provider payment date
  (`20261102190000_payments.sql:732-741`). Do not confuse them.
- Plans: `private.plan_catalogue` (`20261102190000:59-76`),
  `public.entitlement_grants` paid snapshots (`342-362`), academic terms and
  department extensions (`20261026100000_course_selection_lock.sql:46-71`).
  `private.grant_effective_end()` (`20261102190000:370-377`) caps stored slack at
  the academic end. A Session purchase can have two grant parts.
- Reuse `lib/payments/verify.ts` and `lib/payments/refunds.ts:71-109`, including
  provider verification, idempotency, card/bank distinctions and refund assessment.
- Profiles use `first_name` (`20261007100000_student_first_name.sql:6-19`),
  `department_id`, `academic_level_id`, `academic_period_id`
  (`20260918190000_profile_reference_data.sql:164-204`), revision
  (`20261011100000_profile_optimistic_concurrency.sql:2-18`) and
  `selection_confirmed_at`. Email is in `auth.users`. The obsolete department,
  level and semester columns were dropped. Do not invent surnames or full names.
- Selection history has old/new academic IDs in `private.course_selection_events`
  (`20261026100000:76-89`, `20261125200000_owner_tester_access.sql:403-409`).
  Backfill history only where evidence establishes it.
- Reports: `public.question_reports` (`20261009100000:2-34`) holds reporter,
  course, item/revision, question/attempt reference, note, status and timestamps.
  Its existing metric (`170-185`) is reports per 1,000 attempts, not answers.
- Official attempts/answers: `20260927100000_quiz_attempt_history.sql:4-40`;
  server-run mode is `exam` or `instant`
  (`20261029120000_instant_feedback_practice.sql:3-32`). Personal generated
  practice is scored locally (`lib/ai-practice/practice-boundary.ts:1-4`).

| Actual token record | Counts and model held today | Historical limitation |
| --- | --- | --- |
| `public.ai_usage_events` | Four counts, provider/model, estimated USD, funding and quota charge; schema `20261016140000_ai_practice_uploads.sql:72-90` | Topic settlement sums writer/checker counts under the writer model (`20261125200000:1073-1106`) |
| `private.campus_bot_requests` | Per generation/step configured model, combined input, output, weighted charge; `20261103100000:94-107` | Input types are combined; not an actual-price ledger |
| `private.campus_bot_replies` | Writer/checker models, combined input/output, estimated USD and funding/window data; `20261117100000:211-252` | Input types and step costs are combined; latest chat settlement `20261124100000_campus_bot_flashcards.sql:90-102` |

The adapter already receives four separate counts
(`lib/ai-practice/anthropic.ts:30-35`). Current Ask/flashcards has one writer;
Explain and topic sets have a writer plus an optional checker; uploads have a
writer. Add no provider calls. Quota weights, plan/order token snapshots,
`campus_bot_tiers`, request caps and tester caps are limits, not measured costs.
`campus_bot_windows` holds times; refills hold reset events;
`ai_allowance_windows.total_units` is a count allowance.

### Eight-item navigation and existing implementation

An Admin sees eight items. Active items expand their sub-pages underneath.
Staff see only items allowed by the union of their assigned roles. Admins inherit
every Support, Content and Host capability.

| Item and sub-pages | Access | Existing foundation / work to add |
| --- | --- | --- |
| Overview: numbers, weekly money, plans, Needs action | Admin | Source records exist; screen and aggregates new |
| Notifications: Needs action, Updates | All work accounts, filtered by capability | No general centre; add unread state and mark all read |
| Inbox: New / Waiting on student / Done; type and assignee | Admin, Support | Contact is email/WhatsApp (`app/contact/page.tsx:16-30`); add in-app requests, replies, internal notes, conversation events and saved replies |
| Students: individual search/detail; Groups; Waitlists | Admin: all. Support: single-account lookup/detail only | Profiles/access/payments exist; directory and groups new. Groups, first-name/email lists, downloads and group emails are Admin-only |
| Content: Courses, Catalogue, Reported questions, Material requests, Upload review, Live quiz | Admin, Content; Host also Live quiz | Reuse `lib/operator`, editor/history/revision RPCs and orientation; extend in place |
| Finance: Payments; Expenses and bills | Admin | Payment/refund operations exist; financial screens, expenses/receipts/bills new |
| Statistics: Money, Customers, Campus Bot, Usage, Content quality | Admin | Most read functions, snapshots and rollups new |
| Settings: Team, Audit log, Plans and access, Campus Bot limits/models/refill everyone, sign-up rush window, notifications, email | Admin | Reuse operational RPCs; add guarded screens and consolidated audit |

Every work page has capability-scoped search, notification count, verified first
name, email where needed, and Log out. Inbox count appears only for Admin/Support.
Support lookup uses an exact email/account reference and returns one account;
there is no browsable student directory or group audience for Support.
Content sees course/material/upload request results only; Host sees quiz results
only. Do not leak forbidden data through suggestions, badges or empty-state text.

Support lands on Inbox, Content on Courses, Host on Live quiz. A multi-role member
needs a preferred landing role chosen from their assignments (see section 8).

Student detail opens relevant tabs progressively: plan/access, payments, Campus
Bot use, requests and history. Support sees operational payment/quota facts, not
business money totals, margins, token prices or aggregate Campus Bot spending.
Admin Groups include Not paid yet this semester (the reminder list), Lapsed:
missed 1 semester, and Lapsed: missed 2 or more semesters. These replace all
month-based lapse buckets. Renewed and Won back use the semester definitions in
section 2; holiday length and days since access expiry do not classify a lapse.

Tutor waitlist currently hands off to WhatsApp (`app/tutors/page.tsx:15-37`).
The legacy Early Access list exists (`20261017100000:117-138`) with joined,
excluded, duplicate and claimed state; it differs from the later claim ledger
(`20261116120000_early_access_claim.sql:56-69`). Preserve that provenance.

### PRD and differences to implement

Owner-supplied PRD 4.7 is must-have: content operators can create/edit/publish
notes, CBT, theory and rubrics without a developer or deployment; a review step
precedes publication; shared changes reach all departments; explicitly flagged
student uploads enter an editable publish/reject queue; concurrent editors are
warned; wrong publications can be unpublished or rolled back quickly.

Owner-supplied PRD 4.8 is should-have: one-tap reporting on every CBT/theory
question, reaching the content queue with question ID, course and student note.
Existing report identity/revision constraints are reused, not replaced.

Latest owner rules refine publication authority: staff may prepare and submit
all content, but **an Admin approves it before students see it**. Any Admin may
change an answer key and publish after reviewing the exact diff and entering a
reason; a second Admin is not required. This is the accepted refinement of
"operators publish" in the earlier PRD wording.

Existing restore approves/publishes an old revision
(`components/admin/OperatorWorkspace.tsx:199-217`); change it to create a new
draft. Review notes are currently optional and there is no explicit submission
state. Newly provisioned content still depends on the static course shelf
(`lib/courses/read-model.ts:196-203`). Fix these inside takeover PRs.
`ARCHITECTURE.md:5-27` is stale (claims no database); current code wins.

## 2. Statistics, SQL definitions and historical gaps

### One date, identity and precision rule

Default: **last 28 full Lagos calendar days, today excluded**. Half-open ranges
are `[s,e)` with `e <= today's Lagos date`. At `2026-12-07T23:00:00Z`, Lagos is
8 December: the default is `[2026-11-10,2026-12-08)`.

```sql
S := s::timestamp AT TIME ZONE 'Africa/Lagos';
E := e::timestamp AT TIME ZONE 'Africa/Lagos';
previous_s := s - (e - s);
previous_e := s;
-- Require 1 <= e-s <= 366 for interactive statistics.
```

Except for the semester-cohort statistics below, compare every stat with the
preceding same-length period using the same filters. Renewal statistics use an
academic semester and its observed cutoff, compared with the same elapsed week
of the previous semester, rather than a rolling 28-day purchase cohort.
Use percentage points for ratio changes. Zero denominators are null/unavailable.
Weekly buckets start Monday; weekly/monthly boundary buckets are clipped to the
selected dates. Operational queues and unread counts are live, including today.
Early Access ending uses a **14-day** look-ahead, not seven days.

Filter student statistics by the student's department/level, not all course
applicability rows. Historical selection events can establish some event-time
context. Otherwise mark older filters "current selection" or Unknown. Freeze
event-time context going forward; never infer missing academic context.
Exclude dedicated work/test accounts from student counts. Keep operational bot
cost as a separate reconciling line. Names in account lists are **first name and
email**. Aggregate functions return no names/emails.

Use integer kobo for cash and exact rational/decimal arithmetic for allocation
and token costs. Retain sub-kobo precision until display or an explicit persisted
rounding boundary. Never round each service day/token before summing.

### Canonical logical relations (proposed, not deployed)

- `receipts`: `private.payment_fulfilments f JOIN private.payment_orders o ON
  o.id=f.order_id WHERE f.provider='bachs'`; cash uses actual received amount,
  all verified outcomes, and NGN only. Other currencies are a visible incomplete
  reconciliation item, never silently included in naira totals.
- `cash_events`: positive NGN receipts at `f.provider_paid_at`, union negative
  NGN refunds where `status='refunded'` at `settled_at`. Missing old provider
  dates use `f.created_at`, explicitly marked estimated. Pending/failed refunds
  do not reduce cash. Do not count a refund again as an expense.
- `purchases`: distinct Bachs NGN orders with fulfilment `outcome='fulfilled'`.
  Fake/test receipts, manual/free access and duplicate/extra receipts do not
  create purchases. A purchase that was later refunded is still evidence that
  the person once paid; active access must respect its revocation.
- `paid_spans`: purchased grant intervals capped by effective academic ends,
  with revocation state evaluated at the reporting cutoff. Session parts form
  one cash purchase but pay for both of their academic semesters; the second
  semester does not require a second transaction to count as paid or renewed.
- `purchase_semesters`: map each qualifying purchase to the academic semesters
  it buys using its session label and first/second academic-period identities.
  A Semester plan maps to one semester; a Session plan maps to both. Do not infer
  the purchased semester from the payment's date or a grant's stored slack.
- `schedule_days`: distinct covered Lagos days per versioned purchase schedule.
  Start is inclusive; end is exclusive. Merge overlapping/adjacent spans and
  exclude uncovered gaps. A mid-day start/end covers that touched service day.
- `revenue_days`: `net_plan_basis_kobo / count(schedule_days)` for every covered
  day. Basis is the plan-price portion received, less settled plan-refund
  adjustments, floored at zero. Excess receipts/refunds are not plan revenue.
  Incomplete future calendars remain incomplete, not invented.
- `bot_steps`: canonical measured per-step observations, with frozen model,
  plan, academic context, prices and rate. Superseding an unknown observation
  with a late real report is append-only and deduplicated; do not reprice a
  valued observation.
- `students_at(E)`: confirmed real students signed up before E, with recorded
  historical facts where available. Deleted-account history is incomplete until
  the new pseudonymous facts exist; never fabricate their names or counts.
- `active_bot`: distinct students admitted to Campus Bot or served a cached
  result in P; blocked/unentitled taps alone do not qualify.

These relations describe SQL read logic. New persisted facts and rollups are
introduced only in their authorized PRs. Never loop over student getters that
reconcile access or take account locks to produce an Admin aggregate.

### Money, plans and action queues

| Metric | SQL logic | Source / recoverability |
| --- | --- | --- |
| Money in | `sum(cash_events.kobo)/100 WHERE at>=S AND at<E` | Retained verified receipts/refunds; date/currency gaps labelled |
| Money out | `sum(current_expense_revision.amount_kobo)/100 WHERE paid_on>=s AND paid_on<e` | New expenses; history only by documented manual entry |
| Profit | `money_in(P)-money_out(P)` | Cash profit; no balance or runway |
| Weekly money in/out | Same sums grouped by `date_trunc('week', at AT TIME ZONE 'Africa/Lagos')` | Partial boundary weeks labelled |
| Monthly money in/out | Same sums by Lagos month | Same cash sources |
| Running total | `sum(monthly_in-monthly_out) over(order by month rows unbounded preceding)` | Cumulative net movement since selected start; never bank balance |
| Expense categories | `sum(amount_kobo) group by category` within paid dates P | Expense revisions |
| Paying students per plan | Distinct students with verified paid coverage immediately before E; `starts_at<E AND effective_end>=E AND (revoked_at IS NULL OR revoked_at>=E)` | Purchases/grants plus historical state evidence |
| Money in per plan | Cash sum grouped by purchased `plan_key` | Includes receipts awaiting resolution, flagged separately |
| Earned in period | `sum(net_basis_kobo::numeric/service_day_count)` over covered days in P, grouped by plan | Versioned schedules; show next to Money in |
| Campus Bot cost per plan | `sum(bot_steps.cost_ngn) group by plan_at_request` | Deployment onward |
| Margin | `(earned_in_period-bot_cost)/nullif(earned_in_period,0)` | Exactly the owner's revised denominator |
| Margin target | Below 40%, within 40-60% inclusive, above 60%; null stays unavailable | Above range is not automatically bad |
| Bills due | Unpaid/unskipped instances with due date within queue cutoff | Live queue; actual payment creates expense |
| Early Access ending | Active relevant free-access grants ending within the next 14 days, excluding students already covered by paid access | Grants; live queue |
| Not paid yet this semester | Last semester's payers minus this semester's payers at the observed cutoff | Semester payment mapping and confirmed academic calendar; the reminder list, not a lapse classification |

An Anthropic bill logged as an expense is money out. Measured bot cost is used in
margin and bill checking; do not subtract it again from cash profit.

### Customers and Admin-only groups

Let B(E) be verified paying students with active paid coverage immediately before
E, C(E) confirmed students at E, and first_paid_at the first qualifying payment.

For semester metrics, T is the selected academic semester, prev(T) its immediate
predecessor in the student's applicable academic calendar, and c the observed
cutoff (today's Lagos start for current statistics, with today excluded). Let
P(t,c) be distinct students with a qualifying purchase for semester t paid before
c. This includes prepayments and Session purchases covering t; it is not a count
of transactions made during t. Fix the last-semester cohort L(T) as P(prev(T),
prev(T).end), so a changing current numerator does not change its denominator.

Use recorded semester start/end dates and applicable department extensions. All
needed semester identities, dates and the intervening sequence must be known.
If a required semester's dates are missing, its dependent figure is unavailable;
do not infer a four-month duration, use grant slack, extrapolate a start/end from
another semester or silently skip a missing semester when counting misses.

| Metric/group | SQL logic |
| --- | --- |
| Paying now | `count(distinct subject_id)` in B(E) |
| Share who pay | `count(B(E))::numeric/nullif(count(C(E)),0)` |
| Days from sign-up to first payment | `percentile_cont(0.5) within group (order by extract(epoch from(first_paid_at-signup_at))/86400)` for first payments in P; median, not average |
| Returning | Distinct purchasers in P with an earlier different qualifying order |
| Renewal cohort | L(T): distinct last-semester payers, counted once per student; a Session plan can place its student in both semester payer sets |
| Renewed into T | `L(T) intersect P(T,c)`: paid for the next semester at any time, including before it starts, during the holiday or late in it; upgrades/downgrades qualify |
| Paid again so far | `count(L(T) intersect P(T,c))::numeric/nullif(count(L(T)),0)` during T; display the semester, cutoff and "so far" |
| Final renewal share | The same cohort/share observed at T's academic end; no fixed grace deadline within the semester |
| Not paid yet this semester | `L(T) except P(T,c)`; the reminder list during T, not lapsed merely because payment is outstanding |
| Lapsed | A previously paying student has at least one whole completed academic semester without a qualifying purchase for that semester and has not since paid again; count consecutive completed missed semesters since their last paid semester |
| Missed 1 semester | Lapsed with `completed_missed_semesters=1` |
| Missed 2 or more semesters | Lapsed with `completed_missed_semesters>=2` |
| Never paid | No qualifying purchase before E; a refunded first purchase is still a past payment |
| Won back | Paid again after missing at least one whole completed academic semester; a merely late payment during an uncompleted semester does not qualify |

Only observe payments before the selected cutoff. During T, compare its paid-again
share with the previous semester at the same elapsed academic week and day, not
the previous semester's final share or the previous 28 days:

```sql
elapsed_days := current_cutoff_lagos_date - T.start_lagos_date;
comparison_cutoff := prev(T).start_lagos_date + elapsed_days;
current_share := count(L(T) intersect P(T,current_cutoff))::numeric
                 / nullif(count(L(T)),0);
previous_share := count(L(prev(T)) intersect P(prev(T),comparison_cutoff))::numeric
                  / nullif(count(L(prev(T))),0);
```

Week 1 is the first seven calendar days from the recorded semester start. Show
the current week/cutoff and both cohort sizes; compare shares in percentage
points. If the previous semester has no matching elapsed week/day or the older
semester needed for its cohort is missing, show the comparison as unavailable
rather than substituting a full-semester share. Valid current figures can remain
available when only the comparison lacks dates. The reminder list can become a
lapsed group only after the whole target semester ends unpaid. A Session plan
covering both semesters is already paid again for the second, without another
payment. Holiday prepayments and late-in-semester payments count as renewed.

Returning/won-back groups overlap intentionally. A student who has paid again is
no longer in the current lapsed list; preserve their missed-semester history for
the won-back classification. Groups, their first-name/email lists, audiences,
downloads and group email composition/sending are **Admin-only**.

### Campus Bot metrics and history

For each actual step and input/output type:

```sql
cost_usd = token_count::numeric * price_usd_per_million / 1000000;
cost_ngn = cost_usd * snapshotted_ngn_per_usd;
```

| Metric | SQL logic |
| --- | --- |
| Tokens / USD / NGN by model, feature, plan | Sum each of uncached input, cache write, cache read and output, grouped by actual model/feature/plan |
| Measured cost | Sum measured actual provider usage, including usage on failed/refused results; quota release does not erase business cost |
| Cost per active bot student | Measured student cost divided by distinct active_bot students |
| Top 5% by cost | Rank active_bot students by summed measured cost descending, subject ID tie-breaker; take `ceil(.05*N)`; PII list is Admin-only/audited |
| Free users' cost | Sum where no active paid plan was selected at request time; own line |
| Operational/test cost | Separate reconciling line, excluded from student counts |
| Five-hour limits reached | Count rows with session type and first blocked time in P, grouped by plan at first hit |
| Weekly limits reached | Same for week type |
| Cache-read share | `sum(cache_read)::numeric/nullif(sum(uncached_input+cache_write+cache_read),0)`; output excluded |
| Bill difference | Provider bill USD minus measured application USD for identical provider period/workspace/key scope |

Keep funding_source and plan_at_request separate. Early Access can win a quota
funding tie with paid Standard (`20261103160000_early_access_standard_limits.sql:1-25`).
Attribute each call once to the student's selected active paid plan (paid funding
plan if selected; otherwise highest active paid tier then latest paid order with
stable ID tie-break), or free/operations. Do not change quota funding selection.

Limits use **one row per student, type and actual window**, incremented by upsert.
Count windows first reached in P, not blocked taps or token totals. Freeze the
plan at the first hit even if the student changes plan later in that window.
Tester daily caps are not five-hour limits. Page: `Recorded from <date>`.

Older months show only what `public.ai_usage_events` holds: total tokens and
estimated dollars, labelled estimates. Total tokens add its four fields; missing
counts stay unknown, not zero. Writer/checker model attribution is unavailable;
this legacy source excludes complete Ask/Explain history. Do not manufacture
historical naira, per-model cost or full bot margins. Exact breakdowns begin at
deployment. No historical export is needed now.

### Usage and content quality

| Metric | SQL logic and gap |
| --- | --- |
| Sign-ups | Count `auth.users.created_at` / retained signup facts in P; deleted history incomplete until deployment |
| Confirmed emails | Count first email-confirmation events in P; snapshot first confirmation going forward |
| Weekly active by department | Count distinct students from authenticated study-activity days grouped by Lagos week/academic context; deployment onward, no last-login substitution |
| Exams started by course | `quiz_attempts.mode='exam' AND created_at>=S AND created_at<E` |
| Exams finished by course | `mode='exam' AND status='submitted' AND finished_at>=S AND finished_at<E` |
| Timed-out exams | Separate count with `status='timed_out'` by finished date |
| CBT reports per 1,000 answers | `1000*count(CBT reports created in P)::numeric/nullif(count(official CBT answers recorded in P),0)` with identical course/student filters |
| Theory reports per 1,000 answers | Same using explicit theory-answer-completion facts; denominator deployment onward; no answer text stored |

Count all reports, including later dismissed/resolved reports; do not pool theory
reports over a CBT-only denominator. Generated personal practice and legacy
unknown-mode attempts are separate from official exams. Preserve aggregate facts
through deletion without retaining a live identity mapping or private answers.

## 3. Proposed implementation

### Dedicated accounts, roles and shared capability map

Admin and staff work uses dedicated accounts, never student accounts. No public
staff sign-up or promotion of an existing student identity. An Admin invites an
unused dedicated email; validate its account class on every entry path. Invite
tokens are hashed, single-use, email-bound and expire in **48 hours**. Email
ownership and verified authenticator enrollment precede all work access.

Check whether existing operator identities are dedicated; if they are student
identities, invite separate Admin accounts after 10 December. Preserve old event
access until new dedicated Admins are verified; do not rewrite historical actors.
Both owner and developer have identical full Admin access and retain all current
operator capabilities. Never make every existing operator an Admin automatically.

Use additive `private.team_memberships` (account class, active state, revision,
invited_by, timestamps) and `private.team_role_assignments` with a unique
`(membership_id,role)` key for Support/Content/Host. Staff have a nonempty set of
one or more roles, chosen by an Admin. Admin authority includes all staff
capabilities. Preserve the existing profiles.role compatibility until a separately
approved migration; staff must not receive its broad operator capability.

Maintain **one versioned capability map** as the authority for page reads,
buttons, API/RPC operations, search projections, counts and notifications. UI
receives capabilities from the server; it does not invent a second map. Generate
any SQL seed artifact from the same definition with a parity check. The union of
staff assignments grants staff capabilities; it never grants an Admin capability.

Before 10 December: no existing role/guard/grant/Auth/profile/orientation changes,
no active staff membership, no MFA change and no shared instrumentation. From
10 December: bootstrap verified dedicated Admins, add narrow guards, then extend
Content and Host functions individually. Keep `orientation_staff` event-collection
membership distinct from work roles. Do not redefine operator as any staff role.

### One action pipeline

Every change follows: live capability check -> required fresh code -> validated
one-time request ID -> **one database transaction** for business change, audit and
notification/outbox -> result. Derive actor from the live session; do not accept
it from a form. Bind idempotency keys and step-up proofs to actor, capability,
target, live session and canonical payload hash. Same key/different payload conflicts. Recheck
membership under the mutation lock so removal cannot race continued access.

External email, Auth and payment providers cannot join a Postgres transaction.
The transaction records an authorized command/outbox; idempotent workers make
external calls and record outcomes in subsequent atomic transactions. Do not hold
database locks during network calls or claim cross-provider atomicity. This is
the required implementation of the pipeline, not separate ad hoc action flows.

Read disclosures also use the capability/rate-limit/audit boundary. Ordinary
conversations keep their replies, notes, assignment/status events in their own
history, rather than duplicating them into the action log.

### Two-step and work-session rules

- Authenticator codes now. Design a factor interface for Admin WebAuthn/passkeys
  only after Supabase marks the applicable feature stable; do not assume it is
  stable or change provider settings in PR 1.
- Fresh code for refunds, access changes, refills, role changes, deletions,
  downloads, group emails, template changes, answer-key changes and settings.
  Apply the same boundary to Admin approval of prepared sensitive requests and
  account-security operations. AAL2 presence alone is not a fresh action proof.
- A short-lived, single-use proof follows provider verification and is consumed
  with the operation, bound to its request/payload. Never store the code or seed.
- Work sessions challenge after 30 minutes idle and every 12 hours. Passive polls
  do not renew human activity. Apply these assurance limits to Admin work too.
- Authenticator reset is Admin-only, with fresh proof, reason and alerts. Each
  Admin maintains a verified backup method; Support can never reset a factor.
- Staff (not Admins) idle for 30 days are suspended until restored by an Admin.
  Enforce this in the guard even if the suspension job has not run. Removal
  revokes access and sessions immediately; queued authorized actions retain their
  actor and can be cancelled/reviewed explicitly, not silently reassigned.

### New storage, constraints, RLS and writers

Private tables start with RLS and direct access revoked from all API roles,
including service_role. Expose narrowly granted, validating functions with empty
search_path and a live capability check first. Service bypass of RLS does not
replace table privilege revocation. No new broad SELECT on student tables.

| Records | Constraints / who writes |
| --- | --- |
| Memberships, role assignments, invitations | Dedicated identity; email binding/48-hour expiry; unique assignments; revision; Admin only |
| Opaque principal mapping | Live account link separate from immutable financial/audit subject; unlink on approved deletion |
| Action requests, step-up proofs, approvals | Unique actor/request; payload binding, expiry/consumption; prepared requests cannot execute without authorized approval |
| Expenses / revisions | Paid date, what for, category, positive kobo, actual USD when billed USD, method, receipt or missing-receipt reason, notes, logger; Admin writes; corrections append reasoned revisions |
| Bill templates / instances | Repeat null/monthly/yearly; stable anchor; unique template/due date; actual paid amount in linked expense; Admin only |
| Receipt metadata / private objects | Bounded validated type/size/hash; opaque object names; attachment access Admin-only; retain correction history |
| Model price versions | Actual model, effective date/range and pricing context, each type's USD/million rate, source/verification; immutable used versions; Admin manages |
| FX versions | Source date/value, fetched time/hash/URL; append versions; fetch job writes |
| Bot context / step ledger | Immutable request snapshots and separate actual calls; unique source/step/observation; wrappers write |
| Limit windows reached | Unique subject/type/window; positive blocked count, first/last blocked and initial plan; admission upsert only |
| Revenue schedules / spans | Versioned plan basis and service coverage; explicit correction reason; verified payment processing / Admin correction |
| Signup/activity/answer facts | Unique source IDs; academic context; no private answer content; trusted paths only |
| Conversations/messages/events | Explicit public-to-student vs internal visibility; student owns requests; Admin/Support handle them |
| Saved replies / outbound messages | Version and unique send ID; Admin/Support authorized messages, Admin group audiences only |
| Notifications / read markers | Current capability/recipient checks; unique recipient/event; recipient updates own read state |
| Templates / template revisions / bindings | Fixed building-block enum, bounded section schema, course impact set, published pointer, immutable history; Admin writes after fresh code |
| Content workflow / upload proposals | Per-revision draft/review/approval; explicit student promotion consent; staff drafts, Admin approves |
| Rollup work | Unique source IDs; bounded worker claims/retries; job-only writes |

Expenses are one-off by default. Categories are exactly: Hosting and software;
Campus Bot (Anthropic); Payments and refunds; Marketing and ads; Staff and
contractors; Equipment and data; Other. Allow absent receipts only with a reason.
Dollar bills store actual dollars and actual naira paid; do not substitute NFEM
for the bank charge. Corrections need a reason; nothing is silently deleted.

Monthly/yearly repeats create due instances, not expenses. Clamp a 31st/29 February
occurrence to the shorter month's end while preserving its original anchor for
later occurrences. Mark paid locks/version-checks the instance and creates one
actual expense/audit/notification in a transaction. Replays return the original;
conflicting amounts return conflict. Paid corrections revise that expense.

### CBN and price snapshots

Exact public source: [CBN NFEM page](https://www.cbn.gov.ng/rates/ExchRateByCurrency.html),
[page script](https://www.cbn.gov.ng/rates/script1.js),
[JSON feed](https://www.cbn.gov.ng/api/GetAllNFEM_Rates).
Use `ratedate` and **weightedAvgRate**, not closing/buying/selling rate. The CBN
identifies this weighted average as its official daily rate.

A server-only scheduled job fetches the fixed endpoint hourly. Validate response
limits, explicit date syntax, positive decimals and duplicate/conflicting dates;
store source hash and fetch time. Retry bounded transient failures. Select the
last available published rate on/before each call's Lagos day when that day's
rate is unavailable, record its date/value and mark fallback. Never revalue old
steps after a later fetch or source correction. Missing initial data stays
unvalued with an Admin Needs action alert. No pricing/CBN network in settlements.

Price versions hold the published rate effective for the actual model/context on
the call day. Retain cache-write 5-minute/1-hour subtype metadata where reported,
displaying one cache-write total; their prices can differ. Do not enable caching,
change models or replace `lib/ai-practice/pricing.ts` in this work. That helper's
existing estimates/selection behavior stay separate. Decimal inputs are strings;
unknown model/usage/price is unavailable, never guessed as zero.

References: [published prices](https://platform.claude.com/docs/en/about-claude/pricing).
Configured price/rate examples in unit fixtures are synthetic, not current tariffs.

### Smallest Campus Bot recording change

Add service-only admission/settlement wrappers; call the existing RPCs with their
unchanged original arguments and return their exact JSON. Admission freezes the
subject/feature/plan/funding/academic context while existing locks are held.
Settlement appends each step separately using original usage plus an independent
accounting envelope for attempted/missing reports. No checker is invented.

| Original settlement path | Caller / measured steps |
| --- | --- |
| `finish_ai_practice_generation` (`20261103100000:484-573`) | `lib/ai-practice/supabase-env.ts:209-213`; upload writer |
| `finish_campus_bot_topic_set` (`20261125200000:981-1112`) | `lib/ai-practice/topic-set-server.ts:106-112`; writer/checker |
| `finish_campus_bot_explanation` (`20261117100000:858-941`) | `lib/campus-bot/server.ts:159-166`; writer/checker |
| `finish_campus_bot_chat` (`20261124100000:18-112`) | `lib/campus-bot/server.ts:201-209`; Ask/flashcards writer |

Record actual serving model, four counts, feature, student subject, plan at
request, call timestamp, price version, rate source date/value and exact USD/NGN.
Keep configured model separately if actual model is unknown. Account deletion
must not cascade-delete accounting facts. Duplicate settlements are idempotent;
late reports append observations without changing the old result. Unknown
transport/retry usage remains visible as a completeness gap. Missing finance
metadata creates pending/unvalued accounting, not a new student denial. Seed
verified metadata before activation and test this failure behavior explicitly.

Admission wrappers record actual limit windows by upsert before returning the
unchanged denial. Preserve all existing quota weights, reservations, charging,
refund-use events, source retention, prompts, caps, models and result branches.
Original function definitions/returned results and side effects are the
equivalence oracle; the only allowed additions are accounting/activity facts.

### Content takeover and versioned course templates

Reuse `lib/operator/editor-contract.ts`, `editor-server.ts`, the existing editor,
history tables/functions and `private.assert_managed_payload`. Do not build a
second CMS, scoring format or publication authority.

Versioned data defines each course-page section's stable ID, displayed name,
fixed section type, order, required/optional state, visibility and length limits.
Allowed building blocks: text, list, table, formula list, topic notes, CBT
questions, theory questions with model answers and marking guides. No raw HTML,
arbitrary JSX, scripts, SQL, dynamic validators or new scoring formats in data.

Admins can add, rename, reorder, hide and restore sections. Hiding withdraws the
section from the published rendering, never deletes its payload/history.
Template change: fresh code, expected version, preview of affected courses,
validation of their existing content, exact diff/impact acknowledgement, atomic
publication and audit. Bind the preview's affected course IDs/revisions into the
request so a stale preview cannot apply to a different set. Incompatible required
sections/length reductions stay draft until affected content is valid; never
silently truncate content or break student pages.

Every save is validated twice: the form uses the published/template version and
the database calls `private.assert_managed_payload` plus the matching versioned
section rules. The database is authoritative. Fixed validators retain CBT
question/option/correct-answer identities and theory/answer/rubric relationships.
Student pages render **published templates with published content**, preserving
entitlement and answer-reveal restrictions; new instances of supported section
types need no deployment. Adding a new building-block type still requires code.

What moves from code to versioned data:

- Section names, order, optional/required/hidden state and per-section length
  settings currently embedded in course page layout/overview/note/editor choices.
- Course-to-template binding and published template version.
- Formula/text/list/table/topic-note section arrangement and payload instances.
- A safe published route presentation record for new catalogue courses currently
  blocked by the static shelf, introduced incrementally within takeover PRs.

What stays in code: renderers, escaping/structured-content parsers, permitted
section-type enum, scoring and question formats, answer/reveal access, server
authorization, template validation limits, exam policy and attachment security.
Do not expose internal template identifiers or eligibility lists to students.

Content workflow: Draft -> In review -> Admin approved -> Published; Unpublished
is retained. Staff saves cannot publish; Admin approval must match the exact
revision/template/parent binding. An Admin's own answer-key change uses a review
screen showing exact old/new values and a mandatory reason; one Admin can confirm
and publish with fresh code. A newer save invalidates stale approval.

Restore copies an older payload into a new draft using `revise_managed_content`
and the current lock version. Quick rollback uses that draft plus the Admin diff,
reason and publish pipeline; no bypass of review or destructive history rewrite.
Use existing lock_version/40001 -> 409 conflict handling and warn the second
editor before overwriting; retain their unsaved work while showing the newer save.

Shared courses retain one canonical repository identity used by applicability
rows, so publication reaches all departments. Preserve documented aliases/copies
until mappings are source-verified; do not mass-merge catalogue identities.
Explicitly proposed student uploads enter review; ordinary private uploads do
not. Reuse `toPromotionCandidatePayload` (`lib/ai-practice/practice-boundary.ts:65-76`)
to seed drafts, then edit, approve/publish or reject. PRD 4.8 report controls reuse
the existing report RPC and pass exact question/item/revision/course and note.

### In-app Inbox, notifications and support email

Build in-app requests first. Conversation: status New/Waiting on student/Done,
type, assignee, account link; replies, internal notes and assignment/status events
in chronological history. Saved replies are versioned. Students see only their
own outward replies on Support and by email, signed `CampusIntell Support`.
Do not put internal staff names/notes into outbound payloads. Account actions sit
beside the conversation and go through the same capability/action pipeline.

Notifications show Needs action before Updates. Pending Admin approvals belong
in Needs action. Delivery scope and current read authorization both use the
capability map; a role change hides inaccessible old notifications and counts.
Mark all read uses an observed cutoff so later arrivals remain unread.

Email adapter: receiving and sending are behind one provider-neutral interface;
store durable local messages, threading identities and attachments independently
of provider IDs. Use Resend Inbound on a dedicated subdomain and forward a copy
from the current mailbox; keep the public address and main-domain MX unchanged.
Keep existing Supabase Auth transactional email distinct from support sending.
Current identities: `hello@campusintell.com`, separate materials Gmail and Auth
sender (`docs/transactional-email-release.md:12-20`).

Verify the signature on raw webhook bytes, deduplicate provider event/email IDs,
then fetch full email through Receiving API (body/headers/attachments are not all
in the webhook). Store plain text, safely convert HTML if necessary, quarantine
and bound attachments in private storage, and avoid arbitrary attachment/link
fetches. Match a preserved original sender to a confirmed email for context,
never authority. Unknown/spoofed/ambiguous forwarding stays unknown. Thread by
validated Message-ID/In-Reply-To/References plus sender/authorized conversation,
not subject alone. Prevent forwarding/autoreply loops and repeated sends.

Enqueue student-visible reply and email together; provider retries use the local
message ID. Keep internal notes out of the outbox. Replies set threading headers
and retain a provider-independent thread. Test that forwarding preserves sender
and thread information before claiming automatic account matching.

Sources: [Resend receiving](https://resend.com/docs/dashboard/receiving/get-email-content),
[signature verification](https://resend.com/docs/webhooks/verify-webhooks-requests),
[threading](https://resend.com/docs/dashboard/receiving/reply-to-emails).

Optional later bill-check PR only: Anthropic `GET
/v1/organizations/analytics/usage` and `/analytics/cost`, with documented headers,
pagination, scope and UTC billing-period alignment. The older usage_report API
is legacy. Organization Admin credentials are created only by an org admin; no
key handling now. Daily model/type totals cannot recover student/feature/plan
history. Distinguish measured list-price cost from credits, discounts, taxes,
other-key traffic and unknown provider attempts. Initial bill checking can use
an Admin-entered USD statement and receipt; do not require the optional API.
Source: [Anthropic Analytics](https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api).

### Dynamic reads and progressive disclosure

All work pages are dynamic, APIs/downloads `private, no-store`. No shared response
or authorization cache, browser PII persistence or cross-account client state.
Database rollups are persistent computations, not user-response caching. Logout
and account switching clear state and invalidate session-bound requests.

Read functions: overview; my notifications; inbox/conversation; one-account
lookup/detail; Admin students/groups/waitlists; existing content/history plus
catalogue/report/material/upload projections; finance payments/expenses/bills/
margin/bill-check; five Statistics aggregates; Admin settings/team/audit. Check
capability first, then bounded dates/filters/cursors; names/emails only in explicit
authorized list/detail projections. Audit-writing disclosure functions are not
marked read-only/STABLE. Never return raw student rows to aggregate screens.

Use one set of shell, filters, table, dialog, notification, form, empty-state and
action components, one wording policy and the date rule above. Before any screen:
identify its user, verified account context, immediate task, essential information
and secondary/private details. Keep model prices, permission matrices, processing
details and arbitrary academic lists internal. Student Support/content obey
`docs/student-copy.md`; first-name context is verified or neutral, never invented.

## 4. Performance and protection of student pages

Existing indexes: quiz user/time and user/course/time (`20260927100000:75-80`),
answer attempt/question and attempt/ordinal; usage user/time and global time
(`20261016140000:89-90`), grant/window keys (`20261017100000:273`,
`20261103100000:117-119`); grants user/end and order/part
(`20261017100000:79-82`, `20261102190000:361`); replies user/request, user/time,
grant/feature and windows (`20261117100000:254-263`); payment checkout/payment
identity, order-user/time and reconcile scheduling (`20261102190000:163-168,245-248`);
refund identity/user (`285-288`); report queue/course/reporter (`20261009100000:32-34`);
selection history user/time (`20261026100000:88-89`); content course/kind and
immutable history keys (`20261002100000:46-64,90,106`).

| Area | Proposed indexing / bounded work at 10,000 students and 1,000,000 requests |
| --- | --- |
| Student directory | Admin-only academic-context/ID index, keyset pagination; Support exact email/reference lookup, no directory scan exposed |
| Payments/refunds | Provider/payment-time and refunded settlement-time indexes; dated cash facts; scan period receipts |
| Coverage/customers | Subject/order and effective-end snapshots; work proportional to accounts/purchases/spans |
| Bot ledger | Unique context/step/observation; call-day and subject/day indexes; up to roughly 2 million actual steps with checkers |
| Bot charts | Daily department/level/plan/model/feature totals; separate subject/day totals for rankings; never sum daily distincts as period distincts |
| Expenses/bills | Paid date/category, unpaid due date, unique template/due date |
| Activity | Day/context indexes and source uniqueness; a week has at most 70,000 student-days before context splits |
| Inbox/notifications/audit | Capability scope/status/assignee/time and keyset cursors; normally 50-100 rows |

Raw broad bot queries can scan 1-2 million steps; use rollups for repeated charts
and comparison periods. Latency/storage estimates are unmeasured, not promises.
Read-query statement/time limits must prevent unbounded exports; larger Admin
downloads are chunked jobs with fresh code and a current permission recheck.

Rollup correctness: enqueue unique work with source facts; claim bounded batches
from a separate outbox; recompute affected dates; remove only claimed work;
serialize competing rebuilds per partition. Late commits remain queued. Rebuild
both dates after a paid-date correction. Never rely on max sequence ID alone:
allocation and commit order differ. Rollups must reconcile exactly to raw facts.
Do not aggregate or lock global rollup rows inside student requests.

Proof required before release: original settlement bodies and result comparisons;
no new student-table grants; no Admin queries in student rendering; no aggregate
FOR UPDATE/advisory locks on student accounts; new recording adds bounded inserts
only. Benchmark unchanged student responses/query counts/latency under concurrent
two-Admin reports with the scale fixture. PR 1 proves isolation by an import-graph
check; future runtime non-regression remains NOT RUN until authorized testing.

## 5. Security, privacy and audit

| Principal | Permitted scope |
| --- | --- |
| Admin | Every requested capability, including all staff work, finances, Groups, exports, approvals and settings; owner/developer identical |
| Support | Single-account search/detail and Inbox; resend confirmation, send reset link, first-name/department/level correction, start device release, sign out everywhere; no student Groups/directory/audiences or finance totals |
| Content | Courses/catalogue/reports/material requests/explicit upload proposals; prepare all content, submit for Admin approval; no independent publication |
| Host | Quiz build/host after takeover; no staff management, global student lookup or finances |
| Student | Own Support conversation/replies/files only; no internal notes |
| Existing operator before 10 December | Exactly current capabilities and behavior |

Support may prepare refunds, access grants/extensions, refills and payment
re-checks as requests; only an Admin approves/executes. Department/level
corrections reuse academic-selection consistency/locking and expected revision;
do not unlock a semester or grant paid access by writing a profile directly.
Semester correction is not newly delegated to Support.

Device release/email change is a pending action until the student confirms from
their existing account email, using a scoped, expiring, single-use token. If they
cannot, only an Admin may approve with a reason and fresh code. Sign out everywhere
revokes sessions; it does not silently reset a device binding or change email.
Password-reset/confirmation actions reuse safe provider gateways/rate limits and
never disclose links, secrets or passwords to staff. Two-step resets are Admin-only.

Rate-limit work list views, searches and downloads by dedicated actor and action,
not only shared IP. Check before data access, audit safe outcomes, send a deduped
Admin alert when a limit is hit, and avoid creating an alert row for every tap.

All Admins receive email alerts for new staff, role changes, two-step resets,
Admin sign-in from a new device, downloads and repeated failed sign-ins. Use a
bounded new-device recognition signal, not raw fingerprints in the log; unknown
devices alert. Suppress duplicate alert floods without suppressing the audit.
Approval requests appear under Notifications / Needs action.

Audit: sign-in/failure, factors, staff/roles, access changes, refills, re-checks,
refunds, deletion/data copies, corrections, device release, publication/unpublish/
restore, answer-key/template changes, settings, expense corrections, Mark paid,
list opens/downloads and log downloads. Replies/notes remain conversation history.
Ingest sanitized authoritative Auth events to cover provider actions outside UI;
test event coverage before claiming completeness.

Application roles cannot update/delete/truncate audit rows. Use append-only
guards and revoked privileges, not UI hiding. Database infrastructure ownership
is outside application permissions. Store opaque actor/target IDs and bounded
allowlisted metadata. Resolve current first names/emails only for authorized
display. No raw names/emails/search strings/message bodies/notes/receipts/IPs/
headers/credentials or free-form reasons in log metadata. Reasons live in
restricted business revisions referenced by ID. Opaque IDs remain protected
identifiers, not a claim of legally anonymous data.

Audit each Admin list/filter page and download; Support individual lookup/detail
disclosures are audited too. Commit disclosure audit before returning PII; failure
returns no data. Record safe scope IDs, cutoff, row count and outcome, not query
text. Downloads require fresh code, recheck access at retrieval, use private
short-lived artifacts and prevent CSV formula injection. Log downloads of the
audit itself. A role change affects old notifications, searches and file access.

## 6. Test and acceptance plan

PR 1 is pure code with fixtures and unit tests. No SQL execution, database
inspection or stack lifecycle commands are permitted now. Future database tests
must use an explicitly authorized isolated test environment, never the stack
currently used by another agent. Each later PR is tested on the test site first.

Unit/contracts: Lagos midnight and host-timezone independence; last 28 full days;
same-length comparison; leap/month/year boundaries; clipped week/month buckets;
invalid/empty/future/unbounded inputs; exact money and refund paid-date boundaries;
revenue conservation across overlaps/gaps/period partitions; zero denominator and
negative margin; per-model/type price versions, cache-write subtypes, fallback FX,
unknown data, snapshots and high integer counts. Fixtures are synthetic.

Later SQL/pgTAP/RLS: every capability/role union against each function/table/file;
dedicated identity/invite expiry/replay/email binding; factor setup/step-up expiry,
action proof replay and payload binding; staff idle/absolute/suspension timers;
Admin-only Groups/export; Support single lookup projection and no financial leak;
immutable records/deletion unlink; median SQL and semester-based renewal cohorts;
prepaid/holiday/late-semester renewals, Session coverage of both semesters with one
payment, same-week/day comparisons and stable last-semester denominators; unpaid
current-semester reminders stay out of lapsed until the semester ends; missed
1 versus 2-or-more semesters and won back only after a whole missed semester;
missing current/prior/intervening calendar dates or an unmatched comparison week
produce unavailable figures, not guesses. PR 1 calculators do not classify
renewals or lapses, so these cases belong to future customer-statistics tests;
date/context filters; raw-vs-rollup reconciliation and late commits/corrections.

Settlement proof for uploads/topic sets/Explain/Ask and flashcards: original vs
wrapper exact JSON, statuses/content, quota/windows, plan/refund events, models,
prompts/caps and provider call count. Cover failure/refusal/check failure, unknown
usage, stale rates/prices, duplicate/late settlement, abandonment, cached results,
access expiry/deletion and context changes during provider work. Only new
accounting/activity records may differ.

Concurrency: competing expense revisions; Mark paid exactly once with different
amount conflict; bounded limit upserts; duplicate provider replies/refunds; role
removal versus execution; proof consumption; stale template impact preview;
Admin approval versus newer staff save; publication/restore; mark-all-read versus
new arrival; rate-limit/alert dedupe; student confirmation versus Admin override.

Email tests: raw signature, replay/headers, forged account sender, unknown manual
forward, genuine original sender preservation, attachments/quarantine, message-ID
threading, no subject-only merge, outbox idempotency, no private-note leakage,
forwarding/autoreply loops, Admin alert scope and capability rechecks.

Browser checks at **375 and 1280 px** with realistic accounts/data: inspect every
screenshot, reporting unreadable/overlapping/cut-off content. Check multi-role
menus, landing pages, keyboard/focus, long first names/emails, dialogs, tables,
receipt absence, amounts, step-up/recovery, staff removal, pending approval,
template impact preview, exact answer diff and stale edits. Student Support has
only their conversation and relevant academic context. Use shared components and
`docs/student-copy.md`; automated passing is not product acceptance.

Run appropriate repository verification for each PR. No whole verifier or test
batch that can access a database may be run under the current restriction.
Record every actual run as PASS/FAIL/NOT RUN with its scope; do not equate static
inspection or a skipped test with runtime proof.

## 7. Small PRs and required execution order

Every later PR references this file, runs focused and relevant regression checks,
then passes test-site acceptance before production promotion. No live replacement
layout or role/Auth change wraps orientation before 10 December.

**Execution order starts `1 -> 2 -> 3 -> 4 -> 9 -> 10 -> 11`, before screens.**
Stable IDs 9-11 intentionally precede screen PRs 5-8 so recording starts early.
PR 3 may include only the minimal dedicated-account invitation/authenticator
setup needed to obtain secure work access; defer operational screens until after
recording. Any template/type renderer is inside the content takeover, not PR 1.

| PR | Scope | Timing/dependencies |
| --- | --- | --- |
| 1 | Pure date, money, revenue-schedule and Campus Bot cost calculators; fixtures/tests, no live imports | Authorized now; no database/migration/screens |
| 2 | Closed unused schema foundations / append-only guards, no existing Auth/profile/orientation mutation | Future authorization only; inert pre-10 objects possible only with proof; no database work now |
| 3 | Dedicated memberships/multi-role map, invitation/two-step/session rules, audit and action pipeline foundation | After 10 December; before instrumentation/screens |
| 4 | Versioned prices, CBN job, frozen rates and valuation metadata | Immediately after 3 |
| 9 | Bot admission/settlement wrappers, context/step ledger and equivalence proof | After 4; before screens |
| 10 | Actual limit-window upserts and recording start metadata | After 9; before screens |
| 11 | Signup/activity/answer facts and history completeness metadata | After 10; before screens |
| 5 | Shared eight-item shell, scoped search/counts/notifications | After 11 |
| 6 | One-off expenses/receipts/missing-receipt reason/revisions | After shell |
| 7 | Optional monthly/yearly repeats and atomic Mark paid | After 6 |
| 8 | Payment list/reference re-check and existing refund workflow with fresh proof | After secure pipeline/finance shell |
| 12 | Revenue schedules, cash/customer/bot rollups and reconciliation | Recording prerequisites complete |
| 13 | Statistics Money/Customers, median, semester renewal shares/same-week comparisons, reminders and missed-semester groups | After 12 |
| 14 | Statistics Bot/Usage/Content quality and clear historical labels | After 12 |
| 15 | Overview, Earned in period plans table and Needs action | After aggregate acceptance |
| 16 | Admin directory/Groups; Support single lookup/detail and permitted account actions/prepared approvals | Capability and audit acceptance first |
| 17 | In-app requests, student Support page and Inbox | Before inbound email |
| 18 | Saved replies, conversation events and full Notifications/approval workflow | After 17 |
| 19 | Resend send/receive adapter, subdomain forwarding, threading and alerts delivery | After in-app acceptance; no main MX change |
| 20 | Waitlists and Admin-only group-email audiences/preview/send | After audit/fresh-code/email acceptance |
| 21a | Content takeover using existing editor; published template schema/bindings and fixed block validation | After 10 December; no second CMS |
| 21b | Admin template impact/diff/edit/hide/restore and published section rendering; migrate current section configuration | After 21a; test shared courses/new route capability |
| 22 | Draft/review/Admin approval, exact answer-key diff/reason, restore-as-draft and quick reviewed rollback | Reuse existing revision/lock/publication functions |
| 23 | Catalogue, material requests, explicit upload review and one-tap question reports | After takeover workflow |
| 24 | Remaining settings/team management, security-reset and suspension/restore operations, operational email/preferences | Enable staff roles only after their real landing pages and denial tests pass |
| 25 | Live-quiz build/host takeover and Host capability, preserving event collection distinctions | After event and replacement acceptance |
| 26 | Optional Anthropic Analytics USD bill-check integration | Later, separate Admin key/operations authorization |

## 8. Remaining clarifications and implementation cautions

Settled: median; Admin-only Groups; 28 completed days; 14-day free-access ending;
first name/email; Earned in period; refund settlement dates; separate timeouts;
no Content/Host Inbox count; missing-receipt reason; Admin superset; multi-role
staff; one-Admin answer-key diff/reason; staff publication requires Admin approval;
dedicated invitation/two-step/security rules and supplied PRD 4.7/4.8. Renewal and
lapse rules are semester-based: holiday and late-semester payments count as
renewed; Session plans pay both semesters; current renewal share is "so far"
against the same week of the previous semester. Not paid yet this semester is
the reminder list. Lapsed means missed 1 or 2-or-more whole semesters; won back
requires at least one whole missed semester. Missing academic dates make the
dependent figures unavailable. These rules replace grace deadlines and month
buckets.

Remaining questions do not block PR 1:

1. Choose the preferred landing role for a multi-role staff account.
   Recommendation: Admin selects a primary role from the assigned set; the
   capability union is unchanged.
2. Approve retention windows for support bodies/files, rejected uploads, exports,
   receipts, identity links and financial/audit records. Extend the established
   deletion policy explicitly; never add a silent retention purge.
3. Verify mailbox forwarding preserves original sender/thread headers and decide
   whether old material-request Gmail also forwards. Recommendation: unknown
   matching stays manual; public addresses/main MX remain unchanged.
4. Set measured rate-limit thresholds with realistic support work before staff
   activation. Recommendation: independent actor/action budgets, deduped alerts,
   lower download limits and no shared-network-only policy.

Technical qualifications: external providers cannot share a database transaction;
use the transactional outbox described above. Authenticator codes provide the
current required step-up, while passkeys remain a future stable-provider feature.
No personal data in diagnostic metadata is compatible with a protected opaque
actor reference, which is necessary to answer who acted; it is not anonymous.

### PR 1 contract and validation record

Calculators accept explicit dates/clock, integer kobo/tokens, and supplied
versioned price/rate inputs. They perform no I/O, contain no actual tariffs,
credentials, provider clients or runtime imports from existing money/quota code,
and are imported by no live route. Exact fractions preserve allocated/cost
precision; decimal formatting is an explicit half-up display boundary. New
fixtures use synthetic IDs/rates. Historical unknowns never become zero.

Files added for PR 1:

- `docs/admin-site/PLAN.md`: complete agreed plan, evidence and validation.
- `lib/admin-site/calculators/dates.ts`: strict dates/instants, explicit Lagos
  clock, completed reporting periods, comparison periods and clipped buckets.
- `lib/admin-site/calculators/exact.ts`: immutable exact fractions, bounded
  decimal parsing and explicit half-up formatting; ES6-target-compatible BigInt.
- `lib/admin-site/calculators/money.ts`: exact kobo conversion, receipt/refund/
  expense cash totals, earned-revenue margin and inclusive target bands.
- `lib/admin-site/calculators/revenue.ts`: capped plan-price basis/refunds,
  versioned unioned service spans and exact earned revenue in a period.
- `lib/admin-site/calculators/campus-bot-cost.ts`: per-call model/type price and
  tier/date applicability, cache-write subtypes, prior published rate selection,
  immutable valuation provenance, unknown/USD-only states and bill difference.
- Matching `exact.test.cjs`, `dates.test.cjs`, `money.test.cjs`,
  `revenue.test.cjs`, `campus-bot-cost.test.cjs` and `fixtures.cjs` in that folder.

Validation environment: Node **22.23.2**. Matching installed dependencies were
read from the main checkout through NODE_PATH; no installation, dependency,
tsconfig or existing test-runner change. The existing loader and runner were
inspected before using an explicit five-file test list; no database tests were
discovered or executed.

Each test run, including development failures, on 7 December 2026:

| Run | Result | Evidence / resolution |
| --- | --- | --- |
| Initial calculator suite | FAIL: 24/25 passed | Last-year clipped bucket attempted a date beyond year 9999; clip before constructing the boundary |
| Initial targeted strict TypeScript | FAIL: two TS2791 diagnostics | BigInt exponentiation is incompatible with ES6 target; replace with bounded multiplication, keep project config unchanged |
| Second calculator suite | FAIL: 22/26 passed | ISO calendar omits the requested era field; Gregorian era handling was corrected |
| Second targeted strict TypeScript | PASS | ES6 target, strict, no emit |
| Third calculator suite | FAIL: 25/26 passed | Added minimum-year time-zone-crossing test exposed BC/AD ambiguity; use explicit Gregorian era and reject BC |
| Third strict TypeScript, including unused checks | PASS | No emit; no unused locals/parameters |
| First date suite, Pacific/Honolulu | FAIL: 5/6 passed | Same minimum-year issue; corrected before final runs |
| First date suite, Pacific/Kiritimati | FAIL: 5/6 passed | Same minimum-year issue; corrected before final runs |
| Final calculator suite | PASS: 26/26, zero skipped/cancelled | Exact arithmetic, money, service coverage, four token types, pricing/rates and dates |
| Final strict TypeScript, including unused checks | PASS | Repository ES6 target, no emit |
| Final date suite, Pacific/Honolulu | PASS: 6/6, zero skipped/cancelled | Host-time-zone independence |
| Final date suite, Pacific/Kiritimati | PASS: 6/6, zero skipped/cancelled | Host-time-zone independence |
| Import/change isolation | PASS | 943 source files checked: no outside imports of calculators; calculator imports stay internal; all existing tracked files/index unchanged |
| Whitespace including untracked files | PASS | All 12 new files checked, not only tracked diffs |
| Full application suite / project-wide typecheck / production build | NOT RUN | New pure modules only; worktree dependencies not installed; no broad runner that could touch a database |
| SQL, RLS, stack commands, browser, load and test-site deployment | NOT RUN | Outside PR 1/current authorization; no stack accessed |

Reproduce with Node 22, installed project dependencies and the existing runner:

```sh
node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/admin-site/calculators/exact.test.cjs lib/admin-site/calculators/dates.test.cjs lib/admin-site/calculators/money.test.cjs lib/admin-site/calculators/revenue.test.cjs lib/admin-site/calculators/campus-bot-cost.test.cjs
TZ=Pacific/Honolulu node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/admin-site/calculators/dates.test.cjs
TZ=Pacific/Kiritimati node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/admin-site/calculators/dates.test.cjs
node node_modules/typescript/bin/tsc --noEmit --strict --noUnusedLocals --noUnusedParameters --target ES6 --lib ESNext,DOM --module esnext --moduleResolution bundler --skipLibCheck lib/admin-site/calculators/exact.ts lib/admin-site/calculators/dates.ts lib/admin-site/calculators/money.ts lib/admin-site/calculators/revenue.ts lib/admin-site/calculators/campus-bot-cost.ts
```

No live route,
operator/orientation source, migration or hosted state was changed. No files were
staged or committed.
