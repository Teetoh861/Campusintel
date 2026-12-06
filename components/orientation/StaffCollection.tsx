'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { CircleCheck } from 'lucide-react'
import { ordinal } from '@/lib/orientation/personal'
import { quizRequest, QuizRequestError } from '@/lib/orientation/client'
import { staffClaimSchema } from '@/lib/orientation/contract'
import type { StaffClaim } from '@/lib/orientation/contract'
import { quizButton, quizInput, quizSecondary } from './parts'

export type ClaimWinner = Extract<StaffClaim, { status: 'ok' }>['winner']
/**
 * A single event, a single code and an explicit name check. Changing the code clears the match, and only the match that
 * code returned can be marked collected, so an obsolete lookup can never enable collection.
 */
export function StaffCollection({ event,token,onChecking }: {
  event: { id: string; title: string }; token: string; onChecking?: (winner: ClaimWinner | null) => void
}) {
  const [code,setCode] = useState('')
  const [result,setResult] = useState<StaffClaim | null>(null), [notice,setNotice] = useState('')
  const [pending,setPending] = useState<'check' | 'collect' | null>(null), [signedOut,setSignedOut] = useState(false)
  const [justCollected,setJustCollected] = useState(false)
  const lock = useRef(false), input = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null)

  function show(value: StaffClaim | null) {
    setResult(value)
    onChecking?.(value?.status === 'ok' && !value.winner.collectedAt ? value.winner : null)
  }
  async function lookup(collect: boolean) {
    if (lock.current || (collect && (result?.status !== 'ok' || result.winner.collectedAt))) return
    lock.current = true; setPending(collect ? 'collect' : 'check'); setNotice(''); setJustCollected(false)
    if (!collect) show(null)
    try {
      const value = staffClaimSchema.parse(await quizRequest('/api/orientation/claim',{ eventId: event.id,code,collect },token))
      const collected = collect && value.status === 'ok' && Boolean(value.winner.collectedAt)
      show(value); setJustCollected(collected)
      // After a collection the card still names the winner and the empty field takes the next code.
      if (collected) setCode('')
      // Focus follows the result once React has placed it.
      requestAnimationFrame(() => { if (value.status === 'ok' && !collected) heading.current?.focus(); else input.current?.focus() })
    } catch (error) {
      show(null)
      if (error instanceof QuizRequestError && error.signedOut) setSignedOut(true)
      else if (error instanceof QuizRequestError && error.status === 403) setNotice('Ask the host to check your staff access.')
      else if (error instanceof QuizRequestError && error.status === 409) setNotice('Reload this page to continue.')
      else setNotice(collect ? 'Collection could not be confirmed. Check the code again before handing over the prize.' : 'The code could not be checked. Try again.')
    } finally { lock.current = false; setPending(null) }
  }

  function notThem() {
    setCode(''); show(null); setNotice(''); setJustCollected(false)
    requestAnimationFrame(() => input.current?.focus())
  }

  if (signedOut) return <div className="grid gap-4"><p role="alert">Sign in to continue</p><Link className={quizButton} href="/login?next=/dashboard">Sign in</Link></div>
  const winner = result?.status === 'ok' ? result.winner : null
  // Utility classes keep this usable in the Dashboard's staff dialog; the host page enlarges it in orientation-operator.css.
  return <div className="orientation-staff-collection grid gap-4" aria-busy={pending !== null}>
    <form className="orientation-staff-form grid gap-3" onSubmit={submit => { submit.preventDefault(); void lookup(false) }}>
      <label className="grid gap-1.5 text-sm font-bold">Prize code<input ref={input} className={quizInput + ' orientation-staff-code !min-h-[52px] !text-2xl !font-extrabold uppercase tracking-[.18em] tabular-nums'} value={code} maxLength={80} required autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={pending !== null} onChange={change => { setCode(change.target.value); show(null); setNotice(''); setJustCollected(false) }} /></label>
      <button className={quizSecondary + ' min-h-[52px] rounded-xl'} disabled={pending !== null}>{pending === 'check' ? 'Checking…' : 'Check code'}</button>
    </form>
    {notice && <p role="alert" className="text-sm font-semibold">{notice}</p>}
    {result?.status === 'missing' && <p role="status" className="font-semibold">No winner with this code.</p>}
    {winner && <section className="orientation-staff-winner grid gap-1.5 rounded-[14px] border border-student-primary bg-student-brand-surface p-4 shadow-[inset_0_0_0_1px_var(--student-primary)]" aria-label="Winner">
      <h3 ref={heading} tabIndex={-1} className="break-words text-2xl font-extrabold leading-tight text-student-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-student-focus">{winner.name}</h3>
      <p className="break-words text-[15px] font-semibold text-student-text-secondary">{[winner.prize, `${ordinal(winner.position)} place`, winner.department].filter(Boolean).join(' · ')}</p>
      {winner.collectedAt ? <p role="status" className="orientation-collection-status mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-student-success"><CircleCheck size={18} aria-hidden="true" />{justCollected ? 'Prize collected' : 'Already collected'}</p> : <>
        <p className="orientation-staff-question mt-2 text-lg font-bold text-student-text-primary">Does the name on their phone match?</p>
        <div className="orientation-staff-actions mt-1 grid grid-cols-[1fr_2fr] gap-3">
          <button type="button" className={quizSecondary + ' min-h-[52px] rounded-xl'} disabled={pending !== null} onClick={notThem}>Not them</button>
          <button type="button" className={quizButton + ' min-h-[52px] rounded-xl'} disabled={pending !== null} onClick={() => { void lookup(true) }}>{pending === 'collect' ? 'Marking collected…' : 'Mark collected'}</button>
        </div>
      </>}
    </section>}
  </div>
}
