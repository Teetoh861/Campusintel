// lib/entitlements/payments.database.test.cjs — Real concurrent sessions against a LOCAL database for payments part 1:
// five concurrent fulfils of one order; webhook, return page, catch-up and operator racing on one order; two orders for
// one semester both paid; a double tap on create; a refund racing fulfilment; a Session plan's second half racing
// term-set; LEGACY500 paid twice at once, switched off while an order is made, and paid while it is switched off; a card
// refund paid by hand while Bachs reports on it and refund-retry runs; a refund already sent to Bachs while someone
// tries to pay it by hand. Every racer queues behind a held lock first, so the race is real. The installed write
// functions take every lock before their one clock read and nothing after it.
// Needs 20261102190000_payments.sql. Opt in, one file at a time:
//   PAYMENTS_DB_TEST=1 PAYMENTS_DB_CONTAINER=supabase_db_<isolated project> node --test lib/entitlements/payments.database.test.cjs
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { spawn, spawnSync } = require('node:child_process')

const enabled = process.env.PAYMENTS_DB_TEST === '1'
const container = process.env.PAYMENTS_DB_CONTAINER
if (enabled) assert.ok(container?.startsWith('supabase_db_') && container !== 'supabase_db_Campusintel',
  'set PAYMENTS_DB_CONTAINER to the isolated test stack')
const psql = ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-XAtq', '-v', 'ON_ERROR_STOP=1']
const BUA = '10000000-0000-4000-8000-000000000002'
const L200 = '20000000-0000-4000-8000-000000000002'
const FIRST = '30000000-0000-4000-8000-000000000001'
const users = []

function sql(statement) {
  const result = spawnSync('docker', psql, { input: statement, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}
function background(statement) {
  const child = spawn('docker', [...psql, '-c', `set statement_timeout = '30s'; set lock_timeout = '30s'; ${statement}`],
    { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  let error = ''
  child.stdout.on('data', value => { out += value })
  child.stderr.on('data', value => { error += value })
  return new Promise((resolve, reject) => child.on('error', reject).on('close', code => {
    if (code !== 0) reject(new Error(error)); else resolve(out.trim().split('\n').pop())
  }))
}
const until = async (predicate, label, timeoutMs = 10_000) => {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${label}`)
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}
const json = text => JSON.parse(text)

/** Hold a student's entitlement-account lock (and, for calendar races, the calendar shared) until every racer is
 * queued behind a lock, then let them all go. */
async function raceBehind(userId, racers, { calendar = false } = {}) {
  const marker = `payments-holder-${randomUUID()}`
  const holder = background(`/* ${marker} */ begin;
    select pg_advisory_xact_lock(hashtextextended('entitlement-account:${userId}', 0));
    ${calendar ? "select pg_advisory_xact_lock_shared(hashtextextended('academic-calendar', 0));" : ''}
    select pg_sleep(300); commit;`)
    .catch(() => undefined)
  await until(() => sql(`select count(*) from pg_stat_activity where wait_event = 'PgSleep'
    and query like '%${marker}%'`) !== '0', 'the account lock holder')
  const tags = racers.map(() => `payments-racer-${randomUUID()}`)
  const running = racers.map((statement, i) => background(`/* ${tags[i]} */ ${statement}`))
  await until(() => Number(sql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock'
    and (${tags.map(tag => `query like '%${tag}%'`).join(' or ')}) and query not like '%pg_stat_activity%'`)) === racers.length,
  'every racer to queue')
  sql(`select pg_terminate_backend(pid) from pg_stat_activity where query like '%${marker}%'
    and query not like '%pg_stat_activity%'`)
  await holder
  return Promise.all(running)
}

function student(department = BUA) {
  const user = randomUUID()
  const session = randomUUID()
  users.push(user)
  sql(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,
    raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000','${user}','authenticated',
    'authenticated','pay-race-${user}@example.test','fixture-only',now(),'{}','{}',now(),now());
    insert into auth.sessions(id,user_id,created_at,updated_at) values('${session}','${user}',now(),now());
    update public.profiles set first_name='Ada',department_id='${department}',academic_level_id='${L200}',
      academic_period_id='${FIRST}' where id='${user}';`)
  return { user, session }
}
const service = call => `set role service_role; select ${call};`
// Read as postgres: the service role cannot read profiles.
const revision = p => sql(`select revision from public.profiles where id='${p.user}'`)
const createCall = (p, plan, request, path = '/access', code = null) => `public.create_payment_order(
  '${p.session}','${plan}',${revision(p)},'${request}','${path}','fake'${code === null ? '' : `,'${code}'`})`
const order = (p, plan = 'standard_semester', path = '/access', code = null) =>
  json(sql(service(createCall(p, plan, randomUUID(), path, code)))).order.id
const fulfilCall = (orderId, payment, amount = 400000, source = 'webhook') =>
  `public.fulfil_payment('${orderId}','fake','${payment}','succeeded',${amount},'NGN','card',clock_timestamp(),'${source}','race')`
const identity = () => randomUUID().replaceAll('-', '').repeat(2)
const refundCall = (orderId, request) => `public.refund_order('${orderId}','standard','${request}',
  array['${identity()}'],'Ops','race test',clock_timestamp())`
const grants = orderId => Number(sql(`select count(*) from public.entitlement_grants where order_id='${orderId}'`))
const promoUses = p => sql(`select count(*) from private.promo_code_uses where user_id='${p.user}'`)
// LEGACY500 is for Accounting students, found by the department key as the migration finds it.
const accountant = () => student(sql(`select id from public.departments where key = 'accounting'`))
const PROMO_ACTOR = 'Race'
const promoSwitch = active => `public.admin_set_promo_code('LEGACY500',${active},'${PROMO_ACTOR}','promo race test')`
const secondTermSql = `select t.id from private.academic_terms t join public.academic_periods p on p.id = t.academic_period_id
  where t.session_label = (select session_label from private.academic_terms order by resumes_on limit 1)
    and p.key = 'second-semester'`

before(() => {
  if (!enabled) return
  sql(`update private.payment_policy set sales_open = true where singleton`)
})
after(() => {
  if (!enabled) return
  sql(`update private.payment_policy set sales_open = false where singleton`)
  // Orders outlive their student (user_id set null), so remove this file's payment rows explicitly or they pin the
  // calendar terms other suites delete. Payment logs are append-only; replica mode skips that trigger for cleanup only.
  const ids = users.map(id => `'${id}'`).join(',')
  if (users.length) assert.equal(sql(`create temporary table race_orders as select id from private.payment_orders where user_id in (${ids});
    delete from auth.users where id in (${ids});
    set session_replication_role = replica;
    delete from private.promo_reports where code = 'REPORT500';
    delete from private.promo_report_recipients where code = 'REPORT500';
    delete from private.promo_report_exclusions where order_id in (select id from race_orders);
    delete from private.payment_events where order_id in (select id from race_orders);
    delete from private.plan_use_events where order_id in (select id from race_orders);
    delete from private.promo_code_uses where order_id in (select id from race_orders);
    delete from private.promo_codes where code = 'REPORT500';
    delete from private.payment_alerts where order_id in (select id from race_orders);
    delete from private.payment_refunds where order_id in (select id from race_orders);
    delete from private.payment_fulfilments where order_id in (select id from race_orders);
    delete from private.payment_orders where id in (select id from race_orders);
    delete from private.entitlement_events where event in ('payment.promo-on', 'payment.promo-off', 'payment.promo-report-to')
      and actor = 'operator:${PROMO_ACTOR}';
    set session_replication_role = origin;
    select count(*) from private.payment_orders where id in (select id from race_orders);`), '0',
  'the race file leaves no payment orders behind')
  sql(`delete from private.academic_term_extensions where term_id in (${secondTermSql})`)
  sql(`delete from private.academic_terms where id in (${secondTermSql})
    and not exists (select 1 from public.entitlement_grants g where g.course_term_id = academic_terms.id)`)
})

test('five concurrent fulfils of one order write one grant set and answer the same', { skip: !enabled }, async () => {
  const p = student()
  const id = order(p)
  const payment = `ch_${randomUUID().replaceAll('-', '')}`
  const results = await raceBehind(p.user, Array.from({ length: 5 }, () => service(`${fulfilCall(id, payment)}::text`)))
  assert.equal(new Set(results).size, 1, 'every racer gets the first answer')
  assert.equal(json(results[0]).outcome, 'fulfilled')
  assert.equal(grants(id), 1, 'one grant')
  assert.equal(sql(`select count(*) from private.payment_fulfilments where order_id='${id}'`), '1', 'one fulfilment')
})

test('webhook, return page, catch-up and operator on one order: one grant set, one answer', { skip: !enabled }, async () => {
  const p = student()
  const id = order(p, 'standard_session')
  const payment = `ch_${randomUUID().replaceAll('-', '')}`
  const results = await raceBehind(p.user, ['webhook', 'return', 'reconcile', 'operator']
    .map(source => service(`${fulfilCall(id, payment, 700000, source)}::text`)))
  assert.equal(new Set(results).size, 1, 'the same answer for every source')
  assert.equal(grants(id), 2, 'one Session grant set')
  assert.equal(sql(`select status from private.payment_orders where id='${id}'`), 'paid')
})

test('two orders for one semester, both paid at once: one grants, the other is a duplicate', { skip: !enabled }, async () => {
  const p = student()
  const first = order(p, 'standard_semester', '/access')
  const second = order(p, 'standard_semester', '/courses')
  assert.notEqual(first, second)
  const results = (await raceBehind(p.user, [service(`${fulfilCall(first, `ch_${randomUUID().replaceAll('-', '')}`)}::text`),
    service(`${fulfilCall(second, `ch_${randomUUID().replaceAll('-', '')}`)}::text`)])).map(json)
  assert.deepEqual(results.map(r => r.outcome).sort(), ['fulfilled', 'paid-duplicate'])
  assert.equal(sql(`select count(*) from public.entitlement_grants where user_id='${p.user}' and order_id is not null`), '1',
    'one paid grant for the semester')
})

/** Run `statement` in a transaction kept open, holding every lock it took, until release(). `result` is its output. */
async function heldOpen(statement) {
  const gate = `payments-gate-${randomUUID()}`
  const holder = background(`/* ${gate} */ begin; select pg_advisory_xact_lock(hashtextextended('${gate}', 0));
    select pg_sleep(300); commit;`).catch(() => undefined)
  await until(() => sql(`select count(*) from pg_stat_activity where wait_event = 'PgSleep'
    and query like '%${gate}%'`) !== '0', 'the gate holder')
  const tag = `payments-held-${randomUUID()}`
  const result = background(`/* ${tag} */ begin; ${statement} reset role;
    select pg_advisory_xact_lock(hashtextextended('${gate}', 0)); commit;`)
  await until(() => sql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock'
    and query like '%${tag}%' and query not like '%pg_stat_activity%'`) !== '0', 'the held transaction')
  return { result, release: async () => {
    sql(`select pg_terminate_backend(pid) from pg_stat_activity where query like '%${gate}%' and query like '%pg_sleep(300)%'
      and query not like '%pg_stat_activity%'`)
    await holder
  } }
}
const waitingOnLock = tag => Number(sql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock'
  and query like '%${tag}%' and query not like '%pg_stat_activity%'`))

test('two complete report runs read the same due week together: one frozen queue row and one anonymous email',
  { skip: !enabled }, async () => {
    const { sendPromoReports } = require('../payments/promo-report.ts')
    const p = accountant()
    const id = order(p)
    sql(`insert into private.promo_codes (code,discount_kobo,plan_keys,department_id,created_at,updated_by)
      select 'REPORT500',50000,array['standard_semester'],department_id,clock_timestamp()-interval '30 days','race'
      from private.promo_codes where code='LEGACY500';
      update private.payment_orders set status='paid',paid_at=clock_timestamp()-interval '10 days',amount_kobo=350000,
        list_price_kobo=400000,promo_code='REPORT500',promo_discount_kobo=50000 where id='${id}';
      insert into private.promo_code_uses (code,order_id,user_id,plan_key,department_id,list_price_kobo,discount_kobo,
        amount_kobo,used_at) select 'REPORT500','${id}','${p.user}','standard_semester',department_id,400000,50000,
        350000,(date_trunc('week',(clock_timestamp() at time zone 'Africa/Lagos')-interval '8 hours')-interval '1 hour')
          at time zone 'Africa/Lagos' from private.promo_codes where code='REPORT500';
      select public.admin_set_promo_report_to('REPORT500',array['race-team@example.test'],'${PROMO_ACTOR}','report race');`)
    // Both runs finish reading the exact same candidate before either is allowed to enqueue it.
    let reads = 0
    let release
    const gate = new Promise(resolve => { release = resolve })
    const quote = value => `'${String(value).replaceAll("'", "''")}'`
    const rpc = async (fn, args) => {
      let expression
      if (fn === 'due_promo_reports') {
        const answer = json(await background(service(`public.due_promo_reports(${args.p_limit})::text`)))
        reads += 1
        if (reads === 2) release()
        await gate
        return answer
      }
      if (fn === 'queue_promo_report') expression = `public.queue_promo_report(${quote(JSON.stringify(args.p_snapshot))}::jsonb,
        ${quote(args.p_subject)},${quote(args.p_body)})`
      else if (fn === 'claim_promo_report') expression = `coalesce((select jsonb_agg(c) from public.claim_promo_report(
        ${quote(args.p_lease_token)}) c),'[]'::jsonb)`
      else if (fn === 'finish_promo_report') expression = `public.finish_promo_report(${quote(args.p_report_id)},
        ${quote(args.p_lease_token)},${args.p_sent},${args.p_error === undefined ? 'null' : quote(args.p_error)})`
      else throw new Error(`unexpected report RPC: ${fn}`)
      return json(await background(service(`${expression}::text`)))
    }
    const sends = []
    const send = async (_url, init) => { sends.push({ headers: init.headers, body: JSON.parse(init.body) }); return Response.json({ id: 'email_race' }) }
    const results = await Promise.all([1, 2].map(() => sendPromoReports({ rpc, apiKey: 're_race_fixture_only', fetch: send }, Date.now()+20_000)))
    assert.equal(results.reduce((sum, run) => sum+run.queued, 0), 1)
    assert.equal(results.reduce((sum, run) => sum+run.sent, 0), 1)
    assert.equal(sends.length, 1)
    const stored = json(sql(`select jsonb_build_object('id',id,'subject',subject,'body',body,'content',content,
      'attempts',attempts,'sent',sent_at is not null) from private.promo_reports where code='REPORT500'`))
    assert.equal(stored.content.week_count, 1)
    assert.equal(stored.content.total_count, 1)
    assert.equal(stored.attempts, 1)
    assert.equal(stored.sent, true)
    assert.equal(sends[0].headers['Idempotency-Key'], stored.id)
    assert.equal(sends[0].body.text, stored.body)
    assert.equal(sends[0].body.subject, stored.subject)
    assert.doesNotMatch(stored.body+JSON.stringify(stored.content), /Ada|pay-race-|@|user_id|order_id|level|\d\d:\d\d|bachs/i)
    assert.ok(!stored.body.includes(p.user) && !stored.body.includes(id))
    assert.deepEqual(json(sql(service('public.due_promo_reports(5)::text'))), [], 'later runs that week have no report')
  })

/** Switch LEGACY500 in a test, then put the code back exactly as it was. */
async function promoRestored(body) {
  const before = sql(`select to_jsonb(c) from private.promo_codes c where code = 'LEGACY500'`).replaceAll("'", "''")
  try { await body() } finally {
    sql(`update private.promo_codes c set active = r.active, updated_at = r.updated_at, updated_by = r.updated_by
      from jsonb_populate_record(null::private.promo_codes, '${before}'::jsonb) r where c.code = 'LEGACY500'`)
  }
}

test('two LEGACY500 orders for one semester, both paid at once: one use of the code, the other a duplicate',
  { skip: !enabled }, async () => {
    const p = accountant()
    const first = order(p, 'standard_semester', '/access', 'LEGACY500')
    const second = order(p, 'standard_semester', '/courses', 'LEGACY500')
    assert.notEqual(first, second)
    const results = (await raceBehind(p.user, [first, second].map(id =>
      service(`${fulfilCall(id, `ch_${randomUUID().replaceAll('-', '')}`, 350000)}::text`)))).map(json)
    assert.deepEqual(results.map(r => r.outcome).sort(), ['fulfilled', 'paid-duplicate'])
    assert.deepEqual(results.flatMap(r => r.flags), [], 'no promo-reused flag: a duplicate is refunded, never a reuse')
    assert.equal(promoUses(p), '1', 'one use of the code')
  })

test('LEGACY500 switched off while an order is being made: the switch waits for it; the order keeps its price',
  { skip: !enabled }, () => promoRestored(async () => {
    const p = accountant()
    const making = await heldOpen(service(`${createCall(p, 'standard_semester', randomUUID(), '/access', 'LEGACY500')}::text`))
    const tag = `payments-switch-${randomUUID()}`
    const switching = background(`/* ${tag} */ ${service(`${promoSwitch(false)}::text`)}`)
    try {
      await until(() => waitingOnLock(tag) === 1, 'the switch to wait for the order')
    } finally { await making.release() }
    const made = json(await making.result)
    assert.deepEqual([made.state, made.order.amount_kobo], ['created', 350000], 'the order made first keeps its price')
    assert.deepEqual(json(await switching), { state: 'changed', code: 'LEGACY500', active: false })
    assert.equal(json(sql(service(`${createCall(p, 'standard_semester', randomUUID(), '/courses', 'LEGACY500')}::text`))).state,
      'promo-ended', 'a new order hears the promo ended')
  }))

test('an order made while LEGACY500 is being switched off waits for the switch, then hears the promo ended',
  { skip: !enabled }, () => promoRestored(async () => {
    const p = accountant()
    const switching = await heldOpen(service(`${promoSwitch(false)}::text`))
    const tag = `payments-order-${randomUUID()}`
    const making = background(`/* ${tag} */ ${service(`${createCall(p, 'standard_semester', randomUUID(), '/access',
      'LEGACY500')}::text`)}`)
    try {
      await until(() => waitingOnLock(tag) === 1, 'the order to wait for the switch')
    } finally { await switching.release() }
    assert.equal(json(await switching.result).state, 'changed')
    assert.equal(json(await making).state, 'promo-ended', 'the order saw the switch, not the code as it was')
    assert.equal(sql(`select count(*) from private.payment_orders where user_id='${p.user}'`), '0', 'and made nothing')
  }))

test('a LEGACY500 order paid while the code is being switched off never waits: the payment and its use are recorded',
  { skip: !enabled }, () => promoRestored(async () => {
    const p = accountant()
    const orderId = order(p, 'standard_semester', '/access', 'LEGACY500')
    const switching = await heldOpen(service(`${promoSwitch(false)}::text`))
    try {
      // A wait would hit the lock timeout and fail the statement.
      const answer = json(sql(`set lock_timeout = '5s'; ${service(`${fulfilCall(orderId,
        `ch_${randomUUID().replaceAll('-', '')}`, 350000)}::text`)}`))
      assert.deepEqual([answer.outcome, answer.flags], ['fulfilled', []])
      assert.equal(promoUses(p), '1', 'the use is recorded while the switch is still open')
    } finally { await switching.release() }
    assert.equal(json(await switching.result).state, 'changed')
  }))

test('a double tap on create makes one order', { skip: !enabled }, async () => {
  const p = student()
  const request = randomUUID()
  const results = (await raceBehind(p.user, Array.from({ length: 5 },
    () => service(`${createCall(p, 'standard_semester', request)}::text`)))).map(json)
  assert.equal(new Set(results.map(r => r.order.id)).size, 1, 'the same order for every tap')
  assert.deepEqual(results.map(r => r.state).sort(), ['created', 'existing', 'existing', 'existing', 'existing'])
  assert.equal(sql(`select count(*) from private.payment_orders where user_id='${p.user}'`), '1')
})

test('a refund racing fulfilment never leaves two live plans or a refunded live grant', { skip: !enabled }, async () => {
  for (const refundFirst of [true, false]) {
    const p = student()
    // Both orders exist before the first is paid (the second tab), so the second can race the refund.
    const paid = order(p, 'standard_semester', '/access')
    const other = order(p, 'standard_semester', '/courses')
    const paidWith = `ch_${randomUUID().replaceAll('-', '')}`
    assert.equal(json(sql(service(`${fulfilCall(paid, paidWith)}::text`))).outcome, 'fulfilled')
    sql(`update private.payment_orders set paid_at = paid_at - interval '1 hour' where id='${paid}';
      update private.payment_fulfilments set created_at = created_at - interval '1 hour' where order_id='${paid}'`)
    const racers = [service(`${refundCall(paid, randomUUID())}::text`),
      service(`${fulfilCall(other, `ch_${randomUUID().replaceAll('-', '')}`)}::text`),
      service(`${fulfilCall(paid, paidWith)}::text`)]
    const launch = refundFirst ? [0, 1, 2] : [1, 2, 0]
    const answers = await raceBehind(p.user, launch.map(i => racers[i]))
    const [refund, second, replay] = [0, 1, 2].map(i => json(answers[launch.indexOf(i)]))
    const label = refundFirst ? 'refund launched first' : 'fulfil launched first'
    assert.equal(refund.state, 'refund-pending', `${label}: refund recorded`)
    assert.equal(replay.outcome, 'fulfilled', `${label}: the replay answers as before`)
    assert.ok(['fulfilled', 'paid-duplicate'].includes(second.outcome), `${label}: the other order is decided once`)
    assert.equal(sql(`select count(*) from public.entitlement_grants where order_id='${paid}' and revoked_at is null`), '0',
      `${label}: the refunded order has no live grant`)
    assert.ok(Number(sql(`select count(*) from public.entitlement_grants where user_id='${p.user}' and order_id is not null
      and revoked_at is null`)) <= 1, `${label}: never two live plans for the semester`)
  }
})

// A card refund with its route decided: paid by card, refunded, then routed (by hand when Bachs says the card can't take
// it, else to Bachs).
function routedRefund(p, refundable) {
  const paid = order(p)
  assert.equal(json(sql(service(`${fulfilCall(paid, `ch_${randomUUID().replaceAll('-', '')}`)}::text`))).outcome, 'fulfilled')
  const refundId = json(sql(service(`${refundCall(paid, randomUUID())}::text`))).refund_id
  const route = json(sql(service(`public.route_refund('${refundId}','bachs',${refundable},true,'Ops')::text`)))
  assert.equal(route.state, refundable ? 'send' : 'by-hand')
  return { paid, refundId }
}
const alertCount = (orderId, kind) => sql(`select count(*) from private.payment_alerts where order_id='${orderId}'
  and kind='${kind}'`)
// A by-hand payment that may be refused: the refusal is the answer, so the racer always finishes.
const tryPayByHand = refundId => `create function pg_temp.try_pay() returns text language plpgsql as $f$ begin
  return public.record_refund_result('${refundId}','refunded',null,'GTB-RACE','Ops','1234','owner')::text;
  exception when sqlstate '22023' then return 'refused:' || sqlerrm; end $f$;
  set role service_role; select pg_temp.try_pay();`

test('a card refund paid by hand while Bachs reports on it and refund-retry runs: one record, one alert, no deadlock',
  { skip: !enabled }, async () => {
    for (const launch of [[0, 1, 2], [1, 2, 0]]) {
      const p = student()
      const { paid, refundId } = routedRefund(p, false)
      const racers = [service(`public.record_refund_result('${refundId}','refunded',null,'GTB-RACE','Ops','1234','owner')::text`),
        service(`public.record_refund_result('${refundId}','refunded','rfnd_race',null,'system:webhook')::text`),
        service(`public.route_refund('${refundId}','bachs',null,false,'Ops')::text`)]
      const answers = await raceBehind(p.user, launch.map(i => racers[i]))
      const [byHand, webhook, retry] = [0, 1, 2].map(i => json(answers[launch.indexOf(i)]))
      const label = `launched ${launch.join(',')}`
      assert.deepEqual(byHand, { state: 'recorded', refund_status: 'refunded' }, `${label}: paid by hand once`)
      assert.equal(webhook.state, 'conflict', `${label}: Bachs on a refund routed by hand is a conflict`)
      assert.ok(['by-hand', 'already-final'].includes(retry.state), `${label}: refund-retry never sends it (${retry.state})`)
      assert.equal(sql(`select status || ',' || manual_reference || ',' || approved_by || ',' || coalesce(provider_refund_id, '-')
        from private.payment_refunds where id='${refundId}'`), 'refunded,GTB-RACE,owner,-', `${label}: one final record`)
      assert.equal(sql(`select count(*) from private.payment_events where order_id='${paid}' and event='refund.refunded'`), '1')
      assert.equal(alertCount(paid, 'refund-conflict'), '1', `${label}: one conflict alert`)
      assert.equal(alertCount(paid, 'refund-needs-person'), '1', `${label}: the routing alert only`)
      assert.equal(sql(`select 'refund-conflict' = any(flags) from private.payment_orders where id='${paid}'`), 't')
    }
  })

test('a refund already sent to Bachs while someone tries to pay it by hand: the by-hand attempt is refused, one record',
  { skip: !enabled }, async () => {
    for (const launch of [[0, 1, 2], [2, 1, 0]]) {
      const p = student()
      const { paid, refundId } = routedRefund(p, true)
      const racers = [service(`public.record_refund_result('${refundId}','accepted','rfnd_sent',null,'system:webhook')::text`),
        tryPayByHand(refundId), service(`public.route_refund('${refundId}','by-hand',null,true,'Ops')::text`)]
      const answers = await raceBehind(p.user, launch.map(i => racers[i]))
      const [accepted, byHand, reroute] = [0, 1, 2].map(i => answers[launch.indexOf(i)])
      const label = `launched ${launch.join(',')}`
      assert.deepEqual(json(accepted), { state: 'recorded', refund_status: 'pending' }, `${label}: Bachs accepted it`)
      assert.equal(byHand, 'refused:A card refund is paid by hand only when routed by hand, with another approver', label)
      assert.deepEqual(json(reroute), { state: 'sent-to-bachs' }, `${label}: sent once, never by hand`)
      assert.equal(sql(`select status || ',' || route || ',' || provider_refund_id || ',' || coalesce(manual_reference, '-')
        from private.payment_refunds where id='${refundId}'`), 'pending,bachs,rfnd_sent,-', `${label}: one record, untouched`)
      assert.equal(sql(`select count(*) from private.payment_refunds where order_id='${paid}'`), '1')
    }
  })

test('a Session plan\'s second half racing term-set binds to the Second Semester only', { skip: !enabled }, async () => {
  assert.equal(sql(`select count(*) from (${secondTermSql}) s`), '0', 'starts with no Second Semester')
  const p = student()
  const id = order(p, 'standard_session')
  const session = sql(`select session_label from private.academic_terms order by resumes_on limit 1`)
  const resumes = sql(`select last_day + 14 from private.academic_terms order by resumes_on limit 1`)
  const racers = [service(`${fulfilCall(id, `ch_${randomUUID().replaceAll('-', '')}`, 700000)}::text`),
    service(`public.admin_set_academic_term('${session}','second-semester','${resumes}','Ops','race')::text`)]
  const [fulfil, termSet] = (await raceBehind(p.user, racers, { calendar: true })).map(json)
  assert.equal(fulfil.outcome, 'fulfilled')
  assert.equal(termSet.state, 'created')
  // Whichever went first, the next ordered read binds the second half to the Second Semester, never the first.
  sql(`select private.lock_course_access_scope('${p.user}'), private.bind_pending_course_grants('${p.user}')`)
  assert.equal(sql(`select course_term_id from public.entitlement_grants where order_id='${id}' and plan_part=2`),
    sql(secondTermSql))
  assert.equal(sql(`select course_term_id = (select id from private.academic_terms order by resumes_on limit 1)
    from public.entitlement_grants where order_id='${id}' and plan_part=1`), 't')
  // And a bind racing a later calendar write: the read path and term-set serialize on the calendar lock.
  const q = student()
  const idq = order(q, 'standard_session')
  sql(service(`${fulfilCall(idq, `ch_${randomUUID().replaceAll('-', '')}`, 700000)}::text`))
  const results = await raceBehind(q.user, [
    `select private.lock_course_access_scope('${q.user}'), private.bind_pending_course_grants('${q.user}');`,
    service(`public.admin_set_department_end('${session}','second-semester','business-administration',
      ('${resumes}'::date + interval '4 months' + interval '7 days')::date,'Ops','race')::text`)], { calendar: true })
  assert.equal(json(results[1]).state, 'changed')
  assert.equal(sql(`select course_term_id from public.entitlement_grants where order_id='${idq}' and plan_part=2`),
    sql(secondTermSql), 'bound at insert to the Second Semester, unchanged by the extension')
})

// What can wait in plpgsql: a row lock, an advisory lock, a table lock, or a call to a function that takes locks.
const WAITS = [/\bfor\s+(?:no\s+key\s+update|key\s+share|update|share)\b/i, /\bpg_advisory\w*/i, /\block\s+table\b/i,
  /\b(?:lock_course_access_scope|bind_pending_course_grants|close_overdue_practice|open_course_access_read)\b/i,
  /\bprivate\.\w*lock\w*/i]
const installed = name => sql(`select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname || '.' || p.proname = '${name}'`)
const statements = definition => definition.split('$function$')[1].replace(/--[^\n]*/g, '').split(';')
  .map(text => text.replace(/\s+/g, ' ').trim().replace(/^(?:.*\b(?:then|else|begin|loop)\s+)/i, '')).filter(Boolean)

test('every payment write takes its locks, scope first, before one clock read, and nothing waits after it',
  { skip: !enabled }, () => {
    for (const name of ['public.create_payment_order', 'public.attach_payment_checkout', 'public.fulfil_payment',
      'public.record_payment_outcome', 'public.refund_order', 'public.record_refund_result', 'public.route_refund',
      'public.record_foreign_refund']) {
      const body = statements(installed(name))
      const clocks = body.filter(text => /v_now\s*:=/i.test(text))
      assert.deepEqual(clocks, ['v_now := clock_timestamp()'], `${name}: one clock read`)
      const clock = body.indexOf(clocks[0])
      assert.deepEqual(body.slice(clock).filter(text => WAITS.some(pattern => pattern.test(text))), [],
        `${name}: nothing waits after the final checks`)
      const locks = body.slice(0, clock).filter(text => WAITS.some(pattern => pattern.test(text)))
      assert.match(locks[0], /lock_course_access_scope/, `${name}: A1's write prefix comes first`)
    }
  })


test('concurrent claim transactions take each due order once and leave expired leases retryable', { skip: !enabled }, async () => {
  const ids = [order(student()), order(student())]
  sql(`update private.payment_orders set created_at=now()-interval '10 minutes' where id in (${ids.map(id => `'${id}'`).join(',')})`)
  const tokens = [randomUUID(), randomUUID()]
  const claims = await Promise.all(tokens.map(token => background(service(
    `coalesce((select jsonb_agg(c.order_id) from public.claim_payment_checks(1,true,'${token}') c),'[]'::jsonb)::text`))))
  assert.deepEqual(claims.flatMap(json).sort(), [...ids].sort(), 'two simultaneous claims own different orders')
  assert.equal(sql(`select count(*) from public.claim_payment_checks(50,true,'${randomUUID()}')`), '0',
    'no third run rechecks a leased order')
  sql(`update private.payment_orders set check_lease_until=now()-interval '1 second' where id='${ids[0]}'`)
  const renewed = json(sql(service(`coalesce((select jsonb_agg(c.order_id) from public.claim_payment_checks(1,true,
    '${randomUUID()}') c),'[]'::jsonb)::text`)))
  assert.deepEqual(renewed, [ids[0]], 'only the expired lease is claimable again')
})

test('concurrent claims each fill their reserved oldest slot and their newest slot, never the same order twice',
  { skip: !enabled }, async () => {
    // Two long overdue (the reserved share of a two-order claim) and two just due (the newest-first slots).
    const ids = [order(student()), order(student()), order(student()), order(student())]
    const list = values => values.map(id => `'${id}'`).join(',')
    // Waiting far longer, and created more recently, than anything else other tests leave on this database.
    sql(`update private.payment_orders set created_at=clock_timestamp(), next_check_at=clock_timestamp()-interval '1 second',
      check_lease_token=null, check_lease_until=null where id in (${list(ids)})`)
    // The overdue pair is also created earlier than the fresh pair, so a newest-first slot always takes a fresh order and
    // each claim's reserved slot takes exactly one overdue order, whatever order the rows were written in.
    sql(`update private.payment_orders set next_check_at=now()-interval '10 years',
      created_at=clock_timestamp()-interval '1 minute' where id in (${list(ids.slice(0, 2))})`)
    const claims = await Promise.all([randomUUID(), randomUUID()].map(token => background(service(
      `coalesce((select jsonb_agg(c.order_id) from public.claim_payment_checks(2,true,'${token}') c),'[]'::jsonb)::text`))))
    const owned = claims.map(json)
    assert.deepEqual(owned.map(rows => rows.length), [2, 2], 'neither claim comes back short while orders are due')
    assert.deepEqual(owned.flat().sort(), [...ids].sort(), 'together they own all four, each once')
    for (const rows of owned) {
      assert.equal(rows.filter(id => ids.slice(0, 2).includes(id)).length, 1, 'each claim took one of the oldest')
    }
    sql(`update private.payment_orders set check_lease_token=null, check_lease_until=null, status='cancelled',
      late_check_finished_at=now() where id in (${list(ids)})`)
  })
