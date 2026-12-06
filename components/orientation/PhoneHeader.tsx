import { ANSWERING_MS, QUESTION_COUNT } from '@/lib/orientation/contract'
import { Volume2, VolumeX } from 'lucide-react'
import Image from 'next/image'

/** Reserve the same header and timer space throughout the game, with or without the sound button. */
export function PhoneHeader({ number, remaining = null, practice = false, final = false, sound }: { number?: number; remaining?: number | null; practice?: boolean; final?: boolean; sound?: { muted: boolean; available: boolean; toggle: () => void } }) {
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000)
  return <header className="orientation-phone-header">
    <div className="orientation-phone-brand"><Image src="/brand/campusintell-mark.png" width={24} height={24} alt="" /><strong>CampusIntell</strong>{practice && <span>Practice</span>}
      {sound?.available && <button type="button" className="orientation-phone-sound" onClick={sound.toggle}>
        {sound.muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}<span>{sound.muted ? 'Unmute' : 'Mute'}</span>
      </button>}
    </div>
    <div className="orientation-phone-meta"><span>{final ? 'Final results' : number ? `Question ${number} of ${QUESTION_COUNT}` : 'Orientation quiz'}</span><span role="timer">{seconds === null ? '' : `${seconds} s`}</span></div>
    <div className="orientation-phone-timer" role={seconds === null ? undefined : 'progressbar'} aria-label={seconds === null ? undefined : 'Time remaining'}
      aria-valuemin={seconds === null ? undefined : 0} aria-valuemax={seconds === null ? undefined : ANSWERING_MS / 1000} aria-valuenow={seconds ?? undefined}>
      <span style={{ width: `${remaining === null ? 0 : Math.max(0, Math.min(100, remaining / ANSWERING_MS * 100))}%` }} />
    </div>
  </header>
}
