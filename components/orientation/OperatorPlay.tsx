'use client'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import Image from 'next/image'
import { CircleCheck, Mic, Settings2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { EventCommand, HostState, Room } from '@/lib/orientation/contract'
import { personalFinalVisible } from '@/lib/orientation/event-flow'
import { mcLine } from '@/lib/orientation/mc-line'
import { EventMainAction } from './EventMainAction'
import { HostCollection } from './HostCollection'
import { OnPhonesNow } from './OnPhonesNow'
import { OperatorProgress } from './OperatorProgress'
import { OperatorSwitches } from './OperatorSwitches'
import { useEventControls } from './useEventControls'
import { useMCLine } from './useMCLine'
import { quizSecondary } from './parts'

/** One coordinated host screen in every selected phase, with setup and results behind one dialog. */
export function OperatorPlay({ data, room, now, token, pending, disabled, notice, finalizeBlocked, finishing = null, origin, onCommand, tools, newQuiz = null }: {
  data: HostState; room: Room; now: number; token: string; pending: boolean; disabled: boolean; notice: string
  finalizeBlocked: boolean; finishing?: 'auto' | 'stuck' | null; origin: string; onCommand: (action: EventCommand) => void; tools: ReactNode
  /** Creating the next quiz: the main content once this one is switched off. */
  newQuiz?: ReactNode
}) {
  const [mc, toggleMC] = useMCLine(), [setupOpen, setSetupOpen] = useState(false)
  // Prize collection for a switched-off quiz, opened from its start screen for winners who come late. `open: false`
  // marks the way back, so focus returns to the button that opened it.
  const [late, setLate] = useState<{ eventId: string; open: boolean } | null>(null)
  const controls = useEventControls({room,now,disabled,pending,onCommand,finalizeBlocked})
  // The host is not a player: no row is theirs. Rebuilt once per reply, not on every render.
  const roomView = useMemo(() => ({ ...room, top: room.top.map(row => ({ ...row, isMe: false })) }), [room])
  const joinAddress = origin.replace(/^https?:\/\//, '') + '/orientation'
  // A switched-off quiz is finished for good: its screen starts the next quiz, with its prize collection on request.
  const off = room.phase === 'off', hasWinners = Boolean(data.winners?.length)
  const lateHere = late?.eventId === room.eventId ? late : null
  // Once the finale has played, the main area of an ended quiz is prize collection.
  const collecting = off ? hasWinners && lateHere?.open === true
    : room.phase === 'ended' && Boolean(room.finalizedAt) && personalFinalVisible(room, now)
  const line = collecting || off ? null : mcLine(roomView, now, joinAddress)
  const switches = <OperatorSwitches room={room} resetAllowed={data.resetAllowed} disabled={disabled || pending || !data.room} mc={mc} toggleMC={toggleMC} onCommand={onCommand} />
  const spareCount = room.phase === 'draft' ? data.questions?.filter(q=>q.spare).length ?? 0 : 0
  const setupRows = room.phase === 'draft' ? [
    {label:`${data.questions?.filter(q=>!q.spare).length ?? 0} questions and ${spareCount} ${spareCount === 1 ? 'spare' : 'spares'}`,action:'View'},
    {label:`${data.prizes?.length ?? 0} prizes set`,action:'Edit'},
    {label:`${data.staff?.length ?? 0} staff can collect prizes`,action:'Edit'},
  ] : []
  return <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
    <div className="orientation-operator" data-student-app data-orientation-game>
      <header className="orientation-operator-header">
        <div className="orientation-operator-brand"><Image src="/brand/campusintell-mark.png" width={28} height={28} alt="" /><strong>CampusIntell</strong></div>
        <span className="orientation-operator-title">Orientation quiz host</span>
        {room.phase !== 'draft' && !off && !collecting && room.pin && <div className="orientation-operator-pin"><span>Game PIN</span><strong>{room.pin}</strong></div>}
        <DialogTrigger asChild><button className={quizSecondary}><Settings2 aria-hidden="true" />Quiz setup and results</button></DialogTrigger>
      </header>
      {room.phase === 'draft' ? <main className="orientation-operator-setup">
        <div><p>{room.kind === 'official' ? 'Official quiz' : 'Practice quiz'} · Ready to open</p><h1>{room.title}</h1></div>
        <div className="orientation-before-open"><h2>Before you open</h2>{setupRows.map(row=><div className="orientation-setup-row" key={row.label}>
          <CircleCheck aria-hidden="true" /><span>{row.label}</span><button className="orientation-text-button" onClick={()=>setSetupOpen(true)}>{row.action}</button>
        </div>)}{switches}</div>
        <EventMainAction room={room} pending={pending} controls={controls} label="Open lobby" />
        <p>Students can join once the lobby opens. Nothing starts until you press Start quiz.</p>
        {notice && <p role="status">{notice}</p>}
      </main> : collecting ? <HostCollection data={data} room={room} token={token} disabled={disabled} notice={notice} onCommand={onCommand}
          onBack={off ? () => setLate({ eventId: room.eventId, open: false }) : undefined} />
        : off ? <main className="orientation-operator-start">
          {newQuiz}
          <div className="orientation-last-quiz"><p><strong>{room.title}</strong> · Switched off</p>
            {hasWinners && <button className={quizSecondary} autoFocus={lateHere?.open === false} onClick={() => setLate({ eventId: room.eventId, open: true })}>Prize collection</button>}
          </div>
          {notice && <p className="orientation-operator-notice" role="status">{notice}</p>}
        </main>
        : <main className="orientation-operator-main">
          {mc && line && <section className="orientation-mc-line" key={`${room.question?.id}:${controls.stage}`} aria-label="MC line"><h2><Mic aria-hidden="true" />MC line</h2><p>{line}</p></section>}
          <div className="orientation-operator-grid">
            <div className="orientation-operator-content"><OnPhonesNow room={roomView} now={now} origin={origin} joinAddress={joinAddress} /></div>
            <div className="orientation-operator-controls"><OperatorProgress room={room} now={now} pending={pending} controls={controls} finishing={finishing} finalizeBlocked={finalizeBlocked} />{switches}
              {notice && <p className="orientation-operator-notice" role="status">{notice}</p>}
            </div>
          </div>
        </main>}
    </div>
    <DialogContent aria-describedby={undefined} className="orientation-operator-dialog max-h-[85dvh] max-w-4xl overflow-y-auto motion-reduce:animate-none motion-reduce:transition-none">
      <DialogHeader><DialogTitle>Quiz setup and results</DialogTitle></DialogHeader>{tools}
    </DialogContent>
  </Dialog>
}
