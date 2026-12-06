'use client'
import { useEffect, useState } from 'react'
import type { Question } from '@/lib/orientation/contract'
import { quizRemaining } from '@/lib/orientation/clock'
import { QuestionTiles } from './QuestionTiles'
import { quizSecondary } from './parts'
const LONG_PROMPT_CHARACTERS = 180
/** Mark the existing tiles after the close; a receipt always belongs to this question. */
export function EventQuestion({ q,serverNow,sentAt,receivedAt,selected,choice=null,busy,uncertain,disconnected,onAnswer,compact=false }: {
  q: Question; serverNow: string; sentAt: number|null; receivedAt: number|null; selected: number|null
  choice?: number|null; busy: boolean; uncertain: boolean; disconnected: boolean; onAnswer: (option: number)=>void; compact?: boolean
}) {
  const [tick,setTick]=useState<number|null>(null)
  useEffect(()=>{ const update=()=>setTick(performance.now()); update(); const timer=setInterval(update,100); return ()=>clearInterval(timer) },[])
  const synced=sentAt!==null && receivedAt!==null && tick!==null
  const ready=synced?quizRemaining(serverNow,q.opensAt,receivedAt,tick):null
  const remaining=synced?quizRemaining(serverNow,q.closesAt,sentAt,tick):null
  const marked=q.correct!==null && Date.parse(serverNow)>=Date.parse(q.closesAt)
  const preparing=ready!==null && ready>0
  const open=ready===0 && remaining!==null && remaining>0 && !marked
  return <section className="orientation-phone-question" aria-label={q.number===15?'Final question':`Question ${q.number}`}>
    {marked && <h1 className="text-2xl font-bold">{selected===q.correct?'Correct':selected===null?'No answer':'Not this time'}</h1>}
    {!compact && <h2 data-length={q.prompt.length>LONG_PROMPT_CHARACTERS?'long':undefined}>{q.prompt}</h2>}
    {preparing && !marked?<p className="text-xl font-semibold" role="status">Get ready</p>:<QuestionTiles options={q.options} correct={marked?q.correct:null} selected={selected??choice} confirmed={selected!==null} compact={compact}
      disabled={!open || disconnected || busy || uncertain || selected!==null} onAnswer={onAnswer} />}
    {!marked && <div className="orientation-answer-status">{selected!==null?<p role="status">The answer shows when time is up</p>
      :busy?<p role="status">Checking your answer…</p>:!synced?<p role="status">Checking the time…</p>:!preparing && !open?<p role="status">Time’s up.</p>:null}
      {open && selected===null && !busy && !uncertain && <p>Your first tap locks in your answer.</p>}
      {uncertain && selected===null && <p role="status">Your answer hasn’t been confirmed.</p>}
      {uncertain && selected===null && open && !disconnected && <button className={quizSecondary} onClick={()=>onAnswer(-1)}>Try this answer again</button>}
    </div>}
  </section>
}
