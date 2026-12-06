'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { CircleCheck, Clock3 } from 'lucide-react'
import { ordinal } from '@/lib/orientation/personal'
import { quizRequest, QuizRequestError } from '@/lib/orientation/client'
import { staffClaimSchema } from '@/lib/orientation/contract'
import type { StaffClaim } from '@/lib/orientation/contract'
import { quizButton, quizInput, quizSecondary } from './parts'

/** A single event, a single code and an explicit name check; obsolete lookups can never enable collection. */
export function StaffCollection({ event,token }: { event: { id: string; title: string }; token: string }) {
  const [code,setCode] = useState('')
  const [result,setResult] = useState<StaffClaim | null>(null), [notice,setNotice] = useState('')
  const [pending,setPending] = useState(false), [signedOut,setSignedOut] = useState(false)
  const [checkingName,setCheckingName] = useState(false), [justCollected,setJustCollected] = useState(false)
  const lock = useRef(false), input = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null)

  async function lookup(collect: boolean) {
    if (lock.current || (collect && (!checkingName || result?.status !== 'ok' || result.winner.collectedAt))) return
    lock.current = true; setPending(true); setNotice(''); setJustCollected(false)
    if (!collect) { setResult(null); setCheckingName(false) }
    try {
      const value = staffClaimSchema.parse(await quizRequest('/api/orientation/claim',{ eventId: event.id,code,collect },token))
      setResult(value); setCheckingName(false); setJustCollected(collect && value.status === 'ok' && Boolean(value.winner.collectedAt))
      // Focus follows the result after React places it in the dialog.
      requestAnimationFrame(() => { if (value.status === 'ok') heading.current?.focus(); else input.current?.focus() })
    } catch (error) {
      setResult(null); setCheckingName(false)
      if (error instanceof QuizRequestError && error.signedOut) setSignedOut(true)
      else if (error instanceof QuizRequestError && error.status === 403) setNotice('Ask the host to check your staff access.')
      else if (error instanceof QuizRequestError && error.status === 409) setNotice('Reload this page to continue.')
      else setNotice(collect ? 'Collection could not be confirmed. Check the code again before handing over the prize.' : 'The code could not be checked. Try again.')
    } finally { lock.current = false; setPending(false) }
  }

  function another() {
    setCode(''); setResult(null); setNotice(''); setCheckingName(false); setJustCollected(false)
    requestAnimationFrame(() => input.current?.focus())
  }

  if (signedOut) return <div className="grid gap-4"><p role="alert">Sign in to continue</p><Link className={quizButton} href="/login?next=/dashboard">Sign in</Link></div>
  return <div className="orientation-staff-collection grid gap-4 [&_button]:min-h-[52px] [&_button]:rounded-xl" aria-busy={pending}>
    {(!result || result.status === 'missing') && <form className="grid gap-4" onSubmit={submit => { submit.preventDefault(); void lookup(false) }}>
      <label className="grid gap-1.5 text-sm font-bold">Claim code<input ref={input} className={quizInput + ' orientation-staff-code !min-h-[52px] !text-2xl !font-extrabold tracking-[.18em] tabular-nums uppercase'} value={code} maxLength={80} required autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={pending} onChange={change => { setCode(change.target.value); setResult(null); setNotice('') }} /></label>
      <button className={quizButton} disabled={pending}>{pending ? 'Checking…' : 'Check code'}</button>
    </form>}
    {notice && <p role="alert" className="text-sm font-semibold">{notice}</p>}
    {result?.status === 'missing' && <p role="status" className="font-semibold">No winner with this code.</p>}
    {result?.status === 'ok' && <>
      <section className="orientation-staff-winner grid gap-1 rounded-xl border border-student-border bg-student-surface p-4" aria-label="Winner">
        <h3 ref={heading} tabIndex={-1} className="break-words text-xl font-extrabold leading-tight text-student-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-student-focus">{result.winner.name}</h3>
        <p className="break-words text-[15px] font-semibold text-student-text-secondary">{result.winner.prize} · {ordinal(result.winner.position)} place</p>
        <p role="status" className={'orientation-collection-status mt-1 inline-flex items-center gap-1.5 text-sm font-bold '+(result.winner.collectedAt?'text-student-success':'text-student-text-secondary')} data-collected={Boolean(result.winner.collectedAt)}>{result.winner.collectedAt?<CircleCheck size={18} aria-hidden="true" />:<Clock3 size={18} aria-hidden="true" />}{result.winner.collectedAt ? justCollected ? 'Prize collected' : 'Already collected' : 'Not collected'}</p>
      </section>
      {!result.winner.collectedAt && (checkingName ? <section className="orientation-staff-name-check grid grid-cols-2 gap-3" aria-label="Check the name">
        <p className="col-span-2 text-lg font-bold">Does the name on their phone match?</p>
        <button type="button" className={quizButton+' col-start-2 row-start-2'} disabled={pending} onClick={() => { void lookup(true) }}>{pending ? 'Marking collected…' : 'Mark collected'}</button>
        <button type="button" className={quizSecondary+' col-start-1 row-start-2'} disabled={pending} onClick={() => setCheckingName(false)}>Back</button>
      </section> : <button type="button" className={quizButton} onClick={() => setCheckingName(true)}>Check name</button>)}
      <button type="button" className={quizSecondary} disabled={pending} onClick={another}>Check another code</button>
    </>}
  </div>
}
