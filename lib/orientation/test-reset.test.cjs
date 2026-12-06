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
  assert.equal(MESSAGES['reset-off'], 'Reset is only available on the test site.')
})
