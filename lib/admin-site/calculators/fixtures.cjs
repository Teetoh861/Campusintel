// Synthetic business cases; these rates are not an Anthropic tariff or a live CBN rate feed.
module.exports = {
  midnight: [
    ['2026-12-07T22:59:59.999Z', '2026-12-07'],
    ['2026-12-07T23:00:00Z', '2026-12-08'],
    ['2026-12-08T00:00:00+01:00', '2026-12-08'],
    ['2026-12-07T18:00:00-05:00', '2026-12-08'],
    ['2026-12-07T22:59:59.999999Z', '2026-12-07'],
    ['2026-12-07T23:00:00.000001Z', '2026-12-08'],
  ],
  cash: [
    { kind: 'receipt', paidOn: '2026-12-01', amount: '400000' },
    { kind: 'receipt', paidOn: '2026-12-15', amount: '1100000' },
    { kind: 'refund', paidOn: '2026-12-02', amount: '100000' },
    { kind: 'expense', paidOn: '2026-12-10', amount: '45000' },
    { kind: 'expense', paidOn: '2026-12-31', amount: '75000' },
    { kind: 'receipt', paidOn: '2026-11-30', amount: '12300' },
    { kind: 'refund', paidOn: '2027-01-01', amount: '400000' },
  ],
  revenue: {
    versionId: 'synthetic-schedule-v1', planKey: 'standard_semester', netBasisKobo: '1200000',
    spans: [{ start: '2026-01-01', end: '2026-05-01' }],
  },
  writer: {
    id: 'synthetic-writer-price-v1', model: 'fixture-writer', effectiveFrom: '2026-12-01', effectiveTo: '2026-12-08',
    rates: { uncachedInput: '2', cacheWrite: '2.5', cacheRead: '0.2', output: '10', cacheWrite1h: '4' },
  },
  checker: {
    id: 'synthetic-checker-price-v1', model: 'fixture-checker', effectiveFrom: '2026-12-01',
    rates: { uncachedInput: '5', cacheWrite: '6.25', cacheRead: '0.5', output: '25' },
  },
  rates: [
    { id: 'synthetic-fx-future', rateDate: '2026-12-08', ngnPerUsd: '1600' },
    { id: 'synthetic-fx-old', rateDate: '2026-12-03', ngnPerUsd: '1400' },
    { id: 'synthetic-fx-latest', rateDate: '2026-12-04', ngnPerUsd: '1500' },
  ],
}
