'use client'
// app/access/checkout/PromoCode.tsx — "Have a promo code?" above Pay. Apply is a plain form that loads this page again
// with the code in the address; the server checks it and draws the result, so it works without JavaScript, and the
// page opens at this field. Applied, the line names the promo and the field stays one tap away. A message under the
// field, and the confirm screen's own reason above, go as soon as the student edits the code.
import { useState } from 'react'
import { btnGhost, cx, focusRingNavy } from '@/components/chrome/ui'
import { studentAction, studentFocusControl } from '@/components/student/ui'
import { PROMO_COPY } from '@/lib/entitlements/presentation'
import { CHECKOUT_PATH, PROMO_ANCHOR, PROMO_PARAM } from '@/lib/payments/paths'
import type { PlanKey } from '@/lib/entitlements/contract'
import type { ReactElement } from 'react'

const FIELD_ID = 'promo-code'
const MESSAGE_ID = 'promo-code-message'

export function PromoCode({ plan, code, applied, problem, onEdit }: {
  plan: PlanKey
  // The code in the address, as the field shows it; null when there is none.
  code: string | null
  // The line naming the promo when the code takes money off this plan.
  applied: string | null
  // Why the code in the address takes nothing off.
  problem: string | null
  onEdit?: () => void
}): ReactElement {
  const [message, setMessage] = useState(problem)
  return <details id={PROMO_ANCHOR} open={problem !== null}>
    <summary className={cx('inline-flex min-h-11 cursor-pointer list-none items-center rounded-ci-btn-sm font-bold',
      'text-student-primary [&::-webkit-details-marker]:hidden', studentFocusControl)}>
      {applied ?? PROMO_COPY.open}
    </summary>
    <form method="get" action={`${CHECKOUT_PATH}#${PROMO_ANCHOR}`} className="mt-2 grid gap-1">
      <input type="hidden" name="plan" value={plan} />
      <label htmlFor={FIELD_ID} className="block font-semibold text-student-text-primary">{PROMO_COPY.label}</label>
      <div className="flex gap-2">
        <input id={FIELD_ID} name={PROMO_PARAM} type="text" defaultValue={code ?? ''} maxLength={32}
          autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false}
          aria-invalid={message !== null} aria-describedby={message !== null ? MESSAGE_ID : undefined}
          onChange={() => { setMessage(null); onEdit?.() }}
          className={cx('h-12 min-w-0 flex-1 rounded-ci-btn border border-student-control-border px-3 py-2 text-base',
            'bg-student-elevated-surface uppercase text-student-text-primary', focusRingNavy,
            message !== null && 'border-student-error')} />
        <button type="submit" className={studentAction(btnGhost, 'h-12 bg-student-surface')}>{PROMO_COPY.apply}</button>
      </div>
      {message !== null && <p id={MESSAGE_ID} className="text-sm font-semibold leading-5 text-student-error">
        {message}</p>}
    </form>
  </details>
}
