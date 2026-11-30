// lib/payments/cron-schedule.test.cjs — The production schedules in vercel.json: payment reconciliation every five
// minutes and the Campus Bot upload cleanup every hour. Both need Vercel Pro (the free plan allows daily runs only).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const crons = JSON.parse(readFileSync(join(__dirname, '..', '..', 'vercel.json'), 'utf8')).crons

test('payments are reconciled every five minutes', () => {
  assert.deepEqual(crons.filter(cron => cron.path === '/api/payments/reconcile'),
    [{ path: '/api/payments/reconcile', schedule: '*/5 * * * *' }])
})

test('Campus Bot uploads and expired sets are cleaned up every hour', () => {
  assert.deepEqual(crons.filter(cron => cron.path === '/api/ai-practice/cleanup'),
    [{ path: '/api/ai-practice/cleanup', schedule: '17 * * * *' }])
})
