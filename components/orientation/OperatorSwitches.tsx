import { Power, SkipForward } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import type { EventCommand, Room } from '@/lib/orientation/contract'
import { ConfirmAction } from './ConfirmAction'
import { quizSecondary } from './parts'

/** Event sound and the local MC preference stay beside the existing confirmed recovery controls. */
export function OperatorSwitches({ room, resetAllowed = false, disabled, mc, toggleMC, onCommand }: {
  room: Room; resetAllowed?: boolean; disabled: boolean; mc: boolean; toggleMC: () => void; onCommand: (action: EventCommand) => void
}) {
  return <section className="orientation-operator-switches" aria-label="Host preferences">
    <div className="orientation-switch-row"><label htmlFor="orientation-phone-sound">Phone sound</label><span>{room.sound ? 'On' : 'Off'}</span>
      <Switch id="orientation-phone-sound" checked={room.sound} disabled={disabled} onCheckedChange={checked => onCommand(checked ? 'sound-on' : 'sound-off')} />
    </div>
    <div className="orientation-switch-row"><label htmlFor="orientation-mc-line">MC line</label><span>{mc ? 'On' : 'Off'}</span>
      <Switch id="orientation-mc-line" checked={mc} onCheckedChange={toggleMC} />
    </div>
    {room.phase === 'live' && <div className="orientation-recovery"><h2>If something goes wrong</h2><div>
      <ConfirmAction key={'skip-' + room.question?.id} action="skip" disabled={disabled} onConfirm={() => onCommand('skip')}>
        <button className={quizSecondary} disabled={disabled}><SkipForward aria-hidden="true" />Skip to a spare</button>
      </ConfirmAction>
      <ConfirmAction action="off" disabled={disabled} drawPending={room.drawPending} onConfirm={() => onCommand('off')}>
        <button className={quizSecondary} disabled={disabled}><Power aria-hidden="true" />Switch off</button>
      </ConfirmAction>
    </div></div>}
    {/* Only after the end: a switched-off quiz is finished for good and is never reset. */}
    {resetAllowed && room.phase === 'ended' && <ConfirmAction action="reset" disabled={disabled} onConfirm={() => onCommand('reset')}>
      <button className={quizSecondary} disabled={disabled}>Reset quiz</button>
    </ConfirmAction>}
  </section>
}
