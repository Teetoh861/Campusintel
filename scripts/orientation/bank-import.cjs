// scripts/orientation/bank-import.cjs — Check or load the private orientation question bank. Run explicitly as an
// operator; never reads a repository env file. The password is typed at a hidden prompt (or read as one line from a
// pipe), never taken from the command line or the environment. A load replaces the whole bank in one transaction.
// Nothing printed contains a key, prompt or option.
//   node scripts/orientation/bank-import.cjs validate <private-bank.json>
//   node scripts/orientation/bank-import.cjs import <private-bank.json> --url http://127.0.0.1:54321
//   node scripts/orientation/bank-import.cjs import <private-bank.json> --url https://<project-ref>.supabase.co --allow-hosted
const fs = require('node:fs')
const { createClient } = require('@supabase/supabase-js')
const { validateBank, groupCounts } = require('./bank.cjs')
const { readHidden } = require('./prompt.cjs')

const MAX_BYTES = 1_000_000
const counts = pairs => pairs.map(([group, count]) => `${group} ${count}`).join(', ')

async function main(args, { env = process.env, readPassword = readHidden, connect = createClient, write = text => process.stdout.write(text) } = {}) {
  const [action, file, ...flags] = args
  if (!['validate', 'import'].includes(action) || !file) throw new Error('Use: node scripts/orientation/bank-import.cjs validate|import <private-bank.json> [--url URL [--allow-hosted]]')
  if (fs.statSync(file).size > MAX_BYTES) throw new Error('Question bank is too large.')
  let bank
  try { bank = validateBank(JSON.parse(fs.readFileSync(file, 'utf8'))) }
  catch (error) {
    const problems = error.problems ?? ['The file is not valid JSON.']
    throw new Error(['Invalid question bank:', ...problems.slice(0, 30), ...(problems.length > 30 ? [`…and ${problems.length - 30} more.`] : [])].join('\n'))
  }
  const summary = `${bank.questions.length} ${bank.questions.length === 1 ? 'question' : 'questions'} (${counts(groupCounts(bank))})`
  if (action === 'validate') { write(`PASS: ${summary}.\n`); return }
  const i = flags.indexOf('--url'), target = i < 0 ? undefined : flags[i + 1]
  if (!target) throw new Error('An explicit Supabase URL is required.')
  const url = new URL(target), local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (!local && (url.protocol !== 'https:' || !flags.includes('--allow-hosted')))) throw new Error('Target refused. Hosted loads require an explicit HTTPS URL and --allow-hosted.')
  const { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, ORIENTATION_OPERATOR_EMAIL: email } = env
  if (!key || !email) throw new Error('Provide the public project key and ORIENTATION_OPERATOR_EMAIL through the environment.')
  const password = await readPassword(`Operator password for ${email}: `)
  if (!password) throw new Error('No operator password was entered.')
  const client = connect(url.origin, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  try {
    const signed = await client.auth.signInWithPassword({ email, password })
    if (signed.error || !signed.data.session) throw new Error('Operator sign-in failed.')
    const result = await client.rpc('orientation_bank_load', { p_bank: bank })
    // The database's own refusals name only a question number; anything else stays generic.
    if (result.error) throw new Error(result.error.code === '22023' ? `Load refused, the bank is unchanged: ${result.error.message}` : 'Load refused. Check operator access and target.')
    const loaded = result.data
    if (!loaded || loaded.questions !== bank.questions.length) throw new Error('Load not confirmed. Check the bank on the target before using it.')
    write(`PASS: bank replaced with ${summary}.\n`)
    for (const row of loaded.departments ?? []) {
      write(`${row.name}: ${row.openers === 0 ? 'no opener, so question 1 is a UNILAG question' : `${row.openers} ${row.openers === 1 ? 'opener' : 'openers'}`}; ` +
        `${row.questions} department ${row.questions === 1 ? 'question' : 'questions'}.\n`)
    }
  } finally { await client.auth.signOut({ scope: 'local' }).catch(() => {}) }
}
if (require.main === module) main(process.argv.slice(2)).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
module.exports = { main }
