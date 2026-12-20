// lib/practice/progress-release.test.cjs — Your progress opens on the test site only until the owner's changes are in
// (16 Dec 2026): never on the live site, and never from a value that is not exactly the test site's.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { withTsx } = require('../test/tsx-loader.cjs')

const root = path.join(__dirname, '../..')

test('open on the test site and in a local run; closed on the live site and whenever the address is unclear', async () => withTsx(async () => {
  const { progressReportOpen } = require(path.join(root, 'lib/practice/progress-release.ts'))
  const open = url => progressReportOpen({ NEXT_PUBLIC_SUPABASE_URL: url })
  assert.equal(open('https://znwluaiylogqapansuht.supabase.co'), true, 'the test site')
  assert.equal(open('http://127.0.0.1:54321'), true, 'a local run')
  assert.equal(open('https://ckhkrognfftrqsjtablr.supabase.co'), false, 'the live site')
  for (const unclear of [undefined, '', 'not a url', 'https://znwluaiylogqapansuht.supabase.co.example.com',
    'http://znwluaiylogqapansuht.supabase.co', 'https://znwluaiylogqapansuht.supabase.co/path']) {
    assert.equal(open(unclear), false, String(unclear))
  }
}))
