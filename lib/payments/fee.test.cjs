// lib/payments/fee.test.cjs — The total a student is shown before paying: exact for every price we sell, with and
// without LEGACY500, capped at NGN 2,000, and refused (never rounded) for a price whose fee would not be exact.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { checkoutTotal } = require('./fee.ts')
const { nairaExact } = require('../entitlements/presentation.ts')

const migration = name => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', name), 'utf8')
// What the database sells: the seeded catalogue, and the discount LEGACY500 was seeded with.
const PRICES = Object.fromEntries([...migration('20261102190000_payments.sql')
  .matchAll(/\('(\w+)', '\w+', '\w+', (\d+), \d+, 'migration:20261102190000'\)/g)].map(([, plan, kobo]) => [plan, Number(kobo)]))
const LEGACY500 = Number(/values \('LEGACY500', (\d+),/.exec(migration('20261212120000_promo_codes.sql'))[1])

test('all eight prices: the fee and the total to the kobo, as the student reads them', () => {
  const expected = {
    standard_semester: [['₦4,000', '₦60', '₦4,060'], ['₦3,500', '₦52.50', '₦3,552.50']],
    standard_session: [['₦7,000', '₦105', '₦7,105'], ['₦6,500', '₦97.50', '₦6,597.50']],
    plus_semester: [['₦6,000', '₦90', '₦6,090'], ['₦5,500', '₦82.50', '₦5,582.50']],
    plus_session: [['₦11,000', '₦165', '₦11,165'], ['₦10,500', '₦157.50', '₦10,657.50']],
  }
  assert.deepEqual(Object.keys(PRICES).sort(), Object.keys(expected).sort())
  assert.equal(LEGACY500, 50000)
  for (const [plan, rows] of Object.entries(expected)) {
    for (const [i, price] of [PRICES[plan], PRICES[plan] - LEGACY500].entries()) {
      const { priceKobo, feeKobo, totalKobo } = checkoutTotal(price)
      assert.deepEqual([priceKobo, feeKobo, totalKobo].map(nairaExact), rows[i], `${plan}${i ? ' with LEGACY500' : ''}`)
      assert.equal(feeKobo * 1000, price * 15, 'exactly 1.5%, nothing rounded')
      assert.equal(totalKobo, price + feeKobo)
    }
  }
})

test('the fee stops at NGN 2,000', () => {
  // The last NGN 2 step below the cap, the first at it, and one far above it.
  assert.equal(checkoutTotal(13_333_200).feeKobo, 199_998)
  assert.equal(checkoutTotal(13_333_400).feeKobo, 200_000)
  assert.deepEqual(checkoutTotal(50_000_000), { priceKobo: 50_000_000, feeKobo: 200_000, totalKobo: 50_200_000 })
})

test('a price that is not a whole multiple of NGN 2 is refused and logged, never rounded', t => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const refused = [400100, 400001, 100, 199, 0, -400000, 400000.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]
  for (const price of refused) assert.equal(checkoutTotal(price), null, String(price))
  assert.equal(logs.length, refused.length)
  assert.deepEqual(logs[0], ['payments: price refused, not a whole multiple of NGN 2', 'price_kobo=400100'])
  assert.equal(checkoutTotal(200).feeKobo, 3, 'the smallest exact price')
})
