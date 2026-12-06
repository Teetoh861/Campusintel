import { Check } from 'lucide-react'
import type { Room } from '@/lib/orientation/contract'
import { DEPARTMENT_MS, PODIUM_STEP_MS, QUESTION_COUNT, WINNERS_PAGE_MS } from '@/lib/orientation/contract'
import { personalFinalVisible, stageLabel } from '@/lib/orientation/event-flow'
import { EventMainAction } from './EventMainAction'
import type { useEventControls } from './useEventControls'

/** The finale runs itself; before it, the main button always names the action it will unlock. */
export function OperatorProgress({ room, now, pending, controls }: {
  room: Room; now: number; pending: boolean; controls: ReturnType<typeof useEventControls>
}) {
  const { stage, deadline, unlockAt } = controls, q = room.question
  const finale = room.phase === 'ended' && !room.drawPending && Boolean(room.finalizedAt)
  const seconds = deadline === null ? null : Math.ceil(Math.max(0, deadline - now) / 1000)
  const label = room.phase === 'live' ? q ? q.number === QUESTION_COUNT ? 'End quiz' : `Next question (${q.number + 1} of ${QUESTION_COUNT})` : 'Start quiz' : controls.control.label
  return <section className="orientation-operator-progress" aria-label="Quiz controls">
    {finale ? <><h2>Finale</h2><p>Plays on every phone by itself. Nothing to press.</p><FinaleSteps room={room} now={now} /></> : <>
      <div className="orientation-operator-status"><h2>{stage === 'lobby' ? 'Students joined' : stage === 'answering' ? 'Waiting for answers' : stage === 'answer' ? 'Answer shown' : stageLabel(room, now)}</h2>
        {stage === 'lobby' ? <strong>{room.joined}</strong> : seconds !== null && <strong role="timer">{seconds} s</strong>}
      </div>
      {stage === 'answering' && q && <div className="orientation-operator-answers"><p>{q.answered} of {q.players} answered</p><div role="progressbar" aria-label="Players answered" aria-valuemin={0} aria-valuemax={q.players} aria-valuenow={q.answered}><span style={{ width: `${Math.min(100, q.answered / Math.max(1, q.players) * 100)}%` }} /></div></div>}
      {room.phase !== 'off' && <EventMainAction room={room} pending={pending} controls={controls} label={label} />}
      {room.phase === 'live' && unlockAt !== null && controls.control.disabled && <p className="orientation-unlocks">Unlocks in {Math.ceil(Math.max(0, unlockAt - now) / 1000)} s.</p>}
      {stage === 'lobby' && <p>You'll be asked to confirm. Every phone counts down, then question 1 begins.</p>}
    </>}
  </section>
}

function FinaleSteps({ room, now }: { room: Room; now: number }) {
  const elapsed = now - Date.parse(room.finalizedAt ?? room.serverNow)
  const steps = [
    { label: '3rd place', end: PODIUM_STEP_MS, place: 3 },
    { label: '2nd place', end: PODIUM_STEP_MS * 2, place: 2 },
    { label: '1st place', end: PODIUM_STEP_MS * 3, place: 1 },
    { label: 'Top departments', end: PODIUM_STEP_MS * 3 + DEPARTMENT_MS },
    { label: 'Prize winners', end: PODIUM_STEP_MS * 3 + DEPARTMENT_MS + WINNERS_PAGE_MS },
    { label: 'Each phone shows its own result', end: Infinity },
  ]
  return <ol className="orientation-finale-steps">{steps.map((step, index) => {
    const done = elapsed >= step.end, current = !done && (index === 0 || elapsed >= steps[index - 1].end)
    return <li key={step.label} data-current={current || undefined} data-done={done || undefined} aria-current={current ? 'step' : undefined}>
      {done ? <Check aria-hidden="true" /> : <span className="orientation-step-square" aria-hidden="true" />}
      <span>{step.label}</span>{done && step.place ? <small>{room.podium.filter(row => row.position === step.place).map(row => row.name).join(' and ')}</small>
        : current && !personalFinalVisible(room, now) && <small role="timer">{Math.ceil(Math.max(0, step.end - elapsed) / 1000)} s</small>}
    </li>
  })}</ol>
}
