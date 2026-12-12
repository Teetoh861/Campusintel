// app/api/direct-entry-courses/route.test.cjs — The Direct Entry save crosses the real bounded parser, carries the page
// token, stays private and maps every outcome to an explicit HTTP status.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const { AUTH_CONTINUITY_HEADER } = require('../../../lib/auth/constants.ts')

const GST111 = '50000000-0000-4000-8000-000000000005'
const CHOICE = { courseIds: [GST111] }

async function fixture(run) {
  const original = Module._load, file = require.resolve('./route.ts'), calls = []
  const state = { result: { status: 'saved', courseIds: [GST111] } }
  try {
    Module._load = function(name, ...args) {
      if (name === './config' && args[0]?.filename.endsWith('/lib/auth/request.ts')) return {
        isStudentAuthEnabled: () => true, isTrustedAuthOrigin: origin => origin === 'https://campusintell.test',
        getAuthOrigin: () => 'https://campusintell.test',
      }
      if (name === '@/lib/courses/direct-entry') return {
        ...original.call(this, require.resolve('../../../lib/courses/direct-entry.ts'), ...args),
        saveCurrentDirectEntryCourses: async (input, response, token) => {
          calls.push({ input, token })
          response.headers.set('Set-Cookie', 'refreshed-session=test; HttpOnly; Path=/')
          return state.result
        },
      }
      return original.call(this, name, ...args)
    }
    const requestFile = require.resolve('../../../lib/auth/request.ts')
    const previousRequest = require.cache[requestFile]
    delete require.cache[requestFile]; delete require.cache[file]
    const { PUT } = require(file)
    const put = (body = CHOICE, headers = {}) => PUT(new Request('https://campusintell.test/api/direct-entry-courses', {
      method: 'PUT', headers: { Origin: 'https://campusintell.test', 'Content-Type': 'application/json',
        [AUTH_CONTINUITY_HEADER]: 'page-token', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
    }))
    try { await run({ put, calls, state }) } finally {
      delete require.cache[requestFile]
      if (previousRequest) require.cache[requestFile] = previousRequest
    }
  } finally { Module._load = original; delete require.cache[file] }
}

test('a same-origin save reaches the service with the page token; the response stays private', async () => fixture(async f => {
  const response = await f.put()
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'saved', courseIds: [GST111] })
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.match(response.headers.get('set-cookie'), /HttpOnly/)
  assert.deepEqual(f.calls, [{ input: CHOICE, token: 'page-token' }])
}))

test('each outcome has its own status', async () => fixture(async f => {
  for (const [status, http] of [['signed-out', 401], ['session-changed', 409], ['changed', 409], ['invalid-request', 400],
    ['unavailable', 503]]) {
    f.state.result = { status }
    const response = await f.put()
    assert.equal(response.status, http, status)
    assert.deepEqual(await response.json(), { status })
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
}))

test('cross-origin, wrong content type, malformed, oversized or extra-field saves never reach the service', async () => fixture(async f => {
  for (const [body, headers, status] of [
    [CHOICE, { Origin: 'https://elsewhere.test' }, 403],
    [CHOICE, { 'sec-fetch-site': 'cross-site' }, 403],
    [CHOICE, { 'Content-Type': 'text/plain' }, 415],
    ['{', {}, 400],
    [{ courseIds: ['GST111'] }, {}, 400],
    [{ ...CHOICE, userId: GST111 }, {}, 400],
    [{ courseIds: Array.from({ length: 21 }, () => GST111) }, {}, 400],
    [{ courseIds: Array.from({ length: 200 }, () => GST111) }, {}, 413],
  ]) {
    const response = await f.put(body, headers)
    assert.equal(response.status, status, JSON.stringify(body).slice(0, 60))
    assert.deepEqual(await response.json(), { status: 'invalid-request' })
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
  assert.deepEqual(f.calls, [])
}))
