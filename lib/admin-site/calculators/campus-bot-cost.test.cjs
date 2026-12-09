const { test } = require('node:test')
const assert = require('node:assert/strict')
const fixtures = require('./fixtures.cjs')
const { decimal, exact, add, formatExact } = require('./exact.ts')
const { stepCost, selectPublishedRate, billDifference } = require('./campus-bot-cost.ts')
const writerUsage = { uncachedInput: 1000000n, cacheWrite: 200000n, cacheRead: 500000n, output: 100000n }
const input = changes => ({ model: 'fixture-writer', usageDay: '2026-12-07', usage: writerUsage,
  price: fixtures.writer, rates: fixtures.rates, ...changes })

test('writer/checker use their own actual model prices and four token categories, without quota weights', () => {
  const writer = stepCost(input())
  const checker = stepCost(input({ model: 'fixture-checker', price: fixtures.checker,
    usage: { uncachedInput: 100000n, cacheWrite: 0n, cacheRead: 200000n, output: 10000n } }))
  assert.equal(writer.state, 'valued'); assert.equal(checker.state, 'valued')
  assert.deepEqual(writer.usdByType, { uncachedInput: decimal('2'), cacheWrite: decimal('0.5'),
    cacheRead: decimal('0.1'), output: decimal('1') })
  assert.deepEqual(writer.totalUsd, decimal('3.6'))
  assert.deepEqual(writer.totalNgn, decimal('5400'))
  assert.deepEqual(writer.totalKobo, exact(540000n))
  assert.deepEqual(checker.totalUsd, decimal('0.85'))
  assert.deepEqual(add(writer.totalNgn, checker.totalNgn), decimal('6675'))
  assert.equal(writer.priceVersionId, 'synthetic-writer-price-v1')
  assert.equal(checker.priceVersionId, 'synthetic-checker-price-v1')
})

test('fallback selects the latest prior published date, ignores future rates and records provenance', () => {
  const cost = stepCost(input())
  assert.equal(cost.fxRateId, 'synthetic-fx-latest')
  assert.equal(cost.fxRateDate, '2026-12-04')
  assert.equal(cost.usedPreviousRate, true)
  assert.equal(cost.ngnPerUsd, '1500')
  const sameDay = stepCost(input({ rates: [{ id: 'synthetic-fx-today', rateDate: '2026-12-07', ngnPerUsd: '1520' }] }))
  assert.equal(sameDay.usedPreviousRate, false)
  assert.equal(selectPublishedRate('2026-12-02', fixtures.rates), null)
  const missing = stepCost(input({ rates: [fixtures.rates[0]] }))
  assert.equal(missing.state, 'usd-only')
  assert.deepEqual(missing.totalUsd, decimal('3.6'))
  assert.equal('totalNgn' in missing, false)
})

test('absent usage/model price and inapplicable date/model/tier are unknown, never zero', () => {
  assert.deepEqual(stepCost(input({ usage: null })), { state: 'unknown', reason: 'usage-missing' })
  assert.deepEqual(stepCost(input({ price: null })), { state: 'unknown', reason: 'price-missing' })
  for (const changes of [{ model: 'unpriced-model' }, { usageDay: '2026-11-30' }, { usageDay: '2026-12-08' },
    { price: { ...fixtures.writer, inputTokensToExclusive: 1700000n } }]) {
    assert.deepEqual(stepCost(input(changes)), { state: 'unknown', reason: 'price-not-applicable' })
  }
  const tier = { ...fixtures.writer, inputTokensFrom: 100000n, inputTokensToExclusive: 200000n }
  assert.equal(stepCost(input({ price: tier, usage: { uncachedInput: 100000n, cacheWrite: 0n, cacheRead: 0n, output: 1n } })).state, 'valued')
  assert.equal(stepCost(input({ price: tier, usage: { uncachedInput: 99999n, cacheWrite: 0n, cacheRead: 0n, output: 1n } })).state, 'unknown')
})

test('one-hour writes are costed separately inside the displayed cache-write category', () => {
  const cost = stepCost(input({ usage: { uncachedInput: 0n, cacheWrite: 1000000n, cacheWrite1h: 600000n, cacheRead: 0n, output: 0n } }))
  assert.deepEqual(cost.usdByType.cacheWrite, decimal('3.4'))
  assert.deepEqual(cost.totalUsd, decimal('3.4'))
  assert.deepEqual(stepCost(input({ price: { ...fixtures.writer, rates: { ...fixtures.writer.rates, cacheWrite1h: undefined } },
    usage: { ...writerUsage, cacheWrite1h: 1n } })), { state: 'unknown', reason: 'cache-write-price-missing' })
  assert.throws(() => stepCost(input({ usage: { ...writerUsage, cacheWrite1h: 200001n } })), RangeError)
})

test('sub-kobo costs and huge counts retain exact precision until display', () => {
  const tiny = stepCost(input({ usage: { uncachedInput: 0n, cacheWrite: 0n, cacheRead: 0n, output: 1n },
    price: { ...fixtures.writer, rates: { ...fixtures.writer.rates, output: '0.5' } },
    rates: [{ id: 'synthetic-fractional-fx', rateDate: '2026-12-07', ngnPerUsd: '1385.5655' }] }))
  assert.equal(formatExact(tiny.totalUsd, 12), '0.000000500000')
  assert.equal(formatExact(tiny.totalNgn, 12), '0.000692782750')
  assert.deepEqual(tiny.totalKobo, decimal('0.069278275'))
  const huge = stepCost(input({ usage: { uncachedInput: 9007199254740993n, cacheWrite: 0n, cacheRead: 0n, output: 0n } }))
  assert.deepEqual(huge.totalUsd, exact(9007199254740993n, 500000n))
  const zero = stepCost(input({ usage: { uncachedInput: 0n, cacheWrite: 0n, cacheRead: 0n, output: 0n } }))
  assert.deepEqual(zero.totalUsd, exact(0n))
  assert.deepEqual(billDifference(decimal('5'), decimal('4.45')), decimal('0.55'))
  assert.deepEqual(billDifference(decimal('4'), decimal('4.45')), exact(-45n, 100n))
})

test('invalid count/rate/version inputs are refused and mutable inputs cannot revalue a result', () => {
  for (const changes of [
    { usage: { ...writerUsage, output: -1n } }, { usage: { ...writerUsage, output: 1 } },
    { price: { ...fixtures.writer, effectiveTo: '2026-11-01' } },
    { price: { ...fixtures.writer, rates: { ...fixtures.writer.rates, output: '1e3' } } },
    { rates: [{ id: 'synthetic-invalid', rateDate: '2026-12-07', ngnPerUsd: '0' }] },
    { rates: [fixtures.rates[1], fixtures.rates[1]] },
  ]) assert.throws(() => stepCost(input(changes)), RangeError)
  const price = { ...fixtures.writer, rates: { ...fixtures.writer.rates } }
  const rate = { id: 'synthetic-snapshot', rateDate: '2026-12-07', ngnPerUsd: '1500' }
  const cost = stepCost(input({ price, rates: [rate] }))
  price.id = 'changed'; price.rates.output = '100'; rate.ngnPerUsd = '2000'
  assert.deepEqual(cost.totalNgn, decimal('5400'))
  assert.equal(cost.priceVersionId, 'synthetic-writer-price-v1')
  assert.equal(cost.ngnPerUsd, '1500')
  assert.ok(Object.isFrozen(cost) && Object.isFrozen(cost.ngnByType) && Object.isFrozen(cost.totalNgn))
})
