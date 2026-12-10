'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Users } from 'lucide-react'
import { playerPollInterval, MESSAGES, ORIENTATION_PATH, playerStateSchema, QUESTION_COUNT } from '@/lib/orientation/contract'
import type { PlayerState, Rating } from '@/lib/orientation/contract'
import { quizRequest, QuizRequestError } from '@/lib/orientation/client'
import { optionLetter } from '@/lib/orientation/clock'
import type { QuestionClock } from '@/lib/orientation/question-clock'
import { questionSample, updateQuestionClock } from '@/lib/orientation/question-clock'
import { useQuizPoll } from './useQuizPoll'
import { EventPhone } from './EventPhone'
import { useKeepAwake } from './useKeepAwake'
import { usePhoneSound } from './usePhoneSound'
import { JoinQuiz } from './JoinQuiz'
import { PhoneQuestion, LegacyCountdown } from './PhoneQuestion'
import { Leaders, Claim, SignedOut, quizButton, quizSecondary } from './parts'

/** Phone-complete game. Only validated private projections are adopted; receipts stay bound to their round. */
export function OrientationPhone({ initial, eventId: initialEvent, token }: { initial: PlayerState | null; eventId: string | null; token: string }) {
  const [eventId,setEventId] = useState(initialEvent)
  const [pending,setPending] = useState(false), [notice,setNotice] = useState('')
  const [authLost,setAuthLost] = useState(false)
  const [receipt,setReceipt] = useState<{ questionId: string; option: number } | null>(null)
  const [choice,setChoice] = useState<{ questionId: string; option: number; uncertain: boolean } | null>(null)
  const lock = useRef(false)
  // A refused join stays on screen: polls don't check the department, so they would bring the PIN form back.
  const [refused,setRefused] = useState<Extract<PlayerState,{ status: 'ineligible' }> | null>(null)
  const pollInterval = useCallback((data: PlayerState | null) => refused ? null : playerPollInterval(data),[refused])
  const path = '/api/orientation' + (eventId ? '?event=' + eventId : '')
  const poll = useQuizPoll(initial,playerStateSchema,path,pollInterval)
  // This phone's own open and close for the current question, updated once per reply. A reply can only tighten them before
  // the question opens here, so ordinary polls never move the countdown. With no measured exchange (the first render, or a
  // page that was hidden, whose monotonic clock may have paused) the next reply starts the clock again.
  const clockRef = useRef<QuestionClock | null>(null)
  const clock = useMemo(() => {
    if (poll.receivedAt === null) return clockRef.current = null
    const sample = poll.data?.status === 'ok' ? questionSample(poll.data.room,poll.sentAt,poll.receivedAt) : null
    if (sample) clockRef.current = updateQuestionClock(clockRef.current,sample,performance.now())
    return clockRef.current
  },[poll.data,poll.sentAt,poll.receivedAt])
  useKeepAwake(poll.data?.status==='ok' && (poll.data.phase==='live'||poll.data.phase==='ended'))
  const currentQuestion = poll.data?.status === 'ok' ? poll.data.question?.id : null
  const current = useRef(currentQuestion); current.current = currentQuestion
  const soundQuestion = poll.data?.status === 'ok' ? poll.data.question : null
  const soundSelected = soundQuestion ? receipt?.questionId === soundQuestion.id ? receipt.option : soundQuestion.selected : null
  const sound = usePhoneSound(poll.data,poll.receivedAt,clock,soundSelected,Boolean(choice && choice.questionId===currentQuestion))
  useEffect(() => { setNotice(''); setChoice(null); setReceipt(null) },[currentQuestion])
  const join = useCallback(async (pin: string, firstName: string, surname: string) => {
    if (lock.current) return
    void sound.unlock()
    lock.current = true; setPending(true); setNotice('')
    const sentAt = performance.now()
    try {
      const value = await quizRequest('/api/orientation',{ action: 'join',pin,firstName,surname },token)
      const parsed = playerStateSchema.safeParse(value)
      if (parsed.success && (parsed.data.status === 'inactive' || parsed.data.status === 'ineligible')) {
        if (parsed.data.status === 'ineligible') setRefused(parsed.data)
        poll.adopt(parsed.data,sentAt)
      }
      else if (parsed.success && parsed.data.status === 'ok') {
        setEventId(parsed.data.eventId); poll.adopt(parsed.data,sentAt)
        window.history.replaceState(window.history.state,'',ORIENTATION_PATH + '/' + parsed.data.eventId)
        try { sessionStorage.removeItem('orientation-pin') } catch { /* Storage is optional. */ }
      } else setNotice(value && typeof value === 'object' && 'status' in value && typeof value.status === 'string' ? MESSAGES[value.status] ?? 'We couldn’t join the quiz. Try again.' : 'We couldn’t join the quiz. Try again.')
    } catch (failure) { if (failure instanceof QuizRequestError && failure.signedOut) setAuthLost(true); else setNotice('We couldn’t join the quiz. Try again.') }
    finally { lock.current = false; setPending(false) }
  },[token,poll.adopt,sound.unlock])
  async function answer(option: number) {
    if (lock.current || poll.data?.status !== 'ok' || !poll.data.question) return
    const q = poll.data.question, nextOption = option < 0 ? choice?.option : option
    if (nextOption === undefined) return
    lock.current = true; setPending(true); setNotice(''); setChoice({ questionId: q.id,option: nextOption,uncertain: false })
    try {
      const value = await quizRequest('/api/orientation',{ action: 'answer',eventId: poll.data.eventId,questionId: q.id,option: nextOption },token)
      if (current.current !== q.id) return
      if (value && typeof value === 'object' && 'status' in value && value.status === 'locked' && 'selected' in value && typeof value.selected === 'number') {
        setReceipt({ questionId: q.id,option: value.selected }); setChoice(null)
      } else { setChoice(null); setNotice('Time’s up.') }
    } catch (failure) {
      if (failure instanceof QuizRequestError && failure.signedOut) setAuthLost(true)
      else if (current.current === q.id) setChoice({ questionId: q.id,option: nextOption,uncertain: true })
    // No extra poll: the receipt shows at once and the next regular poll carries the answer.
    } finally { lock.current = false; setPending(false) }
  }
  async function rate(rating: Rating) {
    if(lock.current || poll.data?.status!=='ok') return
    lock.current=true; setPending(true); setNotice('')
    const sentAt=performance.now()
    try {
      const value=await quizRequest('/api/orientation',{action:'rate',eventId:poll.data.eventId,rating},token)
      const parsed=playerStateSchema.safeParse(value)
      if(parsed.success) poll.adopt(parsed.data,sentAt)
      else setNotice('Your rating could not be updated. Try again.')
    } catch { setNotice('Your rating could not be confirmed. Try again.') }
    finally { lock.current=false; setPending(false) }
  }
  if (authLost || poll.signedOut) return <SignedOut />
  const data = refused ?? poll.data
  if (data === null) return <div className="grid gap-4"><p role="status">{poll.error || 'Loading the quiz…'}</p><button className={quizButton} onClick={poll.refresh}>Try again</button></div>
  if (data.status === 'ineligible') return <div className="grid gap-4"><h1 className="text-2xl font-bold">{data.department ? `This quiz is for ${data.department} students.` : 'This quiz is for 100 and 200 level students.'}</h1><Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link></div>
  if (data.status === 'inactive') return <div className="grid gap-4"><h1 className="text-2xl font-bold">The quiz isn’t open</h1><Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link></div>
  if (data.status === 'join') return <JoinQuiz firstName={data.firstName} pending={pending} error={notice || poll.error} onJoin={(...args) => { void join(...args) }} />
  const q = data.question
  const selected = q ? receipt?.questionId === q.id ? receipt.option : q.selected : null
  const result = q && q.correct !== null
  if(data.room) return <EventPhone data={data} receivedAt={poll.receivedAt} clock={clock} selected={selected} choice={choice?.questionId===q?.id?choice?.option:null} pending={pending || Boolean(choice && q && choice.questionId===q.id && !choice.uncertain)} uncertain={Boolean(choice?.questionId===q?.id && choice?.uncertain)} disconnected={Boolean(poll.error)} notice={notice} onAnswer={option=>{ void answer(option) }} onRate={rating=>{ void rate(rating) }} sound={sound} />
  return <div className="grid gap-6">
    {poll.error && <p role="status" className="rounded-ci-btn border border-student-border bg-student-brand-surface p-3">{poll.error}</p>}
    {data.kind === 'practice' && <p className="text-sm font-semibold text-student-text-secondary">Practice quiz</p>}
    {data.phase === 'ended' || data.phase === 'off' ? <>
      <h1 className="text-2xl font-bold">{data.phase === 'off' ? 'The quiz has ended' : 'Your final position'}</h1>
      <p className="text-xl font-semibold">{data.me.claimCode ? `${data.me.score} correct` : `Position ${data.me.position} · ${data.me.score} correct`}</p>
      {data.drawPending && <p role="status">The host is drawing for the prizes.</p>}
      <Claim me={data.me} /><Leaders rows={data.top} />
      <Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link>
    </> : data.phase === 'live' && !q ? <LegacyCountdown startsAt={data.startsAt} serverNow={data.serverNow} receivedAt={poll.receivedAt} /> : data.phase === 'lobby' || !q ? <>
      <h1 className="text-2xl font-bold">You’re in</h1><p className="break-words text-lg font-semibold">{data.me.name}</p>
      <p>Waiting for the host.</p><p className="flex items-center gap-2 text-student-text-secondary"><Users size={20} aria-hidden="true" />{data.joined} joined</p>
    </> : result ? <>
      <p className="font-semibold text-student-text-secondary">Question {q.number} of {QUESTION_COUNT}</p>
      <h1 className="text-2xl font-bold">{q.gotIt ? 'Correct' : q.selected === null ? 'No answer' : 'Not this time'}</h1>
      <p className="break-words text-lg font-semibold">{optionLetter(q.correct!)}. {q.options[q.correct!]}</p>
      <p className="text-lg">{data.me.score} correct · Position {data.me.position}</p>
      <Leaders rows={data.top} /><p className="text-student-text-secondary">Waiting for the host.</p>
    </> : <PhoneQuestion key={q.id} question={q} serverNow={data.serverNow} sentAt={poll.sentAt} receivedAt={poll.receivedAt} selected={selected}
      busy={pending || (choice?.questionId === q.id && !choice.uncertain)} uncertain={choice?.questionId === q.id && choice.uncertain}
      disconnected={Boolean(poll.error)} onAnswer={option => { void answer(option) }} />}
    {notice && data.status === 'ok' && !result && <p role="status">{notice}</p>}
  </div>
}
