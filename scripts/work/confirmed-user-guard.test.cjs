// scripts/work/confirmed-user-guard.test.cjs — D5 (admin site PR 3b-1): the live private.handle_confirmed_user() is
// the original definition, verbatim, plus the team-account guard and nothing else.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const MIGRATIONS = path.join(__dirname, '..', '..', 'supabase', 'migrations')
const ORIGINAL = '20260911094005_create_profiles.sql'
const START = 'create or replace function private.handle_confirmed_user()'
const GUARD = [
  '  -- A team account never gets a student profile. Its marker is app metadata, which only the secret key can set.',
  "  if new.raw_app_meta_data ->> 'campusintell_account' = 'work' then",
  '    return new;',
  '  end if;',
  '',
]

/** Every definition of the function in one migration, each from its first line to the closing `$$;`. */
function definitions(file) {
  const lines = fs.readFileSync(path.join(MIGRATIONS, file), 'utf8').split('\n')
  const found = []
  lines.forEach((line, index) => {
    if (line.trim().toLowerCase() !== START) return
    const end = lines.findIndex((candidate, at) => at > index && candidate.trim() === '$$;')
    assert.ok(end > index, `${file}: the definition at line ${index + 1} never closes`)
    found.push(lines.slice(index, end + 1))
  })
  return found
}

const defining = fs.readdirSync(MIGRATIONS).filter((file) => file.endsWith('.sql')).sort()
  .filter((file) => definitions(file).length > 0)

test('the function is defined twice: the original and the D5 copy, which is the latest', () => {
  assert.equal(defining.length, 2)
  assert.equal(defining[0], ORIGINAL)
  assert.match(defining[1], /^\d{14}_work_auth_gate\.sql$/)
  assert.equal(definitions(ORIGINAL).length, 1)
  assert.equal(definitions(defining[1]).length, 1)
})

test('the D5 copy is the original with only the guard lines added, straight after begin', () => {
  const [original] = definitions(ORIGINAL)
  const [copy] = definitions(defining[1])
  const at = original.indexOf('begin') + 1
  assert.ok(at > 0, 'the original has a begin line')
  assert.deepEqual(copy.slice(0, at), original.slice(0, at), 'everything up to begin is unchanged')
  assert.deepEqual(copy.slice(at, at + GUARD.length), GUARD, 'then exactly the guard lines')
  assert.deepEqual(copy.slice(at + GUARD.length), original.slice(at), 'then the rest, unchanged')
  assert.equal(copy.length, original.length + GUARD.length)
})

test('the guard keys on the server-only marker and returns before the insert', () => {
  const [copy] = definitions(defining[1])
  const guard = copy.findIndex((line) => line.includes("raw_app_meta_data ->> 'campusintell_account' = 'work'"))
  const insert = copy.findIndex((line) => line.includes('insert into public.profiles'))
  assert.ok(guard > 0 && insert > guard)
  assert.ok(!copy.some((line) => line.includes('raw_user_meta_data')), 'never the user-editable metadata')
})
