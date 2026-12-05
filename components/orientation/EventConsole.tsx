'use client'
import { useEffect, useRef } from 'react'
import Link from 'next/link'
import type { EventCommand, Room } from '@/lib/orientation/contract'
import { DEPARTMENT_MS, PODIUM_STEP_MS } from '@/lib/orientation/contract'
import { eventStage, nextControl, nextUnlockAt, spaceCanAdvance, stageLabel } from '@/lib/orientation/event-flow'
import { quizButton, quizSecondary } from './parts'
import { ConfirmAction } from './ConfirmAction'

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
      if (document.querySelector('[role="dialog"]')) { event.preventDefault(); return }
      event.preventDefault()
      // Suppress native Space clicks on Start, End, Draw, switches and disclosure controls.
      if(target?.closest('button,a,summary') && !target.closest('[data-orientation-next]')) return
      const value=latest.current
      if (!value.disabled && !value.pending && spaceCanAdvance(value.room,value.now,event.repeat,editing)) value.onCommand('next')
    }
    window.addEventListener('keydown',press)
    return ()=>window.removeEventListener('keydown',press)
  },[])
  const control=nextControl(room,now), stage=eventStage(room,now), q=room.question, unlockAt=nextUnlockAt(room)
  let deadline: number|null=null
  if (stage==='start' && room.startsAt) deadline=Date.parse(room.startsAt)
  else if (stage==='ready' && q) deadline=Date.parse(q.opensAt)
  else if (stage==='answering' && q) deadline=Date.parse(q.closesAt)
  // The large timer and the main button count down to the same unlock, through the answer and its display hold.
  else if (unlockAt!==null && now<unlockAt && ['answer','facts','top','final-top'].includes(stage)) deadline=unlockAt
  else if (room.finalizedAt && ['third','second','first','departments'].includes(stage)) {
    const offset=stage==='third'?PODIUM_STEP_MS:stage==='second'?PODIUM_STEP_MS*2:stage==='first'?PODIUM_STEP_MS*3:PODIUM_STEP_MS*3+DEPARTMENT_MS
    deadline=Date.parse(room.finalizedAt)+offset
  }
  function click() {
    if (disabled || pending || control.disabled || !control.action) return
    const action=control.action
    onCommand(action)
  }
  const blocked=disabled || pending || control.disabled || (finalizeBlocked && (control.action==='start'||control.action==='end'))
  const mainButton=<button className={quizButton} data-orientation-next={control.action==='next'||undefined} disabled={blocked} onClick={control.action==='start'||control.action==='end'||control.action==='draw'?undefined:click}>{pending?'Working…':control.label}</button>
  return <section className={compact?'orientation-console orientation-console-compact':'orientation-console'} aria-label="Quiz controls">
    <div className="orientation-console-status"><strong>{stageLabel(room,now)}</strong>
      {deadline!==null && <span role="timer">{Math.ceil(Math.max(0,deadline-now)/1000)} s</span>}
      {q && room.phase==='live' && <span>{q.answered} of {q.players} answered</span>}<span>{room.joined} joined</span>
    </div>
    <div className="orientation-console-actions">
      {control.action==='start'||control.action==='end'||control.action==='draw'
        ? <ConfirmAction key={`${room.eventId}:${q?.id}:${control.action}`} action={control.action} joined={room.joined} disabled={blocked} onConfirm={click}>{mainButton}</ConfirmAction>
        : mainButton}
      <button className={quizSecondary} aria-pressed={room.bigScreen} disabled={disabled || pending || !switchesAvailable} onClick={()=>onCommand(room.bigScreen?'big-screen-off':'big-screen-on')}>Big screen: {room.bigScreen?'On':'Off'}</button>
      <button className={quizSecondary} aria-pressed={room.sound} disabled={disabled || pending || !switchesAvailable} onClick={()=>onCommand(room.sound?'sound-off':'sound-on')}>Sound: {room.sound?'On':'Off'}</button>
      {!compact && <Link className={quizSecondary} href={'/orientation/screen?event='+room.eventId} target="_blank" rel="noopener">Open presentation</Link>}
    </div>
    {notice && <p role="status">{notice}</p>}
  </section>
}
