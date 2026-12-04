import { ANSWERING_MS, QUESTION_COUNT } from '@/lib/orientation/contract'

/** Reserve the same header and timer space throughout the game. */
export function PhoneHeader({ number, remaining = null, practice = false }: { number?: number; remaining?: number | null; practice?: boolean }) {
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000)
  return <header className="orientation-phone-header">
    <div className="orientation-phone-brand"><strong>CampusIntell</strong>{practice && <span>Practice</span>}</div>
    <div className="orientation-phone-meta"><span>{number ? `Question ${number} of ${QUESTION_COUNT}` : 'Orientation quiz'}</span><span role="timer">{seconds === null ? '' : `${seconds} s`}</span></div>
    <div className="orientation-phone-timer" role={seconds === null ? undefined : 'progressbar'} aria-label={seconds === null ? undefined : 'Time remaining'}
      aria-valuemin={seconds === null ? undefined : 0} aria-valuemax={seconds === null ? undefined : ANSWERING_MS / 1000} aria-valuenow={seconds ?? undefined}>
      <span style={{ width: `${remaining === null ? 0 : Math.max(0, Math.min(100, remaining / ANSWERING_MS * 100))}%` }} />
    </div>
  </header>
}
