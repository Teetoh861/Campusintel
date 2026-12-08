'use client'
import { useEffect, useRef } from 'react'
import type { EventCommand, Room } from '@/lib/orientation/contract'
import { ANSWER_REVEAL_MS } from '@/lib/orientation/contract'
import { eventStage, finaleAt, nextControl, nextUnlockAt, pageAfter, spaceCanAdvance, timeline } from '@/lib/orientation/event-flow'

/** One command gate and Space handler shared by the host and the retained presentation route. */
export function useEventControls({room,now,disabled,pending,onCommand,finalizeBlocked=false}: {
  room: Room; now: number; disabled: boolean; pending: boolean; onCommand: (action: EventCommand)=>void; finalizeBlocked?: boolean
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
  const control=nextControl(room,now), stage=eventStage(room,now), t=timeline(room), unlockAt=nextUnlockAt(room)
  // The large timer counts down what the phones show now: the start countdown, Get ready, the question, the answer on it,
  // then the page after it until Next unlocks (the answer itself when no page follows), and each finale page.
  let deadline: number|null=null
  if (stage==='start') deadline=t.startsAt
  else if (stage==='ready') deadline=t.opensAt
  else if (stage==='answering') deadline=t.closesAt
  else if (stage==='answer' && room.question && pageAfter(room.question.number)===null) deadline=unlockAt
  else if (stage==='answer' && t.closesAt!==null) deadline=t.closesAt+ANSWER_REVEAL_MS
  else if (stage==='stats' || stage==='top' || stage==='final-top') deadline=unlockAt
  else if (room.phase==='ended' && !room.drawPending && t.finalizedAt!==null) deadline=finaleAt(room,now).endsAt
  if (deadline!==null && deadline<=now) deadline=null
  function click() {
    if (disabled || pending || control.disabled || !control.action) return
    const action=control.action
    onCommand(action)
  }
  const blocked=disabled || pending || control.disabled || (finalizeBlocked && (control.action==='start'||control.action==='end'))
  return {control,stage,deadline,unlockAt,blocked,click}
}
