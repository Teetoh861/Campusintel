// components/dashboard/StudentIdentity.tsx — Real student and persisted academic identity, with the plan they have now.
import Link from 'next/link'
import { CBrandTexture } from '@/components/student/CBrandTexture'
import { studentAction } from '@/components/student/ui'
import { btnGhost } from '@/components/chrome/ui'
import { DISCOVERY_PASS_LABEL, PLAN_TIER_NAME } from '@/lib/entitlements/presentation'
import { PROFILE_SELECTION_PATH } from '@/lib/profile/paths'
import type { EntitlementSummary } from '@/lib/entitlements/contract'
import type { StudentProfileState } from '@/lib/profile/student-profile'
import type { ReactElement } from 'react'

type Profile = Extract<StudentProfileState, { status: 'complete' }>

const EXPIRY_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short' })

/** The last Lagos day an end covers ("20 Dec"). Ends are exclusive instants, so an end at Lagos midnight names the day
 *  before it. The instant is always the database's, formatted on the server. */
function lastDay(iso: string | null): string | null {
  const end = iso === null ? Number.NaN : Date.parse(iso)
  return Number.isNaN(end) ? null : EXPIRY_DAY.format(new Date(end - 1))
}

// The Plan field's own names. Free access is "Early Access" here and nowhere else: docs/student-copy.md, rule 2.
const EARLY_ACCESS_PLAN = 'Early Access'
const FREE_PLAN = 'Free'

/** The Plan field: the plan's name and the last day it covers, when that day is known. */
type PlanField = { name: string; expiresOn: string | null }

/**
 * The plan the student has now, from the summary the Dashboard already read. Every student has one: a paid plan by its
 * tier, Early Access, a free pass, or Free. Null for a tester account or an operator's grant, which are not plans; for
 * full access the summary cannot name (a seven-day trial from before the free pass, a paid grant without its order); and
 * when the plan could not be read.
 */
function planField(entitlement: EntitlementSummary | null): PlanField | null {
  if (entitlement === null) return null
  const { access, paid, trial } = entitlement
  if (access !== null) {
    // A Session plan lasts until its Second Semester ends; until that semester's dates are set, no day is shown.
    if (access.source === 'paid' && paid !== null) return { name: PLAN_TIER_NAME[paid.tier],
      expiresOn: lastDay(paid.period === 'session' ? paid.second_ends_at : access.ends_at) }
    return access.source === 'early_access' ? { name: EARLY_ACCESS_PLAN, expiresOn: lastDay(access.ends_at) } : null
  }
  if (trial.status === 'active' && trial.policy === 'discovery') {
    return { name: DISCOVERY_PASS_LABEL, expiresOn: lastDay(trial.ends_at) }
  }
  return { name: FREE_PLAN, expiresOn: null }
}

/** Introduce the student's study space without inferring identity from email or inventing data. */
export function StudentIdentity({ profile, canChange = false, entitlement = null }: {
  profile: Profile; canChange?: boolean; entitlement?: EntitlementSummary | null
}): ReactElement {
  const { selection } = profile
  const plan = planField(entitlement)
  return <header className="dashboard-identity student-enter">
    <CBrandTexture tone="navy" />
    <div className="student-workspace dashboard-identity-layout relative">
      <div>
        <p className="dashboard-eyebrow">University of Lagos</p>
        <h1 className="dashboard-greeting">Hi, {profile.firstName}</h1>
      </div>
      <section aria-label="Your academic details" className="dashboard-record" data-can-change={canChange}
        data-plan={plan !== null}>
        <dl className="dashboard-record-fields">
          <div className="dashboard-department"><dt>Department</dt><dd>{selection.department.label}</dd></div>
          <div><dt>Level</dt><dd>{selection.academicLevel.label}</dd></div>
          <div><dt>Semester</dt><dd>{selection.academicPeriod.label}</dd></div>
          {plan !== null && <div className="dashboard-plan"><dt>Plan</dt><dd>{plan.name}</dd>
            {plan.expiresOn !== null && <dd className="dashboard-plan-expiry">Expires {plan.expiresOn}</dd>}</div>}
        </dl>
        {canChange && <Link href={PROFILE_SELECTION_PATH} prefetch={false} className={studentAction(btnGhost, 'dashboard-change')}>
          Change<span className="sr-only"> first name and academic details</span>
        </Link>}
      </section>
    </div>
  </header>
}
