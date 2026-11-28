# Orientation quiz

Players use `/orientation` (or the quiz card on their Dashboard). The host uses `/admin/orientation`, prize collection staff use `/orientation/collect`, and the printable joining poster is `/admin/orientation/poster`. Every route keeps the normal account guards; the database checks the live account, the completed profile, the operator role or the event's staff list again on every request.

## Day-of runbook

### Before the day

1. **Database.** The event's project has every migration, including phase 1 (`20261128100000` to `20261128100500`) and phase 2:
   - `20261128300000_orientation_stored_standings.sql`: lock-free polls and standings stored once per closed question;
   - `20261128300100_orientation_host_rehearsal.sql`: End freezes the stored standings, practice reset;
   - `20261128300200_orientation_purge.sql`: the retention purge;
   - `20261128300300_auth_signup_surge.sql`: the sign-up surge window.
2. **Supabase Auth settings** (Supabase dashboard, the event's project; the test project too before the load test). A venue network, or one mobile carrier address, puts the whole hall behind one address, so the per-address limits must rise for the day:

   | Where | Setting | Default | Event day | Why |
   | --- | --- | --- | --- | --- |
   | Authentication → Rate Limits | Rate limit for sending emails | 30 per hour | 600 per hour | One confirmation email per new student plus resends: about 450 in the busiest hour. |
   | Authentication → Rate Limits | Rate limit for sign-ups and sign-ins | 30 per 5 minutes per IP | 300 per 5 minutes | Counts sign-ups and resends from one address; a hall arriving together can pass 100 in five minutes, with retries. |
   | Authentication → Rate Limits | Rate limit for token verifications | 30 per 5 minutes per IP | 300 per 5 minutes | Every new student enters one confirmation code, some twice. |
   | Authentication → Rate Limits | Rate limit for token refreshes | 150 per 5 minutes per IP | 900 per 5 minutes | Every phone renews its session through our servers' few addresses (a page load, or an answer in the session's last 90 seconds), so the whole hall shares their buckets; password sign-ins share this limit too, per student address. 900 refills 3 a second. |
   | Authentication → Rate Limits → IP Address Forwarding | Enable IP address forwarding | check | On | The site already sends each student's address with the secret key; without this switch every sign-up and sign-in counts against our servers' addresses. Save the section. |
   | Authentication → Rate Limits | Minimum interval per user | 60 seconds | leave | One email a minute to the same student is enough. |
   | Authentication → Sessions | Access token expiry time | 3600 seconds | 10800 seconds on 7 December, then 3600 | Sessions started or renewed that day outlive the quiz, so no phone renews during play (below). |

   Supabase refills these limits at the set rate and allows bursts of up to 30 at once. People type, so sign-ups spread out; a burst above 30 in the same second waits a moment.

   **Access token expiry for the day.** Yes: raising it avoids a wave of renewals during play. A session lasts an hour from when it starts or last renews, and students who sign in at the doors within the same few minutes all reach their last 90 seconds together an hour later. If that lands inside the quiz, their renewals arrive together from our servers' addresses, at question openings, when answers already peak; a burst above 30 renewals in a second meets the refresh limit's burst cap, whatever its rate. Set **Access token expiry time** to 10800 seconds (3 hours) on the morning of 7 December, before the doors open: every session started or renewed that day then outlives the quiz, and a session from an earlier day renews once, at the student's first page load in the hall, before the lobby. The setting applies only to tokens issued after the change, so set it back to 3600 seconds when the event is over (tokens issued meanwhile keep their 3 hours). The cost is small: a token taken from a phone stays valid for up to 3 hours instead of 1, but the quiz and every student's own data are checked against the live session on each request, so a signed-out token reaches only reference data (departments, levels, courses). Without the change the quiz still works: an answer renews its session through the normal guard, and a refused poll reloads the page once.

   **Email delivery.** Auth email goes through Resend (custom SMTP). Resend's Free plan stops at 100 emails a day, which a hall of new students passes; the Pro plan has no daily limit. Resend also allows 10 requests a second per team, SMTP included, far above 600 an hour. Check the plan before the load test and again on 6 December.
3. **Vercel.** One venue network sends about 150 requests a second from one address during play. In the project's Firewall, no rule may rate-limit or challenge `/orientation`, `/api/orientation` or `/api/auth`, and Attack Challenge Mode stays off. If you can learn the venue's public address beforehand, add a bypass rule for it; on the day, watch Firewall → Traffic. Never load-test the site: Vercel allows load testing only on Enterprise plans and would likely block the address, and the test site shares an account with the live site.
4. **Load test on the test project, direct to its Data API** (commands at the end of this section). 300 players call the same database functions the site's routes call, each with its own session, at the phones' intervals. Pass: everyone joins, everyone answers all 15, no score mismatches or rank inversions, under 0.5% failed requests, and at p95 polls under 800 ms and answers, joins and host commands under 1,500 ms. While it runs, watch the Supabase dashboards below.
   The site itself (pages, the polling route, the answer route and the phones' screens) is not touched by the direct run: the rehearsal in step 5 covers it.
5. **Rehearse on the test site with 20 to 30 real phones**, using a practice event (import a pack with `"kind": "practice"`). After each run, **Reset practice quiz** on the host screen: players, answers, results and the draw go, and the questions, prizes and staff stay. Open the lobby again for a new PIN. An official event never resets.
6. **The official event.** Generate an event ID once and keep it (the purge needs it): `node -e "console.log(crypto.randomUUID())"`. Import the private pack as an operator (Import, below) with `--url https://<project-ref>.supabase.co --allow-hosted`. On the host screen choose it, open **Prizes**, add one prize per winning position and **Save prizes** (editable until End).
7. **Staff.** Each staff member signs up and confirms a normal account in advance. Under **Prize collection staff** the host adds each email; staff open `/orientation/collect` (the host screen links to it) on their own phone. Staff stay signed in on one phone: signing in elsewhere signs the other device out.
8. **Poster and PIN.** Print the poster from `/admin/orientation/poster`: a QR and link to `/orientation`, with no PIN. The six-digit PIN appears on the host screen when the lobby opens; the host reads it out (the host screen also shows a QR that carries it). Wrong PINs are limited to five tries per student per five minutes.
9. **Host device.** The host account stays on one device: signing in anywhere else signs the host laptop out. Sign in once on the host laptop, on power, with sleep off; never sign in with the host account on a phone. A second operator account signed in on a backup laptop can take over the same event at any point.
10. **Sign-up surge window.** Set the day's window (at most 12 hours, times in Lagos). The operator commands take `--project production` for the live site and `--project test` for the test site, with that project's `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the environment, as for every `scripts/entitlements/ops.cjs` command:

    ```sh
    node scripts/entitlements/ops.cjs signup-surge --project production --from 2026-12-07T07:00+01:00 --until 2026-12-07T16:00+01:00 --actor EST --reason "Orientation 7 December"
    node scripts/entitlements/ops.cjs signup-surge-status --project production
    ```

    During the window one network address may make 300 sign-ins per 5 minutes, 600 sign-ups and 300 confirmation resends per hour, and 400 confirmation codes per 15 minutes (normally 30, 20, 20 and 20). Every account limit stays as it is: 20 sign-ins per 15 minutes, 3 sign-ups and 3 resends per hour, and 5 codes per 15 minutes. Password recovery keeps its normal limits.

### On the day

| When | EST | Host | Staff |
| --- | --- | --- | --- |
| T−60 min | Supabase and Vercel status pages clear; `signup-surge-status` shows the window; dashboards open. | Host laptop signed in; official quiz selected; prizes and staff list checked. | Signed in on `/orientation/collect`; the quiz title shows. |
| T−30 min | Watch sign-ups (Auth logs) as students arrive. | **Open lobby**; read the PIN aloud; the poster QR brings students in. The joined count rises. | Help students sign up and set up their profile. |
| Start | Watch the dashboards. | **Start quiz** when the room is in: a 10-second countdown, then question 1. | — |
| Each question | — | When the time reaches 0 the phones show the answer and the Top 5. Press **Next question**. **Skip to a spare** replaces a broken question, which then doesn't count. | — |
| After question 15 | — | **End quiz**. If a draw is needed, **Start draw** once. Winners and claim codes appear. | Check each winner's code against their phone, then **Mark collected**. |
| Collection done | **End** the surge window when sign-ups are over: `signup-surge-end --project production --actor EST --reason "Orientation over"`. | **Switch off**. Winners still see their prize status. | — |

### What to watch

- Supabase, Reports → Database: CPU under 70% sustained; connections below the pool size.
- Supabase, Reports → API, and Logs → API: about 150 requests a second during play; 5xx under 1%. A 504 with code `PGRST003` ("Timed out acquiring connection from connection pool") means every Data API database connection is busy: if the load test shows it, raise the compute size (Settings → Compute and Disk) before the day.
- Supabase, Logs → Auth: any "rate limit" (429) answers mean a limit above is too low.
- Supabase, Database → Query performance: `orientation_poll` mean time a few milliseconds; `orientation_answer` likewise.
- Vercel, Observability → Functions: `/api/orientation` errors and duration; Firewall → Traffic: no denied or challenged requests.

### When to switch to the backup

Switch to your backup plan (it isn't part of this system) when any of these lasts beyond one question:

- the host screen shows "Controls are paused", or two commands in a row can't be confirmed, and the backup laptop doesn't help;
- about one phone in ten shows "Reconnecting…" through a whole question;
- API 5xx stays above 2% for a minute, or Supabase or Vercel reports an incident;
- Auth keeps answering 429 after the limits above are raised.

Then **Switch off** the quiz on the host screen, so no phone keeps playing, and announce the change. Winners already shown keep their codes.

### Closing and purge

After the event, set the four rate limits back to their defaults (emails 30 per hour, sign-ups and sign-ins 30, token verifications 30, token refreshes 150), set Access token expiry time back to 3600 seconds, and leave IP forwarding on.

On 15 December, remove the event's personal records:

```sh
node scripts/entitlements/ops.cjs orientation-purge --project production --event <official event UUID> --actor EST --reason "Retention: 15 December"
```

It removes the players, answers, results, claim codes, the draw, the stored standings, the staff list and the PIN attempts (the event's players' and every expired one), then prints the counts. It refuses an event still in its lobby or live; switch it off first. The event, its questions and prizes stay. Run it for every practice event too.

### Load test commands (test project)

Run from the repository root, with the test project's `NEXT_PUBLIC_SUPABASE_URL` (`https://znwluaiylogqapansuht.supabase.co`), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` in the environment, as for the operator commands. Name an operator account on the test project; the run asks for its password with a hidden prompt (or reads one line from a pipe), never from the command line or the environment:

```sh
ORIENTATION_OPERATOR_EMAIL=<an operator account on the test project> node scripts/orientation/load.cjs --direct --players 300 --report ~/orientation-load-report.json
```

`--direct` sends nothing to the site. It creates 300 players, signs them in (spread over test addresses when IP forwarding is on), completes each player's profile with its own session, hosts with the operator account (its other sessions stay signed in; the run signs only its own session out), and plays the shared practice event "Orientation load test": each player calls `orientation_join`, `orientation_poll` and `orientation_answer`, and the host `orientation_host_state` and `orientation_host_command`, on the Data API with its own session, as the routes forward them. Players arrive over 60 seconds and join 5 to 20 seconds later, poll every 5 seconds in the lobby and every 2 seconds in play with ±10% jitter, and answer every question (most within 5 seconds, some near the deadline). Afterwards it switches the game off, purges it and deletes every account it created, also after a failure or Ctrl-C; a run that was killed outright is cleaned by the next run, or by `--clean-only`. It prints p50, p95 and p99 per request type with error counts, and checks that every final score equals that player's own correct answers. It refuses every project but the test one and never runs through a hosted site. It needs no installed packages.

## How it works

### Import

Keep the real question pack outside version control. The root object has `title` (up to 100 characters), `kind` (`official` or `practice`), and `questions`.

Each question has `category` (`orientation`, `general`, or `campusintell`), `spare` (boolean), `prompt` (up to 240 characters), and `options`. Each of its two to four options has `text` (up to 120 characters) and `correct` (boolean). Exactly one option must be correct, and option text must be distinct. Each category needs five main questions. There must also be at least three spares, all from the general or CampusIntell categories and independent of the talks. Any unused spare can replace any main question. Main questions keep their source order; spares follow them. At most 45 questions are accepted.

Validate without credentials or a database:

```sh
node scripts/orientation/import.cjs validate /path/to/private-pack.json
```

For an import, supply `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `ORIENTATION_OPERATOR_EMAIL` through the process environment; the script asks for the operator's password with a hidden prompt (or reads one line from a pipe), never from the command line or the environment, and never reads a repository environment file:

```sh
node scripts/orientation/import.cjs import /path/to/private-pack.json --event-id UUID --url http://127.0.0.1:54321
node scripts/orientation/import.cjs import /path/to/private-pack.json --event-id UUID --url https://<project-ref>.supabase.co --allow-hosted
```

The signed-in operator is checked again inside the import function. Repeating the same UUID and checked pack returns the existing event; a different pack under that UUID is refused. Imports create a draft. Hosted targets require HTTPS and `--allow-hosted`.

### Run, rehearse and switch off

Choose the imported quiz, preview its questions, save a prize for each winning position, and open the lobby. The number of prizes sets the number of winners; at least one saved prize is required before Start, and Start refuses fewer players than prizes. Players confirm their first name and surname before entering. Play needs no projector.

Start, Next, Skip, End and Reset carry the current round ID. Skip voids that round and uses any unused independent spare; a skipped round contributes no score or answer time. Next waits for the current deadline. End becomes available after the fifteenth question closes. An exact tie requires Start draw when its positions would receive different saved prize names, including a position with no prize; ties wholly inside identical prizes, and ties outside the prizes, need no draw. One host action resolves every affected group and records its full order, the operator and the time (shown in Lagos time). Prize names and the prize list can be edited until End, which freezes their snapshot with the final scores. Winners see their awarded position, full name, prize and claim code.

Operators can collect on the host screen or `/orientation/collect`. The host can add a confirmed account by email to this event's staff list; no email is sent and no account role changes. Staff can only look up and collect this event's codes. Host and staff collection share one atomic receipt; repeating a collection leaves the first receipt unchanged; removing a staff account revokes future access at once.

Switch off moves the event to `off`, stopping joining and play; existing winners still see their prize status. A practice event can then be reset to a draft and run again any number of times (its questions, prizes and staff stay); an official event cannot be reset, so import a new event UUID for another official run.

### Timing and polling

Start schedules a ten-second countdown before question 1's four-second get-ready, so the first answer window opens fourteen seconds after Start. Each later round has a four-second get-ready. Every answer window lasts exactly fifteen seconds. No question is in a phone's response before the host moves to it, and no correct option before its question closes. The database records `clock_timestamp()` after the event, round and player locks and accepts only `opens_at <= accepted_at < closes_at`. A retry returns the first stored choice, including after the deadline; one answer per player per question. Scores count correct answers; only their elapsed time breaks ties.

Phones poll about every five seconds in the lobby and every two seconds in play, with jitter and one request in flight; the host polls every second. Each poll sends the selected HttpOnly session cookie to a same-origin route, which forwards only its access token to one PostgREST RPC. PostgREST verifies the token; SQL rechecks the live session, account, setup or operator role. Polls never refresh a token or call Supabase Auth. If a poll is refused (an expired one-hour session, for example), the page reloads once, at most once in two minutes: the site's normal page guard renews a live session or shows its sign-in. Answers renew a session about to expire on their own.

**Phase 2 poll cost.** A poll takes no row locks: it reads the event, its current round and question, and the latest closed counted round in one statement against one clock reading, and checks the account without locking it. Scores change only when a question closes, so the first request that needs a closed question's standings stores them (`orientation_tallies` and `orientation_tally_scores`); every later poll reads its own row and the five leaders from them, and End freezes them as the final results, which the draw then uses. A late joiner changes the roster, so the standings are stored again for the new roster. Answers hold their round's advisory key from before their accepted time until they commit, and storing a round's standings takes that key exclusively, so no answer accepted before the close is missed. The stored tables have no foreign keys: a request storing standings must never lock the event row, or it could deadlock with a host command waiting behind an answer; removing players drops the event's stored standings by trigger. Phase 1's live computation remains (`orientation_standings`) and the tests compare the stored standings with it.

### Answers and Supabase Auth

Phase 1 sent answers through the normal mutation guard (`getAuthenticatedMutationContext`): one Supabase Auth request (`GET /auth/v1/user`) and two PostgREST requests per answer (`read_account_lifecycle`, then `orientation_answer`), so about 300 Auth requests in the first seconds of every question, 4,500 a game, exactly when the system is busiest (a project still on a shared JWT secret would add a second Auth request for `getClaims`).

Answers now take the polls' cookie path (`lib/orientation/answer-server.ts`): the same-origin, content-type and body checks run first as before; the page token must match the cookie token's own account and session; then one PostgREST call carries that token, which PostgREST verifies, and `orientation_answer` checks the live session, account and setup (`require_live_account`: the session, expiry, confirmed email, no ban, no scheduled deletion) before it accepts the answer. Every check the Auth request made is still made. Only a session that is missing, unreadable, in its last 90 seconds or refused as expired takes the normal guard, which renews it (one Auth request) and answers in the same request; a session the database refuses answers "Sign in to continue". Joins and host commands keep the normal guard.

### Sign-up surge

The window lives in `private.auth_surge_windows`, set and ended only with the secret key (the commands above). While one is on, `consume_auth_rate_limit` replaces the per-network allowance for sign-in, sign-up, confirmation resend and confirmation code with the raised value written in the migration; the app keeps sending the normal policy, and the database refuses any other. Supabase Auth's own per-address limits are separate: the dashboard settings above.

## Checks

Focused tests without a database:

```sh
node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs scripts/orientation/pack.test.cjs scripts/orientation/ops.test.cjs scripts/orientation/load.test.cjs lib/orientation/transport.test.cjs lib/orientation/poll-server.test.cjs lib/orientation/answer-server.test.cjs components/orientation/owner-changes.test.cjs
```

Database tests are opt-in and use the released local stack only (`ORIENTATION_DB_CONTAINER` names its database container; default `supabase_db_Campusintel`). They create and remove disposable local accounts and events.

```sh
ORIENTATION_DB_TEST=1 node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/orientation/orientation.database.test.cjs lib/orientation/security.database.test.cjs lib/orientation/ties.database.test.cjs lib/orientation/standings.database.test.cjs
supabase test db
```

`supabase/tests/orientation_phase2.test.sql` plays a scripted game and compares every phone's poll and the host's scores with phase 1's live computation after each closed question, through a late joiner, a skip after the close, a hidden name, an exact tie, End and the draw; it then checks the practice reset, the official refusal and the purge. `supabase/tests/auth_signup_surge.test.sql` covers the window. `lib/orientation/standings.database.test.cjs` covers what needs separate sessions: an answer accepted before the close but saved after it, polls beside locked rows, and simultaneous polls storing a question once.

Local load tests run against a local stack with raised local Auth limits and a local operator account, with `--local`: `--direct` as on the test project, or `--site` through a local production build (`next start`), the only site the load test ever uses:

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local> SUPABASE_SECRET_KEY=<local> \
ORIENTATION_OPERATOR_EMAIL=<local operator> node scripts/orientation/load.cjs --direct --local --players 300
ORIENTATION_OPERATOR_EMAIL=<local operator> node scripts/orientation/load.cjs --local --site http://localhost:3000 --players 300
```

## Local game checklist

After the stack is released, use the synthetic pack with every correct answer at A. Run the normal sign-in and setup for an operator and three players, with a separate confirmed staff account. Save two named prizes before Start.

Player A answers A on odd-numbered questions and B on even-numbered questions. Player B answers B throughout. Player C joins at question 2 and answers B throughout. After question n, A has ceil(n / 2) correct; B and C have zero. Before the draw the scores are 8, 0, 0 and ranks are 1, 2, 2. After the draw the chosen player has position 2 and the other has position 3. Only A has any correct-answer time. The tie at the two-prize cut-off needs one recorded draw.

Change a prize during play, then verify the final prize matches that change and cannot be edited after End. Add the staff account by email. Check a winning code on the staff phone against that winner's phone, then collect it and retry collection. Verify the same receipt on host and staff, with the original actor and time. Record each score, position, prize, code match and receipt result. Use the same checks whenever the game is rehearsed again.

## Verification history

### Phase 1, 27 November 2026, base 36e4ef1

The full fifteen-question game passed with an operator, three players and separate event staff, using the normal sign-in and profile forms. Player C joined at question 2. Question 5 used a general spare in place of an orientation question. A connection loss during question 4 recovered with one locked answer and live polling cadence.

| Player | Answers | Correct | Correct-answer time | Position |
| --- | ---: | ---: | ---: | ---: |
| A | 15 | 8 | 6,508,497 microseconds | 1 |
| B | 15 | 0 | 0 | 2 |
| C | 14 | 0 | 0 | 2 |

The ledger was calculated independently from accepted and opening timestamps and compared with every stored score and position. Winner and staff views matched on name, position, prize and claim code; a wrong code, a non-staff account and another event were refused; collection after Switch off updated the winner's phone, and host replay preserved the original staff member and timestamp. Checks: 29 focused tests, 12 quiz runtime database tests, the SQL suite (6,293 checks across 61 files) and the app suite passed; phone and staff layouts were reviewed at 375 px and the host at 1280 px.

### Phase 1, base 4a41161

The prize tie policy covers internal winning ties, the cut-off, and multiple independent groups in one atomic draw; identical saved prize names need no draw when all tied players receive that prize, and prize versus no prize still requires one. The standard `pnpm exec tsc --noEmit` and `pnpm build` passed on this base.

### Phase 1, base ae6406e, 28 November 2026

Migrations renumbered 20261128100000 to 20261128100500. The SQL suite passed 6,321 checks across 62 files, and all 17 opt-in database tests passed. The three-account game was repeated with a tie inside the winners on the normal `next build` output served by `next start`:

| Player | Answers | Correct | Correct-answer time | Final position | Prize |
| --- | ---: | ---: | ---: | ---: | --- |
| A | 15 | 8 | 6,644,588 microseconds | 1 | Book voucher and notebook |
| B | 15 | 0 | 0 | 2 (drawn) | CampusIntell tote bag |
| C | 14 | 0 | 0 | 3 (drawn) | Campus water bottle |

### Phase 2, base 7a8c07d, 28 November 2026 (local)

On a scratch local stack (one stack on the machine): the SQL suite passed 6,390 checks across 64 files, including the scripted phase 2 game (44 checks: polls and host scores equal phase 1's live computation at every closed question, End and the draw, practice reset, official refusal, purge) and the sign-up surge window. All 21 opt-in database tests passed: phase 1's 17 and four concurrency tests (an answer saved across the close is counted, polls answer beside locked rows, simultaneous polls store a question once, End with a late joiner). The three-account game passed on the production build with every answer on the cookie path, including the offline retry; End froze 16 stored standings equal to phase 1's computation, the pending-draw phone had no Check prizes button, the host showed the draw in Lagos time, and the host screen's practice reset cleared the run. Phones were reviewed at 375 px, the host and staff at 1280 px (staff also at 375 px).

Local 300-player load test (laptop: 300 simulated phones, the site and the database on one machine). With realistic arrivals (players spread over 60 seconds): 300 joined, 4,500 answers locked, none late or failed, 0 score mismatches, 0 rank inversions, 0 request errors.

| Request | Count | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: | ---: |
| page | 300 | 167 | 301 | 503 |
| join | 300 | 146 | 245 | 354 |
| poll (lobby) | 3,648 | 13 | 28 | 102 |
| poll (live) | 51,717 | 22 | 893 | 2,439 |
| answer | 4,500 | 38 | 1,805 | 3,692 |
| host poll | 408 | 28 | 402 | 1,481 |
| host command | 20 | 210 | 1,616 | 2,695 |

The same 300-player game with `--direct` (players straight to the local Data API, no site), on a calm machine: 300 joined, 4,499 answers locked and 1 too late, 0 failed, 0 score mismatches, 0 rank inversions, 0 request errors; live polls p50 24 ms, p95 662 ms, p99 1,697 ms; answers p50 62 ms, p95 853 ms, p99 1,504 ms; host commands p50 44 ms, p95 937 ms. Two earlier `--direct` attempts, at a load average of 40 to 130 from other work on the machine, met the local Data API's 10-connection pool (504, `PGRST003`) and two refused profile updates; the run now confirms a lost host reply against the game's state and retries setup requests.

Another project's database ran on the machine during the site run above (load average 10 to 15). An earlier run on a calmer machine gave live polls p95 90 ms and p99 793 ms, answers p95 218 ms and p99 744 ms, with no errors in play; its page loads and final reads, all fired in the same instant, hit the local Docker gateway's limit (a plain health check fired 300 times at once also had 55 connections reset). Database time per call: a poll about 2 ms, an answer about 2 ms, a host poll 9 to 13 ms. The hosted test project's run is the measure for the day.
