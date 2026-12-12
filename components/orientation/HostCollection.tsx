'use client'
import { useState } from 'react'
import { ChevronLeft, CircleCheck, Clock3, Power } from 'lucide-react'
import type { EventCommand, HostState, Room } from '@/lib/orientation/contract'
import { ConfirmAction } from './ConfirmAction'
import { StaffCollection } from './StaffCollection'
import type { ClaimWinner } from './StaffCollection'
import { quizSecondary } from './parts'

/**
 * After the finale the host's main area is prize collection, with the event's winners beside it. Once the quiz is
 * switched off the host opens it from the start screen for winners who come late, and `onBack` returns there.
 */
export function HostCollection({ data, room, token, disabled, notice, onCommand, onBack }: {
  data: HostState; room: Room; token: string; disabled: boolean; notice: string; onCommand: (action: EventCommand) => void
  onBack?: () => void
}) {
  const [checking, setChecking] = useState<ClaimWinner | null>(null)
  const winners = data.winners ?? [], collected = winners.filter(row => row.collectedAt).length
  // A switched-off quiz is finished for good: it is never reset, even where the site allows reset.
  const resetOffered = data.resetAllowed === true && room.phase !== 'off'
  return <main className="orientation-operator-grid" data-view="collection">
    {/* Focus lands here when the host opens collection, so the keyboard continues from this view. */}
    {onBack && <div className="orientation-collection-back"><button type="button" autoFocus onClick={onBack}><ChevronLeft aria-hidden="true" />Back to New quiz</button></div>}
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
      {(room.phase === 'ended' || resetOffered) && <section className="orientation-collection-off">
        {room.phase === 'ended' && <><p>When everyone has collected, switch the quiz off.</p>
          <ConfirmAction action="off" finished disabled={disabled} onConfirm={() => onCommand('off')}>
            <button className={quizSecondary} disabled={disabled}><Power aria-hidden="true" />Switch off quiz</button>
          </ConfirmAction></>}
        {/* An ended quiz can be reset from here, as from the live controls. */}
        {resetOffered && <ConfirmAction action="reset" disabled={disabled} onConfirm={() => onCommand('reset')}>
          <button className={quizSecondary} disabled={disabled}>Reset quiz</button>
        </ConfirmAction>}
      </section>}
      {notice && <p className="orientation-operator-notice" role="status">{notice}</p>}
    </div>
  </main>
}
