import { CircleCheck, CircleX, Lock } from 'lucide-react'
import { optionLetter } from '@/lib/orientation/clock'

type TileState = 'idle' | 'picked' | 'muted' | 'correct' | 'wrong'
const ICONS = {
  picked: { Icon: Lock, label: 'Locked in' },
  correct: { Icon: CircleCheck, label: 'Correct answer' },
  wrong: { Icon: CircleX, label: 'Your answer, not correct' },
}
/**
 * One row per option. A pick locks in; after the close only the correct row and the player's own wrong pick are marked.
 * The laptop's answer card (`everyWrong`) marks every wrong option and shows how many chose each one.
 */
export function QuestionTiles({ options, correct = null, selected = null, confirmed = true, disabled = true, onAnswer, counts = null, everyWrong = false }: {
  options: string[]; correct?: number | null; selected?: number | null; confirmed?: boolean; disabled?: boolean
  onAnswer?: (index: number) => void; counts?: number[] | null; everyWrong?: boolean
}) {
  const total = counts ? Math.max(1, counts.reduce((sum, count) => sum + count, 0)) : 1
  return <div className="orientation-tiles" data-marked={correct !== null || undefined}>{options.map((text, index) => {
    const state: TileState = correct !== null ? index === correct ? 'correct' : everyWrong || index === selected ? 'wrong' : 'muted'
      : selected === null ? 'idle' : index === selected ? 'picked' : 'muted'
    const icon = state === 'picked' ? confirmed ? ICONS.picked : null : state === 'correct' || state === 'wrong' ? ICONS[state] : null
    return <button key={index} type="button" className="orientation-tile" data-state={state} disabled={disabled || correct !== null}
      aria-pressed={selected === index} onClick={() => onAnswer?.(index)}>
      <span className="orientation-tile-id">{optionLetter(index)}</span>
      <span className="orientation-tile-text">
        <span className="orientation-tile-line"><span>{text}</span>
          {icon && <span className="orientation-tile-icon" role="img" aria-label={everyWrong && state === 'wrong' ? 'Not correct' : icon.label}><icon.Icon aria-hidden="true" /></span>}</span>
        {counts && correct !== null && <span className="orientation-option-count"><span className="orientation-option-track"><span style={{ transform: `scaleX(${(counts[index] ?? 0) / total})` }} /></span><strong>{counts[index] ?? 0}</strong></span>}
      </span>
    </button>
  })}</div>
}
