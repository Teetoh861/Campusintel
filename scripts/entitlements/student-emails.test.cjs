// scripts/entitlements/student-emails.test.cjs — The student email commands through ops.cjs: every change needs an
// actor and a reason, each command calls one narrow function, bad input sends nothing, and the status prints only what
// the database returns, which never includes an address, name, subject or email text.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { run } = require('./ops.cjs')

const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://znwluaiylogqapansuht.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_fixture' }
const ORDER = '3f9a1c2b-7d4e-4a5b-8c6d-0e1f2a3b4c5d'
const NOTE = ['--actor', 'ops', '--reason', 'confirmations go live']

function harness(reply = () => ({ state: 'changed' })) {
  const requests = []
  const output = []
  const transport = async (url, init) => {
    const body = JSON.parse(init.body)
    requests.push({ fn: new URL(url).pathname.replace('/rest/v1/rpc/', ''), body })
    return new Response(JSON.stringify(reply(body)), { status: 200 })
  }
  return { requests, output, run: args => run([...args, '--project', 'test'], ENV, transport, text => output.push(text)) }
}

test('switching needs an actor, a reason, a kind with on or off, or a daily cap; bad input sends nothing', async () => {
  const h = harness()
  for (const [args, message] of [
    [['student-emails-switch', '--kind', 'confirmations', '--state', 'on', '--actor', 'ops'], /--reason/],
    [['student-emails-switch', '--kind', 'confirmations', '--state', 'on', '--reason', 'live'], /--actor/],
    [['student-emails-switch', '--kind', 'everything', '--state', 'on', ...NOTE], /--kind/],
    [['student-emails-switch', '--kind', 'reminders', ...NOTE], /--state/],
    [['student-emails-switch', '--state', 'off', ...NOTE], /--kind/],
    [['student-emails-switch', '--kind', 'all', '--state', 'maybe', ...NOTE], /--state/],
    [['student-emails-switch', ...NOTE], /needs --kind and --state, or --daily-cap/],
    [['student-emails-switch', '--daily-cap', '0', ...NOTE], /--daily-cap must be from 1 to 1000/],
    [['student-emails-switch', '--daily-cap', '1001', ...NOTE], /--daily-cap must be from 1 to 1000/],
    [['student-emails-switch', '--daily-cap', 'lots', ...NOTE], /--daily-cap must be an integer/],
    [['student-emails', '--order', 'not-an-order'], /--order/],
    [['student-emails', '--days', '91'], /--days must be from 1 to 90/],
    [['student-emails', '--days', '0'], /--days must be from 1 to 90/]]) {
    await assert.rejects(h.run(args), message, args.join(' '))
  }
  assert.equal(h.requests.length, 0)
  assert.equal(h.output.length, 0)
})

test('each command calls one narrow function with exactly what the operator chose', async () => {
  const h = harness()
  await h.run(['student-emails-switch', '--kind', 'confirmations', '--state', 'on', ...NOTE])
  await h.run(['student-emails-switch', '--kind', 'all', '--state', 'off', '--daily-cap', '200', ...NOTE])
  await h.run(['student-emails-switch', '--daily-cap', '200', ...NOTE])
  await h.run(['student-emails'])
  await h.run(['student-emails', '--order', ORDER.toUpperCase(), '--days', '30'])
  assert.deepEqual(h.requests, [
    { fn: 'admin_set_student_emails', body: { p_kind: 'confirmations', p_on: true, p_daily_cap: null, p_actor: 'ops',
      p_reason: 'confirmations go live' } },
    { fn: 'admin_set_student_emails', body: { p_kind: 'all', p_on: false, p_daily_cap: 200, p_actor: 'ops',
      p_reason: 'confirmations go live' } },
    { fn: 'admin_set_student_emails', body: { p_kind: null, p_on: null, p_daily_cap: 200, p_actor: 'ops',
      p_reason: 'confirmations go live' } },
    { fn: 'admin_student_emails', body: { p_order_id: null, p_days: 7 } },
    { fn: 'admin_student_emails', body: { p_order_id: ORDER, p_days: 30 } }])
})

test('the status prints the database’s answer and the project, and nothing else', async () => {
  const answer = { state: 'ok', settings: { confirmations_on: true, reminders_on: false, daily_cap: 30 },
    started_today: 2, waiting: 1, held: 0, emails: [{ id: '20000000-0000-4000-8000-000000000001', kind: 'confirmation',
      order_id: ORDER, attempts: 1, sent_at: '2026-12-21T13:06:00+00:00', cancel_reason: null, last_error: null }] }
  const h = harness(() => answer)
  await h.run(['student-emails', '--order', ORDER])
  assert.deepEqual(JSON.parse(h.output.join('')), { ...answer, project: 'test' })
  assert.doesNotMatch(h.output.join(''), /@|recipient|subject|body|first_name/)
})
