// scripts/work/capability-sql.test.cjs — The database's copy of the work capability map and the SQL test's fixture are
// generated from lib/work/capabilities.ts and stay current (docs/admin-site/PLAN.md, section 3: a parity check).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  CLASSES, FIXTURE_MARKERS, SQL_MARKERS, TEST_FILE, UNKNOWN, blockIn, check, generate, latestMigration, loadMap, model,
  roleSets, write,
} = require('./capability-sql.cjs')

const ROOT = path.resolve(__dirname, '../..')
const MAP = loadMap()

/** A map with these rules, deciding access the way lib/work/capabilities.ts does. */
function mapOf(capabilities, { version = 1, roles = ['content', 'host', 'support'] } = {}) {
  const names = Object.keys(capabilities).sort()
  const isAllowed = (capability, accountClass, held) => Object.prototype.hasOwnProperty.call(capabilities, capability)
    && (accountClass === 'admin'
      || (accountClass === 'staff' && held.some(role => capabilities[capability].roles.includes(role))))
  return {
    CAPABILITY_MAP_VERSION: version, STAFF_ROLES: roles, CAPABILITIES: capabilities, isAllowed,
    capabilitiesFor: (accountClass, held) => names.filter(name => isAllowed(name, accountClass, held)),
  }
}

const rule = (roles = [], freshCode = false, approval = false) => ({ roles, freshCode, approval })

/** A copy of the repository's generated files in a temporary folder, removed when the test ends. */
function scratch(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-capability-sql-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), text)
  }
  return dir
}

test('the latest migration carrying the map and the SQL test\'s fixture are current', () => {
  assert.deepEqual(check(), [], 'run node scripts/work/capability-sql.cjs --write')
  assert.equal(latestMigration(), 'supabase/migrations/20261209184428_work_access.sql')
})

test('the generated SQL holds the map: every capability for an Admin, roles for staff, the flags and the version', () => {
  const { sql } = generate(MAP)
  const quoted = block => [...block.matchAll(/'([^']+)'/g)].map(match => match[1])
  const admin = /when 'admin' then p_capability = any \(array\[([^\]]*)\]/.exec(sql)[1]
  assert.deepEqual(quoted(admin), MAP.ALL_CAPABILITIES)
  const staff = [...sql.matchAll(/when '([^']+)' then p_roles && array\[([^\]]*)\]/g)]
    .map(([, name, roles]) => [name, quoted(roles)])
  assert.deepEqual(staff, MAP.ALL_CAPABILITIES.filter(name => MAP.CAPABILITIES[name].roles.length > 0)
    .map(name => [name, [...MAP.CAPABILITIES[name].roles].sort()]))
  const fresh = /work_capability_fresh_code[\s\S]*?any \(array\[([^\]]*)\]/.exec(sql)[1]
  assert.deepEqual(quoted(fresh), MAP.ALL_CAPABILITIES.filter(MAP.needsFreshCode))
  assert.match(sql, /work_capability_approval[\s\S]*?any \(array\[\]::text\[\]\)/)
  assert.match(sql, new RegExp(`work_capability_map_version\\(\\) returns integer\\n.*\\n  select ${MAP.CAPABILITY_MAP_VERSION};`))
  assert.ok(sql.startsWith(SQL_MARKERS[0]) && sql.endsWith(SQL_MARKERS[1]))
  assert.match(sql, /revoke all on function private\.work_capability_map_version\(\)[\s\S]*from public, anon, authenticated, service_role;/)
})

test('the fixture covers every capability and an unknown one, for every class and a non-class, with every role set', () => {
  const { fixture } = generate(MAP)
  // Each table's rows, one per line, without the separating comma or the closing semicolon.
  const rows = table => {
    const start = fixture.indexOf(`insert into ${table} `)
    return fixture.slice(start, fixture.indexOf(';', start)).split('\n').slice(1).map(row => row.trim().replace(/,$/, ''))
  }
  const sets = roleSets(model(MAP).roles)
  assert.equal(sets.length, 8)
  assert.deepEqual(CLASSES, ['admin', 'staff', 'owner'])
  const cases = rows('capability_cases')
  assert.equal(cases.length, (MAP.ALL_CAPABILITIES.length + 1) * CLASSES.length * sets.length)
  assert.equal(new Set(cases.map(row => row.replace(/, (true|false)\)$/, ''))).size, cases.length, 'no case twice')
  assert.equal(rows('capability_flags').length, MAP.ALL_CAPABILITIES.length)
  assert.equal(rows('capability_lists').length, CLASSES.length * sets.length)
  assert.ok(cases.includes(`('${UNKNOWN}', 'admin', '{}', false)`))
  assert.ok(cases.includes(`('work.enter', 'staff', '{host}', true)`))
  assert.ok(cases.includes(`('team.view', 'staff', '{content,host,support}', false)`))
  assert.ok(cases.includes(`('team.view', 'admin', '{}', true)`))
  assert.ok(cases.includes(`('work.enter', 'owner', '{content,host,support}', false)`))
  assert.ok(rows('capability_lists').includes(`('owner', '{content,host,support}', '{}')`))
  assert.ok(rows('capability_lists').includes(`('staff', '{support}', '{work.enter}')`))
  assert.ok(fixture.startsWith(FIXTURE_MARKERS[0]) && fixture.endsWith(FIXTURE_MARKERS[1]))
})

test('generating is deterministic and ignores the order of the map\'s keys and roles', () => {
  const first = generate(MAP)
  assert.deepEqual(generate(loadMap()), first)
  const reordered = Object.fromEntries(Object.entries(MAP.CAPABILITIES).reverse()
    .map(([name, value]) => [name, { ...value, roles: [...value.roles].reverse() }]))
  assert.deepEqual(generate({ ...MAP, CAPABILITIES: reordered, STAFF_ROLES: [...MAP.STAFF_ROLES].reverse() }), first)
})

test('any change to the map changes the generated copies, and the check names both files', () => {
  const current = Object.fromEntries(Object.entries(MAP.CAPABILITIES).map(([name, value]) => [name, { ...value }]))
  const base = generate(mapOf(current))
  assert.deepEqual(base, generate(MAP), 'the test\'s own map rules match the real map')
  const changes = {
    'a new version': mapOf(current, { version: 2 }),
    'a role gaining a capability': mapOf({ ...current, 'team.view': rule(['support']) }),
    'a capability needing a fresh code': mapOf({ ...current, 'team.view': rule([], true) }),
    'a capability needing an approval': mapOf({ ...current, 'team.view': rule([], false, true) }),
    'a new capability': mapOf({ ...current, 'team.suspend': rule([], true) }),
    'a capability removed': mapOf(Object.fromEntries(Object.entries(current).filter(([name]) => name !== 'team.view'))),
  }
  for (const [change, map] of Object.entries(changes)) {
    const changed = generate(map)
    assert.notEqual(changed.sql, base.sql, change)
    assert.notEqual(changed.fixture, base.fixture, change)
    assert.deepEqual(check(ROOT, map), ['supabase/migrations/20261209184428_work_access.sql', TEST_FILE], change)
  }
})

test('maps the database could not hold are refused', () => {
  const current = { ...MAP.CAPABILITIES }
  const refused = {
    'a version that is not a positive integer': [mapOf(current, { version: 0 }), mapOf(current, { version: 1.5 }),
      mapOf(current, { version: '1' })],
    'staff roles that are not distinct lower-case words': [mapOf(current, { roles: [] }),
      mapOf(current, { roles: ['content', 'content', 'host', 'support'] }),
      mapOf(current, { roles: ['Content', 'host', 'support'] })],
    'a capability naming a role that does not exist': [mapOf({ ...current, 'team.view': rule(['owner']) })],
    'a capability naming a role twice': [mapOf({ ...current, 'team.view': rule(['host', 'host']) })],
    'a capability name that is not a fixed code': [mapOf({ ...current, 'Team.View': rule() }),
      mapOf({ ...current, 'team view': rule() }), mapOf({ ...current, t: rule() }), mapOf({ ...current, [UNKNOWN]: rule() })],
    'flags that are not true or false': [mapOf({ ...current, 'team.view': { roles: [], freshCode: 'yes', approval: false } }),
      mapOf({ ...current, 'team.view': { roles: [], freshCode: false } })],
    'no capability at all': [mapOf({})],
  }
  for (const [reason, maps] of Object.entries(refused)) {
    for (const map of maps) assert.throws(() => generate(map), Error, reason)
  }
})

test('a generated block is found once, between its two markers', () => {
  const [begin, end] = SQL_MARKERS
  const text = `before\n${begin}: old\nselect 1;\n${end}\nafter\n`
  const block = blockIn(text, SQL_MARKERS, 'file')
  assert.equal(block.text, `${begin}: old\nselect 1;\n${end}`)
  assert.equal(text.slice(0, block.start) + 'NEW' + text.slice(block.end), 'before\nNEW\nafter\n')
  assert.equal(blockIn('no markers here', SQL_MARKERS, 'file'), null)
  assert.equal(blockIn(`${FIXTURE_MARKERS[0]}\n${FIXTURE_MARKERS[1]}`, SQL_MARKERS, 'file'), null)
  assert.throws(() => blockIn(`${begin}\n${end}\n${begin}\n${end}`, SQL_MARKERS, 'file'), /twice/)
  assert.throws(() => blockIn(`${begin}\nselect 1;`, SQL_MARKERS, 'file'), /without closing/)
})

test('--write rewrites only the blocks, in the latest migration that carries the map and in the SQL test', t => {
  const empty = `${SQL_MARKERS[0]}\n${SQL_MARKERS[1]}`
  const files = {
    'supabase/migrations/20260101000000_first_map.sql': `-- applied\n${empty}\n-- kept\n`,
    'supabase/migrations/20260102000000_second_map.sql': `-- before\n${empty}\n-- after\n`,
    'supabase/migrations/20260103000000_unrelated.sql': 'select 1;\n',
    [TEST_FILE]: `begin;\n${FIXTURE_MARKERS[0]}\n${FIXTURE_MARKERS[1]}\nselect * from finish();\n`,
  }
  const dir = scratch(t, files)
  assert.equal(latestMigration(dir), 'supabase/migrations/20260102000000_second_map.sql')
  assert.deepEqual(check(dir, MAP), ['supabase/migrations/20260102000000_second_map.sql', TEST_FILE])
  write(dir, MAP)
  const { sql, fixture } = generate(MAP)
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8')
  assert.equal(read('supabase/migrations/20260102000000_second_map.sql'), `-- before\n${sql}\n-- after\n`)
  assert.equal(read(TEST_FILE), `begin;\n${fixture}\nselect * from finish();\n`)
  for (const file of ['supabase/migrations/20260101000000_first_map.sql', 'supabase/migrations/20260103000000_unrelated.sql']) {
    assert.equal(read(file), files[file], `${file} is left alone`)
  }
  assert.deepEqual(check(dir, MAP), [])
  write(dir, MAP)
  assert.equal(read(TEST_FILE), `begin;\n${fixture}\nselect * from finish();\n`, 'writing again changes nothing')
})

test('a missing block is stale, cannot be written, and a missing map migration is an error', t => {
  const dir = scratch(t, {
    'supabase/migrations/20260101000000_map.sql': `${SQL_MARKERS[0]}\n${SQL_MARKERS[1]}\n`,
    [TEST_FILE]: 'select * from finish();\n',
  })
  assert.deepEqual(check(dir, MAP), ['supabase/migrations/20260101000000_map.sql', TEST_FILE])
  assert.throws(() => write(dir, MAP), /has no -- BEGIN GENERATED FIXTURE/)
  assert.equal(fs.readFileSync(path.join(dir, 'supabase/migrations/20260101000000_map.sql'), 'utf8'),
    `${SQL_MARKERS[0]}\n${SQL_MARKERS[1]}\n`, 'a refused write changes no file')
  const none = scratch(t, { 'supabase/migrations/20260101000000_other.sql': 'select 1;\n', [TEST_FILE]: '' })
  assert.throws(() => latestMigration(none), /no migration carries/)
})

test('every capability that takes a fresh code has exactly one payload shape in the database', () => {
  const dir = path.join(ROOT, 'supabase/migrations')
  const definer = fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort()
    .filter(name => /function private\.work_payload_hash\(/.test(fs.readFileSync(path.join(dir, name), 'utf8'))).pop()
  const text = fs.readFileSync(path.join(dir, definer), 'utf8')
  const start = text.search(/function private\.work_payload_hash\(/)
  const body = text.slice(start, text.indexOf('\n$$;', start))
  const shaped = new Set([...body.matchAll(/p_capability = '([^']+)'/g)].map(match => match[1]))
  assert.deepEqual([...shaped].sort(), MAP.ALL_CAPABILITIES.filter(MAP.needsFreshCode))
})
