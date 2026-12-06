'use client'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { ANSWERING_MS } from '@/lib/orientation/contract'
import { Volume2, VolumeX } from 'lucide-react'
import Image from 'next/image'

type BarStyle = CSSProperties & { '--orientation-timer-from': number }
/** The bar's start and length are fixed when it mounts; a new estimate of the close mounts a new bar. */
function TimerBar({ remaining }: { remaining: number }) {
  const [shape] = useState(() => ({ from: Math.min(1, remaining / ANSWERING_MS), duration: remaining }))
  const style: BarStyle = { transform: `scaleX(${Math.min(1, remaining / ANSWERING_MS)})`, animationDuration: `${shape.duration}ms`, '--orientation-timer-from': shape.from }
  return <span data-running={remaining > 0 || undefined} style={style} />
}

/**
 * Play pages keep the white header with the timer; show pages use the navy header with the white wordmark and no timer.
 * `remaining` is the phone's own count (it charges the round trip); `barKey` changes only when that estimate moves.
 */
export function PhoneHeader({ look, label, remaining = null, barKey = null, practice = false, sound }: {
  look: 'play' | 'show'; label: string; remaining?: number | null; barKey?: string | null; practice?: boolean
  sound?: { muted: boolean; available: boolean; toggle: () => void }
}) {
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000)
  return <header className="orientation-phone-header" data-look={look}>
    <div className="orientation-phone-brand">
      {look === 'show' ? <Image className="orientation-phone-wordmark" src="/brand/campusintell-wordmark-white.png" width={140} height={22} alt="CampusIntell" />
        : <><Image src="/brand/campusintell-mark.png" width={24} height={24} alt="" /><strong>CampusIntell</strong></>}
      {practice && <span>Practice</span>}
      {sound?.available && <button type="button" className="orientation-phone-sound" onClick={sound.toggle}>
        {sound.muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}<span>{sound.muted ? 'Unmute' : 'Mute'}</span>
      </button>}
    </div>
    <div className="orientation-phone-meta"><span>{label}</span>{look === 'play' && <span role="timer">{seconds === null ? '' : `${seconds} s`}</span>}</div>
    {look === 'play' && <div className="orientation-phone-timer" role={seconds === null ? undefined : 'progressbar'} aria-label={seconds === null ? undefined : 'Time remaining'}
      aria-valuemin={seconds === null ? undefined : 0} aria-valuemax={seconds === null ? undefined : ANSWERING_MS / 1000} aria-valuenow={seconds ?? undefined}>
      {remaining !== null && remaining > 0 && <TimerBar key={barKey ?? 'bar'} remaining={remaining} />}
    </div>}
  </header>
}
