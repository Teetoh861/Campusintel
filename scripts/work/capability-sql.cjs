// scripts/work/capability-sql.cjs — The database's copy of the work capability map (lib/work/capabilities.ts) and the
// SQL test's fixture, both generated from the map so the two cannot drift (docs/admin-site/PLAN.md, section 3: one
// versioned map, a generated SQL artifact and a parity check).
//   node scripts/work/capability-sql.cjs           print both generated blocks
//   node scripts/work/capability-sql.cjs --check   fail when the latest migration carrying the map, or the SQL test's
//                                                 fixture, differs from what the map generates
//   node scripts/work/capability-sql.cjs --write   rewrite both blocks in place
// A new map version goes into a new migration: copy the two marker lines into it, then --write. Applied migrations
// never change, so --check reads the latest migration that carries the markers.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')

const ROOT = path.resolve(__dirname, '../..')
const MAP_FILE = 'lib/work/capabilities.ts'
const MIGRATIONS = 'supabase/migrations'
const TEST_FILE = 'supabase/tests/work_access.test.sql'
const SOURCE = 'scripts/work/capability-sql.cjs'
const SQL_MARKERS = [`-- BEGIN GENERATED (${SOURCE})`, `-- END GENERATED (${SOURCE})`]
const FIXTURE_MARKERS = [`-- BEGIN GENERATED FIXTURE (${SOURCE})`, `-- END GENERATED FIXTURE (${SOURCE})`]
// 'owner' is no account class: the fixture checks that it holds nothing. 'unknown.capability' is no capability.
const CLASSES = ['admin', 'staff', 'owner']
const UNKNOWN = 'unknown.capability'
// The shape private.action_requests and private.admin_audit_events accept for a capability.
const CAPABILITY_NAME = /^[a-z][a-z0-9_.-]{1,60}$/
const ROLE_NAME = /^[a-z]{1,20}$/

const codePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const compareLists = (a, b) => a.length - b.length || a.reduce((order, value, i) => order || codePoint(value, b[i]), 0)
const quote = value => `'${String(value).replace(/'/g, "''")}'`
const inlineArray = values => (values.length ? `array[${values.map(quote).join(', ')}]::text[]` : 'array[]::text[]')
const roleLiteral = roles => quote(`{${roles.join(',')}}`)

/** lib/work/capabilities.ts, transpiled to CommonJS in memory the way lib/auth/test-loader.cjs does. */
function loadMap(root = ROOT) {
  const ts = require('typescript')
  const file = path.join(root, MAP_FILE)
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const loaded = new Module(file, module)
  loaded.filename = file
  loaded.paths = Module._nodeModulePaths(path.dirname(file))
  loaded._compile(output.outputText, file)
  return loaded.exports
}

/** The map as plain, validated, sorted data, with its own isAllowed and capabilitiesFor for the fixture. */
function model(map) {
  const version = map.CAPABILITY_MAP_VERSION
  if (!Number.isInteger(version) || version < 1) throw new Error('CAPABILITY_MAP_VERSION must be a positive integer')
  const roles = [...map.STAFF_ROLES].sort(codePoint)
  if (roles.length === 0 || !roles.every(role => ROLE_NAME.test(role)) || new Set(roles).size !== roles.length) {
    throw new Error('STAFF_ROLES must be distinct lower-case words')
  }
  const capabilities = Object.keys(map.CAPABILITIES).sort(codePoint).map(name => {
    const rule = map.CAPABILITIES[name]
    if (!CAPABILITY_NAME.test(name) || name === UNKNOWN) throw new Error(`capability ${name} is not a fixed code`)
    if (!Array.isArray(rule.roles) || !rule.roles.every(role => roles.includes(role)) ||
        new Set(rule.roles).size !== rule.roles.length) {
      throw new Error(`capability ${name} must name distinct staff roles`)
    }
    if (typeof rule.freshCode !== 'boolean' || typeof rule.approval !== 'boolean') {
      throw new Error(`capability ${name} must say whether it needs a fresh code and an approval`)
    }
    return { name, roles: [...rule.roles].sort(codePoint), freshCode: rule.freshCode, approval: rule.approval }
  })
  if (capabilities.length === 0) throw new Error('the map holds no capability')
  return { version, roles, capabilities, isAllowed: map.isAllowed, capabilitiesFor: map.capabilitiesFor }
}

/** The SQL functions the migration carries: the version, the check, the fresh-code and approval flags, the list. */
function sqlBlock(m) {
  const all = m.capabilities.map(c => c.name)
  const listed = (values, indent) => values.length
    ? `array[\n${values.map((v, i) => `${indent}  ${quote(v)}${i < values.length - 1 ? ',' : ''}`).join('\n')}\n${indent}]::text[]`
    : 'array[]::text[]'
  const staffHeld = m.capabilities.filter(c => c.roles.length > 0)
  const staff = staffHeld.length === 0 ? 'false' : [
    'case p_capability',
    ...staffHeld.map(c => `      when ${quote(c.name)} then p_roles && ${inlineArray(c.roles)}`),
    '      else false end',
  ].join('\n')
  return [
    `${SQL_MARKERS[0]}: ${MAP_FILE}, map version ${m.version}. Do not edit by hand.`,
    'create or replace function private.work_capability_map_version() returns integer',
    "language sql immutable set search_path = '' as $$",
    `  select ${m.version};`,
    '$$;',
    '',
    '-- An Admin holds every capability; staff hold the union of their roles\' capabilities; anything else holds nothing.',
    'create or replace function private.work_capability_allowed(p_capability text, p_account_class text, p_roles text[])',
    "returns boolean language sql immutable set search_path = '' as $$",
    '  select coalesce(case p_account_class',
    `    when 'admin' then p_capability = any (${listed(all, '    ')})`,
    `    when 'staff' then ${staff}`,
    '    else false end, false);',
    '$$;',
    '',
    'create or replace function private.work_capability_fresh_code(p_capability text) returns boolean',
    "language sql immutable set search_path = '' as $$",
    `  select coalesce(p_capability = any (${listed(m.capabilities.filter(c => c.freshCode).map(c => c.name), '  ')}), false);`,
    '$$;',
    '',
    'create or replace function private.work_capability_approval(p_capability text) returns boolean',
    "language sql immutable set search_path = '' as $$",
    `  select coalesce(p_capability = any (${listed(m.capabilities.filter(c => c.approval).map(c => c.name), '  ')}), false);`,
    '$$;',
    '',
    '-- What the server hands to work pages, in code-point order like the map.',
    'create or replace function private.work_capability_list(p_account_class text, p_roles text[]) returns text[]',
    "language sql immutable set search_path = '' as $$",
    '  select coalesce(array_agg(c order by c collate "C"), \'{}\'::text[])',
    `    from unnest(${listed(all, '    ')}) c`,
    '    where private.work_capability_allowed(c, p_account_class, p_roles);',
    '$$;',
    '',
    'revoke all on function private.work_capability_map_version(), private.work_capability_allowed(text, text, text[]),',
    '  private.work_capability_fresh_code(text), private.work_capability_approval(text),',
    '  private.work_capability_list(text, text[])',
    '  from public, anon, authenticated, service_role;',
    SQL_MARKERS[1],
  ].join('\n')
}

/** Every role set, smallest first: the empty set, each role alone, and so on up to all of them. */
function roleSets(roles) {
  const sets = []
  for (let mask = 0; mask < 2 ** roles.length; mask++) sets.push(roles.filter((_, i) => mask & (2 ** i)))
  return sets.sort(compareLists)
}

/** Rows the SQL test checks the database's copy against: every capability (and an unknown one) for every class
 *  (and a non-class) with every role set, the flags, and each class and role set's list, all from the map's own code. */
function fixtureBlock(m) {
  const sets = roleSets(m.roles)
  const names = [...m.capabilities.map(c => c.name), UNKNOWN].sort(codePoint)
  const cases = []
  for (const name of names) {
    for (const accountClass of CLASSES) {
      for (const roles of sets) {
        cases.push(`(${quote(name)}, ${quote(accountClass)}, ${roleLiteral(roles)}, ${m.isAllowed(name, accountClass, roles)})`)
      }
    }
  }
  const lists = []
  for (const accountClass of CLASSES) {
    for (const roles of sets) {
      lists.push(`(${quote(accountClass)}, ${roleLiteral(roles)}, ${quote(`{${m.capabilitiesFor(accountClass, roles).join(',')}}`)})`)
    }
  }
  const rows = values => values.map((v, i) => `  ${v}${i < values.length - 1 ? ',' : ';'}`).join('\n')
  return [
    `${FIXTURE_MARKERS[0]}: ${MAP_FILE}, map version ${m.version}. Do not edit by hand.`,
    `create temporary table capability_map (version integer not null);`,
    `insert into capability_map (version) values (${m.version});`,
    'create temporary table capability_cases (capability text, account_class text, roles text[], allowed boolean);',
    'insert into capability_cases (capability, account_class, roles, allowed) values',
    rows(cases),
    'create temporary table capability_flags (capability text primary key, fresh_code boolean, approval boolean);',
    'insert into capability_flags (capability, fresh_code, approval) values',
    rows(m.capabilities.map(c => `(${quote(c.name)}, ${c.freshCode}, ${c.approval})`)),
    'create temporary table capability_lists (account_class text, roles text[], capabilities text[]);',
    'insert into capability_lists (account_class, roles, capabilities) values',
    rows(lists),
    FIXTURE_MARKERS[1],
  ].join('\n')
}

function generate(map = loadMap()) {
  const m = model(map)
  return { sql: sqlBlock(m), fixture: fixtureBlock(m) }
}

/** The generated block in a file, markers included; null when the file carries none. */
function blockIn(text, [begin, end], label) {
  const start = text.indexOf(begin)
  if (start < 0) return null
  if (text.indexOf(begin, start + begin.length) >= 0) throw new Error(`${label} carries the generated block twice`)
  const stop = text.indexOf(end, start)
  if (stop < 0) throw new Error(`${label} opens a generated block without closing it`)
  return { start, end: stop + end.length, text: text.slice(start, stop + end.length) }
}

/** The latest migration that carries the map: the one that defines the database's current copy. */
function latestMigration(root = ROOT) {
  const dir = path.join(root, MIGRATIONS)
  const carrying = fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort()
    .filter(name => fs.readFileSync(path.join(dir, name), 'utf8').includes(SQL_MARKERS[0]))
  if (carrying.length === 0) throw new Error('no migration carries the generated capability map')
  return `${MIGRATIONS}/${carrying[carrying.length - 1]}`
}

function targets(root, generated) {
  return [
    { file: latestMigration(root), markers: SQL_MARKERS, expected: generated.sql },
    { file: TEST_FILE, markers: FIXTURE_MARKERS, expected: generated.fixture },
  ]
}

/** The files whose generated block differs from the map (an empty list when everything is current). */
function check(root = ROOT, map = loadMap(root)) {
  const generated = generate(map)
  return targets(root, generated).filter(({ file, markers, expected }) => {
    const block = blockIn(fs.readFileSync(path.join(root, file), 'utf8'), markers, file)
    return !block || block.text !== expected
  }).map(({ file }) => file)
}

/** Rewrites both blocks in place; when either file lacks its markers, writes neither. */
function write(root = ROOT, map = loadMap(root)) {
  const generated = generate(map)
  const updates = targets(root, generated).map(({ file, markers, expected }) => {
    const full = path.join(root, file)
    const text = fs.readFileSync(full, 'utf8')
    const block = blockIn(text, markers, file)
    if (!block) throw new Error(`${file} has no ${markers[0]} line to write after`)
    return { full, text: text.slice(0, block.start) + expected + text.slice(block.end) }
  })
  for (const { full, text } of updates) fs.writeFileSync(full, text)
}

module.exports = {
  CLASSES, FIXTURE_MARKERS, SQL_MARKERS, TEST_FILE, UNKNOWN,
  blockIn, check, fixtureBlock, generate, latestMigration, loadMap, model, roleSets, sqlBlock, write,
}

if (require.main === module) {
  const mode = process.argv[2]
  if (mode === '--check') {
    const stale = check()
    if (stale.length) {
      console.error(`Stale capability map copies (run node ${SOURCE} --write): ${stale.join(', ')}`)
      process.exit(1)
    }
    console.log('The capability map copies are current.')
  } else if (mode === '--write') {
    write()
  } else if (mode === undefined) {
    const { sql, fixture } = generate()
    console.log(`${sql}\n\n${fixture}`)
  } else {
    console.error(`Usage: node ${SOURCE} [--check | --write]`)
    process.exit(2)
  }
}
