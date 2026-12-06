'use client'
import Link from 'next/link'
import type { EventCommand, Room } from '@/lib/orientation/contract'
import { stageLabel } from '@/lib/orientation/event-flow'
import { quizSecondary } from './parts'
import { EventMainAction } from './EventMainAction'
import { useEventControls } from './useEventControls'

/** The same operator bar works on the host and the presentation; Space can only request Next. */
export function EventConsole({ room,now,disabled,pending,notice,onCommand,compact=false,finalizeBlocked=false,switchesAvailable=true }: {
  room: Room; now: number; disabled: boolean; pending: boolean; notice: string
  onCommand: (action: EventCommand) => void; compact?: boolean; finalizeBlocked?: boolean; switchesAvailable?: boolean
}) {
  const controls=useEventControls({room,now,disabled,pending,onCommand,finalizeBlocked})
  const {stage,unlockAt}=controls, q=room.question
  // The bar's timer counts to the same unlock as its button through the answer and the page after it.
  const held=stage==='answer'||stage==='stats'||stage==='top'||stage==='final-top'
  const deadline=held?unlockAt!==null && unlockAt>now?unlockAt:null:controls.deadline
  return <section className={compact?'orientation-console orientation-console-compact':'orientation-console'} aria-label="Quiz controls">
    <div className="orientation-console-status"><strong>{stageLabel(room,now)}</strong>
      {deadline!==null && <span role="timer">{Math.ceil(Math.max(0,deadline-now)/1000)} s</span>}
      {q && room.phase==='live' && <span>{q.answered} of {q.players} answered</span>}<span>{room.joined} joined</span>
    </div>
    <div className="orientation-console-actions">
      <EventMainAction room={room} pending={pending} controls={controls} />
      <button className={quizSecondary} aria-pressed={room.bigScreen} disabled={disabled || pending || !switchesAvailable} onClick={()=>onCommand(room.bigScreen?'big-screen-off':'big-screen-on')}>Big screen: {room.bigScreen?'On':'Off'}</button>
      <button className={quizSecondary} aria-pressed={room.sound} disabled={disabled || pending || !switchesAvailable} onClick={()=>onCommand(room.sound?'sound-off':'sound-on')}>Sound: {room.sound?'On':'Off'}</button>
      {!compact && <Link className={quizSecondary} href={'/orientation/screen?event='+room.eventId} target="_blank" rel="noopener">Open presentation</Link>}
    </div>
    {notice && <p role="status">{notice}</p>}
  </section>
}
