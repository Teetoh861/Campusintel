import type { EventCommand, HostState } from '@/lib/orientation/contract'
import { HostPrizes } from './HostPrizes'
import { HostStaff } from './HostStaff'
import { HostJoining } from './HostJoining'
import { HostQuestions } from './HostQuestions'
import { HostResults } from './HostResults'
import { quizInput, quizSecondary } from './parts'

/** Preserve setup, collection and recovery controls without crowding the live console. */
export function HostPlayTools({ data, eventId, origin, pending, onSelect, onDirty, command, prizeDraft, prizesDirty, onDraft }: {
  data: HostState; eventId: string | null; origin: string; pending: boolean
  onSelect: (id: string) => void; onDirty: (dirty: boolean) => void
  prizeDraft?: string[]; prizesDirty: boolean; onDraft: (prizes: string[]) => void
  command: (action: EventCommand, target?: string, extra?: { prizes?: string[]; email?: string }) => Promise<boolean>
}) {
  return <div className="grid gap-5">
    <label className="grid gap-2 font-semibold">Imported quiz<select className={quizInput} value={eventId ?? data.eventId ?? ''} disabled={pending} onChange={event => onSelect(event.target.value)}>
      {data.events.map(event => <option key={event.id} value={event.id}>{event.title} · {event.kind} · {event.phase}</option>)}
    </select></label>
    <HostPrizes key={data.eventId} state={data} pending={pending} onDirty={onDirty} draft={prizeDraft} initialDirty={prizesDirty} onDraft={onDraft} save={prizes => command('prizes', undefined, { prizes })} />
    <HostStaff key={'staff-' + data.eventId} state={data} pending={pending} add={email => command('staff-add', undefined, { email })} remove={id => { void command('staff-remove', id) }} />
    <HostJoining origin={origin} pin={data.pin} /><HostQuestions state={data} />
    <details><summary className="min-h-11 cursor-pointer font-bold">Players and results</summary><HostResults state={data} pending={pending} showDrawAction={false} command={(action, target) => { void command(action, target) }} /></details>
    {data.ratings && <section><h2 className="text-xl font-bold">Quiz ratings</h2>{data.ratings.map(row => <p key={row.rating}>{row.rating === 'loved' ? 'Loved it' : row.rating === 'okay' ? 'It was okay' : 'Not for me'} · {row.count} ({row.percentage.toFixed(1)}%)</p>)}</section>}
    <details><summary className="min-h-11 cursor-pointer font-bold">Other controls</summary><div className="grid gap-3">
      {data.phase === 'live' && <button className={quizSecondary} disabled={pending} onClick={() => { if (window.confirm('Replace this question with an unused spare? This question will not count.')) void command('skip') }}>Skip to a spare</button>}
      {data.phase !== 'off' && <button className={quizSecondary} disabled={pending} onClick={() => { if (window.confirm(data.ties?.needed ? 'The prize draw is still pending. Switch off and cancel the prizes?' : 'Switch off this quiz? Joining and play will stop.')) void command('off') }}>Switch off</button>}
      {data.kind === 'practice' && data.phase !== 'draft' && <button className={quizSecondary} disabled={pending} onClick={() => { if (window.confirm('Reset this practice quiz? Everyone who joined, their answers and the results are removed. The questions, prizes and staff stay.')) void command('reset') }}>Reset practice quiz</button>}
    </div></details>
  </div>
}
