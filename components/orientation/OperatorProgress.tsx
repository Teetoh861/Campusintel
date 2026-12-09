import { Check } from 'lucide-react'
import type { Room } from '@/lib/orientation/contract'
import { ANSWER_REVEAL_MS, ANSWERING_MS, DEPARTMENTS_ENABLED, DEPARTMENT_MS, GAME_STAT_MS, PODIUM_STEP_MS, QUESTION_COUNT, WINNERS_PAGE_MS } from '@/lib/orientation/contract'
import type { EventStage } from '@/lib/orientation/event-flow'
import { FINAL_TOP_HOLD_MS, gameStatsOf, holdAfter, pageAfter, stageLabel, timeline } from '@/lib/orientation/event-flow'
import { EventMainAction } from './EventMainAction'
import type { useEventControls } from './useEventControls'

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`
/** What the phones show next, while the current stage counts down. */
function thenLine(room: Room, stage: EventStage): string | null {
  const q = room.question
  if (stage === 'start') return `Then question 1 for ${seconds(ANSWERING_MS)}`
  if (stage === 'ready' && q) return `Then question ${q.number} for ${seconds(ANSWERING_MS)}`
  const page = q ? pageAfter(q.number) : null
  // After a question with no page of its own, the answer stays on the phones until Next.
  if (stage === 'answering') return page ? `Then the answer for ${seconds(ANSWER_REVEAL_MS)}` : 'Then the answer until you press Next'
  if (stage === 'answer' && q) {
    if (!page) return `Then question ${q.number + 1} when you press Next`
    return `Then ${page === 'stats' ? 'stats' : page === 'top' ? 'As it stands' : 'Just off the podium'} for ${seconds(holdAfter(q.number))}`
  }
  if (stage === 'final-top') return 'Then the quiz ends by itself.'
  return null
}
const HEADINGS: Partial<Record<EventStage, string>> = { lobby: 'Students joined', answering: 'Waiting for answers', answer: 'Answer shown' }

/**
 * The host presses Next after every question but the last, once the page after the answer has had its time. After the last
 * question nothing is pressed: the laptop ends the quiz and runs any draw by itself, and offers the button only if both tries fail.
 */
export function OperatorProgress({ room, now, pending, controls, finishing = null, finalizeBlocked = false }: {
  room: Room; now: number; pending: boolean; controls: ReturnType<typeof useEventControls>
  finishing?: 'auto' | 'stuck' | null; finalizeBlocked?: boolean
}) {
  const { stage, deadline, unlockAt, control } = controls, q = room.question
  if (room.phase === 'ended' && !room.drawPending && room.finalizedAt) return <section className="orientation-operator-progress" aria-label="Finale">
    <h2 className="orientation-finale-title">Finale</h2>
    <p className="orientation-finale-note">The quiz ended by itself. The finale plays on every phone. Prize collection opens when it ends.</p>
    <FinaleSteps room={room} now={now} />
  </section>
  const timer = deadline === null ? null : Math.ceil(Math.max(0, deadline - now) / 1000)
  const last = room.phase === 'live' && q?.number === QUESTION_COUNT
  const then = finishing ? null : thenLine(room, stage)
  const unlocking = room.phase === 'live' && !last && unlockAt !== null && control.disabled && now < unlockAt
  const button = room.phase === 'lobby' || (room.phase === 'live' && !last) || finishing === 'stuck'
  const label = room.phase === 'live' && !last ? `Next question (${(q?.number ?? 1) + 1} of ${QUESTION_COUNT})` : undefined
  return <section className="orientation-operator-progress" aria-label="Quiz controls">
    <div className="orientation-operator-status"><h2>{HEADINGS[stage] ?? stageLabel(room, now)}</h2>
      {stage === 'lobby' ? <strong>{room.joined}</strong> : timer !== null && <strong role="timer">{timer} s</strong>}
    </div>
    {then && <p className="orientation-operator-then">{then}</p>}
    {stage === 'answering' && q && <div className="orientation-operator-answers"><p>{q.answered} of {q.players} answered</p>
      <div role="progressbar" aria-label="Players answered" aria-valuemin={0} aria-valuemax={q.players} aria-valuenow={q.answered}>
        <span style={{ transform: `scaleX(${Math.min(1, q.answered / Math.max(1, q.players))})` }} /></div></div>}
    {finishing === 'auto' && (finalizeBlocked ? <p className="orientation-operator-then">Save or discard the prize changes, then the quiz ends.</p>
      : control.action === 'end' ? <p className="orientation-operator-then" role="status">Ending the quiz…</p>
      : control.action === 'draw' ? <p className="orientation-operator-then" role="status">Running the prize draw…</p> : null)}
    {finishing === 'stuck' && <p className="orientation-operator-then" role="status">{control.action === 'draw' ? 'The draw did not start by itself.' : 'The quiz did not end by itself.'}</p>}
    {button && <EventMainAction room={room} pending={pending} controls={controls} label={label} />}
    {unlocking && <p className="orientation-unlocks">Unlocks in {Math.ceil((unlockAt - now) / 1000)} s.</p>}
    {stage === 'lobby' && <p className="orientation-operator-then">You&apos;ll be asked to confirm. Every phone counts down, then question 1 begins.</p>}
  </section>
}

/** The finale's pages and their times; the current one counts down. */
function FinaleSteps({ room, now }: { room: Room; now: number }) {
  const t = timeline(room), elapsed = now - (t.finalizedAt ?? t.serverNow), stats = gameStatsOf(room).length
  const steps: { label: string; length: number; time?: string }[] = [
    { label: 'Podium', length: PODIUM_STEP_MS * 3 },
    ...(stats ? [{ label: 'Quiz stats', length: stats * GAME_STAT_MS, time: stats > 1 ? `${stats} × ${seconds(GAME_STAT_MS)}` : seconds(GAME_STAT_MS) }] : []),
    ...(DEPARTMENTS_ENABLED ? [{ label: 'Top departments', length: DEPARTMENT_MS }] : []),
    { label: 'Prize winners', length: WINNERS_PAGE_MS },
  ]
  let start = 0
  const rows = steps.map(step => { const row = { ...step, start, end: start + step.length }; start = row.end; return row })
  return <ol className="orientation-finale-steps">
    <li data-done><Check aria-hidden="true" /><span>Final standings</span><small>{seconds(FINAL_TOP_HOLD_MS)}</small></li>
    {rows.map(step => {
      const done = elapsed >= step.end, current = !done && elapsed >= step.start
      return <li key={step.label} data-current={current || undefined} data-done={done || undefined} aria-current={current ? 'step' : undefined}>
        {done ? <Check aria-hidden="true" /> : <span className="orientation-step-square" aria-hidden="true" />}<span>{step.label}</span>
        <small role={current ? 'timer' : undefined}>{current ? `${Math.ceil((step.end - elapsed) / 1000)} s` : step.time ?? seconds(step.length)}</small>
      </li>
    })}
    <li data-current={elapsed >= start || undefined}><span className="orientation-step-square" aria-hidden="true" /><span>Each phone shows its own result</span></li>
  </ol>
}
