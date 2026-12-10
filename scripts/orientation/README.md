# Orientation quiz

Students enter the official quiz from the first card on their Dashboard. Eligible signed-in students (100 or 200 level) also see a dismissible notice on other student pages. Practice quizzes never appear there: testers scan the QR on the host page. The host uses `/admin/orientation`; host and event staff open **Prize collection** as a modal, from the host page or their Dashboard card. `/orientation/collect` redirects to `/dashboard`. The printable joining poster is `/admin/orientation/poster`. Every route keeps the normal account guards; the database checks the live account, the completed profile, the operator role or the event's staff list again on every request.

## Choose the setup on the day

The official quiz admits only verified profiles at **100 or 200 level** (including direct entry). Practice events admit every level. The PIN, 15 questions, scoring, time tie-break and recorded prize draw are the same in both setups.

| Setup | Set on the host | What players see | MC laptop |
| --- | --- | --- | --- |
| With a working projector | **Big screen: On** | Their question, answer marks and personal position; **Look at the screen** for room cards and the finale. | Open **Open presentation**, mirror it, then click **Start** for fullscreen, sound and the wake lock. |
| Without a projector | **Big screen: Off** (the default) | The complete game: their answer and position, facts, top 10, podium, departments and winners. | The presentation remains the MC's view and plays sound. The host console also controls the game. |

Choose **On** only after a player can read the projected question and every option from the back of the room. Change the switch at any time; phones follow on their next live poll (about two seconds). Only the presentation plays sound. **Sound: On/Off** follows the event; the presentation's volume is local to that device and remembered. After a reload click **Click to resume**. A staff account assigned to this event can open the presentation without any game controls.

### Operator run sheet

The host's play view keeps the controls, MC panel and phone preview together. **MC panel: On/Off** is remembered in this browser on this laptop; On is the default. Off removes the panel and widens the controls and phone preview. It never changes the event or a student's screen. **Big screen: On/Off** remains the separate event switch described above.

Use **Quiz setup and results** for prizes, staff, players, collection and other controls. Unsaved prize edits survive closing and reopening this dialog and still prevent Start or End until saved. A practice reset clears the old draft. The phone preview uses shared room content; personal answers, positions and prize codes remain on each student's phone. Only the separate presentation plays sound.

1. Check the question preview, prizes and staff before opening the lobby. The preview disappears when the lobby opens.
2. **Open lobby**. Read the PIN and allow time for the joined count to settle. Students confirm that their names may appear on the leaderboard and big screen.
3. Click **Start quiz**, check the player count in the confirmation and confirm. Space cannot start the quiz. The ten-second countdown leads into four seconds of get-ready.
4. During get-ready and answering, press nothing. The main button is disabled. The question ends when everyone in the game has answered, including someone admitted while it is open, or at 15 seconds.
5. The answer is marked on the same question. Six seconds later the next step becomes available. Click **Next question** or press Space once. Repeats and a stale press from another operator page are ignored.
6. Facts appear automatically after 2, 4, 6, 8, 12 and 14; top 10 after 5 and 10. Other marked questions stay on screen. A card stays until Next. After 15, the final board shows only 4th to 10th.
7. Click **End quiz** and confirm once that final board is showing. Space cannot End. If required, click **Start draw** and confirm; it runs once.
8. Leave the finale alone: 3rd, 2nd and 1st appear five seconds apart, followed by departments for ten seconds, then prize winners. Ratings and the official result share image become available on phones. Keep the quiz open for ratings and collection.
9. Staff enter six-character codes such as `k7p 3xm`; spaces, dashes and lower case work. Legacy 16-character codes still work. Collection is recorded once.
10. **Switch off** after collection. Ratings can no longer change; existing winners continue to receive their collection status. A practice reset keeps its original confirmation and removes the run.

The presentation's operator bar appears on pointer movement or keyboard focus and hides after three seconds. Its one main button and Space follow exactly the same rules as the host console. The presentation's **Other controls** disclosure also offers Skip, Switch off and practice Reset; their command responses contain only a status. The host's other controls remain below the pinned console: **Skip to a spare**, **Switch off** and **Reset practice quiz** retain confirmations; **Hide name** remains in the player list.

### Equipment failure during play

- **Projector fails:** switch **Big screen: Off**. Keep the current event running; every phone has the complete game within a poll. Keep using the presentation for the MC and sound.
- **Presentation tab reloads:** reopen the same event and click **Click to resume**. Server timestamps select the current card or podium stage; no operator timing is needed.
- **Laptop fails:** use a backup laptop with its own operator account, open the same event, then the presentation. The current question still closes on time; its answer or card waits for the operator. Check the shown question number before pressing Next. Do not reset the event or open a second game.
- **Connection drops:** the last view stays and timers continue from the last server clock. Controls show **Reconnecting…** and pause. When it returns, check the status before acting; a lost command may already have succeeded. Use the backup laptop if needed.
- **Sound fails:** continue the game and announce the transitions. Sound never determines answer acceptance, scoring or when Next becomes available.

## Day-of runbook

### Before the day

1. **Database.** The event's project has every migration, including phase 1 (`20261128100000` to `20261128100500`) and phase 2:
   - `20261128300000_orientation_stored_standings.sql`: lock-free polls and standings stored once per closed question;
   - `20261128300100_orientation_host_rehearsal.sql`: End freezes the stored standings, practice reset;
   - `20261128300200_orientation_purge.sql`: the retention purge;
   - `20261128300300_auth_signup_surge.sql`: the sign-up surge window;
   - `20261204120000_orientation_notice.sql`: the private official-quiz notice and per-account check limit.
   - Event upgrade: admission/codes, early finish/flow, stored event stats and the room projection follow in the `20261204100000`–`20261204100400` migrations.
   - Push the compatible app first (it accepts phase-2 responses and legacy codes), then apply the new migrations in order while the lobby is closed, then rehearse. New switches, cards and ratings appear only with the new room projection.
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
7. **Staff.** Each staff member signs up and confirms a normal account in advance. Under **Prize collection staff** the host adds each email; staff open **Prize collection** on their Dashboard card when prizes are ready, on their own phone. Staff stay signed in on one phone: signing in elsewhere signs the other device out.
8. **Poster and PIN.** Print the poster from `/admin/orientation/poster`: it directs students to CampusIntell's Dashboard, with no QR, address or PIN. The six-digit PIN appears on the host screen when the lobby opens; the host reads it out (the host screen also shows a QR that carries it). Wrong PINs are limited to five tries per student per five minutes.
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
| T−60 min | Supabase and Vercel status pages clear; `signup-surge-status` shows the window; dashboards open. | Host laptop signed in; official quiz selected; prizes and staff list checked. | Signed in on their Dashboard; staff access checked on the host screen. |
| T−30 min | Watch sign-ups (Auth logs) as students arrive. | **Open lobby**; read the PIN aloud; the Dashboard card and in-app notice appear within about 20 seconds. The joined count rises. | Help students sign up and set up their profile. |
| Start | Watch the dashboards. | **Start quiz** when the room is in: a 10-second countdown, then question 1. | — |
| Each question | — | When everyone answers or the timer ends, the same question marks its answer. Wait six seconds, then press **Next question** or Space; scheduled cards appear automatically. **Skip to a spare** replaces a broken question, which then doesn't count. | — |
| After question 15 | — | Click and confirm **End quiz** after the final 4th–10th board. If needed, click and confirm **Start draw** once. The finale runs automatically. | Check each winner's code against their phone, then **Mark collected**. |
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
ORIENTATION_OPERATOR_EMAIL=<an operator account on the test project> node scripts/orientation/load.cjs --direct --players 300 --results-seconds 15 --report ~/orientation-load-report.json
```

`--direct` sends nothing to the site. It creates 300 players, signs them in (spread over test addresses when IP forwarding is on), completes each player's profile with its own session, hosts with the operator account (its other sessions stay signed in; the run signs only its own session out), and plays the shared practice event "Orientation load test": each player calls `orientation_join`, `orientation_poll` and `orientation_answer`, and the host `orientation_host_state` and `orientation_host_command`, on the Data API with its own session, as the routes forward them. Players arrive over 60 seconds and join 5 to 20 seconds later, poll every 5 seconds in the lobby and every 2 seconds in play with ±10% jitter, and answer every question (most within 5 seconds, some near the deadline). Afterwards it switches the game off, purges it and deletes every account it created, also after a failure or Ctrl-C; a run that was killed outright is cleaned by the next run, or by `--clean-only`. It prints p50, p95 and p99 per request type with error counts, and checks that every final score equals that player's own correct answers. Use `--results-seconds 15` for the answer reveal and the subsequent fact or standings screen. It refuses every project but the test one and never runs through a hosted site. It needs no installed packages.

## How it works

### Import

Keep the real question pack outside version control. The root object has `title` (up to 100 characters), `kind` (`official` or `practice`), and `questions`.

Each question has `category` (`orientation`, `general`, or `campusintell`), `spare` (boolean), `prompt` (up to 240 characters), and `options`. Each of its two to four options has `text` (up to 120 characters) and `correct` (boolean). Exactly one option must be correct, and option text must be distinct. A pack has exactly ten main questions, in any mix of categories. Spares are optional; each must be from the general or CampusIntell categories and independent of the talks. Any unused spare can replace any main question. Main questions keep their source order; spares follow them. At most 45 questions are accepted.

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

### Question bank

Instead of importing a pack, the host can make an official quiz on the host screen: under **New quiz**, choose the department and press **Create quiz**. New quiz is there when no quiz exists yet and once the newest quiz is switched off; creating is refused while any official quiz is in its lobby or live. The new quiz is a draft like an imported one, titled "{Department} Orientation Quiz" and limited to that department: check the questions, add prizes and staff, then **Open lobby**.

Each quiz has ten questions and no spares. Question 1 is one of the department's openers, or a UNILAG question when it has none. Then come up to two of the department's own questions, one CampusIntell question, one question from each general group not yet in the quiz, and general questions to make ten. The other nine are in random order, the correct answers are spread across A to D, `keep` questions keep their order and `firstFixed` questions keep their first option at A. A question never appears twice in one quiz; earlier quizzes' questions can come up again.

Keep the bank file outside version control. It is `{ "version": 1, "questions": [...] }`; each question has a unique `key` (up to 80 characters), a `group`, a `prompt` (up to 240 characters), four different `options` (each `text`, up to 120 characters, and `correct`, exactly one true) and an `order` (`shuffle`, `keep` or `firstFixed`). Groups are `unilag`, `lagos`, `nigeria`, `africa`, `world`, `entertainment`, `campusintell`, `opener` and `department`. Only opener and department questions have `departments`, a list of department keys such as `accounting` or `business-administration`. A bank needs a CampusIntell question, a question in each of the six general groups and at least nine general questions, and no two questions may share a key or a prompt.

Validate without credentials, then load it as an operator, with that project's `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `ORIENTATION_OPERATOR_EMAIL` in the environment (the password is asked for as for imports). A load replaces the whole bank in one step, or changes nothing and names the question number to fix. It prints each group's count and, for each department, its openers and department questions. Apply the bank migration (`20261210083000_orientation_bank.sql`) to a project before its first load.

```sh
node scripts/orientation/bank-import.cjs validate /path/to/private-bank.json
node scripts/orientation/bank-import.cjs import /path/to/private-bank.json --url http://127.0.0.1:54321
node scripts/orientation/bank-import.cjs import /path/to/private-bank.json --url https://znwluaiylogqapansuht.supabase.co --allow-hosted  # test site
node scripts/orientation/bank-import.cjs import /path/to/private-bank.json --url https://ckhkrognfftrqsjtablr.supabase.co --allow-hosted  # live site
```

### Run, rehearse and switch off

Choose the imported quiz, preview its questions, save a prize for each winning position, and open the lobby. The number of prizes sets the number of winners; at least one saved prize is required before Start, and Start refuses fewer players than prizes. Players confirm their first name and surname before entering. Play needs no projector.

Start, Next, Skip, End and Reset carry the current round ID. Skip voids that round and uses any unused independent spare; a skipped round contributes no score or answer time. Next waits until six seconds after the question closes, including an early close. End becomes available on the final board after that same reveal pause. An exact tie requires Start draw when its positions would receive different saved prize names, including a position with no prize; ties wholly inside identical prizes, and ties outside the prizes, need no draw. One host action resolves every affected group and records its full order, the operator and the time (shown in Lagos time). Prize names and the prize list can be edited until End, which freezes their snapshot with the final scores. Winners see their awarded position, full name, prize and claim code.

Operators open the **Prize collection** modal on the host screen; assigned event staff open the same modal from their Dashboard card. The host can add a confirmed account by email to this event's staff list; no email is sent and no account role changes. Staff can only look up and collect this event's codes. Host and staff collection share one atomic receipt; repeating a collection leaves the first receipt unchanged; removing a staff account revokes future access at once.

Switch off moves the event to `off`, stopping joining and play; existing winners still see their prize status. A practice event can then be reset to a draft and run again any number of times (its questions, prizes and staff stay); an official event cannot be reset, so import a new event UUID for another official run.

### Timing and polling

Start schedules a ten-second countdown before question 1's four-second get-ready, so the first answer window opens fourteen seconds after Start. Each later round has a four-second get-ready. Every answer window lasts at most fifteen seconds and closes early when all admitted players have answered. No question is in a phone's response before the host moves to it, and no correct option before its question closes. The database records `clock_timestamp()` after the event and player locks and accepts only `opens_at <= accepted_at < closes_at`. A retry returns the first stored choice, including after the deadline; one answer per player per question. Scores count correct answers; only their elapsed time breaks ties.

Phones poll about every five seconds in the lobby and every two seconds in play, with jitter and one request in flight; the host polls every second. Each poll sends the selected HttpOnly session cookie to a same-origin route, which forwards only its access token to one PostgREST RPC. PostgREST verifies the token; SQL rechecks the live session, account, setup or operator role. Polls never refresh a token or call Supabase Auth. If a poll is refused (an expired one-hour session, for example), the page reloads once, at most once in two minutes: the site's normal page guard renews a live session or shows its sign-in. Answers renew a session about to expire on their own.

**Closed-round poll cost.** Polls read without row locks. A transaction can store a closed round's standings and display stats only after a nonblocking exclusive claim on the round's existing advisory key. Answers keep their shared claim until commit, so a tally never misses an accepted answer. If an answer or another computation holds the key, the poll returns the last committed standings; the answer and the player's own right/wrong result are still revealed directly from the closed round. Counts, moments, facts and the room's top 10 appear once stored. A failed transaction rolls back its claim and writes, allowing a later poll to retry. Display stats also defer when a predecessor is unfinished, preserving streaks and movement. A late joiner still receives a new roster tally; End retains its original authoritative final-score path. Stored display tables have no event/player foreign keys that could lock the event row.

The display update binds each previous-tally lookup to both its tally and player through the existing primary key. This avoids repeated scans of a newly created tally when the planner estimates it as one row. No score, correct-answer time, rank, answer-acceptance, prize-code or finale calculation changes. The SQL-only fix is `supabase/migrations/20261205100000_orientation_stats_nowait.sql`; the deployed app already accepts missing room stats, so no app-first rollout is needed.

### Dashboard discovery and collection

StudentPage shares one GET to `/api/orientation/notice` between the first Dashboard card and the in-app banner. One cookie-token RPC checks the live account, completed profile, official admission and only that account's player/staff membership. It returns `none`, `open` (event ID/title), or `joined` (event ID/title/phase), plus `recheckAfter` in seconds and a nullable `staff` collection entry containing only its event ID/title. The staff entry requires an official ended/off quiz, a finalized winner and that account on its staff list. No PIN, roster, prize code or other student's data enters this response.

Checks repeat every 20 seconds while an eligible official quiz is draft/lobby/live, otherwise every 300 seconds. Hidden tabs cancel their request and timer, then check on return. Thirty checks per account per minute allow navigation without grouping a hall behind one address. The app hides both entry points and waits five minutes if the route/RPC is not available yet. The banner stays in page flow, excludes Dashboard/admin/game/account-entry pages, reuses the active-attempt back-link markers and remembers dismissal for that quiz in the current tab. Join goes to the Dashboard card and focuses its PIN field.

Collection uses the existing claim endpoint unchanged: code, winner/place/prize/status, **Check name**, “Does the name on their phone match?”, **Mark collected**, then **Check another code**. The modal resets when closed and can never change events mid-lookup. A collected code shows **Already collected** without another collection action.

### Answers and Supabase Auth

Phase 1 sent answers through the normal mutation guard (`getAuthenticatedMutationContext`): one Supabase Auth request (`GET /auth/v1/user`) and two PostgREST requests per answer (`read_account_lifecycle`, then `orientation_answer`), so about 300 Auth requests in the first seconds of every question, 4,500 a game, exactly when the system is busiest (a project still on a shared JWT secret would add a second Auth request for `getClaims`).

Answers now take the polls' cookie path (`lib/orientation/answer-server.ts`): the same-origin, content-type and body checks run first as before; the page token must match the cookie token's own account and session; then one PostgREST call carries that token, which PostgREST verifies, and `orientation_answer` checks the live session, account and setup (`require_live_account`: the session, expiry, confirmed email, no ban, no scheduled deletion) before it accepts the answer. Every check the Auth request made is still made. Only a session that is missing, unreadable, in its last 90 seconds or refused as expired takes the normal guard, which renews it (one Auth request) and answers in the same request; a session the database refuses answers "Sign in to continue". Joins and host commands keep the normal guard.

### Sign-up surge

The window lives in `private.auth_surge_windows`, set and ended only with the secret key (the commands above). While one is on, `consume_auth_rate_limit` replaces the per-network allowance for sign-in, sign-up, confirmation resend and confirmation code with the raised value written in the migration; the app keeps sending the normal policy, and the database refuses any other. Supabase Auth's own per-address limits are separate: the dashboard settings above.

## Checks

Focused tests without a database:

```sh
node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs scripts/orientation/pack.test.cjs scripts/orientation/import.test.cjs scripts/orientation/ops.test.cjs scripts/orientation/load.test.cjs lib/orientation/transport.test.cjs lib/orientation/poll-server.test.cjs lib/orientation/answer-server.test.cjs lib/orientation/screen-server.test.cjs components/orientation/owner-changes.test.cjs components/orientation/join-ui.test.cjs lib/orientation/notice-server.test.cjs lib/orientation/notice-poll.test.cjs components/orientation/event-ui.test.cjs lib/orientation/event-flow.test.cjs lib/orientation/sound.test.cjs
```

Database tests are opt-in and use the released local stack only (`ORIENTATION_DB_CONTAINER` names its database container; default `supabase_db_Campusintel`). They create and remove disposable local accounts and events.

```sh
ORIENTATION_DB_TEST=1 node --require ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/orientation/orientation.database.test.cjs lib/orientation/security.database.test.cjs lib/orientation/ties.database.test.cjs lib/orientation/standings.database.test.cjs lib/orientation/stats-nowait.database.test.cjs lib/orientation/event-admission.database.test.cjs lib/orientation/event.database.test.cjs
supabase test db
```

`supabase/tests/orientation_phase2.test.sql` plays a scripted game and compares every phone's poll and the host's scores with phase 1's live computation after each closed question, through a late joiner, a skip after the close, a hidden name, an exact tie, End and the draw; it then checks the practice reset, the official refusal and the purge. `supabase/tests/auth_signup_surge.test.sql` covers the window. `lib/orientation/standings.database.test.cjs` covers what needs separate sessions: an answer accepted before the close but saved after it, polls beside locked rows, and simultaneous polls storing a question once.

Local load tests run against a local stack with raised local Auth limits and a local operator account, with `--local`: `--direct` as on the test project, or `--site` through a local production build (`next start`), the only site the load test ever uses:

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local> SUPABASE_SECRET_KEY=<local> \
ORIENTATION_OPERATOR_EMAIL=<local operator> node scripts/orientation/load.cjs --direct --local --players 300 --results-seconds 15
ORIENTATION_OPERATOR_EMAIL=<local operator> node scripts/orientation/load.cjs --local --site http://localhost:3000 --players 300 --results-seconds 15
```

## Local game checklist

Use the **production build** and a synthetic official pack with every correct answer at A, an operator and separate event staff. Prepare four player accounts: A at 100 level in Finance; B at 200 level in Business Administration; C at 100 level in Business Administration; D at 300 level. Finance has only A. D must receive the fresher-only message on joining and no dashboard quiz card. Repeat the eligibility check with a practice event, which admits D.

Save two different prizes. A answers A on odd questions and B on even questions; B and C answer B, with at least one missed answer (no answer). A finishes with eight correct; B and C finish with zero, so the second prize needs the recorded draw. Skip one question and answer its spare according to its original question number. Include an early finish and a question that reaches 15 seconds because one player has not answered.

- Run all 15 questions using only the presentation bar for the main actions. Press Next and Space during get-ready and answering: both must leave the question unchanged. Check the six-second gate after timeout and early finish, a repeated Next, and the same stale press from a second operator page.
- Check the marked question stays in place; facts after 2, 4, 6, 8, 12, 14; top 10 after 5 and 10; only 4th–10th after 15. Advance from every card with Space. End and draw require clicks and confirmations.
- Switch **Big screen: On** and **Off** during play. Check phones in both setups. Their personal answer marks and position stay; room cards and the finale are on the phone with Off and use **Look at the screen** with On.
- Check the three podium stages, departments and lasting prize winners. Before first place no private final position or code is visible. After first, verify the player's finish and prize; during departments verify their own department's rank. Finance must be included despite having only one player.
- Check sound only on the presentation, event mute within a poll, remembered local volume, a reconnect without repeated cues, and reload followed by **Click to resume**. Check reduced motion.
- Staff check a code typed in lower case with a space, collect concurrently from two staff/operator pages and confirm the same receipt and actor. Verify an old 16-character code too.
- Tap a rating, change it, check host counts/percentages, then switch off and verify it cannot change. Share the official result image: approved logo, only this player's position and correct count, website; no other name. Practice has no share action.
- At 1920×1080 and 1280×720 inspect every presentation stage, including long prompts/options and the visible bar. The presentation must not scroll. Inspect host at 1280 and iPhone/Android at 375. Save and **look at every screenshot**: console during play; phone answer, facts, top 10 and finale with each switch setting; each presentation stage. Report unreadable, overlapping or cut-off content.
- Run the focused, opt-in and full SQL suites on this task's own stack, the app suite, TypeScript, production build and copy guard. Run the 300-player direct local load test with `--results-seconds 15`. Record live poll database time from `pg_stat_statements` beside phase 2's approximately 2 ms and the request percentiles below.

Before starting the local stack, check `docker ps` and active test/build processes. Start only when both are idle, using `supabase start -x logflare,vector,studio,postgres-meta,mailpit,edge-runtime,realtime,supavisor`; never stop another task's stack. If storage is unhealthy, stop this stack, wait one minute and retry once. A second startup failure requires the last 40 log lines, `docker system df` and `docker stats --no-stream`; continue app-only checks. Stop this task's stack when finished.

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

### Event upgrade, base e950969, 3–4 December 2026 (local)

**Readiness: BLOCKED by loaded database poll time.** The last 300-player run passed answer, score, rank, error-rate and HTTP latency checks, but its 3.249 ms mean database RPC time remains above the approximately 2 ms target. The performance stop condition was applied; the implementation is left for review without marking that check passed.

The uncommitted upgrade was checked in `feature/orientation-event`, at HEAD `e95096963f12a0daf289cad80e80f8a130268f1b`. Only orientation files changed. No dependencies, audio files or image files were added. The app uses the existing CampusIntell mark for the generated result image.

| New database coverage | Result | Evidence |
| --- | --- | --- |
| Admission | PASS | Official 100/200 join; 300 refused; practice open; poll status and dashboard card checked. |
| Early finish | PASS | Concurrent different players and duplicate final answers close once; one missing keeps 15 seconds; a mid-question joiner counts; skipped answers do not count. |
| Next | PASS | Refused while open and before six seconds after timeout or early finish; simultaneous operator requests return one success and one stale response. |
| End | PASS | Refused before the final question closes and its reveal pause completes. |
| Presentation projection | PASS | Operators control; assigned staff view only; players refused; no early answers, codes, staff, emails or full roster; final board contains only 4th–10th before the podium. |
| Switches | PASS | Operator-only changes appear in player and presentation polls. |
| Stats | PASS | Skip/miss streaks, question/board movement, three-place climber threshold, fastest answer, below-40% boundary, everyone-correct/early-finish moments and facts priority. |
| Departments | PASS | Frozen profile department; average correct; solo department ranked; equal displayed averages with different player counts tie and skip the next place; no-answer players omitted. |
| Codes and collection | PASS | Six-character alphabet, event uniqueness, forced collision retry, legacy codes, lower case/spaces/dashes, and simultaneous collection recorded once. |
| Ratings and retention | PASS | One changeable rating per player; closed after switch-off; purge removes ratings, stats, department snapshots and display state. |

| Verification | Result | Details |
| --- | --- | --- |
| Focused orientation app tests | PASS | 77 tests passed using the README command. |
| Opt-in orientation database tests | PASS | All 35 tests passed together on the final code: 21 original and 14 new, including cached-facts, cached-leader privacy and hidden-name regressions. |
| Full SQL suite | PASS | All 77 files and 13,642 checks passed together. After the final display-cache refinements, all four orientation SQL files and 80 checks passed again. The earlier run and isolated Discovery retry remain in the evidence directory. |
| Full app suite | PASS after isolated retries | 273 files; 2,307 tests: 2,049 passed, 258 optional skips, zero remaining failures/cancellations. Dashboard and stored-content files passed alone after watchdog stalls. The latest UI and sound cases passed again; the two new cache cases passed in the opt-in database run. |
| CI recovery database tests | PASS | All ten opt-in recovery isolation tests passed separately. |
| TypeScript | PASS | Explicit tsc --noEmit --incremental false passed. Application TypeScript is unchanged since the final production build. |
| Production build | PASS | Final build includes both presentation URLs and their account guards. |
| Student copy guard | PASS | 11 copy-guard tests passed; stored-content copy checks also passed. |
| Production browser rehearsal | PASS | Official quiz, four player accounts, 100/200 admission and 300 refusal, two departments including one solo player; all 15 questions, right/wrong/no answer, early finish, timeout, spare, facts, boards, draw, finale, collection and rating. Main actions used the presentation bar alone. |
| Presentation and phones | PASS | Every hall stage at 1920×1080 and 1280×720; host at 1280; iPhone/Android browser profiles at 375 in both setups. Full ten-row/final seven-row boards, long questions/options, reduced motion, and Space protection on End/Draw were also checked. |
| Text contrast | PASS | New tile, hall-answer and medal palettes have a minimum measured contrast of 6.08:1; letters and shapes accompany tile colours. |
| Sound playback | PASS | Real Web Audio context running; 216 oscillator cues and 48 podium noise bursts; measured non-zero output peak 0.1193. Event mute reached the audio gain in 513 ms; volume 0.3 survived reload; resume and reconnect cue deduplication passed. |
| Share image | PASS | Real 1200×1200 PNG downloaded and inspected; logo, this player's rank/correct total and campusintell.com only. Native file-share payload checked with a browser stub; an operating-system share sheet was not exercised. |
| Native operating-system share sheet | NOT RUN | File payload checked with a browser stub; the real PNG download was inspected. |
| 300-player direct local load | PASS (HTTP and scoring) | 300 joined; all 4,500 answers locked, none late, failed or missed; all 300 answered all 15. All 300 final results read; zero score mismatches or rank inversions; 0 request errors in 69,090 requests. The database poll-time gate below remains failed. |
| Poll database time | FAIL | 3.249 ms mean across 59,220 live orientation_poll RPC calls versus phase 2's approximately 2 ms. Isolated warm cached reads measured 1.280 ms across 1,500 calls. The loaded result does not clear the timing guard; readiness remains blocked. |
| Scope and whitespace | PASS | 50 changed/new orientation files; no staged files; original checkout clean; git diff --check passed. |

The presentation sign-in return uses `/orientation/screen/<event UUID>` so the selected event survives the shared auth guard without a query string. The original query URL remains supported. The screen-route 503 was the test mock missing the request parser's relative `./config` import; only that mock was fixed. Existing assertions were preserved. Practice reset starts a fresh sound-countdown key while reconnects retain consumed cues.

The first complete load run had correct scores and ranks and zero request errors, but its mean poll database time was 6.52 ms under detailed nested SQL tracing. The display path was then improved: fact text is stored once with the closed question and updated when a name is hidden; cached room reads skip a redundant tally lookup; streaks use the previous stored streak plus the newly closed answer; the personal display uses one prepared indexed query; the compatibility board reuses the stored leaders for an unchanged roster. Roster changes and frozen/drawn results retain the original board path. Score, time, position and prize calculations are unchanged. The final run below uses normal top-level query timing; the earlier runs and tracing profile remain in the evidence directory. Another attempt coincided with a host load average of 213 and failed with network/timeouts; later complete runs had zero request errors and mismatches but still measured 3.17 and 3.53 ms before the final cache improvements.

| Request | Count | p50 ms | p95 ms | p99 ms | Errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| answer | 4,500 | 14 | 355 | 678 | 0 |
| host command | 20 | 29 | 170 | 304 | 0 |
| host poll | 465 | 25 | 194 | 360 | 0 |
| join | 300 | 12 | 21 | 46 | 0 |
| poll (live) | 59,211 | 13 | 183 | 365 | 0 |
| poll (lobby) | 3,761 | 9 | 46 | 54 | 0 |
| poll (results) | 833 | 61 | 184 | 262 | 0 |

The direct load used `--direct --local --players 300 --results-seconds 7`, with no site server, browser, test runner or build running alongside it. It exercised the Data API, not a hosted site. Query instrumentation used the local stack administrator and was restored afterward. Temporary SQL-suite memory settings were also restored before the load. Compared with phase 2's calm direct run: live poll p95 183 ms versus 662 ms, answer p95 355 ms versus 853 ms, host-command p95 170 ms versus 937 ms. The HTTP latency gates passed, but the loaded database mean remains above the required budget. Background indexing and system scanning were active around this run; their exact contribution is unproven. An idle-machine confirmation or a decision about the measured budget is still needed. Earlier machine-sleep and saturation failures are preserved; no assertion or game duration was weakened.

Browser evidence is in `/private/tmp/orientation-event-evidence/screenshots/`; the complete list and visual review record are in `screenshots-reviewed.json` beside it. All **77 screenshots** and the downloaded share image were viewed. Hall content fits both sizes without scrolling, overlap or clipping. Phone answer/final pages use ordinary vertical scrolling at 375 px. Initial transition captures of pending draw/third place have clear stable `layout-pending-draw-*` and `layout-third-*` replacements. The share image is `/private/tmp/orientation-event-evidence/downloads/campusintell-orientation.png`.

The local evidence directory also contains `focused-app.log`, `orientation-database.log`, `original-only-database.log`, `event-only-database.log`, `database-suite-final.log`, `orientation-sql-final.log`, `database-suite.log` (earlier run), `discovery-only-sql.log`, `app-summary.json`, the 69 app batch logs and isolated reruns, `typescript.log`, `production-build.log`, `rehearsal.json`, `browser-extras.json`, `practice-browser.json`, `layout-browser.json`, `sound-switch.json`, `share-download.json`, `load-report.json`, `live-poll-timing.json`, `poll-timing.json`, and the final `git-status.txt`. Local account credentials are private and are not part of the report or repository.

Files changed: the orientation API command route and new screen API; orientation/admin layouts and presentation pages; existing host/phone/join/card/result/question components plus the new console, phone views, tiles, room cards, presentation and browser hooks; the contract, polling/clock helpers, event flow, personal copy, sound and share utilities; their orientation app/database tests and fixture; `styles/orientation.css`; the two new orientation SQL tests and phase-2 fixture timing; the five migrations below; this README. `git-status.txt` records every path.

Once the timing gate is resolved, apply in this order with the lobby closed:

1. Push the compatible app first: old database responses and legacy claim codes remain accepted.
2. Apply `20261204100000_orientation_admission_codes.sql`.
3. Apply `20261204100100_orientation_early_finish_flow.sql`.
4. Apply `20261204100200_orientation_event_stats.sql`.
5. Apply `20261204100300_orientation_event_projection.sql`.
6. Apply `20261204100400_orientation_screen_controls.sql`.
7. Rehearse before opening the official lobby. All five migrations were applied locally for this verification.

The owned Supabase stack, production server and test browser are stopped; Docker is empty. Work memory was restored to 4 MB and query tracking to top before shutdown. All changes remain uncommitted and unstaged; nothing was pushed, deployed, linked or run against a hosted project.


## Stored fact pool

Migration: `supabase/migrations/20261204130000_orientation_facts.sql`.

Ship the compatible app first, then apply this migration with the lobby closed. The database sends facts as `[{kind,text}]` or `[]`; the contract also accepts the previous array of up to three strings. Every parsed fact keeps `{kind,text}`; a legacy string becomes `{kind:null,text}`. The app can select its heading from the kind. No styles, Dashboard, scoring, answers, timers, prizes or finale code change.

Only rounds 2, 4, 6, 8, 12 and 14 compute and store a fact, at most one each; all other rounds store empty fact arrays and subject metadata. Those facts screens also determine repeat filtering. A candidate cannot repeat the last nonempty facts screen's kind, named person or department, including a named person's department. Empty rounds and ordinary answer screens do not reset those exclusions. If every eligible candidate is excluded, the stored array is empty. Polls read the cache; hiding a name rewrites the fact and its public cache from private subject metadata without rereading answers. Existing historical fact caches are converted once in round order by the migration; all other stored stats stay intact.

| Kind | Qualification | Final text template |
| --- | --- | --- |
| department | Highest correct share across at least two playing departments; missed answers remain in the denominator | {department} students have {percentage}% right so far, the best in the hall. |
| toughest | The current or previous counted question has the lowest share so far, strictly below 50% | Only {percentage}% got question {number} right, the toughest so far. |
| perfect | At least one player, fewer than the room total, has every counted answer right | 1 player hasn't missed a question yet. / {players} players haven't missed a question yet. |
| close | The top two are level on correct answers or one answer apart | The top 2 are level on {score} correct. Speed decides. / The top 2 are just 1 correct answer apart. |
| climber | Biggest rise across two counted questions; at least 2 places and at least 5% of the room, rounded up | {name} jumped {movement} places. |
| streak | Longest current streak, at least 4 | {name} has {streak} right in a row. |
| fastest | A strict new game record in the current or previous counted question; matching an older record does not qualify | {name} got question {number} right in {seconds} s, the fastest of the game. |
| trend_up | Latest two questions against the two before; increase of at least 15 percentage points before rounding | {percentage}% got the last two right, up from {before}%. |
| trend_down | The same comparison; decrease of at least 15 percentage points before rounding | {percentage}% got the last two right, down from {before}%. |
| stakes | Question 14 only; uses the existing correct-count/time ranking for the leader or exact top tie | {tied} players are tied at the top going into the final question. / {name} leads with {score} correct going into the final question. |

Names use the existing consented public name or `Name hidden`. Percentages display as whole numbers; eligibility thresholds use the unrounded shares. Seconds keep up to two decimal places without trailing zeroes. A single perfect player uses "1 player hasn't missed a question yet." Public fact objects contain only `kind` and `text`; subject IDs and department IDs remain private.

Selection uses measured interest rather than a fixed list: tougher recent questions and larger trends score higher; a rarer perfect group, a larger climb, a longer streak, a bigger department lead and a faster new record are more interesting. Stakes has the highest score at 14. Repeat exclusions apply before interest ranking. Equal interest is resolved deterministically by kind and subject, so polls never reshuffle a fact.

### Facts assertion changes

Only facts assertions in `lib/orientation/event.database.test.cjs` change. An AST audit confirms 119 original assertions remain verbatim. Two name-privacy assertions change only their text-field extraction; their expected names and masking rules remain identical. Eleven facts-content assertions now check the new format/rules. Raw cache-equality, score, movement and moments checks remain unchanged. The hook emits byte-for-byte identical JavaScript after its approved type-signature/import change. Evidence: `/private/tmp/orientation-facts-evidence/assertion-audit.json`. The two affected test titles describe the new facts behavior.

| Old assertion | New assertion |
| --- | --- |
| Question 3: first fact matches `students are on a roll` | At most one fact, with an allowed kind and exactly `kind`/`text` fields |
| Question 3: second fact matches `Biggest climbers:` | Exactly one fact qualifies in this fixture |
| Question 3: second fact contains `Alpha Local ▲ 7` | The selected fact describes Alpha's new 0.5 s game record on question 3 |
| Question 3: second fact contains `Golf Local ▲ 3` | The selected kind differs from the previous facts screen |
| Question 3: second fact excludes Foxtrot | The selected person and department differ from the previous facts screen; climbers require 2 places and 5% of the room |
| Question 3: third fact matches `in a row` | The selected kind is `fastest`; a selected streak must be at least 4 |
| Question 14: first string mentions the final question | The single fact is `stakes`, its text mentions the final question, and the repeat checks hold |
| Everyone-correct fixture: first fact is a department fact | At most one valid fact; exactly one qualifies in this fixture |
| Everyone-correct fixture: second fact says 2 players are still perfect | The selected kind is `fastest`, rather than requiring an unselected perfect candidate |
| Everyone-correct fixture: third fact starts `Fastest:` | The selected text describes a game record on question 1 or 2 |
| Cached-facts fixture: text starts `Fastest: Amara Local` | The fact text names Amara Local and matches the full new question-1 game-record wording |

Exact old/new code for every changed facts assertion and the added assertion helper is saved in [facts-assertions.patch](/private/tmp/orientation-facts-evidence/facts-assertions.patch).

### Privacy/cache block: each changed line

The first line keeps the raw cache comparison and updates the facts-content expectation to the new fastest wording. The second keeps both name-privacy expectations and its raw cache comparison.

Cached fact text, old line 254:

```js
assert.deepEqual(cached(),poll.room.facts);assert.match(cached().join(' '),/Fastest: Amara Local/)
```

New line 271:

```js
assert.deepEqual(cached(),poll.room.facts);assert.match(cached().map(fact=>fact.text).join(' '),/Amara Local got question 1 right in [0-9.]+ s, the fastest of the game\./)
```

Hidden fact text, old line 258:

```js
assert.deepEqual(hidden,cached());assert.doesNotMatch(hidden.join(' '),/Amara Local/);assert.match(hidden.join(' '),/Name hidden/)
```

New line 275:

```js
assert.deepEqual(hidden,cached());assert.doesNotMatch(hidden.map(fact=>fact.text).join(' '),/Amara Local/);assert.match(hidden.map(fact=>fact.text).join(' '),/Name hidden/)
```


### Facts fixture changes

Only `components/orientation/event-ui.test.cjs:10` needed a fixture normalization. Every assertion in that file is unchanged. The exact entire-file comparison and assertion audit pass. No other nonempty facts string fixtures were found in the app/component/library/script tests; empty arrays already match both formats.

Old:

```js
facts:['Taxation students are on a roll: 88% correct so far']
```

New (the parsed form of the same legacy string):

```js
facts:[{kind:null,text:'Taxation students are on a roll: 88% correct so far'}]
```

### Facts verification — 5 December 2026

**Readiness: BLOCKED by the inherited loaded database poll-mean target.** The fact pool is implemented and all requested functional, app, SQL, runtime, upgrade and HTTP/scoring load checks pass. Loaded database poll time is **2.319 ms mean**, above the approximately **2 ms** target. That budget has not been relaxed or marked passed; the remaining mean-time gap was not isolated by this task.

Worktree: `/Users/moon/Desktop/Campusintel-worktrees/orientation-facts`
Branch: `feature/orientation-facts`
HEAD/base: `0366c670226369dfb06a95c17d3821af5d35c882`

The migration is `supabase/migrations/20261204130000_orientation_facts.sql`. Apply the compatible app first, then this migration with the lobby closed. Nothing was applied to a hosted project. RoomFacts remains the temporary two-read adaptation; its heading is unchanged for replacement by the other task at merge.

| Check | Result | Evidence |
| --- | --- | --- |
| Each kind qualifying and not; thresholds | PASS | All 78 new facts SQL checks pass, including 50%, 2-place/5%, 4-streak and 15-point boundaries, stale/equal fastest records and stakes at 14 only |
| No repeated kind/person/department; at most one fact; empty rounds | PASS | SQL tests plus all 15 stored rounds and six facts screens in the 300-player run |
| Hide-name rewrite and public shape | PASS | All named kinds tested; public objects contain only kind/text; existing privacy expectations and raw cache comparisons retained |
| Existing orientation SQL | PASS | 80 existing checks; with the new facts checks, 5 files and 158 checks passed together; `orientation-sql.log` |
| Existing orientation runtime database tests | PASS | All 35 passed, zero skips/failures/cancellations; `runtime.log` |
| Full SQL suite | PASS | **79 files, 13,737 checks**, 774 seconds; `sql.log` |
| Legacy-cache migration rehearsal | PASS | **18 additional checks** execute the exact migration against old three-fact/string caches with the new column initially absent; scores, timing, other stats and event/finale fields preserved; masking and repeat rules work. Rolled back, with private function definitions and grants restored exactly; `upgrade.log`, `upgrade-summary.json`, `upgrade-check.sql` |
| Full app suite | PASS | **2,016 passed, 270 optional skips**, zero failures/cancellations; 2,286 tests total; `app.log` |
| TypeScript | PASS | `tsc --noEmit --incremental false`; `typescript.log` |
| Production build | PASS | Node 22 / `pnpm build`, including TypeScript and page generation; `production-build.log` |
| Focused orientation UI | PASS | All 9 checks, every original assertion unchanged; `ui.log` |
| Contract compatibility and kind retention | PASS | All ten kinds preserved, legacy strings become kind:null, normalized objects parse again, empty arrays and strict field validation; `/private/tmp/orientation-facts-contract-check.cjs` |
| Assertion and scope audits | PASS | 119 assertions verbatim, two privacy text-input adaptations preserve expectations, raw cache equality retained; hook runtime unchanged; RoomCards differs only in the two reads; UI fixture differs only in shape. Non-fact stats computation prefix is verbatim; `assertion-audit.json`, `sql-preservation-audit.json` |
| 300-player direct local load | PASS — HTTP/scoring/facts | `--direct --local --players 300 --results-seconds 15`; `load-report.json`, `load.log`, `load-facts.json` |
| Loaded database poll mean, inherited approximately 2 ms budget | **FAIL** | **2.319 ms across 77,522 RPC calls** in the final-close capture; `live-poll-timing.json` |

### Load figures

All **300 players joined** and answered all 15 questions. **4,500 answers locked**, none late, failed or missed. All **300 final results** were read, with **zero score mismatches or rank inversions**. There were **0 request errors in 87,428 measured requests** and **no refused/retried Next messages**. The game lasted 522 seconds with the requested 15-second results pause.

| Request | Count | p95 ms | Errors |
| --- | ---: | ---: | ---: |
| answer | 4,500 | 164.464 | 0 |
| host command | 19 | 172.013 | 0 |
| host poll | 586 | 90.860 | 0 |
| join | 300 | 17.594 | 0 |
| poll (live) | 77,507 | 77.420 | 0 |
| poll (lobby) | 3,672 | 13.270 | 0 |
| poll (results) | 844 | 150.661 | 0 |

Live poll p95 **77.42 ms** clears the 800 ms HTTP bar. Answer, join and host-command p95 values clear their 1,500 ms bars. The database mean above is a separate measurement and remains over its inherited target.

`orientation_store_event_stats` ran **15 times for 15 closed rounds**: **1366.637 ms total**, **91.109 ms mean per closed round** (also per call in this run). This is inclusive stats-function time, not time per poll. It was measured with PostgreSQL PL-function counters and normal top-level query tracking, without nested SQL tracing.

The stored-fact audit found a maximum of one fact per round, matching public caches and no repeated kind/person/department on consecutive nonempty facts screens. Actual displayed kinds were fastest (2), perfect (4), climber (6), perfect (8), climber (12), close (14).

Before the load, Docker contained only the owned stack and no other test/build process was detected. **22 process snapshots at 30-second intervals** during the run found no other active build/test. This supports the recorded isolation; it is not a continuous process trace. Evidence: `load-preflight.json`, `load-isolation.jsonl`.

### Cleanup and delivery

The owned `orientation_facts` stack was stopped. The final Docker snapshot contains no running containers. A separate task’s `orientation_join_staff` stack was briefly observed during cleanup and was left alone. All 300 load accounts and the temporary operator were deleted. Before shutdown, the database had zero players, auth users and round-stat rows remaining; the upgrade rehearsal was rolled back. SQL-test work memory was restored from 128 MB to **4 MB**, function tracking to **none**, and query tracking to **top**. Evidence: `sql-memory.json`, `final-settings.json`, `stack.json`, `shutdown.log`.

All evidence is local in `/private/tmp/orientation-facts-evidence/`. The initial standalone upgrade-harness setup lacked pgTAP initialization; that test-only setup was corrected and all 18 rehearsal checks then passed. No application code or assertion was weakened for that retry.

### Files changed

| File | Change |
| --- | --- |
| `supabase/migrations/20261204130000_orientation_facts.sql` | Private subject metadata, interest-ranked fact pool, stored single-fact cache, hide-name rewriting and one-time conversion of historical facts |
| `supabase/tests/orientation_facts.test.sql` | 78 new checks covering kinds, thresholds, exclusions, empty facts, privacy and stored reads |
| `lib/orientation/contract.ts` | Both input formats normalize to objects while preserving kind; legacy strings use kind:null |
| `lib/orientation/event.database.test.cjs` | Facts assertions updated as listed above; protected scoring/movement/moments/cache checks retained and name-privacy expectations unchanged |
| `components/orientation/RoomCards.tsx` | Exactly the two approved RoomFacts text reads; no heading or other component change |
| `components/orientation/useQuizPoll.ts` | ZodTypeDef import and schema input type only; emitted JavaScript identical |
| `components/orientation/event-ui.test.cjs` | One facts fixture normalized; every assertion unchanged |
| `scripts/orientation/README.md` | Rollout instructions, final text templates, old/new assertions and fixtures, and this report |

All changes live in this one worktree/branch and remain **uncommitted and unstaged**. Nothing was pushed, merged, deployed, linked or run against a hosted project. Final `git status --short` has eight entries:

```text
 M components/orientation/RoomCards.tsx
 M components/orientation/event-ui.test.cjs
 M components/orientation/useQuizPoll.ts
 M lib/orientation/contract.ts
 M lib/orientation/event.database.test.cjs
 M scripts/orientation/README.md
?? supabase/migrations/20261204130000_orientation_facts.sql
?? supabase/tests/orientation_facts.test.sql
```

HEAD remains `0366c670226369dfb06a95c17d3821af5d35c882`. The exact facts-assertion and fixture diffs are [facts-assertions.patch](/private/tmp/orientation-facts-evidence/facts-assertions.patch) and [facts-fixtures.patch](/private/tmp/orientation-facts-evidence/facts-fixtures.patch). The complete local diff, including new SQL files, is `/private/tmp/orientation-facts-evidence/facts-source.patch`.
<!-- BEGIN ORIENTATION UI POLISH REPORT -->
### MC panel and phone polish, base 0366c67, 4 December 2026 (local)

Implemented the laptop-only MC panel preference and the phone/operator presentation changes on `feature/orientation-ui-polish`, in `/private/tmp/campusintel-orientation-polish`. The panel defaults to On, validates remembered On/Off values, and remains usable when storage is blocked. It never sends an event command. Off removes the panel and expands the controls and phone preview.

The phone has a stable header/timer area, centred waiting/countdown views, a draining answer timer, letter/shape/colour tiles, an explicit locked choice with dimmed alternatives, a focused personal result, clean room cards, the student's top-10 highlight and a prize ticket. Answers and room results use disclosures. The operator's main action stays at y=674 px with an 88 px target in the checked 1280×800 stages, in both MC modes; its PIN is 56 px. Unsaved prize drafts survive the setup dialog and still block Start/End; practice reset clears them.

**The existing loaded database poll-time gate remains BLOCKED.** No new load measurement is claimed. This change adds no migration, API call, polling stream, dependency or generated product image. Authentication, scoring, answer acceptance, round transitions and event-wide screen/sound switches retain their existing guards.

The [review report with embedded before-and-after screenshots](/private/tmp/orientation-ui-evidence/report.html) includes every requested phone state, both MC layouts through play and full-page finale screenshots. The canonical screenshot directories are `/private/tmp/orientation-ui-evidence/before/` and `after/`.

| Check | Result | Evidence |
| --- | --- | --- |
| Focused orientation tests | PASS | 78 tests; `focused.log`. |
| Device preference and UI interactions | PASS | `after-controls-checks.json`: default On, Off across reload, invalid/blocked storage, zero switch mutations, 11-to-8 timer drain, locked/dimmed choices, reduced motion and retained prize draft. |
| Operator layout | PASS | `after-checks.json`: 18 captures at 1280×800, unchanged main-button position/height, no panel scrolling or tile text overflow. |
| Selection layout | PASS | `after-targeted-checks.json`: every tile keeps its position and height after a choice. |
| Full application/workflow/TypeScript checks | PASS | 2,016 app tests passed, 270 optional skips; 43 workflow tests passed; TypeScript passed. |
| Production build and landing page | PASS after setup recovery | Normal frozen-lockfile dependencies; `build.log` and `landing-static.log`. The initial linked-dependency failure remains in `verification.log`. |
| Database/load/native share rehearsal | NOT RUN | UI-only scope; prior timing blocker retained. |

```text
PASS    Application tests — 2016 passed, 0 failed, 270 skipped
PASS    Workflow tests — 43 passed, 0 failed, 0 skipped
PASS    TypeScript — pnpm exec tsc --noEmit
PASS    Diff whitespace — tracked and untracked changes
PASS    Focused orientation tests — 78 passed, 0 failed
PASS    Production build — direct Node 22 pnpm build after normal frozen-lockfile install
PASS    The landing page (/) is a static page: built once, never re-rendered, 88.1 KB of HTML.
PASS    Browser controls and reviewed layouts
UI work: ready for review
Launch readiness: prior loaded database timing gate remains BLOCKED
```

Customer review used the real components with schema-validated synthetic projections for Ada Okafor, 287 joined players, right/wrong/missed answers, a personal top-10 row, own department, and winning/collected prizes. Chromium used the complete application stylesheet set and local font. This is UI evidence, not a new signed-in database rehearsal or a native Safari/share-sheet check.

Visual findings: the baseline host heading was overlapped by its sticky controls at 1280×800. The first polish pass cut off the longest question's last tile at 375×812, hid the bottom top-10 rows in the operator preview, and overflowed the MC answer tile; each was corrected. The final linked captures were visually inspected. Winner and collected phone content continues below the first viewport through normal vertical scrolling, with full-page evidence. No unreadable, overlapping or clipped content remained in the final checked play views.

| Phone state at 375 px | Before | After |
| --- | --- | --- |
| Lobby | [Before](/private/tmp/orientation-ui-evidence/before/phone-lobby-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-lobby-375.png) |
| Start countdown | [Before](/private/tmp/orientation-ui-evidence/before/phone-start-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-start-375.png) |
| Get ready | [Before](/private/tmp/orientation-ui-evidence/before/phone-ready-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-ready-375.png) |
| Question | [Before](/private/tmp/orientation-ui-evidence/before/phone-question-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-question-375.png) |
| Long question | [Before](/private/tmp/orientation-ui-evidence/before/phone-long-question-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-long-question-375.png) |
| Answer locked in | [Before](/private/tmp/orientation-ui-evidence/before/phone-locked-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-locked-375.png) |
| Correct result | [Before](/private/tmp/orientation-ui-evidence/before/phone-correct-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-correct-375.png) |
| Incorrect result | [Before](/private/tmp/orientation-ui-evidence/before/phone-incorrect-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-incorrect-375.png) |
| No answer | [Before](/private/tmp/orientation-ui-evidence/before/phone-no-answer-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-no-answer-375.png) |
| Facts | [Before](/private/tmp/orientation-ui-evidence/before/phone-facts-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-facts-375.png) |
| Top 10 | [Before](/private/tmp/orientation-ui-evidence/before/phone-top-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-top-375.png) |
| Final top 10 | [Before](/private/tmp/orientation-ui-evidence/before/phone-final-top-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-final-top-375.png) |
| Waiting for the draw | [Before](/private/tmp/orientation-ui-evidence/before/phone-draw-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-draw-375.png) |
| Podium reveal | [Before](/private/tmp/orientation-ui-evidence/before/phone-third-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-third-375.png) |
| Department result | [Before](/private/tmp/orientation-ui-evidence/before/phone-departments-375.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-departments-375.png) |
| Finale | [Before](/private/tmp/orientation-ui-evidence/before/phone-finale-375-full.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-finale-375-full.png) |
| Prize ticket | [Before](/private/tmp/orientation-ui-evidence/before/phone-winner-375-full.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-winner-375-full.png) |
| Prize collected | [Before](/private/tmp/orientation-ui-evidence/before/phone-collected-375-full.png) | [After](/private/tmp/orientation-ui-evidence/after/phone-collected-375-full.png) |

The browser harness initially omitted shared styles, then retained a prior Off preference between sessions; the reported evidence uses the complete stylesheet set and operator labels matching the rendered state. The first controls-only retry hit a CDP navigation timeout alongside the full suite; its isolated follow-up is recorded without changing product timing or acceptance assertions.

All changes remain unstaged and uncommitted for review. The original checkout remains unchanged; nothing was pushed, deployed, linked or run against hosted data. The temporary browser and preview server are stopped.
<!-- END ORIENTATION UI POLISH REPORT -->


### Stats do not queue polls, 5 December 2026 (local)

Worktree: `/Users/moon/Desktop/Campusintel-worktrees/orientation-stats-nowait`. Branch: `fix/orientation-stats-nowait`. HEAD: `54eb55101be28b8a0aa0356f9c2efc3b1b5e543f`.

The new migration is `supabase/migrations/20261205100000_orientation_stats_nowait.sql`. Both the base tally and stats computation use the existing answer key through `pg_try_advisory_xact_lock`. A losing poll returns committed standings. An unfinished predecessor defers display writes so a later poll can store complete streaks and movement. Only questions 2, 4, 6, 8, 12 and 14 select facts; historical non-fact caches are cleared without rewriting other stats. The deployed app already supports missing counts and empty room arrays. No app or student-facing text changed, and no app-first rollout is required. The applied `20261204130000_orientation_facts.sql` is untouched.

**The clean-answer load check remains FAIL:** the final run had 4,499 locked answers and one `closed` response. All 300 players joined before Start, all final results were read, and there were zero request errors, score mismatches or rank inversions. Answer acceptance was retained. The earlier approximately 2 ms database-poll comparison also remains FAIL; its threshold was not relaxed.

| Check | Result | Evidence |
| --- | --- | --- |
| Two transactions storing the same stats; second does not wait | PASS | Real transactions, 250 ms lock timeout and 1,500 ms statement timeout; uncommitted first writer remains invisible |
| Missing stats: player, host and screen | PASS | Actual projections parse with current schemas; correct answer and own result visible; counts/facts/moments/leaders absent until committed; host Next succeeds |
| Retry after failed stats computation | PASS | Injected insert failure rolls back claim, readiness and partial streak writes; next poll stores stats |
| Busy base tally and predecessor | PASS | Previously accepted answer is included after commit; prior committed standings remain visible; deferred streak/movement catches up |
| Facts only on scheduled rounds | PASS | SQL replacement raises if selection is attempted on a non-fact round; all fifteen rounds still store other stats; six facts in final load |
| Existing orientation checks | PASS | 7 SQL files / 525 checks; all 40 opt-in runtime checks pass together, including five new transaction cases |
| Full SQL suite | PASS | 81 files / 14,104 checks, 1,464 seconds; `sql.log` |
| Full app suite | PASS | 2,055 passed, 275 optional skips, zero failures/cancellations; `app.log` |
| Original stats parity | PASS | Same 4,500 score rows, 15 tallies and all non-fact fields across 15 snapshots; six scheduled facts identical; nine other rounds empty; `preservation.json` |
| EXPLAIN ANALYZE, questions 4 and 14 | PASS | Complete fact query and stats call, plus nested analyzed plans; `explain-summary.json` and `before/after-q*-*.log` |
| 300-player direct local load: complete clean-answer gate | FAIL | 4,499 locked / one closed / zero other or missed; 299 players answered all 15; extra strict harness exits 1 |
| Load transport, final scoring and request p95 budgets | PASS | Zero request errors in 81,061 requests; 300 final results; zero score mismatches/rank inversions; 3 winners |
| Loaded database poll mean, prior approximately 2 ms comparison | FAIL | 4.723 ms mean, 227.068 ms max across 75,725 top-level RPCs; includes lobby/live/results; `load-db-poll-timing.json` |
| TypeScript / production build | NOT RUN | No app code changed; conditional checks in this task |
| Hosted checks or deployment | NOT RUN | Local only; never linked, pushed, merged or deployed |
| Cleanup | PASS | Timing function/table removed; zero disposable users/players/answers/tallies/stats; local config and gateway restored; owned stack stopped |

Final load: `--direct --local --players 300 --results-seconds 15`, original 60-second arrivals. Game and final-results read: 528 seconds. The PostgREST pool stayed at 10 connections.

| Request | Count | p95 ms | Max ms | Errors |
| --- | ---: | ---: | ---: | ---: |
| answer | 4,500 | 1085.551 | 1826.761 | 0 |
| host command | 20 | 848.379 | 918.594 | 0 |
| host poll | 516 | 643.752 | 1366.466 | 0 |
| join | 300 | 20.936 | 68.581 | 0 |
| poll (live) | 71,212 | 634.810 | 2101.040 | 0 |
| poll (lobby) | 3,729 | 14.051 | 109.965 | 0 |
| poll (results) | 784 | 536.135 | 774.839 | 0 |

Stats duration is the winning `orientation_store_event_stats` call from entry through its cache insert, measured once per question with a temporary private timing insert. It is not per-poll time. The measurement insert is excluded and the instrumentation is removed afterward.

| Question | Stats ms | Stored facts |
| --- | ---: | ---: |
| 1 | 23.811 | 0 |
| 2 | 63.270 | 1 |
| 3 | 71.925 | 0 |
| 4 | 137.417 | 1 |
| 5 | 76.855 | 0 |
| 6 | 147.197 | 1 |
| 7 | 68.258 | 0 |
| 8 | 141.168 | 1 |
| 9 | 33.772 | 0 |
| 10 | 42.247 | 0 |
| 11 | 29.089 | 0 |
| 12 | 67.507 | 1 |
| 13 | 92.673 | 0 |
| 14 | 59.533 | 1 |
| 15 | 100.476 | 0 |

EXPLAIN used a deterministic 300-player / 4,500-answer fixture. Stats-call totals include nested plan tracing; compare the table separately from the loaded durations above.

| Question | Fact pool before → after ms | Stats call before → after ms | Display update before → after ms |
| --- | ---: | ---: | ---: |
| 4 | 5.561 → 5.332 | 42.341 → 42.519 | 3.851 → 4.797 |
| 14 | 12.193 → 11.214 | 190.102 → 48.034 | 146.152 → 6.631 |

The question-14 bottleneck was the display update: four nested scans each read an average of 150 tally-score rows for each of 300 players, rejecting 44,850 join pairs per scan. The rewrite correlates each lookup to both primary-key columns and reads one row per player. The existing index suffices. The fact pool was not the dominant query and stays unchanged; only its six-round invocation gate changes.

Two earlier local loads are preserved in `attempt-1/` and `attempt-2/`. They failed with socket errors. The second captured `UND_ERR_SOCKET: other side closed` alongside Kong warnings that its implicit 512 worker connections were exhausted. For the final run only, the owned local gateway used `worker_connections 4096`; PostgreSQL stayed at a 10-connection API pool. The final gateway log contains no connection-limit warnings. The original gateway configuration was restored and the stack stopped. No production or hosted configuration changed.

The first SQL regression run exposed a fixture double-counting its initial answer counter; its setup was corrected. Existing facts fixtures now check question 3's record on the question-4 facts screen and question 1's cached-name masking on the question-2 screen. Original movement, name-privacy, cache, score and timing assertions are retained. The previous wait expectation now requires an immediate poll and the same eventual accepted-answer standings.

Changed files: the new migration; `supabase/tests/orientation_stats_nowait.test.sql`; `lib/orientation/stats-nowait.database.test.cjs`; `lib/orientation/standings.database.test.cjs`; `lib/orientation/event.database.test.cjs`; this README.

All evidence and reproducible local harnesses are in `/private/tmp/orientation-stats-nowait-evidence/`. `cleanup-audit.log` verifies removal of test data and instrumentation. All six repository changes remain unstaged and uncommitted.

```text
 M lib/orientation/event.database.test.cjs
 M lib/orientation/standings.database.test.cjs
 M scripts/orientation/README.md
?? lib/orientation/stats-nowait.database.test.cjs
?? supabase/migrations/20261205100000_orientation_stats_nowait.sql
?? supabase/tests/orientation_stats_nowait.test.sql
```
