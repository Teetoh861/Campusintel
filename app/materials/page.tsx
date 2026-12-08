// Materials (/materials) — account-gated general request surface.
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { MaterialsClient } from './MaterialsClient'

// Account-gated per student; never prerender or share across viewers.
export const dynamic = 'force-dynamic'
export const metadata = { title: `${STUDENT_DESTINATIONS.materials.label} | CampusIntell`, robots: { index: false, follow: false } }

/** Cross the student account boundary before the material request form renders. */
export default function MaterialsPage() {
  return <StudentAccessGate returnPath="/materials"><MaterialsClient /></StudentAccessGate>
}
