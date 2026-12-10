// instrumentation-client.test.cjs — The browser fill-ins Next runs before the app starts: added where an older Safari
// lacks the feature, and nowhere else.
const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { getEventListeners } = require('node:events')

const ENTRY = require.resolve('./instrumentation-client.ts')
const CRYPTO_PROTOTYPE = Object.getPrototypeOf(globalThis.crypto)
// Node has all three features natively, as current browsers do.
const NATIVE = {
  timeout: Object.getOwnPropertyDescriptor(AbortSignal, 'timeout'),
  any: Object.getOwnPropertyDescriptor(AbortSignal, 'any'),
  randomUUID: Object.getOwnPropertyDescriptor(CRYPTO_PROTOTYPE, 'randomUUID'),
}
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Run the file as Next does: once, top to bottom, against the globals as they are now. */
function runEntry() {
  delete require.cache[ENTRY]
  require(ENTRY)
}

/** Take features away, as an older Safari lacks them. */
function remove(...features) {
  for (const feature of features) {
    if (feature === 'randomUUID') delete CRYPTO_PROTOTYPE.randomUUID
    else delete AbortSignal[feature]
  }
}

afterEach(() => {
  // Drop any fill-in, then put the native features back exactly as they were.
  delete AbortSignal.timeout
  delete AbortSignal.any
  delete globalThis.crypto.randomUUID
  Object.defineProperty(AbortSignal, 'timeout', NATIVE.timeout)
  Object.defineProperty(AbortSignal, 'any', NATIVE.any)
  Object.defineProperty(CRYPTO_PROTOTYPE, 'randomUUID', NATIVE.randomUUID)
})

test('without AbortSignal.timeout (Safari before 16), the fill-in aborts with a TimeoutError when time is up', t => {
  remove('timeout')
  runEntry()
  assert.notEqual(AbortSignal.timeout, NATIVE.timeout.value)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const signal = AbortSignal.timeout(10_000)
  const heard = []
  signal.addEventListener('abort', () => heard.push(signal.reason))
  assert.ok(signal instanceof AbortSignal)
  t.mock.timers.tick(9_999)
  assert.equal(signal.aborted, false)
  t.mock.timers.tick(1)
  assert.equal(signal.aborted, true)
  assert.ok(signal.reason instanceof DOMException)
  assert.equal(signal.reason.name, 'TimeoutError')
  assert.deepEqual(heard, [signal.reason])
})

test('without AbortSignal.any (Safari before 17.4), the fill-in takes the first abort and its reason', () => {
  remove('any')
  runEntry()
  assert.notEqual(AbortSignal.any, NATIVE.any.value)
  const page = new AbortController(), request = new AbortController()
  const signal = AbortSignal.any([page.signal, request.signal])
  assert.ok(signal instanceof AbortSignal)
  assert.equal(signal.aborted, false)
  const reason = new Error('the request was cancelled')
  request.abort(reason)
  assert.equal(signal.aborted, true)
  assert.equal(signal.reason, reason)
  assert.equal(getEventListeners(page.signal, 'abort').length, 0, 'the other signal keeps no listener')
  page.abort(new Error('later'))
  assert.equal(signal.reason, reason)
})

test('the AbortSignal.any fill-in is aborted at once when a signal already is, with the first such reason', () => {
  remove('any')
  runEntry()
  const open = new AbortController(), first = new AbortController(), second = new AbortController()
  first.abort('first reason')
  second.abort('second reason')
  const signal = AbortSignal.any([open.signal, first.signal, second.signal])
  assert.equal(signal.aborted, true)
  assert.equal(signal.reason, 'first reason')
  assert.equal(getEventListeners(open.signal, 'abort').length, 0)
})

test('the two AbortSignal fill-ins together time out a request that also follows its page', t => {
  remove('timeout', 'any')
  runEntry()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = new AbortController()
  const signal = AbortSignal.any([page.signal, AbortSignal.timeout(10_000)])
  t.mock.timers.tick(9_999)
  assert.equal(signal.aborted, false)
  t.mock.timers.tick(1)
  assert.equal(signal.aborted, true)
  assert.equal(signal.reason.name, 'TimeoutError')
})

test('without crypto.randomUUID (Safari before 15.4), the fill-in returns RFC 4122 version 4 ids', () => {
  remove('randomUUID')
  runEntry()
  assert.equal(Object.hasOwn(globalThis.crypto, 'randomUUID'), true)
  const ids = Array.from({ length: 1000 }, () => globalThis.crypto.randomUUID())
  for (const id of ids) assert.match(id, UUID_V4)
  assert.equal(new Set(ids).size, ids.length)
  // Every byte comes from getRandomValues except the version and variant bits.
  try {
    globalThis.crypto.getRandomValues = bytes => bytes.fill(0xff)
    assert.equal(globalThis.crypto.randomUUID(), 'ffffffff-ffff-4fff-bfff-ffffffffffff')
    globalThis.crypto.getRandomValues = bytes => bytes.fill(0)
    assert.equal(globalThis.crypto.randomUUID(), '00000000-0000-4000-8000-000000000000')
  } finally { delete globalThis.crypto.getRandomValues }
})

test('browsers that have the features keep their own: nothing is replaced or shadowed', () => {
  runEntry()
  assert.deepEqual(Object.getOwnPropertyDescriptor(AbortSignal, 'timeout'), NATIVE.timeout)
  assert.deepEqual(Object.getOwnPropertyDescriptor(AbortSignal, 'any'), NATIVE.any)
  assert.deepEqual(Object.getOwnPropertyDescriptor(CRYPTO_PROTOTYPE, 'randomUUID'), NATIVE.randomUUID)
  assert.equal(Object.hasOwn(globalThis.crypto, 'randomUUID'), false)
})

test('iOS 16.0 to 16.3 get only AbortSignal.any; their own timeout and randomUUID stay', () => {
  remove('any')
  runEntry()
  assert.notEqual(AbortSignal.any, NATIVE.any.value)
  assert.deepEqual(Object.getOwnPropertyDescriptor(AbortSignal, 'timeout'), NATIVE.timeout)
  assert.deepEqual(Object.getOwnPropertyDescriptor(CRYPTO_PROTOTYPE, 'randomUUID'), NATIVE.randomUUID)
  assert.equal(Object.hasOwn(globalThis.crypto, 'randomUUID'), false)
})

test('the file never throws, even where the objects it fills are missing or one refuses a fill-in', () => {
  const names = ['AbortSignal', 'AbortController', 'DOMException', 'crypto']
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
  try {
    for (const name of names) Object.defineProperty(globalThis, name, { value: undefined, configurable: true })
    assert.doesNotThrow(runEntry)
  } finally {
    names.forEach((name, index) => Object.defineProperty(globalThis, name, saved[index]))
  }
  // A read-only AbortSignal.any makes that one fill-in fail inside the file; the next one still goes in.
  remove('randomUUID')
  Object.defineProperty(AbortSignal, 'any', { value: undefined, writable: false, configurable: true })
  assert.doesNotThrow(runEntry)
  assert.equal(AbortSignal.any, undefined)
  assert.equal(typeof globalThis.crypto.randomUUID, 'function')
})

test('the build keeps targeting Safari and iOS 15, so every script still parses on those iPhones', () => {
  const { browserslist } = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'))
  assert.ok(browserslist.includes('safari 15'), 'safari 15')
  assert.ok(browserslist.includes('ios_saf 15'), 'ios_saf 15')
})
