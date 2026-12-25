// app/access/checkout/return/page.tsx — Back from payment. It shows our own order's state only: every query parameter
// our payment partner adds is ignored, and nothing says paid until our database does. Another student's order and an
// unknown id read the same: "We couldn't find that payment". Our own cancel address (?cancelled=1) only says the student
// left without paying, so an unpaid order reads "Payment not completed" at once; a paid one still reads paid.
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { PageBand } from '@/components/student/PageBand'
import { StudentPage } from '@/components/student/StudentPage'
import { redirectForStudentState } from '@/components/student/result-state'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { getCurrentStudentCoursesForVerifiedStudent } from '@/lib/courses/read-model'
import { RETURN_COPY, unlockedFeatures } from '@/lib/entitlements/presentation'
import { readOrderAnswer } from '@/lib/payments/order-view'
import { CANCELLED_PARAM, CANCELLED_VALUE, CHECKOUT_RETURN_PATH, orderReturnHref } from '@/lib/payments/paths'
import { readOrderPromoCode } from '@/lib/payments/server'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { createClient } from '@/lib/supabase/server'
import { ReturnStatus } from './ReturnStatus'
import type { OrderRead, OrderView } from '@/lib/payments/order-view'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your payment | CampusIntell', robots: { index: false, follow: false } }

// The states Try again can be offered from, now or once the page has asked again.
const TRY_AGAIN_FROM: ReadonlySet<OrderView['state']> = new Set(['confirming', 'cancelled', 'failed'] as const)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Search = { order?: string; [CANCELLED_PARAM]?: string }

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<Search> }): Promise<ReactElement> {
  const { order, [CANCELLED_PARAM]: cancelled } = await searchParams
  const orderId = typeof order === 'string' && UUID.test(order) ? order.toLowerCase() : null
  // The address sign-in may come back to (lib/auth/redirect.ts keeps the order only, so never the cancelled mark).
  const here = orderId === null ? CHECKOUT_RETURN_PATH : orderReturnHref(orderId)
  return <StudentAccessGate returnPath={here}>
    <PaymentReturn orderId={orderId} here={here} cancelled={cancelled === CANCELLED_VALUE} />
  </StudentAccessGate>
}

async function PaymentReturn({ orderId, here, cancelled }: { orderId: string | null; here: string; cancelled: boolean }):
  Promise<ReactElement> {
  const client = await createClient()
  const context = await getStudentSessionContext(undefined, client)
  if (context === null) return redirectForStudentState('signed-out', here)
  let initial: OrderRead = { kind: 'not-found' }
  if (orderId !== null) {
    try {
      const { data, error } = await client.rpc('get_my_payment_order', { p_order_id: orderId })
      initial = error ? { kind: error.code === '42501' ? 'signed-out' : 'unavailable' } : readOrderAnswer(200, data)
    } catch { initial = { kind: 'unavailable' } }
  }
  if (initial.kind === 'signed-out') return redirectForStudentState('signed-out', here)
  // The code is only for Try again, which a paid order never offers.
  const unpaid = initial.kind === 'order' && TRY_AGAIN_FROM.has(initial.order.state)
  const [current, promoCode] = await Promise.all([
    getCurrentStudentCoursesForVerifiedStudent(client, context.user).catch(() => null),
    unpaid && orderId !== null ? readOrderPromoCode(orderId) : null])
  return <StudentPage band={<PageBand title={RETURN_COPY.title}
    back={{ href: STUDENT_DESTINATIONS.access.href, label: STUDENT_DESTINATIONS.access.label }} />}>
    <ReturnStatus orderId={orderId} initial={initial} cancelled={cancelled} promoCode={promoCode}
      courseCount={current?.status === 'ok' ? current.courses.length : 0}
      features={current?.status === 'ok' ? unlockedFeatures(current.courses.map(course => course.content)) : null} />
  </StudentPage>
}
