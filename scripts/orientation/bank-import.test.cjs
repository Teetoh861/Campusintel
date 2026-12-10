// scripts/orientation/bank-import.test.cjs — The bank load asks for the operator password at a prompt and never reads it
// from the environment; the bank and the target are checked before anything is asked or sent; nothing printed carries
// the bank's own text.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { main } = require('./bank-import.cjs')
const { practiceBank } = require('./fixtures.cjs')

const ENV = { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', ORIENTATION_OPERATOR_EMAIL: 'host@example.test' }
const LOADED = { questions: 22, groups: {}, departments: [{ name: 'Accounting', openers: 3, questions: 3 }, { name: 'EHRM', openers: 0, questions: 0 },
  { name: 'Finance', openers: 1, questions: 1 }] }

function harness(bank = practiceBank(), reply = { data: LOADED, error: null }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'orientation-bank-'))
  const file = path.join(folder, 'bank.json')
  fs.writeFileSync(file, typeof bank === 'string' ? bank : JSON.stringify(bank))
  const calls = [], asked = [], output = []
  const connect = (url, key) => {
    calls.push(['connect', url, key])
    return { auth: {
      signInWithPassword: async credentials => { calls.push(['signIn', credentials]); return { data: { session: {} }, error: null } },
      signOut: async options => { calls.push(['signOut', options]); return { error: null } },
    }, rpc: async (fn, args) => { calls.push(['rpc', fn, args]); return reply } }
  }
  return { file, calls, asked, output, cleanup: () => fs.rmSync(folder, { recursive: true, force: true }),
    run: (args, env = ENV, password = 'typed-password') => main(args, { env, connect, write: text => output.push(text),
      readPassword: async question => { asked.push(question); return password } }) }
}

test('the password comes from the prompt; the checked bank goes to orientation_bank_load once; sign-out is local', async () => {
  const h = harness()
  try {
    await h.run(['import', h.file, '--url', 'http://127.0.0.1:54321'], { ...ENV, ORIENTATION_OPERATOR_PASSWORD: 'from-env' })
    assert.deepEqual(h.asked, ['Operator password for host@example.test: '])
    assert.deepEqual(h.calls.map(call => call[0]), ['connect', 'signIn', 'rpc', 'signOut'])
    assert.deepEqual(h.calls[0], ['connect', 'http://127.0.0.1:54321', 'sb_publishable_x'])
    assert.deepEqual(h.calls[1][1], { email: 'host@example.test', password: 'typed-password' })
    assert.equal(h.calls[2][1], 'orientation_bank_load')
    assert.deepEqual(Object.keys(h.calls[2][2]), ['p_bank']); assert.equal(h.calls[2][2].p_bank.questions.length, 22)
    assert.deepEqual(h.calls[3], ['signOut', { scope: 'local' }])
    assert.deepEqual(h.output.join('').split('\n'), [
      'PASS: bank replaced with 22 questions (unilag 3, lagos 2, nigeria 2, africa 2, world 2, entertainment 2, campusintell 2, opener 3, department 4).',
      'Accounting: 3 openers; 3 department questions.', 'EHRM: no opener, so question 1 is a UNILAG question; 0 department questions.',
      'Finance: 1 opener; 1 department question.', ''])
    assert.doesNotMatch(h.output.join(''), /Local bank check|option|unilag-1/)
  } finally { h.cleanup() }
})

test('nothing is asked or sent for a refused target, a missing key or email, or an empty password; validate asks nothing', async () => {
  const h = harness()
  try {
    for (const [url, ...flags] of [['https://znwluaiylogqapansuht.supabase.co'], ['http://znwluaiylogqapansuht.supabase.co', '--allow-hosted'],
      ['https://user:pw@example.supabase.co', '--allow-hosted'], ['http://127.0.0.1:54321/rest/v1'], ['http://127.0.0.1:54321/?x=1'], ['http://127.0.0.1:54321/#x']])
      await assert.rejects(h.run(['import', h.file, '--url', url, ...flags]), /Target refused/, url)
    await assert.rejects(h.run(['import', h.file]), /explicit Supabase URL/)
    await assert.rejects(h.run(['import', h.file, '--url', 'http://127.0.0.1:54321'], { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'x' }), /ORIENTATION_OPERATOR_EMAIL/)
    await assert.rejects(h.run(['import', h.file, '--url', 'http://127.0.0.1:54321'], { ORIENTATION_OPERATOR_EMAIL: 'host@example.test' }), /public project key/)
    assert.deepEqual(h.asked, []); assert.deepEqual(h.calls, [])
    await assert.rejects(h.run(['import', h.file, '--url', 'http://127.0.0.1:54321'], ENV, ''), /No operator password was entered/)
    assert.deepEqual(h.calls, [], 'an empty password sends nothing')
    await h.run(['validate', h.file], {})
    assert.equal(h.asked.length, 1)
    assert.equal(h.output.join(''), 'PASS: 22 questions (unilag 3, lagos 2, nigeria 2, africa 2, world 2, entertainment 2, campusintell 2, opener 3, department 4).\n')
    await assert.rejects(h.run(['load', h.file]), /Use: node scripts\/orientation\/bank-import\.cjs validate\|import/)
  } finally { h.cleanup() }
})

test('a hosted load needs HTTPS and --allow-hosted, as the pack import does', async () => {
  const h = harness()
  try {
    await h.run(['import', h.file, '--url', 'https://znwluaiylogqapansuht.supabase.co', '--allow-hosted'])
    assert.deepEqual(h.calls[0], ['connect', 'https://znwluaiylogqapansuht.supabase.co', 'sb_publishable_x'])
    assert.match(h.output.join(''), /^PASS: bank replaced with 22 questions/)
  } finally { h.cleanup() }
})

test('an invalid bank is refused before any prompt, naming only question numbers', async () => {
  const bank = practiceBank(); bank.questions[3].options[1].correct = true; bank.questions[7].group = 'SECRET-GROUP'
  for (const [content, expected] of [[bank, /^Invalid question bank:\nQuestion 4: exactly one option must be correct\.\nQuestion 8: check its group\.$/],
    ['{ not json', /^Invalid question bank:\nThe file is not valid JSON\.$/]]) {
    const h = harness(content)
    try {
      for (const action of ['validate', 'import']) await assert.rejects(h.run([action, h.file, '--url', 'http://127.0.0.1:54321']), error => {
        assert.match(error.message, expected); assert.doesNotMatch(error.message, /SECRET|Local bank check|option [A-D]/); return true })
      assert.deepEqual(h.asked, []); assert.deepEqual(h.calls, [])
    } finally { h.cleanup() }
  }
  const big = harness('x'.repeat(1_000_001))
  try { await assert.rejects(big.run(['validate', big.file]), /Question bank is too large\./) } finally { big.cleanup() }
})

test('the database refusal names a question number and the bank stays as it was; other failures stay generic', async () => {
  const cases = [
    [{ data: null, error: { code: '22023', message: 'Question 12: unknown department key' } }, /: Load refused, the bank is unchanged: Question 12: unknown department key$/],
    [{ data: null, error: { code: '42501', message: 'Operator authorization required' } }, /: Load refused\. Check operator access and target\.$/],
    [{ data: { questions: 21, departments: [] }, error: null }, /: Load not confirmed\./],
  ]
  for (const [reply, expected] of cases) {
    const h = harness(practiceBank(), reply)
    try {
      await assert.rejects(h.run(['import', h.file, '--url', 'http://localhost:54321']), expected)
      assert.deepEqual(h.calls.at(-1), ['signOut', { scope: 'local' }], 'signed out after a refusal too'); assert.deepEqual(h.output, [])
    } finally { h.cleanup() }
  }
})
