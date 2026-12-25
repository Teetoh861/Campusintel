// lib/payments/order-promo.test.cjs — The promo code Try again keeps: read from the order itself with the server's key,
// and nothing when the order has none or can't be read (Try again still works, without the code).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')

const ORDER = '7c2e9b63-4d5e-4f60-9b7c-8d9e0f1a2b3c'
const row = extra => ({ id: ORDER, provider: 'bachs', status: 'pending', amount_kobo: 350000, currency: 'NGN', checkout_id: 'chk_1',
  checkout_expires_at: null, expires_at: '2026-12-25T12:00:00Z', created_at: '2026-12-25T11:00:00Z', payments: [], refunds: [], ...extra })

test('the order\'s own code, by order id; null without one, for an unknown order, and when the read fails', async t => {
  const logs = [], asked = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  let answer
  const orders = list => ({ data: { policy: { checkout_minutes: 60 }, orders: list }, error: null })
  const load = Module._load
  Module._load = function (name, ...args) {
    if (name === '@supabase/supabase-js') return { createClient: (_url, key) => ({ rpc: (fn, body) => {
      asked.push([key, fn, body])
      return { abortSignal: async () => answer }
    } }) }
    if (name === '@/lib/auth/config') return { getSupabaseConfig: () => ({ url: 'https://db.example.test' }),
      getAuthSecretKey: () => 'server-key' }
    if (name === '@/lib/auth/student-state' || name === '@/lib/supabase/server' ||
      name === '@/lib/auth/account-continuity') return {}
    return load.call(this, name, ...args)
  }
  try {
    const { readOrderPromoCode } = require('./server.ts')
    answer = orders([row({ promo_code: 'LEGACY500' })])
    assert.equal(await readOrderPromoCode(ORDER), 'LEGACY500')
    assert.deepEqual(asked, [['server-key', 'admin_payment_status', { p_user_id: null, p_order_id: ORDER }]])
    for (const list of [[row({ promo_code: null })], [row()], []]) {
      answer = orders(list)
      assert.equal(await readOrderPromoCode(ORDER), null)
    }
    assert.deepEqual(logs, [])
    answer = { data: null, error: { code: '42501', message: 'PRIVATE' } }
    assert.equal(await readOrderPromoCode(ORDER), null)
  } finally { Module._load = load }
  assert.deepEqual(logs, [['payments: order promo code not read', 'PaymentStoreError']])
})
