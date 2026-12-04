'use client'
import { useEffect, useRef } from 'react'
import Link from 'next/link'
import type { EventCommand, Room } from '@/lib/orientation/contract'
import { ANSWER_REVEAL_MS, DEPARTMENT_MS, PODIUM_STEP_MS } from '@/lib/orientation/contract'
import { eventStage, nextControl, spaceCanAdvance, stageLabel } from '@/lib/orientation/event-flow'
import { quizButton, quizSecondary } from './parts'

/** The same operator bar works on the host and the presentation; Space can only request Next. */
export function EventConsole({ room,now,disabled,pending,notice,onCommand,compact=false,finalizeBlocked=false,switchesAvailable=true }: {
  room: Room; now: number; disabled: boolean; pending: boolean; notice: string
  onCommand: (action: EventCommand) => void; compact?: boolean; finalizeBlocked?: boolean; switchesAvailable?: boolean
}) {
  const latest=useRef({ room,now,disabled,pending,onCommand })
  latest.current={ room,now,disabled,pending,onCommand }
  useEffect(()=>{
    const press=(event: KeyboardEvent)=>{
      if (event.code!=='Space') return
      const target=event.target instanceof HTMLElement?event.target:null
      const editing=Boolean(target?.closest('input,textarea,select,[contenteditable],[role="dialog"]'))
      if (editing) return
      event.preventDefault()
      // Suppress native Space clicks on Start, End, Draw, switches and disclosure controls.
      if(target?.closest('button,a,summary') && !target.closest('[data-orientation-next]')) return
      const value=latest.current
      if (!value.disabled && !value.pending && spaceCanAdvance(value.room,value.now,event.repeat,editing)) value.onCommand('next')
    }
    window.addEventListener('keydown',press)
    return ()=>window.removeEventListener('keydown',press)
  },[])
  const control=nextControl(room,now), stage=eventStage(room,now), q=room.question
  let deadline: number|null=null
  if (stage==='start' && room.startsAt) deadline=Date.parse(room.startsAt)
  else if (stage==='ready' && q) deadline=Date.parse(q.opensAt)
  else if (stage==='answering' && q) deadline=Date.parse(q.closesAt)
  else if (stage==='answer' && q && now<Date.parse(q.closesAt)+ANSWER_REVEAL_MS) deadline=Date.parse(q.closesAt)+ANSWER_REVEAL_MS
  else if (room.finalizedAt && ['third','second','first','departments'].includes(stage)) {
    const offset=stage==='third'?PODIUM_STEP_MS:stage==='second'?PODIUM_STEP_MS*2:stage==='first'?PODIUM_STEP_MS*3:PODIUM_STEP_MS*3+DEPARTMENT_MS
    deadline=Date.parse(room.finalizedAt)+offset
  }
  function click() {
    if (disabled || pending || control.disabled || !control.action) return
    const action=control.action
    if (action==='start' && !window.confirm(`Start the quiz with ${room.joined} players?`)) return
    if (action==='end' && !window.confirm('End the quiz and freeze the results?')) return
    if (action==='draw' && !window.confirm('Draw for the tied positions and prizes? This draw can only happen once.')) return
    onCommand(action)
  }
  return <section className={compact?'orientation-console orientation-console-compact':'orientation-console'} aria-label="Quiz controls">
    <div className="orientation-console-status"><strong>{stageLabel(room,now)}</strong>
      {deadline!==null && <span role="timer">{Math.ceil(Math.max(0,deadline-now)/1000)} s</span>}
      {q && room.phase==='live' && <span>{q.answered} of {q.players} answered</span>}<span>{room.joined} joined</span>
    </div>
    <div className="orientation-console-actions">
      <button className={quizButton} data-orientation-next={control.action==='next'||undefined} disabled={disabled || pending || control.disabled || (finalizeBlocked && (control.action==='start'||control.action==='end'))} onClick={click}>{pending?'Working…':control.label}</button>
      <button className={quizSecondary} aria-pressed={room.bigScreen} disabled={disabled || pending || !switchesAvailable} onClick={()=>onCommand(room.bigScreen?'big-screen-off':'big-screen-on')}>Big screen: {room.bigScreen?'On':'Off'}</button>
      <button className={quizSecondary} aria-pressed={room.sound} disabled={disabled || pending || !switchesAvailable} onClick={()=>onCommand(room.sound?'sound-off':'sound-on')}>Sound: {room.sound?'On':'Off'}</button>
      {!compact && <Link className={quizSecondary} href={'/orientation/screen?event='+room.eventId} target="_blank" rel="noopener">Open presentation</Link>}
    </div>
    {notice && <p role="status">{notice}</p>}
  </section>
}
