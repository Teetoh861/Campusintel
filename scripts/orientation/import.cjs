// Run explicitly as an operator; never reads a repository env file. The password is typed at a hidden prompt (or read
// as one line from a pipe), never taken from the command line or the environment.
const fs = require('node:fs')
const { createClient } = require('@supabase/supabase-js')
const { validatePack } = require('./pack.cjs')
const { readHidden } = require('./prompt.cjs')

/** Validate or import one private pack. Import retries reuse the owner's explicit event UUID. */
async function main(args, { env = process.env, readPassword = readHidden, connect = createClient, write = text => process.stdout.write(text) } = {}) {
  const [action, file, ...flags] = args
  if (!['validate', 'import'].includes(action) || !file) throw new Error('Use: node scripts/orientation/import.cjs validate|import <private-pack.json> [--event-id UUID --url URL]')
  const stat = fs.statSync(file)
  if (stat.size > 100_000) throw new Error('Question pack is too large.')
  let pack
  try { pack = validatePack(JSON.parse(fs.readFileSync(file, 'utf8'))) }
  catch { throw new Error('Invalid pack: check categories, lengths, ten main questions, spares only from general or CampusIntell, and one correct option per question.') }
  const spares = pack.questions.length - 10
  if (action === 'validate') { write(`PASS: 10 main questions and ${spares} ${spares === 1 ? 'spare' : 'spares'}.\n`); return }
  const get = name => { const i = flags.indexOf(name); return i < 0 ? undefined : flags[i + 1] }
  const id = get('--event-id'), target = get('--url')
  if (!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || !target) throw new Error('An explicit event UUID and Supabase URL are required.')
  const url = new URL(target), local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (!local && (url.protocol !== 'https:' || !flags.includes('--allow-hosted')))) throw new Error('Target refused. Hosted imports require an explicit HTTPS URL and --allow-hosted.')
  const { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, ORIENTATION_OPERATOR_EMAIL: email } = env
  if (!key || !email) throw new Error('Provide the public project key and ORIENTATION_OPERATOR_EMAIL through the environment.')
  const password = await readPassword(`Operator password for ${email}: `)
  if (!password) throw new Error('No operator password was entered.')
  const client = connect(url.origin, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  try {
    const signed = await client.auth.signInWithPassword({ email, password })
    if (signed.error || !signed.data.session) throw new Error('Operator sign-in failed.')
    const result = await client.rpc('orientation_import', { p_event: id, p_pack: pack })
    if (result.error || result.data !== id) throw new Error('Import refused. Check operator access, target, and event identity.')
    write('PASS: checked pack imported into a draft event. Load it on the host screen.\n')
  } finally { await client.auth.signOut({ scope: 'local' }).catch(() => {}) }
}
if (require.main === module) main(process.argv.slice(2)).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
module.exports = { main }
