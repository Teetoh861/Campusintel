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

// The Plan field's own names. Free access is "Early Access" here and nowhere else: docs/student-copy.md, rule 2.
const EARLY_ACCESS_PLAN = 'Early Access'
const FREE_PLAN = 'Free'

/** The Plan field shows only the plan's name. */
type PlanField = { name: string }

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
    if (access.source === 'paid' && paid !== null) return { name: PLAN_TIER_NAME[paid.tier] }
    return access.source === 'early_access' ? { name: EARLY_ACCESS_PLAN } : null
  }
  if (trial.status === 'active' && trial.policy === 'discovery') {
    return { name: DISCOVERY_PASS_LABEL }
  }
  return { name: FREE_PLAN }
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
          {plan !== null && <div className="dashboard-plan"><dt>Plan</dt><dd>{plan.name}</dd></div>}
        </dl>
        {canChange && <Link href={PROFILE_SELECTION_PATH} prefetch={false} className={studentAction(btnGhost, 'dashboard-change')}>
          Change<span className="sr-only"> first name and academic details</span>
        </Link>}
      </section>
    </div>
  </header>
}
