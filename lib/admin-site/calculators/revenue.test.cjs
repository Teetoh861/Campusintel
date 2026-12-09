const { test } = require('node:test')
const assert = require('node:assert/strict')
const fixtures = require('./fixtures.cjs')
const { exact, add, formatExact } = require('./exact.ts')
const { planMargin, cashTotals } = require('./money.ts')
const { buildRevenueSchedule, earnedInPeriod, netPlanBasis } = require('./revenue.ts')
const base = () => ({ ...fixtures.revenue, netBasisKobo: BigInt(fixtures.revenue.netBasisKobo),
  spans: fixtures.revenue.spans.map(span => ({ ...span })) })

test('only plan-price receipts become earned basis, with excess refunds excluded and plan refunds applied', () => {
  assert.equal(netPlanBasis(1200000n, 1000000n, 0n), 1000000n)
  assert.equal(netPlanBasis(1200000n, 1000000n, 300000n), 700000n)
  assert.equal(netPlanBasis(1200000n, 1000000n, 1200000n), 0n)
  assert.equal(netPlanBasis(400000n, 400000n, 400000n), 0n)
  assert.throws(() => netPlanBasis(400000n, 400000n, 400001n), RangeError)
  assert.throws(() => netPlanBasis(400000n, 400000n, -1n), RangeError)
})

test('120-day purchase earns only its covered period; cash and earned amounts stay distinct', () => {
  const schedule = buildRevenueSchedule(base())
  const period = { start: '2026-01-01', end: '2026-01-31' }
  assert.equal(schedule.serviceDays, 120)
  assert.deepEqual(earnedInPeriod(schedule, period), exact(300000n))
  const cash = cashTotals([{ kind: 'receipt', paidOn: '2026-01-01', amountKobo: 1200000n }], period)
  assert.equal(cash.moneyInKobo, 1200000n)
  assert.deepEqual(planMargin(earnedInPeriod(schedule, period), exact(150000n)), exact(1n, 2n))
})

test('Session spans exclude uncovered breaks and overlapping/duplicate grants never double earn', () => {
  const input = { ...base(), netBasisKobo: 5n, spans: [
    { start: '2026-02-01', end: '2026-02-04' }, { start: '2026-01-01', end: '2026-01-03' },
  ] }
  const schedule = buildRevenueSchedule(input)
  assert.equal(schedule.serviceDays, 5)
  assert.deepEqual(earnedInPeriod(schedule, { start: '2026-01-03', end: '2026-02-01' }), exact(0n))
  assert.deepEqual(earnedInPeriod(schedule, { start: '2026-02-01', end: '2026-02-04' }), exact(3n))
  const overlap = buildRevenueSchedule({ ...base(), netBasisKobo: 4n, spans: [
    { start: '2026-01-02', end: '2026-01-05' }, { start: '2026-01-01', end: '2026-01-04' },
    { start: '2026-01-01', end: '2026-01-04' }, { start: '2026-01-05', end: '2026-01-06' },
  ] })
  assert.equal(overlap.serviceDays, 5)
  assert.deepEqual(overlap.spans, [{ start: '2026-01-01', end: '2026-01-06' }])
  assert.deepEqual(earnedInPeriod(overlap, { start: '2026-01-01', end: '2026-01-06' }), exact(4n))
})

test('fractional kobo are conserved across partitions instead of rounding daily revenue', () => {
  const schedule = buildRevenueSchedule({ ...base(), netBasisKobo: 10n,
    spans: [{ start: '2024-02-28', end: '2024-03-02' }] })
  const parts = ['2024-02-28', '2024-02-29', '2024-03-01'].map((day, i, dates) =>
    earnedInPeriod(schedule, { start: day, end: dates[i + 1] ?? '2024-03-02' }))
  assert.deepEqual(parts[0], exact(10n, 3n))
  assert.equal(formatExact(parts[0], 2), '3.33')
  assert.deepEqual(parts.reduce(add, exact(0n)), exact(10n))
  assert.deepEqual(earnedInPeriod(schedule, { start: '2024-02-28', end: '2024-03-02' }), exact(10n))
})

test('schedule versions snapshot inputs and corrections do not mutate earlier figures', () => {
  const input = base()
  const old = buildRevenueSchedule(input)
  const correction = buildRevenueSchedule({ ...input, versionId: 'synthetic-schedule-v2', netBasisKobo: 600000n })
  input.spans[0].end = '2026-01-02'
  assert.equal(old.serviceDays, 120)
  assert.deepEqual(earnedInPeriod(old, { start: '2026-01-01', end: '2026-05-01' }), exact(1200000n))
  assert.deepEqual(earnedInPeriod(correction, { start: '2026-01-01', end: '2026-05-01' }), exact(600000n))
  assert.ok(Object.isFrozen(old) && Object.isFrozen(old.spans) && Object.isFrozen(old.spans[0]))
})

test('missing calendars, invalid coverage, negative/floating amounts and missing identities are refused', () => {
  for (const change of [{ spans: [] }, { netBasisKobo: -1n }, { netBasisKobo: 1.5 }, { versionId: '' },
    { planKey: ' standard_semester' }, { spans: [{ start: '2026-01-02', end: '2026-01-01' }] },
    { spans: [{ start: '2026-02-30', end: '2026-03-02' }] }]) {
    assert.throws(() => buildRevenueSchedule({ ...base(), ...change }), RangeError)
  }
  assert.deepEqual(earnedInPeriod({ ...base(), netBasisKobo: 0n },
    { start: '2026-01-01', end: '2026-02-01' }), exact(0n))
})
