// app/access/checkout/CheckoutTotals.tsx — What the student is about to pay, above Pay: the plan at its price after any
// promo, the processing fee, and the total our payment partner will ask for. Every amount comes from the server
// (lib/payments/fee.ts).
import { CONFIRM_COPY, nairaExact } from '@/lib/entitlements/presentation'
import type { ReactElement } from 'react'

export function CheckoutTotals({ plan, priceKobo, feeKobo, totalKobo }: {
  // The plan's name, as the page's header says it.
  plan: string
  priceKobo: number; feeKobo: number; totalKobo: number
}): ReactElement {
  const row = 'flex justify-between gap-3 py-3'
  return <dl className="student-surface grid py-1 text-sm" data-checkout-totals="">
    <div className={`${row} border-b border-student-border`}>
      <dt className="text-student-text-secondary">{plan}</dt>
      <dd className="shrink-0 font-semibold text-student-text-primary">{nairaExact(priceKobo)}</dd>
    </div>
    <div className={`${row} border-b border-student-border`}>
      <dt className="text-student-text-secondary">{CONFIRM_COPY.fee}</dt>
      <dd className="shrink-0 font-semibold text-student-text-primary">{nairaExact(feeKobo)}</dd>
    </div>
    <div className={`${row} text-base font-bold text-student-text-primary`}>
      <dt>{CONFIRM_COPY.total}</dt>
      <dd className="shrink-0">{nairaExact(totalKobo)}</dd>
    </div>
  </dl>
}
