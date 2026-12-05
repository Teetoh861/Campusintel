'use client'
import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { EventCommand, HostState, Room } from '@/lib/orientation/contract'
import { EventConsole } from './EventConsole'
import { PresentationView } from './PresentationView'
import { RoomPhonePreview } from './RoomPhonePreview'
import { useMCPanel } from './useMCPanel'
import { quizSecondary } from './parts'

/** Keep the operator's main action fixed while each view follows the same room clock. */
export function OperatorPlay({ data, room, now, sentAt, receivedAt, pending, disabled, notice, finalizeBlocked, origin, onCommand, tools }: {
  data: HostState; room: Room; now: number; pending: boolean; disabled: boolean; notice: string
  finalizeBlocked: boolean; origin: string; onCommand: (action: EventCommand) => void; tools: ReactNode
  sentAt: number | null; receivedAt: number | null
}) {
  const [mcPanel, toggleMCPanel] = useMCPanel()
  const roomView = { ...room, top: room.top.map(row => ({ ...row, isMe: false })) }
  return <div className="orientation-operator" data-student-app data-orientation-game data-mc-panel={mcPanel ? 'on' : 'off'}>
    <header className="orientation-operator-header"><div><p>Orientation quiz host</p><h1>{room.title}</h1></div>
      <div className="orientation-operator-pin"><span>Game PIN</span><strong>{room.pin ?? '—'}</strong></div>
      <div className="orientation-operator-options"><button className={quizSecondary} aria-pressed={mcPanel} onClick={toggleMCPanel}>MC panel: {mcPanel ? 'On' : 'Off'}</button>
        <Dialog><DialogTrigger asChild><button className={quizSecondary}>Quiz setup and results</button></DialogTrigger>
          <DialogContent aria-describedby={undefined} className="orientation-operator-dialog max-h-[85dvh] max-w-4xl overflow-y-auto motion-reduce:animate-none motion-reduce:transition-none"><DialogHeader><DialogTitle>Quiz setup and results</DialogTitle></DialogHeader>{tools}</DialogContent>
        </Dialog>
      </div>
    </header>
    <div className="orientation-operator-grid">
      <section className="orientation-operator-controls" aria-label="Operator controls"><EventConsole room={room} now={now} disabled={disabled} pending={pending} notice={notice}
        finalizeBlocked={finalizeBlocked} switchesAvailable={Boolean(data.room)} onCommand={onCommand} /></section>
      {mcPanel && <section className="orientation-mc-panel" aria-label="MC panel"><h2>MC panel</h2><div className="orientation-mc-panel-body"><PresentationView room={roomView} now={now} joinUrl={origin + '/orientation'} /></div></section>}
      <section className="orientation-operator-preview" aria-label="Phone preview"><h2>Phone preview</h2><div className="orientation-operator-phone"><RoomPhonePreview room={roomView} now={now} sentAt={sentAt} receivedAt={receivedAt} /></div></section>
    </div>
  </div>
}
