'use client'
import { useEffect, useRef } from 'react'
import type { EventCommand, Room } from '@/lib/orientation/contract'
import { DEPARTMENT_MS, PODIUM_STEP_MS, WINNERS_PAGE_MS } from '@/lib/orientation/contract'
import { eventStage, nextControl, nextUnlockAt, spaceCanAdvance } from '@/lib/orientation/event-flow'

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
  const control=nextControl(room,now), stage=eventStage(room,now), q=room.question, unlockAt=nextUnlockAt(room)
  let deadline: number|null=null
  if (stage==='start' && room.startsAt) deadline=Date.parse(room.startsAt)
  else if (stage==='ready' && q) deadline=Date.parse(q.opensAt)
  else if (stage==='answering' && q) deadline=Date.parse(q.closesAt)
  // The large timer and the main button count down to the same unlock, through the answer and its display hold.
  else if (unlockAt!==null && now<unlockAt && ['answer','facts','top','final-top'].includes(stage)) deadline=unlockAt
  else if (room.finalizedAt && ['third','second','first','departments','winners'].includes(stage)) {
    const offset=stage==='third'?PODIUM_STEP_MS:stage==='second'?PODIUM_STEP_MS*2:stage==='first'?PODIUM_STEP_MS*3:stage==='departments'?PODIUM_STEP_MS*3+DEPARTMENT_MS:PODIUM_STEP_MS*3+DEPARTMENT_MS+WINNERS_PAGE_MS
    deadline=Date.parse(room.finalizedAt)+offset
  }
  function click() {
    if (disabled || pending || control.disabled || !control.action) return
    const action=control.action
    onCommand(action)
  }
  const blocked=disabled || pending || control.disabled || (finalizeBlocked && (control.action==='start'||control.action==='end'))
  return {control,stage,deadline,unlockAt,blocked,click}
}
