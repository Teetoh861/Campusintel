'use client'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { formatClaimCode } from '@/lib/orientation/clock'
import type { HostState } from '@/lib/orientation/contract'
import { quizButton, quizInput, quizSecondary } from './parts'
import { ConfirmAction } from './ConfirmAction'

const LAGOS_TIME = new Intl.DateTimeFormat('en-GB',{ timeZone: 'Africa/Lagos',hour: '2-digit',minute: '2-digit',second: '2-digit',hourCycle: 'h23' })
/** Operator roster and prize collection; public leaderboards are separately redacted by the database. */
export function HostResults({ state, pending, command, showDrawAction = true }: { state: HostState; pending: boolean; showDrawAction?: boolean; command: (action: 'hide'|'draw'|'collect', target?: string) => void }) {
  const [search,setSearch] = useState('')
  return <div className="grid gap-6">
    {state.phase === 'ended' && state.ties?.needed && <section className="student-surface grid gap-3">
      <h2 className="text-xl font-bold">A draw is needed</h2>
      {state.ties.groups.map(group => <div className="grid gap-2" key={group.position}>
        <p className="font-semibold">{group.candidates.length} tied players · positions {group.position}–{group.position + group.candidates.length - 1}</p>
        <details className="group"><summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold"><ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden="true" />Prizes in this draw</summary><ol className="grid gap-1">{group.prizes.map((prize,index) => <li key={index} className="break-words">{group.position + index}. {prize ?? 'No prize'}</li>)}</ol></details>
      </div>)}
      {showDrawAction && <ConfirmAction action="draw" disabled={pending} onConfirm={() => command('draw')}><button className={quizButton} disabled={pending}>Start draw</button></ConfirmAction>}
    </section>}
    {state.draw && <p role="status">Draw completed once at {LAGOS_TIME.format(new Date(state.draw.startedAt))} Lagos time.</p>}
    {Boolean(state.winners?.length) && <section className="student-surface grid gap-4"><h2 className="text-xl font-bold">Winners</h2>
      {state.winners?.map(winner => <div key={winner.playerId} className="grid gap-3 border-t border-student-border pt-4">
        <p className="break-words text-lg font-bold">{winner.position}. {winner.name}</p>
        <p className="break-words font-semibold">{winner.prize}</p>
        <code className="break-words font-mono text-lg">{formatClaimCode(winner.code)}</code>
        <ConfirmAction action="collect" name={winner.name} prize={winner.prize} disabled={pending || winner.collectedAt !== null} onConfirm={() => command('collect',winner.playerId)}>
          <button className={quizButton} disabled={pending || winner.collectedAt !== null}>{winner.collectedAt ? 'Collected' : 'Mark collected'}</button>
        </ConfirmAction>
      </div>)}
    </section>}
    <section className="student-surface grid gap-4"><h2 className="text-xl font-bold">Players and ranking</h2>
      <label className="grid gap-2">Find a player<input className={quizInput} value={search} onChange={event => setSearch(event.target.value)} /></label>
      <div className="grid gap-3">{state.players?.filter(player => player.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(player => <div key={player.id} className="grid gap-2 border-t border-student-border pt-3 tablet:grid-cols-[1fr_auto]">
        <div className="min-w-0"><p className="break-words font-semibold">{player.position}. {player.name}</p><p className="text-sm text-student-text-secondary">{player.score} correct · {(player.timeUs / 1_000_000).toFixed(3)} s on correct answers</p></div>
        <button className={quizSecondary} disabled={pending || player.hidden} onClick={() => command('hide',player.id)}>{player.hidden ? 'Name hidden' : 'Hide name'}</button>
      </div>)}</div>
    </section>
  </div>
}
