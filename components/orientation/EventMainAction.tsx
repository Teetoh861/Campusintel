import type { Room } from '@/lib/orientation/contract'
import { ConfirmAction } from './ConfirmAction'
import { quizButton } from './parts'
import type { useEventControls } from './useEventControls'

/** Start, End and Draw retain the same deliberate confirmation and command gate on both screens. */
export function EventMainAction({ room, pending, controls, label }: {
  room: Room; pending: boolean; controls: ReturnType<typeof useEventControls>; label?: string
}) {
  const { control, blocked, click } = controls
  const confirm = control.action === 'start' || control.action === 'end' || control.action === 'draw' ? control.action : null
  const button = <button className={quizButton} data-orientation-next={control.action === 'next' || undefined} disabled={blocked}
    onClick={confirm ? undefined : click}>{label ?? (pending ? 'Working…' : control.label)}</button>
  return confirm ? <ConfirmAction key={`${room.eventId}:${room.question?.id}:${confirm}`} action={confirm} joined={room.joined} disabled={blocked} onConfirm={click}>{button}</ConfirmAction> : button
}
