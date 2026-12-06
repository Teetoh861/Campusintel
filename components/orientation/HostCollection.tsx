'use client'
import { useState } from 'react'
import { CircleCheck, Clock3, Power } from 'lucide-react'
import type { EventCommand, HostState, Room } from '@/lib/orientation/contract'
import { ConfirmAction } from './ConfirmAction'
import { StaffCollection } from './StaffCollection'
import type { ClaimWinner } from './StaffCollection'
import { quizSecondary } from './parts'

/** After the finale the host's main area is prize collection, with the event's winners beside it. */
export function HostCollection({ data, room, token, disabled, notice, onCommand }: {
  data: HostState; room: Room; token: string; disabled: boolean; notice: string; onCommand: (action: EventCommand) => void
}) {
  const [checking, setChecking] = useState<ClaimWinner | null>(null)
  const winners = data.winners ?? [], collected = winners.filter(row => row.collectedAt).length
  return <main className="orientation-operator-grid" data-view="collection">
    <section className="orientation-collection" aria-labelledby="orientation-collection-title">
      <h2 id="orientation-collection-title">Prize collection</h2>
      <p>Type the code on the winner&apos;s phone.</p>
      <StaffCollection key={room.eventId} event={{ id: room.eventId, title: room.title }} token={token} onChecking={setChecking} />
    </section>
    <div className="orientation-operator-controls">
      <section className="orientation-collection-winners" aria-labelledby="orientation-winners-title">
        <div><h2 id="orientation-winners-title">Winners</h2><p>{collected} of {winners.length} collected</p></div>
        <ol>{winners.map(row => {
          const status = row.collectedAt ? 'collected' : checking && checking.position === row.position && checking.name === row.name ? 'checking' : 'waiting'
          return <li key={row.playerId}><span><b>{row.name}</b><span>{row.prize}</span></span>
            <span className="orientation-winner-status" data-status={status}>{status === 'collected' ? <CircleCheck aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
              {status === 'collected' ? 'Collected' : status === 'checking' ? 'Checking now' : 'Not yet'}</span>
          </li>
        })}</ol>
      </section>
      {(room.phase === 'ended' || data.resetAllowed) && <section className="orientation-collection-off">
        {room.phase === 'ended' && <><p>When everyone has collected, switch the quiz off.</p>
          <ConfirmAction action="off" finished disabled={disabled} onConfirm={() => onCommand('off')}>
            <button className={quizSecondary} disabled={disabled}><Power aria-hidden="true" />Switch off quiz</button>
          </ConfirmAction></>}
        {/* A practice run can be reset from here, as from the live controls. */}
        {data.resetAllowed && <ConfirmAction action="reset" disabled={disabled} onConfirm={() => onCommand('reset')}>
          <button className={quizSecondary} disabled={disabled}>Reset practice quiz</button>
        </ConfirmAction>}
      </section>}
      {notice && <p className="orientation-operator-notice" role="status">{notice}</p>}
    </div>
  </main>
}
