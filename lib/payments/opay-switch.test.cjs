// lib/payments/opay-switch.test.cjs — The OPay switch (20261223140000) as the server uses it: the methods a new checkout
// asks Bachs for while it is on, off or can't be read; a flip applying to the next checkout; nothing the browser sends
// changing it; and the page's own read failing closed. The database side is supabase/tests/opay_switch.test.sql.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const { handleCheckout } = require('./routes.ts')
const { createBachsProvider } = require('./bachs.ts')
const { readOpayEnabled } = require('./rpc.ts')

const ORIGIN = 'https://campusintell.test'
const ORDER = '7c2e9b63-4d5e-4f60-9b7c-8d9e0f1a2b3c'
const REQUEST = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const HOUR = 3_600_000
const BANK_ONLY = ['NGN_BANK_TRANSFER']
const WITH_OPAY = ['NGN_BANK_TRANSFER', 'NGN_OPAY']

const order = (extra = {}) => ({ id: ORDER, status: 'created', amount_kobo: 400000, currency: 'NGN', provider: 'bachs',
  expires_at: new Date(Date.now() + HOUR).toISOString(), created_at: new Date().toISOString(), checkout_id: null,
  checkout_url: null, checkout_expires_at: null, payments: [], refunds: [], ...extra })

/** The checkout route on the real Bachs adapter: `readSwitch` answers opay_enabled, `sent` collects what Bachs was asked. */
function site(readSwitch, existing = order()) {
  const sent = []
  const calls = []
  const provider = createBachsProvider({ apiKey: 'sk_sandbox_unit_test_key_only', webhookSecrets: [],
    fetch: async (_url, init) => {
      sent.push(JSON.parse(init.body))
      return Response.json({ checkout_id: 'chk_1', checkout_url: 'https://sandbox-checkout.bachs.io/c/abc',
        expires_at: new Date(Date.now() + HOUR).toISOString(), reference: ORDER }, { status: 201 })
    } })
  const rpc = async (fn, args) => {
    calls.push([fn, args])
    if (fn === 'opay_enabled') return readSwitch()
    if (fn === 'create_payment_order') return { state: 'created', order: existing }
    if (fn === 'admin_payment_status') return { policy: { checkout_minutes: 60 }, orders: [existing] }
    if (fn === 'attach_payment_checkout') return { state: 'pending', order: order({ status: 'pending',
      checkout_id: args.p_checkout_id, checkout_url: args.p_checkout_url, checkout_expires_at: args.p_checkout_expires_at }) }
    throw new Error(`unexpected ${fn}`)
  }
  const pay = async (fields = {}) => {
    const response = await handleCheckout(new Request(`${ORIGIN}/api/payments/checkout`, { method: 'POST',
      headers: { origin: ORIGIN, 'sec-fetch-site': 'same-origin', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ plan: 'standard_semester', expected_profile_revision: '3', request_id: REQUEST,
        return_path: '/access', continuity: 'token', ...fields }).toString() }),
    { rpc, checkoutProvider: provider, providerFor: () => provider, origin: ORIGIN, cronSecret: undefined,
      resolveStudent: async () => ({ userId: 'u1', sessionId: 's1', readOwnOrder: async () => null }) })
    return response.headers.get('location')
  }
  return { sent, calls, pay }
}

test('on: a new checkout asks Bachs for bank transfer and OPay', async () => {
  const { sent, pay } = site(() => true)
  assert.equal(await pay(), 'https://sandbox-checkout.bachs.io/c/abc')
  assert.deepEqual(sent.map(body => body.payment_method_types), [WITH_OPAY])
})

test('off: a new checkout asks Bachs for bank transfer only', async () => {
  const { sent, pay } = site(() => false)
  assert.equal(await pay(), 'https://sandbox-checkout.bachs.io/c/abc')
  assert.deepEqual(sent.map(body => body.payment_method_types), [BANK_ONLY])
})

test('unreadable: the checkout still opens, with bank transfer only, and the log names no value', async t => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const failures = { 'the read fails': () => { throw new Error('PRIVATE database detail') },
    'the function is not there yet': () => { throw new Error('PGRST202') }, 'no answer': () => undefined, 'null': () => null,
    'text': () => 'true', 'a number': () => 1, 'an object': () => ({ opay_enabled: true }) }
  for (const [name, readSwitch] of Object.entries(failures)) {
    const { sent, pay } = site(readSwitch)
    assert.equal(await pay(), 'https://sandbox-checkout.bachs.io/c/abc', name)
    assert.deepEqual(sent.map(body => body.payment_method_types), [BANK_ONLY], name)
  }
  assert.deepEqual(logs, Object.keys(failures).map(() => ['payments: OPay switch not read', 'PaymentStoreError']))
})

test('a flip applies to the very next checkout: the switch is read each time, never kept', async () => {
  let on = false
  const { sent, calls, pay } = site(() => on)
  await pay()
  on = true
  await pay()
  on = false
  await pay()
  assert.deepEqual(sent.map(body => body.payment_method_types), [BANK_ONLY, WITH_OPAY, BANK_ONLY])
  assert.equal(calls.filter(([fn]) => fn === 'opay_enabled').length, 3)
})

test('nothing the browser sends adds OPay or changes what the order is made with', async () => {
  const { sent, calls, pay } = site(() => false)
  await pay({ payment_method_types: 'NGN_OPAY', method: 'opay', offer_opay: 'true', offerOpay: 'true', opay_enabled: 'true' })
  assert.deepEqual(sent.map(body => body.payment_method_types), [BANK_ONLY])
  assert.doesNotMatch(JSON.stringify(calls), /opay":|NGN_OPAY|offer/i)
  assert.deepEqual(calls[0], ['create_payment_order', { p_session_id: 's1', p_plan: 'standard_semester',
    p_expected_profile_revision: 3, p_request_id: REQUEST, p_return_path: '/access', p_provider: 'bachs' }])
})

test('a checkout already open keeps its link and its methods: Bachs is not asked again', async () => {
  const url = 'https://sandbox-checkout.bachs.io/c/earlier'
  const { sent, pay } = site(() => true, order({ status: 'pending', checkout_id: 'chk_0', checkout_url: url,
    checkout_expires_at: new Date(Date.now() + HOUR).toISOString() }))
  assert.equal(await pay(), url)
  assert.equal(sent.length, 0)
})

test('readOpayEnabled asks the one database function with no arguments', async () => {
  const calls = []
  assert.equal(await readOpayEnabled(async (fn, args) => { calls.push([fn, args]); return true }), true)
  assert.deepEqual(calls, [['opay_enabled', {}]])
})

test('the page\'s read uses the server\'s key and the same function, and fails closed', async t => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const load = Module._load
  const asked = []
  let answer = { data: true, error: null }
  let configured = true
  Module._load = function (name, ...args) {
    if (name === '@supabase/supabase-js') return { createClient: (_url, key) => ({ rpc: (fn, body) => {
      asked.push([key, fn, body])
      return { abortSignal: async () => answer }
    } }) }
    if (name === '@/lib/auth/config') return { getSupabaseConfig: () => ({ url: 'https://db.example.test' }),
      getAuthSecretKey: () => { if (!configured) throw new Error('PRIVATE setting'); return 'server-key' } }
    if (name === '@/lib/auth/student-state' || name === '@/lib/supabase/server' ||
      name === '@/lib/auth/account-continuity') return {}
    return load.call(this, name, ...args)
  }
  try {
    const { readOpayOffered } = require('./server.ts')
    assert.equal(await readOpayOffered(), true)
    assert.deepEqual(asked, [['server-key', 'opay_enabled', {}]])
    answer = { data: false, error: null }
    assert.equal(await readOpayOffered(), false, 'read again on the next page load')
    answer = { data: null, error: { code: '42501', message: 'PRIVATE' } }
    assert.equal(await readOpayOffered(), false, 'refused')
    configured = false
    assert.equal(await readOpayOffered(), false, 'no usable setting')
  } finally { Module._load = load }
  assert.deepEqual(logs, [['payments: OPay switch not read', 'PaymentStoreError'],
    ['payments: OPay switch not read', 'configuration']])
})
