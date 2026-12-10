// lib/work/capabilities.test.cjs — The work capability map's rules (docs/admin-site/PLAN.md, section 3; PR 3 D8, D11).
// The database copy is checked against this map by scripts/work/capability-sql.test.cjs and the SQL test's fixture.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  ALL_CAPABILITIES, CAPABILITIES, CAPABILITY_MAP_VERSION, STAFF_ROLES, capabilitiesFor, isAllowed, isCapability,
  needsApproval, needsFreshCode,
} = require('./capabilities.ts')

const codePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const roleSets = () => {
  const sets = []
  for (let mask = 0; mask < 2 ** STAFF_ROLES.length; mask++) sets.push(STAFF_ROLES.filter((_, i) => mask & (2 ** i)))
  return sets
}

test('the map is version 1 of fixed capability codes, listed once each in code-point order', () => {
  assert.equal(CAPABILITY_MAP_VERSION, 1)
  assert.deepEqual(ALL_CAPABILITIES, Object.keys(CAPABILITIES).sort(codePoint))
  assert.equal(new Set(ALL_CAPABILITIES).size, ALL_CAPABILITIES.length)
  for (const capability of ALL_CAPABILITIES) {
    // The shape private.action_requests and private.admin_audit_events accept.
    assert.match(capability, /^[a-z][a-z0-9_.-]{1,60}$/)
    assert.equal(isCapability(capability), true)
  }
  assert.deepEqual([...STAFF_ROLES].sort(codePoint), ['content', 'host', 'support'])
})

test('version 1 holds what secure work access needs, and nothing that waits for a later PR', () => {
  assert.deepEqual(ALL_CAPABILITIES, [
    'security.view_events', 'self.authenticators.change', 'self.authenticators.view', 'team.invite_admin',
    'team.revoke_invitation', 'team.view', 'work.enter',
  ])
  // Changes to the team and to a person's own authenticators each take a code entered for them.
  assert.deepEqual(ALL_CAPABILITIES.filter(needsFreshCode),
    ['self.authenticators.change', 'team.invite_admin', 'team.revoke_invitation'])
  // Approvals come in PR 16 (D11).
  assert.deepEqual(ALL_CAPABILITIES.filter(needsApproval), [])
})

test('an Admin holds every capability, whatever roles are passed', () => {
  for (const roles of [...roleSets(), ['owner'], ['admin']]) {
    assert.deepEqual(capabilitiesFor('admin', roles), ALL_CAPABILITIES)
  }
})

test('staff hold exactly the union of their roles\' capabilities', () => {
  for (const roles of roleSets()) {
    const union = ALL_CAPABILITIES.filter(capability => CAPABILITIES[capability].roles.some(role => roles.includes(role)))
    assert.deepEqual(capabilitiesFor('staff', roles), union, `staff with ${roles.join(', ') || 'no role'}`)
  }
  // Version 1 staff may only enter; the database refuses staff memberships until PR 24.
  assert.deepEqual(capabilitiesFor('staff', [...STAFF_ROLES]), ['work.enter'])
  assert.deepEqual(capabilitiesFor('staff', []), [])
})

test('a capability that names no role is never a staff member\'s', () => {
  for (const capability of ALL_CAPABILITIES.filter(c => CAPABILITIES[c].roles.length === 0)) {
    assert.equal(isAllowed(capability, 'staff', [...STAFF_ROLES]), false, capability)
  }
})

test('unknown capabilities, classes and roles hold nothing', () => {
  for (const capability of ['unknown.capability', '', 'toString', 'constructor', '__proto__', 'hasOwnProperty',
    'WORK.ENTER', 'work.enter ']) {
    assert.equal(isCapability(capability), false, JSON.stringify(capability))
    assert.equal(isAllowed(capability, 'admin', []), false, JSON.stringify(capability))
    assert.equal(isAllowed(capability, 'staff', [...STAFF_ROLES]), false, JSON.stringify(capability))
  }
  for (const accountClass of ['owner', '', 'Admin', 'ADMIN', 'admin ', 'student', 'toString']) {
    assert.deepEqual(capabilitiesFor(accountClass, [...STAFF_ROLES]), [], JSON.stringify(accountClass))
  }
  for (const role of ['admin', 'owner', 'Content', 'content ', '', 'toString']) {
    assert.deepEqual(capabilitiesFor('staff', [role]), [], JSON.stringify(role))
  }
})
