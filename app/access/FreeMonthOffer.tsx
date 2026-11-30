'use client'
// app/access/FreeMonthOffer.tsx — Claiming free access (Early Access), wherever it is offered: the Dashboard card, the
// plan card on Plan & Access, the line above Pay on checkout, and the button on a locked course and on Campus Bot. Each
// opens the same confirmation. The free access page (step 3 of 3 after sign-up) is its own confirmation, so its Start
// claims at once. The request names the action and the profile revision the page showed and nothing else:
// no date and no time. The last day on screen is text the server made from the database's own answer, and this file
// never reads the device clock: the page is read again when the claim closes (a delay the server worked out from the
// database's clock), when the student comes back to it, and after the server says the offer has ended.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Feedback } from '@/components/chrome/Feedback'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { STUDENT_HOME_PATH } from '@/lib/auth/constants'
import { postEntitlementCommand } from '@/lib/entitlements/client'
import { FREE_MONTH_COPY } from '@/lib/entitlements/presentation'
import { OfferConfirm } from './OfferConfirm'
import { describeFreeMonthResult } from './trial-flow'
import type { FlowMessage } from './trial-flow'
import type { FreeMonthClaim } from '@/lib/entitlements/presentation'
import type { ReactElement } from 'react'

export type { FreeMonthClaim }

// The longest delay a timer takes (about 24.8 days); a claim open longer is refreshed when the page is next visited.
const MAX_TIMER_MS = 2_147_483_647
// After "This offer has ended." the page is read again once the student has had time to read the line.
const ENDED_REFRESH_MS = 5_000

/** An open page does not keep offering free access the database no longer gives: it is read again when the claim
 *  closes, and whenever the student comes back to it. The server refuses a late claim regardless. */
function useClaimWindow(router: { refresh(): void }, closesInMs: number): void {
  useEffect(() => {
    const refresh = (): void => router.refresh()
    const timer = closesInMs <= MAX_TIMER_MS ? window.setTimeout(refresh, closesInMs) : undefined
    const onVisible = (): void => { if (document.visibilityState === 'visible') refresh() }
    const onShow = (event: PageTransitionEvent): void => { if (event.persisted) refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onShow)
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', onShow)
    }
  }, [router, closesInMs])
}

/**
 * The button and its confirmation. When the offer is over on this page (free access started, the claim closed, or it is
 * not available on this account), `onOver` lets the caller remove its own offer text; without it, the button gives way
 * to the message, or to nothing once free access has started.
 */
export function FreeMonthStart({ continuityToken, profileRevision, endsOn, closesInMs, quiet = false, wide = false, onOver }:
  FreeMonthClaim & {
    /** A secondary button, beside a primary action that stays (Pay). */
    quiet?: boolean
    /** Fill the card's width, as the plan cards' own buttons do. */
    wide?: boolean
    onOver?(message: FlowMessage | null): void
  }): ReactElement | null {
  const router = useRouter()
  const token = useRef(continuityToken).current
  // A second tap before the button is disabled sends nothing.
  const sending = useRef(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<FlowMessage | null>(null)
  const [over, setOver] = useState(false)
  useClaimWindow(router, closesInMs)

  async function claim(): Promise<void> {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setMessage(null)
    const result = await postEntitlementCommand({ action: 'claim-free-month', profileRevision }, token)
    sending.current = false
    setBusy(false)
    const { message: next, next: step } = describeFreeMonthResult(result)
    setMessage(next)
    if (step === 'started' || step === 'close') {
      setOver(true)
      setOpen(false)
      onOver?.(next)
    }
    // The page is read again: it shows free access and its last day, or the student's current state. After the offer has
    // ended, once the line has been read, so the rest of the page catches up (the free pass returns, for example).
    if (step === 'started' || step === 'refresh') router.refresh()
    if (result.status === 'offer-ended') window.setTimeout(() => router.refresh(), ENDED_REFRESH_MS)
  }

  if (over) return message && !onOver ? <Feedback tone={message.tone} message={message.text} /> : null
  return <>
    <button type="button" onClick={() => { setMessage(null); setOpen(true) }} data-free-month-start=""
      className={studentAction(quiet ? btnGhost : btnNavy, quiet ? 'bg-student-surface' : studentFocusDark,
        wide ? 'w-full' : undefined)}>{FREE_MONTH_COPY.start}</button>
    <OfferConfirm open={open} busy={busy} title={FREE_MONTH_COPY.title(endsOn)}
      description={FREE_MONTH_COPY.description} gives={FREE_MONTH_COPY.gives}
      terms={FREE_MONTH_COPY.terms(endsOn)} message={message} confirm={FREE_MONTH_COPY.confirm}
      starting={FREE_MONTH_COPY.starting} cancel={FREE_MONTH_COPY.cancel} onOpenChange={setOpen}
      onConfirm={() => void claim()} />
  </>
}

/** Whether the offer is still on the page, and the message left behind when it is not. */
function useOffer(): { over: boolean; message: FlowMessage | null; end(message: FlowMessage | null): void } {
  const [state, setState] = useState<{ over: boolean; message: FlowMessage | null }>({ over: false, message: null })
  return { ...state, end: message => setState({ over: true, message }) }
}

/** The Dashboard card: title, one line and the button. It goes once free access starts or the offer ends. */
export function FreeMonthCard(claim: FreeMonthClaim): ReactElement | null {
  const offer = useOffer()
  if (offer.over) {
    return offer.message ? <div className="dashboard-offer-over"><Feedback tone={offer.message.tone} message={offer.message.text} /></div>
      : null
  }
  return <section aria-labelledby="free-month-title" className="dashboard-offer student-enter" data-free-month="offer">
    <div className="min-w-0">
      <h2 id="free-month-title" className="dashboard-offer-title">{FREE_MONTH_COPY.title(claim.endsOn)}</h2>
      <p className="dashboard-offer-line">{FREE_MONTH_COPY.line}</p>
    </div>
    <FreeMonthStart {...claim} onOver={offer.end} />
  </section>
}

/** The first plan card on Plan & Access, beside the paid plans: name, price, one line and the button. */
export function FreeMonthPlanCard(claim: FreeMonthClaim): ReactElement | null {
  const offer = useOffer()
  if (offer.over) {
    return offer.message ? <li className="student-surface"><Feedback tone={offer.message.tone} message={offer.message.text} /></li>
      : null
  }
  return <li className="student-surface flex h-full flex-col" data-plan="free-month">
    <h3 className="font-bold text-student-text-primary">{FREE_MONTH_COPY.planName(claim.endsOn)}</h3>
    <p className="mt-1.5 text-3xl font-bold tracking-tight text-student-text-primary">{FREE_MONTH_COPY.price}</p>
    <p className="mt-3 text-sm text-student-text-secondary">{FREE_MONTH_COPY.line}</p>
    <div className="mt-auto pt-5"><FreeMonthStart {...claim} wide onOver={offer.end} /></div>
  </li>
}

/** One line above Pay on checkout. Paying stays possible. */
export function FreeMonthInstead(claim: FreeMonthClaim): ReactElement | null {
  const offer = useOffer()
  if (offer.over) return offer.message ? <Feedback tone={offer.message.tone} message={offer.message.text} /> : null
  return <div className="flex flex-wrap items-center justify-between gap-3" data-free-month="instead">
    <p className="min-w-0 text-sm font-semibold text-student-text-primary">{FREE_MONTH_COPY.instead(claim.endsOn)}</p>
    <FreeMonthStart {...claim} quiet onOver={offer.end} />
  </div>
}

/**
 * The free access page's own actions (step 3 of 3, straight after sign-up). The page is the confirmation, so Start claims
 * at once and, once free access has started, goes straight to the Dashboard, where the student's courses are open. Not
 * now goes there without it. When the offer has gone (the claim closed, or it is not available on this account), its
 * message stays with the one way on.
 */
export function FreeAccessStart({ continuityToken, profileRevision, closesInMs }: FreeMonthClaim): ReactElement {
  const router = useRouter()
  const token = useRef(continuityToken).current
  // A second tap before the button is disabled sends nothing.
  const sending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<FlowMessage | null>(null)
  const [over, setOver] = useState(false)
  useClaimWindow(router, closesInMs)

  async function claim(): Promise<void> {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setMessage(null)
    const result = await postEntitlementCommand({ action: 'claim-free-month', profileRevision }, token)
    const { message: next, next: step } = describeFreeMonthResult(result)
    // The Dashboard, read afresh, opens the student's courses; the page stays busy until it has gone.
    if (step === 'started') { window.location.replace(STUDENT_HOME_PATH); return }
    sending.current = false
    setBusy(false)
    setMessage(next)
    if (step === 'close') setOver(true)
    // Read again: the server sends a student who can no longer claim to the Dashboard, and a signed-out one to sign in.
    if (step === 'refresh') router.refresh()
  }

  return <div className="grid gap-3">
    {message && <Feedback tone={message.tone} message={message.text} />}
    <div className="flex flex-col gap-2 tablet:flex-row tablet:items-center">
      {!over && <button type="button" disabled={busy} aria-busy={busy} onClick={() => void claim()} data-free-access-start=""
        className={studentAction(btnNavy, studentFocusDark, 'w-full tablet:w-auto')}>
        {busy ? FREE_MONTH_COPY.starting : FREE_MONTH_COPY.confirm}</button>}
      <Link href={STUDENT_HOME_PATH} replace prefetch={false} aria-disabled={busy || undefined}
        onClick={event => { if (sending.current) event.preventDefault() }}
        className={studentAction(over ? btnNavy : btnGhost, over ? studentFocusDark : 'bg-student-surface',
          'w-full tablet:w-auto')}>{over ? FREE_MONTH_COPY.toDashboard : FREE_MONTH_COPY.cancel}</Link>
    </div>
  </div>
}
