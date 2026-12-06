import type { CSSProperties } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Room } from '@/lib/orientation/contract'

type Leader = Room['top'][number]
type RowStyle = CSSProperties & { '--orientation-row-from': string }
const ROW_PITCH = 44

/** Fixed row pitch supplies the previous order without measuring layout or scheduling animation work. */
export function Leaderboard({ rows, own, animate = false }: { rows: Leader[]; own?: Leader; animate?: boolean }) {
  const previous = rows.map((row, index) => ({ index, position: row.position + (row.movement ?? 0) }))
    .sort((a, b) => a.position - b.position || a.index - b.index)
  function row(value: Leader, index: number, pinned = false) {
    const newcomer = value.position + (value.movement ?? 0) > 10
    const previousIndex = newcomer ? rows.length : previous.findIndex(value => value.index === index)
    const style: RowStyle | undefined = animate && !pinned ? { '--orientation-row-from': `${(previousIndex - index) * ROW_PITCH}px` } : undefined
    const movement = value.movement ?? 0, Icon = movement > 0 ? ChevronUp : ChevronDown
    return <li className="orientation-leader" key={`${value.name}:${index}`} data-place={value.position <= 3 ? value.position : undefined}
      data-me={value.isMe || undefined} data-new={animate && newcomer && !pinned || undefined} style={style}>
      <b>{value.position}</b><span className="orientation-leader-name">{value.name}{value.isMe && <small> · You</small>}</span><strong>{value.score}</strong>
      <span className="orientation-movement" data-direction={movement > 0 ? 'up' : movement < 0 ? 'down' : undefined}
        aria-label={movement ? `${movement > 0 ? 'Up' : 'Down'} ${Math.abs(movement)}` : undefined}>
        {movement !== 0 && <><Icon aria-hidden="true" />{Math.abs(movement)}</>}
      </span>
    </li>
  }
  return <div className="orientation-leaderboard" data-animate={animate || undefined}>
    <ol>{rows.map((value, index) => row(value, index))}</ol>
    {own && <><p className="orientation-board-gap" aria-hidden="true">· · ·</p><ol className="orientation-pinned-player">{row(own, rows.length, true)}</ol></>}
  </div>
}
