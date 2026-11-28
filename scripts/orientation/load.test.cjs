// scripts/orientation/load.test.cjs — The load test's guards, its --direct requests, the hidden operator-password prompt,
// and its copies of the site's cookie and page-token formats (local site mode).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { PassThrough } = require('node:stream')
const fs = require('node:fs')
const path = require('node:path')
const { checkTarget, directRequest, readHidden, sessionCookies, continuityToken, jwtClaims, percentiles, answerDelayMs, parseArgs, loadPack,
  main, LOAD_ACCOUNT } = require('./load.cjs')
const { validatePack } = require('./pack.cjs')

const TEST_URL = 'https://znwluaiylogqapansuht.supabase.co'
const KEYS = { SUPABASE_SECRET_KEY: 'sb_secret_x', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' }

test('a hosted run goes straight to the test project\'s Data API; the site is only ever a local copy', () => {
  const direct = checkTarget({ supabaseUrl: TEST_URL, direct: true })
  assert.equal(direct.site, null); assert.equal(direct.supabase.hostname, 'znwluaiylogqapansuht.supabase.co')
  assert.equal(checkTarget({ supabaseUrl: 'http://127.0.0.1:54321', direct: true, local: true }).site, null)
  const local = checkTarget({ supabaseUrl: 'http://127.0.0.1:54321', site: 'http://localhost:3000', local: true })
  assert.equal(local.cookieName, 'sb-127-auth-token'); assert.equal(local.site.origin, 'http://localhost:3000')
  const refused = [
    [{ supabaseUrl: 'https://ckhkrognfftrqsjtablr.supabase.co', direct: true }, /only against the test project/],
    [{ supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co', direct: true }, /only against the test project/],
    [{ supabaseUrl: 'http://znwluaiylogqapansuht.supabase.co', direct: true }, /only against the test project/],
    [{ supabaseUrl: 'https://znwluaiylogqapansuht.supabase.co.evil.example', direct: true }, /only against the test project/],
    [{ supabaseUrl: TEST_URL, direct: true, site: 'https://test.example.org' }, /--direct sends nothing to a site/],
    [{ supabaseUrl: TEST_URL, direct: true, local: true }, /--local needs a loopback Supabase URL/],
    [{ supabaseUrl: TEST_URL, site: 'https://test.example.org' }, /a hosted run uses --direct/],
    [{ supabaseUrl: TEST_URL, site: 'https://campusintell.com' }, /a hosted run uses --direct/],
    [{ supabaseUrl: 'http://127.0.0.1:54321', site: 'http://localhost:3000' }, /a hosted run uses --direct/],
    [{ supabaseUrl: 'http://127.0.0.1:54321', site: 'https://test.example.org', local: true }, /--local needs a loopback Supabase URL and a loopback --site/],
    [{ supabaseUrl: TEST_URL, site: 'http://localhost:3000', local: true }, /--local needs a loopback Supabase URL and a loopback --site/],
    [{ supabaseUrl: 'http://127.0.0.1:54321', site: 'http://localhost:3000/orientation', local: true }, /origin only/],
    [{ supabaseUrl: undefined, direct: true }, /NEXT_PUBLIC_SUPABASE_URL must be an origin/],
  ]
  for (const [input, message] of refused) assert.throws(() => checkTarget(input), message, JSON.stringify(input))
})

test('--direct sends each action as the database call the site\'s routes make', () => {
  const event = crypto.randomUUID(), question = crypto.randomUUID()
  assert.deepEqual(directRequest('poll', { eventId: event }), { fn: 'orientation_poll', body: { p_event: event } })
  assert.deepEqual(directRequest('poll', {}), { fn: 'orientation_poll', body: { p_event: null } })
  assert.deepEqual(directRequest('join', { pin: '123456', firstName: 'Ada', surname: 'Obi' }),
    { fn: 'orientation_join', body: { p_pin: '123456', p_first_name: 'Ada', p_surname: 'Obi' } })
  assert.deepEqual(directRequest('answer', { eventId: event, questionId: question, option: 2 }),
    { fn: 'orientation_answer', body: { p_event: event, p_question: question, p_option: 2 } })
  assert.deepEqual(directRequest('host state', { eventId: event }), { fn: 'orientation_host_state', body: { p_event: event } })
  assert.deepEqual(directRequest('host command', { action: 'prizes', eventId: event, questionId: null, prizes: ['A'] }),
    { fn: 'orientation_host_command', body: { p_event: event, p_action: 'prizes', p_question: null, p_target: null, p_prizes: ['A'], p_email: null } })
  // The same functions and argument names the routes call: app/api/orientation, lib/orientation/poll-server.ts, answer-server.ts.
  const sources = ['app/api/orientation/route.ts', 'lib/orientation/poll-server.ts', 'lib/orientation/answer-server.ts']
    .map(file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8')).join('\n')
  for (const name of ['orientation_join', 'orientation_poll', 'orientation_answer', 'orientation_host_state', 'orientation_host_command',
    'p_pin', 'p_first_name', 'p_surname', 'p_event', 'p_question', 'p_option', 'p_action', 'p_target', 'p_prizes', 'p_email']) {
    assert.ok(sources.includes(name), name)
  }
  assert.throws(() => directRequest('page', {}), /unknown request page/)
})

test('the operator password is asked for without echo, or read as one line from a pipe', async () => {
  const terminal = Object.assign(new PassThrough(), { isTTY: true, modes: [], setRawMode(on) { this.modes.push(on) } })
  const shown = new PassThrough(); let output = ''
  shown.on('data', chunk => { output += chunk })
  const typed = readHidden('Operator password for host@example.test: ', terminal, shown)
  terminal.write('s3cx'); terminal.write('\u007f'); terminal.write('ret\r')
  assert.equal(await typed, 's3cret')
  assert.equal(output, 'Operator password for host@example.test: \n', 'nothing typed is shown')
  assert.deepEqual(terminal.modes, [true, false])
  const cancelled = readHidden('Password: ', terminal, shown)
  terminal.write('ab\u0003')
  await assert.rejects(cancelled, /cancelled/)
  const pipe = new PassThrough()
  const piped = readHidden('Password: ', pipe, shown)
  pipe.write('from-a-pipe\nanything after')
  assert.equal(await piped, 'from-a-pipe')
  const ended = new PassThrough(), last = readHidden('Password: ', ended, shown)
  ended.end('no-newline')
  assert.equal(await last, 'no-newline')
})

test('nothing is asked or sent before the target, keys and operator email are accepted', async () => {
  const original = global.fetch, asked = []
  global.fetch = async () => { throw new Error('nothing may be sent') }
  const readPassword = async question => { asked.push(question); return 'typed' }
  try {
    await assert.rejects(main(['--direct'], { NEXT_PUBLIC_SUPABASE_URL: 'https://ckhkrognfftrqsjtablr.supabase.co', ...KEYS }, { readPassword }), /only against the test project/)
    await assert.rejects(main(['--site', 'https://test.example.org'], { NEXT_PUBLIC_SUPABASE_URL: TEST_URL, ...KEYS }, { readPassword }), /a hosted run uses --direct/)
    await assert.rejects(main(['--direct'], { NEXT_PUBLIC_SUPABASE_URL: TEST_URL, ...KEYS, SUPABASE_SECRET_KEY: 'eyJ.legacy.key' }, { readPassword }), /SUPABASE_SECRET_KEY/)
    await assert.rejects(main(['--direct'], { NEXT_PUBLIC_SUPABASE_URL: TEST_URL, ...KEYS }, { readPassword }), /Provide ORIENTATION_OPERATOR_EMAIL/)
    await assert.rejects(main([], {}, { readPassword }), /use --direct for the test project/)
    assert.deepEqual(asked, [], 'no password is asked for an unaccepted target')
    await assert.rejects(main(['--direct'], { NEXT_PUBLIC_SUPABASE_URL: TEST_URL, ...KEYS, ORIENTATION_OPERATOR_EMAIL: 'host@example.test' },
      { readPassword: async () => '' }), /No operator password was entered/)
    await assert.rejects(main(['--direct'], { NEXT_PUBLIC_SUPABASE_URL: TEST_URL, ...KEYS, ORIENTATION_OPERATOR_EMAIL: 'host@example.test' }, { readPassword }),
      /nothing may be sent/)
    assert.deepEqual(asked, ['Operator password for host@example.test: '], 'asked once, then the run starts')
    await assert.rejects(main(['--direct', '--clean-only'], { NEXT_PUBLIC_SUPABASE_URL: TEST_URL, ...KEYS }, { readPassword }), /nothing may be sent/)
    assert.equal(asked.length, 1, 'clean-up needs no operator password')
  } finally { global.fetch = original }
})

test('local site mode: the session cookie it builds is read back by the site\'s own poll reader, whole or in chunks', () => {
  const { orientationAccessToken } = require('../../lib/orientation/poll-session.ts')
  const claims = Buffer.from(JSON.stringify({ sub: crypto.randomUUID(), session_id: crypto.randomUUID() })).toString('base64url')
  const access = `eyJhbGciOiJFUzI1NiJ9.${claims}.${'s'.repeat(86)}`
  for (const extra of ['', 'x'.repeat(5_000)]) {
    const session = { access_token: access, refresh_token: 'refresh', expires_at: 2_000_000_000, user: { id: 'u', note: extra } }
    const cookies = sessionCookies('sb-127-auth-token', session)
    assert.equal(cookies.length, extra ? 3 : 1)
    assert.ok(cookies.every(([, value]) => value.length <= 3180))
    const header = cookies.map(([name, value]) => `${name}=${value}`).join('; ')
    assert.equal(orientationAccessToken(header, 'http://127.0.0.1:54321'), access)
  }
  assert.deepEqual(Object.keys(jwtClaims(access)), ['sub', 'session_id'])
})

test('local site mode: the page token it signs passes the site\'s own continuity check, and only for that session', () => {
  const saved = { ...process.env }
  Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_SECRET_KEY: 'sb_secret_load_fixture', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' })
  try {
    const { matchesAccountContinuityToken } = require('../../lib/auth/account-continuity.ts')
    const user = crypto.randomUUID(), session = crypto.randomUUID()
    const token = continuityToken('sb_secret_load_fixture', user, session)
    assert.equal(matchesAccountContinuityToken(token, user, session), true)
    assert.equal(matchesAccountContinuityToken(token, user, crypto.randomUUID()), false)
    assert.equal(matchesAccountContinuityToken(continuityToken('sb_secret_other', user, session), user, session), false)
  } finally { process.env = saved }
})

test('percentiles, answer timing and options', () => {
  assert.deepEqual(percentiles([]), { count: 0, p50: null, p95: null, p99: null, max: null })
  const values = Array.from({ length: 100 }, (_, i) => i + 1)
  assert.deepEqual(percentiles(values), { count: 100, p50: 50, p95: 95, p99: 99, max: 100 })
  const sequence = values => { let i = 0; return () => values[i++ % values.length] }
  assert.equal(answerDelayMs(sequence([0.1, 0])), 1_000)
  assert.equal(answerDelayMs(sequence([0.8, 1])), 11_000)
  assert.equal(answerDelayMs(sequence([0.99, 1])), 14_500)
  for (let i = 0; i < 1_000; i++) { const ms = answerDelayMs(); assert.ok(ms >= 1_000 && ms <= 14_500) }
  assert.equal(parseArgs(['--direct']).players, 300)
  assert.equal(parseArgs(['--direct']).direct, true)
  assert.throws(() => parseArgs([]), /use --direct for the test project/)
  assert.throws(() => parseArgs(['--direct', '--players', '1001']), /--players must be a whole number from 1 to 1000/)
  assert.throws(() => parseArgs(['--direct', '--event', 'nope']), /--event must be a UUID/)
  assert.throws(() => parseArgs(['--direct', '--wat']), /unknown option --wat/)
})

test('the load-test pack is a valid practice pack and identical every run, so its event is reused', () => {
  const pack = validatePack(loadPack())
  assert.equal(pack.kind, 'practice'); assert.equal(pack.questions.length, 18)
  assert.deepEqual(loadPack(), loadPack())
})

test('leftover clean-up matches only the accounts a load test creates', () => {
  assert.ok(LOAD_ACCOUNT.test('orientation-load-1a2b3c4d-0@example.test'))
  assert.ok(LOAD_ACCOUNT.test('orientation-load-1a2b3c4d-300@example.test'))
  for (const email of ['orientation-load-1a2b3c4d-1@example.com', 'student@example.test', 'orientation-game-1a2b3c4d@example.test',
    'orientation-load-host-0f5a6c1e@example.test', 'xorientation-load-1a2b3c4d-1@example.test', 'orientation-load-1a2b3c4d-1@example.test.evil',
    null, undefined]) {
    assert.equal(LOAD_ACCOUNT.test(email ?? ''), false, String(email))
  }
  assert.equal(parseArgs(['--direct', '--clean-only']).cleanOnly, true)
})
