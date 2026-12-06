'use client'
import { useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { quizButton, quizSecondary } from './parts'

type Action = 'start' | 'end' | 'draw' | 'skip' | 'off' | 'reset' | 'collect'
type Props = {
  action: Action; children: ReactElement; disabled: boolean; onConfirm: () => void
  joined?: number; drawPending?: boolean; finished?: boolean; name?: string; prize?: string
}
/** Browsers press a focused button with Space on keyup, so both halves of the key stop inside the dialog. */
function refuseSpace(event: KeyboardEvent) {
  if (event.code === 'Space' || event.key === ' ') { event.preventDefault(); event.stopPropagation() }
}
/** An explicit click or Enter confirms; Space can never confirm or advance behind a modal. */
export function ConfirmAction({ action, children, disabled, onConfirm, joined = 0, drawPending = false, finished = false, name = '', prize = '' }: Props) {
  const [open, setOpen] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const copy = {
    start: { title: 'Start the quiz?', body: `${joined} ${joined === 1 ? 'player has' : 'players have'} joined.`, button: 'Start quiz' },
    end: { title: 'End the quiz?', body: 'The results will be frozen.', button: 'End quiz' },
    draw: { title: 'Start the draw?', body: 'This draw decides the tied positions and prizes and can only happen once.', button: 'Start draw' },
    skip: { title: 'Skip to a spare?', body: 'This question will not count and an unused spare will replace it.', button: 'Skip question' },
    off: { title: 'Switch off the quiz?', body: drawPending ? 'The prize draw is still pending; switching off cancels the prizes.'
      : finished ? 'Winners keep their prize codes, and you can still collect prizes.' : 'Joining and play will stop.', button: 'Switch off' },
    reset: { title: 'Reset this practice quiz?', body: 'Players, answers and results will be removed; questions, prizes and staff will stay.', button: 'Reset quiz' },
    // Name the winner and the prize so the operator can check they picked the right row.
    collect: { title: 'Mark this prize as collected?', body: prize ? `${name} · ${prize}` : name, button: 'Mark collected' },
  }[action]
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>{children}</DialogTrigger>
    <DialogContent className="orientation-confirm" onOpenAutoFocus={event => { event.preventDefault(); cancel.current?.focus() }}
      onKeyDownCapture={refuseSpace} onKeyUpCapture={refuseSpace}>
      <DialogHeader><DialogTitle>{copy.title}</DialogTitle><DialogDescription>{copy.body}</DialogDescription></DialogHeader>
      <DialogFooter className="gap-3 sm:space-x-0">
        <button ref={cancel} className={quizSecondary} onClick={() => setOpen(false)}>Not yet</button>
        <button className={quizButton} disabled={disabled} onClick={() => { if (disabled) return; setOpen(false); onConfirm() }}>{copy.button}</button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
