const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cash } = require('./fixtures.cjs')
const { exact, decimal } = require('./exact.ts')
const { parseNaira, formatKobo, cashTotals, planMargin, marginBand } = require('./money.ts')
const december = { start: '2026-12-01', end: '2027-01-01' }

test('cash uses received/settled/paid dates, excludes end boundary, and nets refunds once', () => {
  const events = cash.map(({ amount, ...event }) => Object.freeze({ ...event, amountKobo: BigInt(amount) }))
  assert.deepEqual(cashTotals(Object.freeze(events), december), {
    moneyInKobo: 1400000n, moneyOutKobo: 120000n, profitKobo: 1280000n,
  })
  assert.deepEqual(cashTotals(events, { start: '2027-01-01', end: '2027-01-02' }), {
    moneyInKobo: -400000n, moneyOutKobo: 0n, profitKobo: -400000n,
  })
  assert.deepEqual(cashTotals([], december), { moneyInKobo: 0n, moneyOutKobo: 0n, profitKobo: 0n })
})

test('naira/kobo round trips remain exact above safe-number range and preserve signed net cash', () => {
  for (const value of ['0', '0.01', '0.1', '1', '4000.50', '9007199254740993.01']) {
    assert.equal(parseNaira(formatKobo(parseNaira(value))), parseNaira(value))
  }
  assert.equal(parseNaira('9007199254740993.01'), 900719925474099301n)
  assert.equal(formatKobo(-12345n), '-123.45')
  assert.equal(formatKobo(1n), '0.01')
  for (const value of ['0.001', '-1', '1e2', '1,000', ' 1', null, 1]) assert.throws(() => parseNaira(value), RangeError)
  assert.throws(() => formatKobo(100), RangeError)
})

test('cash refuses negative/number units, invalid dates and invented event types', () => {
  for (const event of [
    { kind: 'receipt', paidOn: '2026-12-01', amountKobo: -1n },
    { kind: 'expense', paidOn: '2026-12-01', amountKobo: 1 },
    { kind: 'refund', paidOn: '2026-02-30', amountKobo: 1n },
    { kind: 'balance', paidOn: '2026-12-01', amountKobo: 1n },
  ]) assert.throws(() => cashTotals([event], december), RangeError)
})

test('plan margin uses earned kobo, supports losses and leaves zero revenue unavailable', () => {
  assert.deepEqual(planMargin(exact(300000n), exact(150000n)), decimal('0.5'))
  assert.deepEqual(planMargin(exact(80000n), exact(100000n)), exact(-1n, 4n))
  assert.equal(planMargin(exact(0n), exact(100n)), null)
  assert.equal(planMargin(exact(0n), exact(0n)), null)
  assert.deepEqual(planMargin(exact(1n, 3n), exact(1n, 6n)), exact(1n, 2n))
  assert.throws(() => planMargin(exact(-1n), exact(0n)), RangeError)
  assert.throws(() => planMargin(exact(1n), exact(-1n)), RangeError)
  assert.equal(marginBand(decimal('0.4')), 'within')
  assert.equal(marginBand(decimal('0.6')), 'within')
  assert.equal(marginBand(decimal('0.399999999999')), 'below')
  assert.equal(marginBand(decimal('0.600000000001')), 'above')
  assert.equal(marginBand(exact(-1n, 4n)), 'below')
  assert.equal(marginBand(null), null)
})
