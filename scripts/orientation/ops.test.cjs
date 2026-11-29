// scripts/orientation/ops.test.cjs — The orientation purge and sign-up surge commands of the operator tool.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { run } = require('../entitlements/ops.cjs')

const TEST = { NEXT_PUBLIC_SUPABASE_URL: 'https://znwluaiylogqapansuht.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_fixture' }
const PRODUCTION = { NEXT_PUBLIC_SUPABASE_URL: 'https://ckhkrognfftrqsjtablr.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_fixture' }
const EVENT = '0f5a6c1e-2b3d-4e5f-8a9b-0c1d2e3f4a5b'
const NOTE = ['--actor', 'EST', '--reason', 'Retention, 15 December']

function harness(reply) {
  const requests = [], output = []
  const transport = async (url, init) => {
    const body = JSON.parse(init.body)
    requests.push({ fn: new URL(url).pathname.replace('/rest/v1/rpc/', ''), body, headers: init.headers })
    return new Response(JSON.stringify(reply(body)), { status: 200 })
  }
  return { requests, output,
    run: (args, project = 'test', env = project === 'test' ? TEST : PRODUCTION) =>
      run([...args, '--project', project], env, transport, text => output.push(text)) }
}

test('orientation-purge needs an event, an actor and a reason, and calls only the purge function', async () => {
  const h = harness(() => ({ state: 'purged', event: EVENT, removed: { players: 300, claimCodes: 3 } }))
  await assert.rejects(h.run(['orientation-purge', ...NOTE]), /--event is required/)
  await assert.rejects(h.run(['orientation-purge', '--event', 'not-a-uuid', ...NOTE]), /--event is required and must be valid/)
  await assert.rejects(h.run(['orientation-purge', '--event', EVENT, '--actor', 'EST']), /--reason is required/)
  assert.equal(h.requests.length, 0)
  await h.run(['orientation-purge', '--event', EVENT, ...NOTE], 'production')
  assert.deepEqual(h.requests, [{ fn: 'admin_orientation_purge', headers: h.requests[0].headers,
    body: { p_event: EVENT, p_actor: 'EST', p_reason: 'Retention, 15 December' } }])
  assert.equal(h.requests[0].headers.apikey, 'sb_secret_fixture')
  const printed = JSON.parse(h.output[0])
  assert.equal(printed.project, 'production'); assert.equal(printed.removed.players, 300)
})

test('orientation-purge reports a running or unknown event as a failure, with nothing removed', async () => {
  for (const [reply, message] of [[{ state: 'running', phase: 'live' }, /still in its game: switch it off on the host screen first; nothing was removed/],
    [{ state: 'running', phase: 'lobby' }, /still in its lobby: switch it off/],
    [{ state: 'missing' }, /no orientation event .* on this project; nothing was removed/]]) {
    const h = harness(() => reply)
    await assert.rejects(h.run(['orientation-purge', '--event', EVENT, ...NOTE]), message)
    assert.equal(h.output.length, 0)
  }
})

test('the purge never goes to a project other than the one named', async () => {
  const h = harness(() => ({ state: 'purged' }))
  await assert.rejects(h.run(['orientation-purge', '--event', EVENT, ...NOTE], 'production', TEST), /project production requires/)
  await assert.rejects(h.run(['orientation-purge', '--event', EVENT, ...NOTE], 'local', TEST), /--project is required/)
  assert.equal(h.requests.length, 0)
})

test('signup-surge takes two times with offsets and shows them in Lagos time', async () => {
  const h = harness(body => ({ state: 'set', id: 1, starts_at: body.p_starts_at, ends_at: body.p_ends_at, active_now: false }))
  await assert.rejects(h.run(['signup-surge', '--from', '2026-12-07T07:00', '--until', '2026-12-07T13:00+01:00', ...NOTE]),
    /--from must be a time with an offset/)
  await assert.rejects(h.run(['signup-surge', '--from', '2026-12-07T07:00+01:00', ...NOTE]), /--until must be a time with an offset/)
  assert.equal(h.requests.length, 0)
  await h.run(['signup-surge', '--from', '2026-12-07T07:00+01:00', '--until', '2026-12-07T13:00+01:00', ...NOTE])
  assert.deepEqual(h.requests[0].body, { p_starts_at: '2026-12-07T06:00:00.000Z', p_ends_at: '2026-12-07T12:00:00.000Z',
    p_actor: 'EST', p_reason: 'Retention, 15 December' })
  const printed = JSON.parse(h.output[0])
  assert.equal(printed.starts, 'Mon, 7 Dec 2026, 07:00 (Lagos)'); assert.equal(printed.ends, 'Mon, 7 Dec 2026, 13:00 (Lagos)')
})

test('signup-surge-end needs a note; signup-surge-status needs nothing', async () => {
  const h = harness(body => body.p_actor ? { state: 'ended', windows_ended: 1, active_now: false }
    : { active_now: true, windows: [{ id: 1, starts_at: '2026-12-07T06:00:00+00:00', ends_at: '2026-12-07T12:00:00+00:00', ended_at: null }] })
  await assert.rejects(h.run(['signup-surge-end']), /--actor is required/)
  await h.run(['signup-surge-end', ...NOTE])
  await h.run(['signup-surge-status'])
  assert.deepEqual(h.requests.map(request => request.fn), ['admin_end_auth_surge', 'admin_auth_surge_status'])
  assert.equal(JSON.parse(h.output[1]).windows[0].starts, 'Mon, 7 Dec 2026, 07:00 (Lagos)')
})
