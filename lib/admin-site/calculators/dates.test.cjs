const { test } = require('node:test')
const assert = require('node:assert/strict')
const { midnight } = require('./fixtures.cjs')
const { dayOrdinal, addDays, rangeDays, lagosDateAt, reportingPeriod, lastFullLagosDays,
  previousPeriod, containsDay, overlapDays, calendarBuckets, EARLY_ACCESS_LOOKAHEAD_DAYS } = require('./dates.ts')

test('explicit instants cross Lagos midnight at 23:00 UTC, independent of host timezone', () => {
  for (const [instant, expected] of midnight) assert.equal(lagosDateAt(instant), expected)
  assert.equal(EARLY_ACCESS_LOOKAHEAD_DAYS, 14)
})

test('default is exactly the last 28 completed Lagos days with an adjacent equal comparison', () => {
  const period = lastFullLagosDays('2026-12-07T23:00:00Z')
  assert.deepEqual(period, { start: '2026-11-10', end: '2026-12-08' })
  assert.deepEqual(previousPeriod(period), { start: '2026-10-13', end: '2026-11-10' })
  assert.equal(rangeDays(period), 28)
  assert.equal(rangeDays(previousPeriod(period)), 28)
  assert.equal(containsDay(period, '2026-12-07'), true)
  assert.equal(containsDay(period, '2026-12-08'), false)
  assert.deepEqual(lastFullLagosDays('2026-12-07T22:59:59Z'), { start: '2026-11-09', end: '2026-12-07' })
  assert.ok(Object.isFrozen(period))
})

test('leap years, month/year crossings and small years do not normalize invalid dates', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29')
  assert.equal(addDays('2024-02-29', 1), '2024-03-01')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2027-01-01', -1), '2026-12-31')
  assert.equal(addDays('0099-12-31', 1), '0100-01-01')
  assert.deepEqual(lastFullLagosDays('2024-03-01T12:00:00Z', 29), { start: '2024-02-01', end: '2024-03-01' })
  assert.equal(rangeDays({ start: '2000-02-28', end: '2000-03-01' }), 2)
  for (const day of ['2026-02-29', '1900-02-29', '2026-04-31', '2026-00-01', '2026-13-01',
    '0000-01-01', '2026-2-01', '2026-01-00', '2026-01-01Z', '2026-01-01\n', '', null]) assert.throws(() => dayOrdinal(day), RangeError)
  for (const days of [0.5, NaN, Infinity]) assert.throws(() => addDays('2026-01-01', days), RangeError)
  assert.throws(() => addDays('9999-12-31', 1), RangeError)
  assert.throws(() => addDays('0001-01-01', -1), RangeError)
  assert.throws(() => lagosDateAt('0001-01-01T00:00:00+23:00'), RangeError)
})

test('reports reject today, future days, unbounded/empty/reversed ranges and ambiguous instants', () => {
  const asOf = '2026-12-07T22:59:59Z'
  assert.deepEqual(reportingPeriod({ start: '2026-12-01', end: '2026-12-07' }, asOf),
    { start: '2026-12-01', end: '2026-12-07' })
  for (const range of [{ start: '2026-12-01', end: '2026-12-08' }, { start: '2025-01-01', end: '2026-12-07' },
    { start: '2026-12-07', end: '2026-12-07' }, { start: '2026-12-08', end: '2026-12-07' }]) {
    assert.throws(() => reportingPeriod(range, asOf), RangeError)
  }
  for (const instant of ['2026-12-07', '2026-12-07T12:00:00', '2026-02-30T00:00:00Z',
    '2026-12-07T24:00:00Z', '2026-12-07T12:00:60Z', '2026-12-07T00:00:00+24:00', '2026-12-07T00:00:00Z\n', null]) {
    assert.throws(() => lagosDateAt(instant), RangeError)
  }
  for (const days of [0, -1, 367, 1.1, NaN]) assert.throws(() => lastFullLagosDays(asOf, days), RangeError)
})

test('week/month buckets cover the selected days once, clipping first and last buckets', () => {
  assert.deepEqual(calendarBuckets({ start: '2026-12-04', end: '2026-12-15' }, 'week'), [
    { start: '2026-12-04', end: '2026-12-07' }, { start: '2026-12-07', end: '2026-12-14' },
    { start: '2026-12-14', end: '2026-12-15' },
  ])
  const range = { start: '2026-11-28', end: '2027-02-03' }
  const months = calendarBuckets(range, 'month')
  assert.deepEqual(months, [
    { start: '2026-11-28', end: '2026-12-01' }, { start: '2026-12-01', end: '2027-01-01' },
    { start: '2027-01-01', end: '2027-02-01' }, { start: '2027-02-01', end: '2027-02-03' },
  ])
  assert.equal(months.reduce((sum, value) => sum + rangeDays(value), 0), rangeDays(range))
  assert.equal(overlapDays(range, { start: '2027-02-03', end: '2027-02-04' }), 0)
  assert.equal(overlapDays(range, { start: '2026-12-01', end: '2027-01-01' }), 31)
  assert.throws(() => calendarBuckets(range, 'year'), RangeError)
})

test('clipped buckets at the last supported year need no out-of-range boundary date', () => {
  const range = { start: '9999-12-29', end: '9999-12-31' }
  for (const unit of ['week', 'month']) assert.deepEqual(calendarBuckets(range, unit), [range])
})
