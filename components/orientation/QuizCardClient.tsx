'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { QUIZ_CARD_ID } from '@/lib/orientation/contract'
import { useQuizNotice } from './QuizNoticeProvider'
import { PrizeCollectionDialog } from './PrizeCollectionDialog'
import { quizButton, quizInput } from './parts'

// Six tabular digits, padding and border; phones retain a full-width field.
const PIN_WIDTH = 'tabular-nums tablet:w-[calc(6ch+4rem)]'

/** Only the student's official quiz and their own collection entry reach this card. */
export function QuizCardClient() {
  const [pin,setPin] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const data = useQuizNotice()
  const eventId = data && data.status !== 'none' ? data.eventId : null
  const status = data?.status
  useEffect(() => {
    const focus = () => {
      if (status === 'open' && window.location.hash === '#' + QUIZ_CARD_ID) {
        input.current?.scrollIntoView({ block: 'center' }); input.current?.focus({ preventScroll: true })
      }
    }
    focus(); window.addEventListener('hashchange',focus)
    return () => window.removeEventListener('hashchange',focus)
  },[eventId,status])
  if (!data || (data.status === 'none' && !data.staff)) return null
  const title = data.status === 'none' ? data.staff?.title : data.title
  return <section id={QUIZ_CARD_ID} className="grid gap-3 rounded-2xl border border-student-border bg-student-surface p-5 scroll-mt-6" aria-labelledby="orientation-card-title" data-orientation-card>
    <div className="min-w-0">
      {data.status === 'open' && <p className="mb-1 text-sm font-bold text-student-link">Open now</p>}
      <h2 id="orientation-card-title" className="break-words text-xl font-extrabold leading-tight text-student-primary">{title}</h2>
      {data.status === 'open' && <p className="mt-2 text-[15px] leading-relaxed text-student-text-secondary">15 questions. Get the PIN from the MC.</p>}
    </div>
    <div className="grid min-w-0 gap-3">
      {data.status === 'open' && <form className="grid gap-3 tablet:grid-cols-[auto_auto] tablet:justify-start tablet:items-end" onSubmit={event => {
        event.preventDefault(); window.location.assign('/orientation#pin=' + pin)
      }}><label className="grid gap-2 text-sm font-semibold">Game PIN<input id="orientation-quiz-pin" ref={input} className={`${quizInput} ${PIN_WIDTH} !min-h-[52px] !text-[22px] font-extrabold tracking-[.16em]`} value={pin} inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoComplete="off" onChange={event => setPin(event.target.value.replace(/\D/g,''))} /></label>
        <button className={quizButton+' !min-h-[52px] !rounded-xl !text-[17px] !font-extrabold'}>Join quiz</button></form>}
      {data.status === 'joined' && <Link className={quizButton} prefetch={false} href={'/orientation/' + data.eventId}>{data.phase === 'ended' ? 'See your result' : 'Open quiz'}</Link>}
      {data.staff && <PrizeCollectionDialog key={data.staff.eventId} event={{ id: data.staff.eventId,title: data.staff.title }} />}
    </div>
  </section>
}
