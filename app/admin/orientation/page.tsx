import { notFound, redirect } from 'next/navigation'
import { z } from 'zod'
import { getRenderedOperatorAccess } from '@/lib/operator/access'
import { AuthUnavailable } from '@/components/auth/AuthShell'
import { AuthFlowSync } from '@/components/auth/AuthFlowSync'
import { StudentPage } from '@/components/student/StudentPage'
import { OrientationHost } from '@/components/orientation/OrientationHost'
import type { QuizDepartment } from '@/components/orientation/NewQuiz'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Orientation quiz host | CampusIntell', robots: { index: false, follow: false } }
const departmentRows = z.object({ id: z.string().uuid(), display_name: z.string().min(1).max(120) }).array()
export default async function HostPage() {
  const access = await getRenderedOperatorAccess()
  if (access.status === 'signed-out') redirect('/login?next=/admin')
  if (access.status === 'forbidden') notFound()
  if (access.status !== 'operator') return <AuthUnavailable />
  // The departments a new quiz can be for, in their usual order. If they cannot be read, the host is asked to reload.
  const { data, error } = await access.client.from('departments').select('id,display_name').eq('is_active', true).order('sort_order', { ascending: true })
  const rows = error ? null : departmentRows.safeParse(data)
  const departments: QuizDepartment[] = rows?.success ? rows.data.map(row => ({ id: row.id, name: row.display_name })) : []
  return <><AuthFlowSync signedIn continuityToken={access.continuityToken} /><StudentPage>
    <OrientationHost token={access.continuityToken} departments={departments} />
  </StudentPage></>
}
