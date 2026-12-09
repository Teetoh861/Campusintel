const { test } = require('node:test')
const assert = require('node:assert/strict')
const { exact, decimal, add, subtract, multiply, divide, compare, formatExact, nonNegativeUnits } = require('./exact.ts')

test('decimal money arithmetic remains exact, including beyond Number.MAX_SAFE_INTEGER', () => {
  assert.deepEqual(add(decimal('0.1'), decimal('0.2')), decimal('0.3'))
  assert.deepEqual(decimal('9007199254740993.01'), exact(900719925474099301n, 100n))
  assert.deepEqual(exact(6n, 18n), exact(1n, 3n))
  assert.deepEqual(exact(0n, 100n), exact(0n))
  assert.equal(compare(decimal('9007199254740993.01'), decimal('9007199254740993.02')), -1)
  assert.deepEqual(divide(multiply(decimal('3.6'), decimal('1500')), decimal('1500')), decimal('3.6'))
})

test('formatting is explicit half-up, symmetric at negative ties, without negative zero', () => {
  for (const [numerator, denominator, places, expected] of [
    [1n, 3n, 2, '0.33'], [2n, 3n, 2, '0.67'], [1n, 200n, 2, '0.01'],
    [-1n, 200n, 2, '-0.01'], [-1n, 1000n, 2, '0.00'], [999n, 1000n, 2, '1.00'],
    [5n, 2n, 0, '3'], [-5n, 2n, 0, '-3'], [0n, 3n, 12, '0.000000000000'],
  ]) assert.equal(formatExact(exact(numerator, denominator), places), expected)
  assert.deepEqual(subtract(exact(1n, 3n), exact(2n, 3n)), exact(-1n, 3n))
})

test('plain decimals and positive denominators are required; numbers are never coerced', () => {
  for (const value of ['', ' 1', '1 ', '1\n', '1\r\n', '1\u2028', '+1', '-1', '1e3', '1,000', '.1', '1.', '00.1', 'NaN', 'Infinity',
    '0.0000000000001', '1'.repeat(25), null, 1]) assert.throws(() => decimal(value), RangeError)
  for (const denominator of [0n, -1n, 1]) assert.throws(() => exact(1n, denominator), RangeError)
  assert.throws(() => exact(1, 1n), RangeError)
  assert.throws(() => divide(exact(1n), exact(0n)), RangeError)
  assert.throws(() => divide(exact(1n), exact(-1n)), RangeError)
  for (const count of [-1n, 1, 0.5, NaN]) assert.throws(() => nonNegativeUnits(count), RangeError)
  for (const places of [-1, 13, 1.5, NaN]) {
    assert.throws(() => formatExact(exact(1n), places), RangeError)
    assert.throws(() => decimal('1', places), RangeError)
  }
})

test('allocation conservation survives division into many non-terminating pieces', () => {
  for (const count of [3n, 7n, 31n, 365n]) {
    let total = exact(0n)
    for (let i = 0n; i < count; i++) total = add(total, exact(100n, count))
    assert.deepEqual(total, exact(100n))
  }
  assert.ok(Object.isFrozen(decimal('0.1')))
})
