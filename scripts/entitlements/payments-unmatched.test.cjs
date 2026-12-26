// scripts/entitlements/payments-unmatched.test.cjs — The commands that list and close payments at Bachs our records don't
// account for (20261226055628), against a stubbed transport: the one function each calls, what a closing must carry, and
// that a refused command sends nothing. The database's own rules are in supabase/tests/payments_unmatched.test.sql.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { run } = require('./ops.cjs')

const CASE = '9e4a1d85-6f70-4182-9d9e-0f1a2b3c4d5e'
const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://znwluaiylogqapansuht.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_fixture' }
const NOTE = ['--actor', 'EST', '--reason', 'checked in Bachs']
const NOTED = { p_actor: 'EST', p_reason: 'checked in Bachs' }

function harness(reply = { state: 'ok' }) {
  const requests = []
  const output = []
  const transport = async (url, init) => {
    requests.push({ fn: new URL(url).pathname.replace('/rest/v1/rpc/', ''), body: JSON.parse(init.body) })
    return Response.json(reply)
  }
  return { requests, printed: () => JSON.parse(output.at(-1)),
    run: args => run([...args, '--project', 'test'], ENV, transport, text => output.push(text)) }
}
const close = (...args) => ['payments-unmatched-close', '--case', CASE, ...args, ...NOTE]

test('payments-unmatched lists the open cases, or the closed ones, and prints what the database answered', async () => {
  const answer = { daily_check: 'off', last_complete_day: null, open_cases: 0, open: [] }
  const h = harness(answer)
  await h.run(['payments-unmatched'])
  assert.deepEqual(h.printed(), { ...answer, project: 'test' })
  await h.run(['payments-unmatched', '--state', 'open'])
  await h.run(['payments-unmatched', '--state', 'closed'])
  assert.deepEqual(h.requests, ['open', 'open', 'closed'].map(state =>
    ({ fn: 'admin_unmatched_payments', body: { p_state: state } })))
  await assert.rejects(h.run(['payments-unmatched', '--state', 'all']), /--state is required and must be valid/)
  assert.equal(h.requests.length, 3)
})

test('payments-unmatched-close sends one closing; only returned carries our reference and the last four digits', async () => {
  const h = harness({ state: 'closed', case_id: CASE })
  for (const as of ['matched', 'returned-by-bachs', 'nothing-due']) await h.run(close('--as', as))
  await h.run(close('--as', 'returned', '--manual-reference', 'GTB-20261226-01', '--account-last4', '0123'))
  assert.deepEqual(h.requests, [
    ...['matched', 'returned-by-bachs', 'nothing-due'].map(as => ({ fn: 'admin_close_unmatched_payment',
      body: { p_case_id: CASE, p_resolution: as, p_manual_reference: null, p_account_last4: null, ...NOTED } })),
    { fn: 'admin_close_unmatched_payment', body: { p_case_id: CASE, p_resolution: 'returned',
      p_manual_reference: 'GTB-20261226-01', p_account_last4: '0123', ...NOTED } },
  ])
  assert.deepEqual(h.printed(), { state: 'closed', case_id: CASE, project: 'test' })
})

test('closing twice prints the database\'s answer: unchanged, or already closed another way', async () => {
  for (const state of ['unchanged', 'already-closed', 'not-recorded', 'not-found']) {
    const h = harness({ state, case_id: CASE })
    await h.run(close('--as', 'matched'))
    assert.equal(h.printed().state, state)
  }
})

test('a closing without a case, a way, a name, a reason, or what returned needs is refused before anything is sent', async () => {
  const h = harness()
  const returned = ['--as', 'returned']
  for (const [args, refusal] of [
    [['payments-unmatched-close', '--as', 'matched', ...NOTE], /--case is required/],
    [['payments-unmatched-close', '--case', 'nope', '--as', 'matched', ...NOTE], /--case is required/],
    [close(), /--as is required/],
    [close('--as', 'refunded'), /--as is required/],
    [close('--as', 'Returned'), /--as is required/],
    [['payments-unmatched-close', '--case', CASE, '--as', 'matched', '--reason', 'checked in Bachs'], /--actor is required/],
    [['payments-unmatched-close', '--case', CASE, '--as', 'matched', '--actor', 'EST'], /--reason is required/],
    [close(...returned), /--manual-reference is required/],
    [close(...returned, '--manual-reference', 'GTB-1'), /--account-last4 is required/],
    [close(...returned, '--account-last4', '0123'), /--manual-reference is required/],
    [close(...returned, '--manual-reference', 'GTB-1', '--account-last4', '0123456789'), /--account-last4 is required and must be valid/],
    [close('--as', 'matched', '--manual-reference', 'GTB-1'), /go with --as returned/],
    [close('--as', 'nothing-due', '--account-last4', '0123'), /go with --as returned/],
  ]) await assert.rejects(h.run(args), refusal, args.join(' '))
  assert.equal(h.requests.length, 0)
})
