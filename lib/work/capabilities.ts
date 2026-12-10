// lib/work/capabilities.ts — The one capability map for work accounts (docs/admin-site/PLAN.md, section 3). Work pages,
// buttons and routes read it, and the database holds a copy generated from it: scripts/work/capability-sql.cjs writes
// that copy into the latest migration that carries it and the SQL test's fixture, and its test fails when either is
// stale. An Admin holds every capability. A staff member holds the union of their roles' capabilities, and never one
// that names no role. Any change means a new CAPABILITY_MAP_VERSION and a new migration, never an edit to an applied one.

export const CAPABILITY_MAP_VERSION = 1

export const STAFF_ROLES = ['content', 'host', 'support'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]
export type AccountClass = 'admin' | 'staff'

type Rule = {
  /** The staff roles that hold it. Empty: Admins only. */
  readonly roles: readonly StaffRole[]
  /** Each use needs a code from the person's authenticator, entered for that action. */
  readonly freshCode: boolean
  /** A request waits for an Admin's approval before it runs. No version 1 capability needs one. */
  readonly approval: boolean
}

// Version 1 (PR 3): what the owner and the developer need for secure work access. Staff roles exist so the map's shape
// is final, but hold only entry, and the database refuses every staff membership until PR 24 enables them.
export const CAPABILITIES = {
  'work.enter': { roles: ['content', 'host', 'support'], freshCode: false, approval: false },
  'self.authenticators.view': { roles: [], freshCode: false, approval: false },
  'self.authenticators.change': { roles: [], freshCode: true, approval: false },
  'team.view': { roles: [], freshCode: false, approval: false },
  'team.invite_admin': { roles: [], freshCode: true, approval: false },
  'team.revoke_invitation': { roles: [], freshCode: true, approval: false },
  'security.view_events': { roles: [], freshCode: false, approval: false },
} as const satisfies Record<string, Rule>

export type Capability = keyof typeof CAPABILITIES

const RULES: Readonly<Record<string, Rule>> = CAPABILITIES

/** Every capability, in code-point order (the database sorts the same way, with the C collation). */
export const ALL_CAPABILITIES = (Object.keys(CAPABILITIES) as Capability[]).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

export function isCapability(value: string): value is Capability {
  return Object.prototype.hasOwnProperty.call(RULES, value)
}

/** Whether an account of this class with these staff roles holds the capability. Unknown values hold nothing. */
export function isAllowed(capability: string, accountClass: string, roles: readonly string[]): boolean {
  if (!isCapability(capability)) return false
  if (accountClass === 'admin') return true
  if (accountClass !== 'staff') return false
  const holders: readonly string[] = RULES[capability].roles
  return roles.some(role => holders.includes(role))
}

/** The capabilities an account holds, in code-point order: what the server hands to work pages. */
export function capabilitiesFor(accountClass: string, roles: readonly string[]): Capability[] {
  return ALL_CAPABILITIES.filter(capability => isAllowed(capability, accountClass, roles))
}

export function needsFreshCode(capability: Capability): boolean {
  return RULES[capability].freshCode
}

export function needsApproval(capability: Capability): boolean {
  return RULES[capability].approval
}
