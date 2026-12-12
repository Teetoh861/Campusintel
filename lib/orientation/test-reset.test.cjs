const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { hostStateSchema, MESSAGES, roomSchema, playerStateSchema } = require('./contract.ts')

const root = path.join(__dirname, '../..')
const migrationName = '20261206120000_orientation_test_reset.sql'
const previousName = '20261204100300_orientation_event_projection.sql'
const directory = path.join(root, 'supabase/migrations')
const migration = fs.readFileSync(path.join(directory, migrationName), 'utf8')
const oldGuard = "    if e.kind <> 'practice' then return jsonb_build_object('status','official'); end if;"
const newGuard = "    if not coalesce((select reset_allowed from private.orientation_settings where id),false) then return jsonb_build_object('status','reset-off'); end if;"
const settingLine = "  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false));\n"

function definitions(source) {
  return [...source.matchAll(/^create(?: or replace)? function public\.(orientation_host_command|orientation_host_state)\b[\s\S]*?as \$\$([\s\S]*?)\$\$;/gim)]
    .map(match => ({ name: match[1], body: match[2] }))
}
function previousDefinition(name) {
  let latest
  for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.sql') && file < migrationName).sort()) {
    for (const definition of definitions(fs.readFileSync(path.join(directory, file), 'utf8'))) {
      if (definition.name === name) latest = { ...definition, file }
    }
  }
  assert.ok(latest, name)
  assert.equal(latest.file, previousName, 'the source is the latest definition across all earlier migrations')
  return latest
}

test('the new migration recreates only the two host functions and changes only the intended body lines', () => {
  const copied = definitions(migration)
  assert.deepEqual(copied.map(fn => fn.name), ['orientation_host_state', 'orientation_host_command'])
  assert.equal((migration.match(/^create(?: or replace)? function /gim) || []).length, 2)
  const state = copied[0].body, command = copied[1].body
  assert.equal(command.split(newGuard).length, 2, 'one reset guard')
  assert.equal(command.replace(newGuard, oldGuard), previousDefinition('orientation_host_command').body)
  assert.equal(state.split(settingLine).length, 2, 'one host-only setting field')
  assert.equal(state.replace(settingLine, ''), previousDefinition('orientation_host_state').body)
  assert.ok(command.indexOf(newGuard) > command.indexOf("elsif p_action = 'reset' then"))
  assert.doesNotMatch(migration, /^create(?: or replace)? function (?:public|private)\.orientation_(?:poll|join|answer|notice)\b/im)
})

test('settings default to one disabled private row, deny every API role and fail closed when absent', () => {
  assert.match(migration, /id boolean primary key default true check \(id\)/)
  assert.match(migration, /reset_allowed boolean not null default false/)
  assert.match(migration, /insert into private\.orientation_settings default values;/)
  assert.match(migration, /alter table private\.orientation_settings enable row level security;/)
  assert.match(migration, /revoke all on table private\.orientation_settings from public, anon, authenticated, service_role;/)
  assert.doesNotMatch(migration, /^grant\b/im)
  assert.ok(migration.includes(newGuard))
})

test('pgTAP fingerprints match the exact prior function bodies', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/tests/orientation_test_reset.test.sql'), 'utf8')
  for (const name of ['orientation_host_command', 'orientation_host_state']) {
    const hash = createHash('md5').update(previousDefinition(name).body).digest('hex')
    assert.ok(sql.includes("'" + hash + "'"), name + ' fingerprint')
  }
  assert.ok(sql.includes(newGuard)); assert.ok(sql.includes(oldGuard)); assert.ok(sql.includes(settingLine))
})

test('the strict host schema accepts optional boolean resetAllowed without adding it to student projections', () => {
  const oldState = { status: 'empty', events: [] }
  assert.deepEqual(hostStateSchema.parse(oldState), oldState)
  for (const resetAllowed of [true, false]) assert.equal(hostStateSchema.parse({ ...oldState, resetAllowed }).resetAllowed, resetAllowed)
  for (const resetAllowed of [null, 'true', 1]) assert.equal(hostStateSchema.safeParse({ ...oldState, resetAllowed }).success, false)
  assert.equal(hostStateSchema.safeParse({ ...oldState, otherSetting: true }).success, false)
  assert.equal('resetAllowed' in roomSchema.shape, false)
  assert.equal(playerStateSchema.safeParse({ status: 'inactive', resetAllowed: true }).success, false)
  assert.equal(MESSAGES['reset-off'], 'You can reset a quiz after it has ended and before it is switched off.')
})

// 20261209150000: with the setting off, a quiz that has ended or been switched off can be reset too.
const afterEndName = '20261209150000_orientation_reset_after_end.sql'
const afterEndGuard = "    if not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase not in ('ended','off') then return jsonb_build_object('status','reset-off'); end if;"
const afterEndLine = "  state := state || jsonb_build_object('resetAllowed',coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' in ('ended','off'),false));\n"
function latestBefore(migration, name) {
  let latest
  for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.sql') && file < migration).sort()) {
    for (const definition of definitions(fs.readFileSync(path.join(directory, file), 'utf8'))) {
      if (definition.name === name) latest = { ...definition, file }
    }
  }
  assert.ok(latest, name)
  return latest
}

test('the reset-after-end migration copies both host functions from their latest versions and changes one line in each', () => {
  const source = fs.readFileSync(path.join(directory, afterEndName), 'utf8')
  const copied = definitions(source)
  assert.deepEqual(copied.map(fn => fn.name), ['orientation_host_state', 'orientation_host_command'])
  assert.equal((source.match(/^create(?: or replace)? function /gim) || []).length, 2)
  const state = copied[0].body, command = copied[1].body
  const priorCommand = latestBefore(afterEndName, 'orientation_host_command'), priorState = latestBefore(afterEndName, 'orientation_host_state')
  assert.equal(priorCommand.file, '20261209090000_orientation_ten_questions.sql')
  assert.equal(priorState.file, migrationName)
  assert.equal(command.split(afterEndGuard).length, 2, 'one reset guard')
  assert.equal(command.replace(afterEndGuard, newGuard), priorCommand.body)
  assert.ok(command.indexOf(afterEndGuard) > command.indexOf("elsif p_action = 'reset' then"))
  assert.equal(state.split(afterEndLine).length, 2, 'one resetAllowed line')
  assert.equal(state.replace(afterEndLine, settingLine), priorState.body)
  // Outside the two bodies there are only the definitions and the schema reload: no row, setting or grant changes.
  const outside = source.replace(/as \$\$[\s\S]*?\$\$;/g, '').split('\n').filter(line => !line.startsWith('--')).join('\n')
  assert.doesNotMatch(outside, /\b(?:insert|update|delete|truncate|grant|revoke|alter|drop|comment)\b/i)
  assert.equal(outside.match(/^notify pgrst, 'reload schema';$/gm)?.length, 1)
})

test('the reset-after-end pgTAP fingerprints are the exact prior function bodies', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/tests/orientation_reset_after_end.test.sql'), 'utf8')
  for (const name of ['orientation_host_command', 'orientation_host_state']) {
    const hash = createHash('md5').update(latestBefore(afterEndName, name).body).digest('hex')
    assert.ok(sql.includes("'" + hash + "'"), name + ' fingerprint')
  }
  assert.ok(sql.includes(afterEndGuard) && sql.includes(newGuard), 'the guard and the one it replaces')
  assert.ok(sql.includes(afterEndLine.trimEnd()) && sql.includes(settingLine.trimEnd()), 'the resetAllowed line and the one it replaces')
})

// 20261211200000: a switched-off quiz is never reset, whatever the setting; with the setting off an ended quiz still can be.
const noOffName = '20261211200000_orientation_no_reset_after_off.sql'
const noOffGuard = "    if e.phase = 'off' or (not coalesce((select reset_allowed from private.orientation_settings where id),false) and e.phase <> 'ended') then return jsonb_build_object('status','reset-off'); end if;"
const noOffLine = "  state := state || jsonb_build_object('resetAllowed',state->>'phase' is distinct from 'off' and (coalesce((select reset_allowed from private.orientation_settings where id),false) or coalesce(state->>'phase' = 'ended',false)));\n"

test('the no-reset-after-off migration copies both host functions from 20261209150000 and changes one line in each', () => {
  const source = fs.readFileSync(path.join(directory, noOffName), 'utf8')
  const copied = definitions(source)
  assert.deepEqual(copied.map(fn => fn.name), ['orientation_host_state', 'orientation_host_command'])
  assert.equal((source.match(/^create(?: or replace)? function /gim) || []).length, 2)
  const state = copied[0].body, command = copied[1].body
  const priorCommand = latestBefore(noOffName, 'orientation_host_command'), priorState = latestBefore(noOffName, 'orientation_host_state')
  assert.equal(priorCommand.file, afterEndName)
  assert.equal(priorState.file, afterEndName)
  assert.equal(command.split(noOffGuard).length, 2, 'one reset guard')
  assert.equal(command.replace(noOffGuard, afterEndGuard), priorCommand.body)
  assert.ok(command.indexOf(noOffGuard) > command.indexOf("elsif p_action = 'reset' then"))
  assert.equal(state.split(noOffLine).length, 2, 'one resetAllowed line')
  assert.equal(state.replace(noOffLine, afterEndLine), priorState.body)
  // The function headers (security definer, search path) and everything outside the two bodies are as before: only the
  // definitions and the schema reload, with no row, setting or grant changes.
  const headers = text => [...text.matchAll(/^create(?: or replace)? function public\.orientation_host_(?:state|command)\b[\s\S]*?as \$\$/gim)].map(match => match[0])
  assert.deepEqual(headers(source), headers(fs.readFileSync(path.join(directory, afterEndName), 'utf8')))
  const outside = source.replace(/as \$\$[\s\S]*?\$\$;/g, '').split('\n').filter(line => !line.startsWith('--')).join('\n')
  assert.doesNotMatch(outside, /\b(?:insert|update|delete|truncate|grant|revoke|alter|drop|comment)\b/i)
  assert.equal(outside.match(/^notify pgrst, 'reload schema';$/gm)?.length, 1)
})

test('the no-reset-after-off pgTAP fingerprints are the exact 20261209150000 function bodies', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/tests/orientation_no_reset_after_off.test.sql'), 'utf8')
  for (const name of ['orientation_host_command', 'orientation_host_state']) {
    const hash = createHash('md5').update(latestBefore(noOffName, name).body).digest('hex')
    assert.ok(sql.includes("'" + hash + "'"), name + ' fingerprint')
  }
  assert.ok(sql.includes(noOffGuard) && sql.includes(afterEndGuard), 'the guard and the one it replaces')
  assert.ok(sql.includes(noOffLine.trimEnd()) && sql.includes(afterEndLine.trimEnd()), 'the resetAllowed line and the one it replaces')
})
