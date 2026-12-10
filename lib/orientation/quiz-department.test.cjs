const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')

const root = path.join(__dirname, '../..')
const directory = path.join(root, 'supabase/migrations')
const migrationName = '20261210080000_orientation_quiz_department.sql'
const migration = fs.readFileSync(path.join(directory, migrationName), 'utf8')
const studentDepartment = who => `(select department_id from public.profiles where id = ${who})`

// Each copied function, the migration its current definition lives in, and the only lines that may change.
const copies = {
  orientation_join: { source: '20261204100000_orientation_admission_codes.sql', edits: [[
    "  if not private.orientation_can_play(u,e.kind) then return jsonb_build_object('status','ineligible'); end if;\n",
    `  if e.department_id is not null and e.department_id is distinct from ${studentDepartment('u')} then\n` +
    "    return jsonb_build_object('status','ineligible','department',(select display_name from public.departments where id = e.department_id));\n" +
    '  end if;\n' +
    "  if not private.orientation_can_play(u,e.kind) then return jsonb_build_object('status','ineligible'); end if;\n",
  ]] },
  orientation_notice: { source: '20261204120000_orientation_notice.sql', edits: [
    ["    (playable and e.phase in ('draft','lobby','live')) or\n",
      "    (playable and e.phase in ('draft','lobby','live')\n" +
      `      and (e.department_id is null or e.department_id = ${studentDepartment('actor')})) or\n`],
    ["    where e.kind = 'official' and (e.phase in ('lobby','live') or (e.phase = 'ended' and p.user_id is not null))\n",
      "    where e.kind = 'official' and (e.phase in ('lobby','live') or (e.phase = 'ended' and p.user_id is not null))\n" +
      `      and (e.department_id is null or e.department_id = ${studentDepartment('actor')})\n`],
  ] },
}

/** Every function a migration creates: its schema, name, header (arguments to the opening $$) and body. */
function definitions(source) {
  return [...source.matchAll(/^create(?: or replace)? function (public|private)\.(\w+)(\([^$]*?)as \$\$([\s\S]*?)\$\$;/gim)]
    .map(match => ({ schema: match[1], name: match[2], header: match[3], body: match[4] }))
}
function latestBefore(name) {
  let latest
  for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.sql') && file < migrationName).sort()) {
    for (const definition of definitions(fs.readFileSync(path.join(directory, file), 'utf8'))) {
      if (definition.schema === 'public' && definition.name === name) latest = { ...definition, file }
    }
  }
  assert.ok(latest, name)
  return latest
}
const md5 = text => createHash('md5').update(text).digest('hex')

test('orientation_join and orientation_notice are verbatim copies of their current definitions except the eligibility lines', () => {
  const copied = definitions(migration).filter(definition => definition.schema === 'public')
  assert.deepEqual(copied.map(definition => definition.name), ['orientation_join', 'orientation_notice'])
  for (const definition of copied) {
    const { source, edits } = copies[definition.name], before = latestBefore(definition.name)
    assert.equal(before.file, source, definition.name + ' is copied from the latest definition across all earlier migrations')
    assert.equal(definition.header, before.header, definition.name + ' keeps its arguments, result, language, security and search_path')
    let expected = before.body
    for (const [from, to] of edits) {
      assert.equal(expected.split(from).length, 2, definition.name + ': the changed line occurs exactly once')
      expected = expected.replace(from, () => to)
    }
    assert.equal(definition.body, expected, definition.name + ': nothing else differs')
  }
})

test('orientation_poll, the level rule and every other function stay as they are', () => {
  const created = definitions(migration).map(definition => definition.schema + '.' + definition.name)
  assert.deepEqual(created, ['public.orientation_join', 'public.orientation_notice', 'private.orientation_set_department'])
  assert.equal((migration.match(/^create(?: or replace)? function /gim) || []).length, 3)
  assert.match(migration, /^create function private\.orientation_set_department\(/m, 'a new function, never a replacement')
  assert.doesNotMatch(migration, /^(?:create|alter|drop)\b[^\n]*\borientation_(?:poll|can_play|answer|host_command|host_state|room)\b/im)
})

test('the migration adds one nullable column and the set function, writes no quiz rows and grants nothing', () => {
  // Top-level statements only: each function body becomes an empty $$ pair and comments are removed.
  const statements = migration.replace(/\$\$[\s\S]*?\$\$/g, () => '$$').replace(/^--[^\n]*\n/gm, '')
    .split(';').map(statement => statement.trim().replace(/\s+/g, ' ')).filter(Boolean)
  assert.deepEqual(statements, [
    'alter table private.orientation_events add column department_id uuid references public.departments, ' +
      "add constraint orientation_events_department_official check (department_id is null or kind = 'official')",
    "create or replace function public.orientation_join(p_pin text, p_first_name text, p_surname text) returns jsonb language plpgsql security definer set search_path = '' as $$",
    "create or replace function public.orientation_notice() returns jsonb language plpgsql security definer set search_path = '' as $$",
    "create function private.orientation_set_department(p_event uuid, p_department text) returns text language plpgsql set search_path = '' as $$",
    'revoke all on function private.orientation_set_department(uuid,text) from public, anon, authenticated, service_role',
  ])
  const set = definitions(migration).find(definition => definition.name === 'orientation_set_department')
  assert.doesNotMatch(set.header, /security definer/, 'it runs with the rights of whoever calls it: the database owner')
  assert.match(set.body, /where id = p_event for update;/, 'the quiz row is locked, as join and host commands lock it')
  assert.match(set.body, /if e\.phase not in \('draft','lobby'\) then/)
  assert.match(set.body, /if e\.kind <> 'official' then/)
  assert.match(set.body, /update private\.orientation_events set department_id = chosen\.id where id = e\.id;/)
})

test('pgTAP fingerprints match the exact prior function bodies', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/tests/orientation_quiz_department.test.sql'), 'utf8')
  for (const name of Object.keys(copies)) {
    assert.ok(sql.includes("'" + md5(latestBefore(name).body) + "'"), name + ' fingerprint')
  }
})
