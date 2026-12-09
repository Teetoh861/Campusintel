'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { QUESTION_COUNT, QUIZ_CARD_ID } from '@/lib/orientation/contract'
import { useQuizNotice } from './QuizNoticeProvider'
import { PrizeCollectionDialog } from './PrizeCollectionDialog'
import { quizButton, quizInput } from './parts'

// Six tabular digits, padding and border; phones retain a full-width field.
const PIN_WIDTH = 'tabular-nums tablet:w-[calc(6ch+4rem)]'
// The card's one action, as the approved card design draws it: Join quiz, or Open quiz once joined.
const CARD_ACTION = quizButton + ' !min-h-[52px] !rounded-xl !text-[17px] !font-extrabold'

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
    <div className="grid min-w-0 gap-3">
      {data.status === 'open' && <p className="text-sm font-bold text-student-primary">Open now</p>}
      <h2 id="orientation-card-title" className="break-words text-[22px] font-extrabold leading-[1.2] tracking-[-0.02em] text-student-primary">{title}</h2>
      {data.status === 'open' && <p className="text-[15px] leading-[1.45] text-student-text-secondary">{`${QUESTION_COUNT} questions. Get the PIN from the MC.`}</p>}
    </div>
    <div className="grid min-w-0 gap-3">
      {data.status === 'open' && <form className="grid gap-3 tablet:grid-cols-[auto_auto] tablet:justify-start tablet:items-end" onSubmit={event => {
        event.preventDefault(); window.location.assign('/orientation#pin=' + pin)
      }}><label className="mt-1 grid gap-1.5 text-sm font-bold">Game PIN<input id="orientation-quiz-pin" ref={input} className={`${quizInput} ${PIN_WIDTH} !min-h-[52px] !px-3.5 !text-[22px] font-extrabold tracking-[.16em]`} value={pin} inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoComplete="off" onChange={event => setPin(event.target.value.replace(/\D/g,''))} /></label>
        <button className={CARD_ACTION}>Join quiz</button></form>}
      {data.status === 'joined' && <Link className={CARD_ACTION + ' tablet:w-auto tablet:justify-self-start'} prefetch={false} href={'/orientation/' + data.eventId}>{data.phase === 'ended' ? 'See your result' : 'Open quiz'}</Link>}
      {data.staff && <PrizeCollectionDialog key={data.staff.eventId} event={{ id: data.staff.eventId,title: data.staff.title }} />}
    </div>
  </section>
}
