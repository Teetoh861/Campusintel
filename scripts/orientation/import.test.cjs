// scripts/orientation/import.test.cjs — The import asks for the operator password at a prompt and never reads it from
// the environment; targets and the pack are checked before anything is asked or sent.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { main } = require('./import.cjs')
const { practicePack } = require('./fixtures.cjs')

const EVENT = '0f5a6c1e-2b3d-4e5f-8a9b-0c1d2e3f4a5b'

function harness() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'orientation-import-'))
  const file = path.join(folder, 'pack.json')
  fs.writeFileSync(file, JSON.stringify(practicePack()))
  const calls = [], asked = [], output = []
  const connect = (url, key) => {
    calls.push(['connect', url, key])
    return { auth: {
      signInWithPassword: async credentials => { calls.push(['signIn', credentials]); return { data: { session: {} }, error: null } },
      signOut: async options => { calls.push(['signOut', options]); return { error: null } },
    }, rpc: async (fn, args) => { calls.push(['rpc', fn, args.p_event]); return { data: args.p_event, error: null } } }
  }
  return { file, calls, asked, output, cleanup: () => fs.rmSync(folder, { recursive: true, force: true }),
    run: (args, env, password = 'typed-password') => main(args, { env, connect, write: text => output.push(text),
      readPassword: async question => { asked.push(question); return password } }) }
}

test('the operator password comes from the prompt, never from the environment', async () => {
  const h = harness()
  try {
    await h.run(['import', h.file, '--event-id', EVENT, '--url', 'http://127.0.0.1:54321'],
      { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', ORIENTATION_OPERATOR_EMAIL: 'host@example.test', ORIENTATION_OPERATOR_PASSWORD: 'from-env' })
    assert.deepEqual(h.asked, ['Operator password for host@example.test: '])
    assert.deepEqual(h.calls.find(call => call[0] === 'signIn')[1], { email: 'host@example.test', password: 'typed-password' })
    assert.deepEqual(h.calls.find(call => call[0] === 'rpc'), ['rpc', 'orientation_import', EVENT])
    assert.deepEqual(h.calls.at(-1), ['signOut', { scope: 'local' }])
    assert.match(h.output.join(''), /PASS: checked pack imported/)
  } finally { h.cleanup() }
})

test('nothing is asked or sent for a refused target, a missing email or an empty password; validate asks nothing', async () => {
  const h = harness()
  try {
    const env = { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', ORIENTATION_OPERATOR_EMAIL: 'host@example.test' }
    await assert.rejects(h.run(['import', h.file, '--event-id', EVENT, '--url', 'https://znwluaiylogqapansuht.supabase.co'], env), /--allow-hosted/)
    await assert.rejects(h.run(['import', h.file, '--event-id', EVENT, '--url', 'http://127.0.0.1:54321'], { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'x' }),
      /ORIENTATION_OPERATOR_EMAIL/)
    assert.deepEqual(h.asked, []); assert.deepEqual(h.calls, [])
    await assert.rejects(h.run(['import', h.file, '--event-id', EVENT, '--url', 'http://127.0.0.1:54321'], env, ''), /No operator password was entered/)
    assert.deepEqual(h.calls, [], 'an empty password sends nothing')
    await h.run(['validate', h.file], {})
    assert.equal(h.asked.length, 1); assert.match(h.output.join(''), /PASS: 15 main questions and 3 spares/)
  } finally { h.cleanup() }
})
