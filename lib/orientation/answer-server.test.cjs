// Answers on the polls' cookie path: one PostgREST call and no Supabase Auth request while the session is valid;
// the same-origin and page-token checks stay; an expiring or expired session renews through the normal guard.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const { randomBytes, randomUUID } = require('node:crypto')

const ORIGIN = 'http://localhost:3000', SUPABASE = 'http://127.0.0.1:54321'
const ENV = { NODE_ENV: 'test', STUDENT_AUTH_ENABLED: 'true', NEXT_PUBLIC_SITE_URL: ORIGIN, NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', SUPABASE_SECRET_KEY: 'sb_secret_answer_fixture' }

function session(secondsLeft, user = randomUUID(), sessionId = randomUUID()) {
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = `${part({ alg: 'ES256' })}.${part({ sub: user, session_id: sessionId, exp: Math.floor(Date.now() / 1000) + secondsLeft })}.${randomBytes(32).toString('base64url')}`
  return { token, user, sessionId, cookie: 'sb-127-auth-token=base64-' + Buffer.from(JSON.stringify({ access_token: token })).toString('base64url') }
}

async function fixture(run) {
  const saved = { ...process.env }, originalFetch = global.fetch, originalLoad = Module._load
  const state = { calls: [], guard: [], rpc: [], reply: () => Response.json({ status: 'locked', selected: 1 }) }
  Object.assign(process.env, ENV)
  global.fetch = async (url, init) => { state.calls.push({ url: String(url), init }); return state.reply(url, init) }
  Module._load = function(name, ...args) {
    if (name === '@/lib/auth/mutation-context') return { getAuthenticatedMutationContext: async (carrier, rendered) => {
      state.guard.push(rendered)
      return { status: 'ready', context: { client: { rpc: async (fn, params) => {
        state.rpc.push([fn, params])
        return { data: { status: 'locked', selected: params.p_option ?? null, via: fn }, error: null }
      } } } }
    } }
    return originalLoad.call(this, name, ...args)
  }
  const fresh = ['./answer-server.ts', '../../app/api/orientation/route.ts'].map(file => require.resolve(file))
  for (const file of fresh) delete require.cache[file]
  try {
    const { issueAccountContinuityToken } = require('../auth/account-continuity.ts')
    await run({ state, issue: issueAccountContinuityToken, server: require('./answer-server.ts'), route: require('../../app/api/orientation/route.ts') })
  } finally {
    Module._load = originalLoad; global.fetch = originalFetch; process.env = saved
    for (const file of fresh) delete require.cache[file]
  }
}

const ANSWER = { eventId: randomUUID(), questionId: randomUUID(), option: 2 }

test('a valid session answers with one PostgREST call carrying the cookie token, and no Auth request', async () => fixture(async ({ state, issue, server }) => {
  const s = session(3_600)
  const result = await server.answerWithCookieSession(s.cookie, issue(s.user, s.sessionId), ANSWER)
  assert.deepEqual(result, { kind: 'answered', status: 200, value: { status: 'locked', selected: 1 } })
  assert.equal(state.calls.length, 1)
  assert.equal(new URL(state.calls[0].url).pathname, '/rest/v1/rpc/orientation_answer')
  assert.equal(state.calls[0].init.headers.Authorization, `Bearer ${s.token}`)
  assert.equal(state.calls[0].init.headers.apikey, 'sb_publishable_fixture')
  assert.deepEqual(JSON.parse(state.calls[0].init.body), { p_event: ANSWER.eventId, p_question: ANSWER.questionId, p_option: 2 })
  assert.ok(state.calls.every(call => !new URL(call.url).pathname.startsWith('/auth/')))
}))

test('a page token from another account or session is refused before anything is sent', async () => fixture(async ({ state, issue, server }) => {
  const s = session(3_600)
  for (const rendered of [issue(randomUUID(), s.sessionId), issue(s.user, randomUUID()), null, 'not-a-token']) {
    assert.deepEqual(await server.answerWithCookieSession(s.cookie, rendered, ANSWER),
      { kind: 'answered', status: 409, value: { message: 'Reload this page to continue.' } })
  }
  assert.equal(state.calls.length, 0)
}))

test('a missing, unreadable, expiring or expired session goes back to the renewing path; an ended session signs in', async () => fixture(async ({ state, issue, server }) => {
  for (const cookie of [null, 'sb-127-auth-token=base64-broken', session(90).cookie, session(30).cookie, session(-60).cookie]) {
    assert.deepEqual(await server.answerWithCookieSession(cookie, 'any', ANSWER), { kind: 'renew' })
  }
  assert.equal(state.calls.length, 0, 'nothing is sent for a session the normal path must renew')
  const s = session(3_600), rendered = issue(s.user, s.sessionId)
  state.reply = () => new Response('{}', { status: 401 })
  assert.deepEqual(await server.answerWithCookieSession(s.cookie, rendered, ANSWER), { kind: 'renew' })
  state.reply = () => new Response('{}', { status: 403 })
  assert.deepEqual(await server.answerWithCookieSession(s.cookie, rendered, ANSWER), { kind: 'answered', status: 401, value: { message: 'Sign in to continue.' } })
  state.reply = () => { throw new Error('connection reset') }
  assert.deepEqual(await server.answerWithCookieSession(s.cookie, rendered, ANSWER), { kind: 'answered', status: 503, value: { message: 'The quiz could not be updated. Try again.' } })
}))

test('the route answers a valid session without the normal guard; an expiring one and a join still use it', async () => fixture(async ({ state, issue, route }) => {
  const post = (body, s, rendered, origin = ORIGIN) => route.POST(new Request(ORIGIN + '/api/orientation', { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: s.cookie, 'x-campus-account-continuity': rendered } }))
  const answer = { action: 'answer', eventId: ANSWER.eventId, questionId: ANSWER.questionId, option: 1 }
  const valid = session(3_600)
  const response = await post(answer, valid, issue(valid.user, valid.sessionId))
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { status: 'locked', selected: 1 })
  assert.match(response.headers.get('cache-control'), /private, no-store/)
  assert.equal(state.guard.length, 0, 'no Auth-backed guard for a valid session')
  const crossSite = await post(answer, valid, issue(valid.user, valid.sessionId), 'https://elsewhere.example')
  assert.equal(crossSite.status, 403); assert.equal(state.calls.length, 1, 'a cross-site answer is refused before any call')
  const expiring = session(30)
  const renewed = await post(answer, expiring, issue(expiring.user, expiring.sessionId))
  assert.equal(renewed.status, 200); assert.equal((await renewed.json()).via, 'orientation_answer')
  assert.equal(state.guard.length, 1, 'the expiring session renews through the normal guard')
  const joined = await post({ action: 'join', pin: '123456', firstName: 'Amara', surname: 'Okafor' }, valid, issue(valid.user, valid.sessionId))
  assert.equal(joined.status, 200); assert.equal((await joined.json()).via, 'orientation_join'); assert.equal(state.guard.length, 2)
}))

test('a new quiz goes through the normal guard to orientation_bank_create with only the department; anything else is refused unsent', async () => fixture(async ({ state, issue, route }) => {
  const post = (body, s) => route.POST(new Request(ORIGIN + '/api/orientation', { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: s.cookie, 'x-campus-account-continuity': issue(s.user, s.sessionId) } }))
  const valid = session(3_600), department = randomUUID()
  const created = await post({ action: 'create', department }, valid)
  assert.equal(created.status, 200); assert.equal((await created.json()).via, 'orientation_bank_create')
  assert.deepEqual(state.rpc, [['orientation_bank_create', { p_department: department }]])
  assert.equal(state.guard.length, 1, 'the normal guard, as for every host command')
  for (const body of [{ action: 'create' }, { action: 'create', department: 'accounting' }, { action: 'create', department, eventId: randomUUID() },
    { action: 'create', department, kind: 'practice' }]) assert.equal((await post(body, valid)).status, 400, JSON.stringify(body))
  assert.equal(state.rpc.length, 1, 'a malformed create sends nothing'); assert.equal(state.calls.length, 0)
}))
