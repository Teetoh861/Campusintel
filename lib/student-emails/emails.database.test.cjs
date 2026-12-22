// lib/student-emails/emails.database.test.cjs — The student email run against a LOCAL database through PostgREST (the
// production call path), with a fake Resend: two runs at once send each email once, five queue writes at once store
// one row, and a refund committed before the claim cancels the email. Orders are made and paid through the payment
// functions with fake provider ids. No network beyond the local stack. Opt in, one file at a time, on an isolated stack:
//   STUDENT_EMAILS_DB_TEST=1 STUDENT_EMAILS_DB_CONTAINER=supabase_db_<project> SUPABASE_WORKDIR=<stack dir> \
//     node -r ./lib/auth/test-loader.cjs scripts/dev-workflow/run-tests.cjs lib/student-emails/emails.database.test.cjs
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { spawnSync } = require('node:child_process')

const enabled = process.env.STUDENT_EMAILS_DB_TEST === '1'
const container = process.env.STUDENT_EMAILS_DB_CONTAINER
if (enabled) assert.ok(container?.startsWith('supabase_db_') && container !== 'supabase_db_Campusintel',
  'set STUDENT_EMAILS_DB_CONTAINER to the isolated test stack')
const BUA = '10000000-0000-4000-8000-000000000002'
const L200 = '20000000-0000-4000-8000-000000000002'
const FIRST = '30000000-0000-4000-8000-000000000001'
const ORIGIN = 'https://campusintell.test'
const KEY = 're_fixture_only_0000000001'
const users = []
let rpc
let lib

function sql(statement) {
  const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-XAtq', '-v',
    'ON_ERROR_STOP=1'], { input: statement, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}

/** A student who has bought and paid for a Standard · Semester plan, through the payment functions. */
function paidStudent() {
  const user = randomUUID()
  const session = randomUUID()
  users.push(user)
  const email = `student-emails-${user}@example.test`
  const order = sql(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
      raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values('00000000-0000-0000-0000-000000000000','${user}',
      'authenticated','authenticated','${email}','fixture-only',now(),'{}','{}',now(),now());
    insert into auth.sessions(id,user_id,created_at,updated_at) values('${session}','${user}',now(),now());
    update public.profiles set first_name='Ada',department_id='${BUA}',academic_level_id='${L200}',
      academic_period_id='${FIRST}' where id='${user}';
    create temporary table made as select (public.create_payment_order('${session}','standard_semester',
      (select revision from public.profiles where id='${user}'),'${randomUUID()}','/access','fake')->'order'->>'id')::uuid id;
    select public.attach_payment_checkout(id,'fake','chk_'||replace(id::text,'-',''),
      'https://checkout.example.test/c/'||id,clock_timestamp()+interval '1 hour') from made \\g /dev/null
    select public.fulfil_payment(m.id,'fake','ch_'||replace(m.id::text,'-',''),'succeeded',(o.amount_kobo*1.015)::bigint,
      'NGN','bank_transfer',clock_timestamp(),'webhook','test',(o.amount_kobo*1.015)::bigint)
      from made m join private.payment_orders o on o.id=m.id \\g /dev/null
    select id from made;`)
  assert.match(order, /^[0-9a-f-]{36}$/)
  assert.equal(sql(`select status from private.payment_orders where id='${order}'`), 'paid')
  return { user, email, order }
}

function fakeResend() {
  const sends = []
  const fetch = async (url, init) => {
    sends.push({ key: init.headers['Idempotency-Key'], body: JSON.parse(init.body) })
    await new Promise(resolve => setTimeout(resolve, 20))
    return Response.json({ id: randomUUID() })
  }
  return { sends, fetch }
}
const deps = fetch => ({ rpc, apiKey: KEY, origin: ORIGIN, fetch, sleep: async () => {} })
const row = order => JSON.parse(sql(`select coalesce(jsonb_agg(to_jsonb(e) - 'body_text' - 'body_html' order by created_at),
  '[]') from private.student_emails e where order_id='${order}'`))

before(() => {
  if (!enabled) return
  lib = { run: require('./run.ts'), render: require('./render.ts') }
  const status = spawnSync('supabase', ['status', '--output', 'json'], { encoding: 'utf8' })
  assert.equal(status.status, 0, 'supabase status (set SUPABASE_WORKDIR to the isolated stack)')
  const config = JSON.parse(status.stdout)
  assert.equal(new URL(config.API_URL).hostname, '127.0.0.1', 'never contact hosted Supabase')
  const { createClient } = require('@supabase/supabase-js')
  const client = createClient(config.API_URL, config.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  rpc = async (fn, args, options) => {
    const request = client.rpc(fn, args)
    const { data, error } = await (options?.signal ? request.abortSignal(options.signal) : request)
    if (error) throw new Error(`${fn} refused (${error.code}): ${error.message}`)
    return data
  }
  sql(`update private.payment_policy set sales_open = true where singleton;
    select public.admin_set_student_emails('confirmations', true, 1000, 'test', 'student email database test');`)
})
after(() => {
  if (!enabled) return
  sql(`update private.payment_policy set sales_open = false where singleton;
    update private.student_email_policy set confirmations_on = false, reminders_on = false, starts_from = null,
      daily_cap = 50 where singleton;`)
  const ids = users.map(id => `'${id}'`).join(',')
  // Deleting the students removes their emails (cascade) and unlinks their orders; the fixture's own payment records
  // are then removed in replica mode, which skips the append-only guards.
  if (users.length) assert.equal(sql(`create temporary table email_orders as select id from private.payment_orders
      where user_id in (${ids});
    delete from auth.users where id in (${ids});
    set session_replication_role = replica;
    delete from private.payment_events where order_id in (select id from email_orders);
    delete from private.plan_use_events where order_id in (select id from email_orders);
    delete from private.payment_alerts where order_id in (select id from email_orders);
    delete from private.payment_fulfilments where order_id in (select id from email_orders);
    delete from private.payment_orders where id in (select id from email_orders);
    set session_replication_role = origin;
    select count(*) from private.student_emails where user_id in (${ids});`), '0')
})

test('two runs at once: every confirmation is queued once and sent once, under one key each', { skip: !enabled }, async () => {
  const students = Array.from({ length: 6 }, paidStudent)
  const resend = fakeResend()
  const deadline = Date.now() + 50_000
  const runs = await Promise.all([lib.run.runStudentEmails(deps(resend.fetch), deadline),
    lib.run.runStudentEmails(deps(resend.fetch), deadline)])
  assert.ok(runs.every(run => run.state === 'done'), JSON.stringify(runs))
  const ours = resend.sends.filter(send => students.some(s => s.email === send.body.to[0]))
  assert.equal(ours.length, students.length)
  assert.equal(new Set(ours.map(send => send.key)).size, students.length)
  for (const s of students) {
    const rows = row(s.order)
    assert.equal(rows.length, 1)
    assert.ok(rows[0].sent_at !== null && rows[0].attempts === 1, JSON.stringify(rows[0]))
    const send = ours.find(item => item.body.to[0] === s.email)
    assert.equal(send.key, `${rows[0].id}:1`)
    assert.equal(send.body.subject, 'You’re subscribed: Standard · Semester')
    assert.match(send.body.text, new RegExp(`/access/receipts/${s.order}\\n`))
  }
})

test('five queue writes of the same snapshot at once store one email', { skip: !enabled }, async () => {
  const s = paidStudent()
  const due = await rpc('due_student_emails', { p_limit: 50 })
  const snapshot = due.find(item => item.order_id === s.order)
  assert.ok(snapshot, 'the paid order is due')
  const email = lib.render.renderStudentEmail(snapshot, ORIGIN)
  const answers = await Promise.all(Array.from({ length: 5 }, () => rpc('queue_student_email', { p_snapshot: snapshot,
    p_subject: email.subject, p_text: email.text, p_html: email.html })))
  assert.deepEqual(answers.map(answer => answer.state).sort(), ['changed', 'changed', 'changed', 'changed', 'queued'])
  assert.equal(row(s.order).length, 1)
  assert.equal(row(s.order)[0].subject, email.subject)
})

test('a refund committed before the claim cancels the queued email; nothing is sent', { skip: !enabled }, async () => {
  const s = paidStudent()
  const due = await rpc('due_student_emails', { p_limit: 50 })
  const snapshot = due.find(item => item.order_id === s.order)
  const email = lib.render.renderStudentEmail(snapshot, ORIGIN)
  assert.equal((await rpc('queue_student_email', { p_snapshot: snapshot, p_subject: email.subject, p_text: email.text,
    p_html: email.html })).state, 'queued')
  sql(`update private.payment_orders set status='refunded' where id='${s.order}'`)
  const resend = fakeResend()
  await lib.run.runStudentEmails(deps(resend.fetch), Date.now() + 50_000)
  assert.equal(resend.sends.filter(send => send.body.to[0] === s.email).length, 0)
  assert.deepEqual([row(s.order)[0].cancel_reason, row(s.order)[0].sent_at], ['refunded', null])
})
