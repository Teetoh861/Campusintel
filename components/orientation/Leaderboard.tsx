'use client'
import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Room } from '@/lib/orientation/contract'

type Leader = Room['top'][number]
type RowStyle = CSSProperties & { '--orientation-row-from': string }
/** A 44 px row and its 6 px gap. */
const ROW_PITCH = 50

/** Each row's earlier slot, worked out once per reply from the server's movement; nothing is measured. */
function previousSlots(rows: Leader[]): number[] {
  return rows.map((row, index) => {
    const before = row.position + (row.movement ?? 0)
    if (before > 10) return rows.length
    let slot = 0
    rows.forEach((other, otherIndex) => {
      const earlier = other.position + (other.movement ?? 0)
      if (earlier < before || (earlier === before && otherIndex < index)) slot++
    })
    return slot
  })
}

/** Rows slide from their earlier places, then the arrows fade in. White chevrons on navy; green and red only on the player's own white row. */
export function Leaderboard({ rows, own, animate = false, movement = true }: { rows: Leader[]; own?: Leader; animate?: boolean; movement?: boolean }) {
  const slots = useMemo(() => animate ? previousSlots(rows) : null, [rows, animate])
  function row(value: Leader, index: number, pinned = false) {
    const from = slots && !pinned ? slots[index] : index
    const newcomer = Boolean(slots && !pinned && from === rows.length)
    const style: RowStyle | undefined = slots && !pinned ? { '--orientation-row-from': `${(from - index) * ROW_PITCH}px` } : undefined
    const change = value.movement ?? 0, Icon = change > 0 ? ChevronUp : ChevronDown
    return <li className="orientation-leader" key={`${value.name}:${index}`} data-place={value.position <= 3 ? value.position : undefined}
      data-me={value.isMe || undefined} data-new={newcomer || undefined} style={style}>
      <b>{value.position}</b><span className="orientation-leader-name">{value.name}{value.isMe && <small> · You</small>}</span><strong>{value.score}</strong>
      {movement && <span className="orientation-movement" data-direction={change > 0 ? 'up' : change < 0 ? 'down' : undefined}
        aria-label={change ? `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)}` : undefined}>
        {change !== 0 && <><Icon aria-hidden="true" />{Math.abs(change)}</>}
      </span>}
    </li>
  }
  return <div className="orientation-leaderboard" data-animate={animate || undefined} data-movement={movement || undefined}>
    <ol>{rows.map((value, index) => row(value, index))}</ol>
    {own && <><p className="orientation-board-gap" aria-hidden="true">· · ·</p><ol className="orientation-pinned-player">{row(own, rows.length, true)}</ol></>}
  </div>
}
