import type { EventCommand, HostState } from '@/lib/orientation/contract'
import { HostPrizes } from './HostPrizes'
import { HostStaff } from './HostStaff'
import { HostJoining } from './HostJoining'
import { HostQuestions } from './HostQuestions'
import { HostResults } from './HostResults'
import { quizSecondary } from './parts'
import { ConfirmAction } from './ConfirmAction'

/**
 * Setup, results and recovery controls, kept out of the live console. Once the quiz has ended the host collects prizes on
 * the main screen, so the staff section is hidden then.
 */
export function HostPlayTools({ data, origin, pending, onDirty, command, prizeDraft, prizesDirty, onDraft }: {
  data: HostState; origin: string; pending: boolean
  onDirty: (dirty: boolean) => void
  prizeDraft?: string[]; prizesDirty: boolean; onDraft: (prizes: string[]) => void
  command: (action: EventCommand, target?: string, extra?: { prizes?: string[]; email?: string }) => Promise<boolean>
}) {
  const phase = data.phase && { draft: 'Ready to open', lobby: 'Lobby open', live: 'In progress', ended: 'Ended', off: 'Switched off' }[data.phase]
  return <div className="grid gap-5">
    <p>{data.title} · {data.kind === 'practice' ? 'Practice' : 'Official'} · {phase}</p>
    <HostPrizes key={data.eventId} state={data} pending={pending} onDirty={onDirty} draft={prizeDraft} initialDirty={prizesDirty} onDraft={onDraft} save={prizes => command('prizes', undefined, { prizes })} />
    {data.phase !== 'ended' && data.phase !== 'off' && <HostStaff key={'staff-' + data.eventId} state={data} pending={pending} add={email => command('staff-add', undefined, { email })} remove={id => { void command('staff-remove', id) }} />}
    <HostJoining origin={origin} pin={data.phase==='lobby'?data.pin:null} /><HostQuestions state={data} />
    <details><summary className="min-h-11 cursor-pointer font-bold">Players and results</summary><HostResults state={data} pending={pending} showDrawAction={false} command={(action, target) => { void command(action, target) }} /></details>
    {data.ratings && <section><h2 className="text-xl font-bold">Quiz ratings</h2>{data.ratings.map(row => <p key={row.rating}>{row.rating === 'loved' ? 'Loved it' : row.rating === 'okay' ? 'It was okay' : 'Not for me'} · {row.count} ({row.percentage.toFixed(1)}%)</p>)}</section>}
    <div className="grid gap-3">
      {data.phase === 'live' && <ConfirmAction key={'skip-'+data.questionId} action="skip" disabled={pending} onConfirm={() => { void command('skip') }}><button className={quizSecondary} disabled={pending}>Skip to a spare</button></ConfirmAction>}
      {data.phase !== 'off' && <ConfirmAction action="off" disabled={pending} drawPending={data.ties?.needed} onConfirm={() => { void command('off') }}><button className={quizSecondary} disabled={pending}>Switch off</button></ConfirmAction>}
      {/* A switched-off quiz is finished for good: never reset, even where the site allows reset. */}
      {data.resetAllowed && data.phase !== 'draft' && data.phase !== 'off' && <ConfirmAction action="reset" disabled={pending} onConfirm={() => { void command('reset') }}><button className={quizSecondary} disabled={pending}>Reset quiz</button></ConfirmAction>}
    </div>
  </div>
}
