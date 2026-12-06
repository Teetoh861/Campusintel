'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerState } from '@/lib/orientation/contract'
import type { QuestionClock } from '@/lib/orientation/question-clock'
import { PHONE_MUTE_KEY, PHONE_UNLOCK_EVENTS, PhoneAudio, PhoneCueLedger, audibleCues, phoneMuted, phoneSoundDelay, phoneSoundOn } from '@/lib/orientation/phone-sound'

const UNLOCK_OPTIONS: AddEventListenerOptions = { capture: true, passive: true }

/**
 * The Join tap, or any later tap or key press (after a reload too), unlocks audio. Checks read the latest reply from a ref,
 * so the game is not re-rendered by the sound clock. Ticks follow the phone's own clock for the question, the same one its
 * timer shows. The device remembers its own mute.
 */
export function usePhoneSound(data: PlayerState | null, receivedAt: number | null, clock: QuestionClock | null, selected: number | null, choosing: boolean) {
  const [muted, setMuted] = useState(false)
  const engine = useRef<PhoneAudio | null>(null), ledger = useRef<PhoneCueLedger | null>(null)
  const input = useRef({ data, receivedAt, clock, selected, choosing, muted })
  input.current = { data, receivedAt, clock, selected, choosing, muted }
  // Listeners and the sound clock run only while a cue can still come: the lobby and the live game.
  const room = data?.status === 'ok' ? data.room : undefined, playing = room?.phase === 'lobby' || room?.phase === 'live'
  const check = useCallback(() => {
    const value = { ...input.current, hidden: document.hidden }
    ledger.current ??= new PhoneCueLedger()
    engine.current?.mute(!phoneSoundOn(value))
    for (const cue of audibleCues(value, performance.now(), ledger.current)) engine.current?.play(cue.kind)
  }, [])
  const unlock = useCallback(() => {
    try {
      engine.current ??= new PhoneAudio(new AudioContext())
      return engine.current.unlock().catch(() => {})
    } catch { return Promise.resolve() /* Audio is optional; play and answers stay available. */ }
  }, [])
  useEffect(() => {
    try { setMuted(phoneMuted(localStorage)) } catch { /* The mute still works for this visit. */ }
    return () => { void engine.current?.context.close().catch(() => {}); engine.current = null }
  }, [])
  // A new reply, answer or mute is checked at once. Between replies one timeout wakes the phone at the next moment a cue
  // can fall due (a shown second or a stage change), so nothing runs in between.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = () => {
      check()
      const delay = playing ? phoneSoundDelay(input.current, performance.now()) : null
      timer = delay === null ? undefined : setTimeout(run, delay)
    }
    run()
    return () => clearTimeout(timer)
  }, [check, playing, data, receivedAt, clock, selected, choosing, muted])
  useEffect(() => {
    if (!playing) return
    document.addEventListener('visibilitychange', check)
    for (const name of PHONE_UNLOCK_EVENTS) document.addEventListener(name, unlock, UNLOCK_OPTIONS)
    return () => {
      document.removeEventListener('visibilitychange', check)
      for (const name of PHONE_UNLOCK_EVENTS) document.removeEventListener(name, unlock, UNLOCK_OPTIONS)
    }
  }, [playing, check, unlock])
  const toggle = useCallback(() => {
    const value = !input.current.muted
    input.current = { ...input.current, muted: value }
    setMuted(value); check()
    try { localStorage.setItem(PHONE_MUTE_KEY, JSON.stringify(value)) } catch { /* The mute still works for this visit. */ }
  }, [check])
  const test = useCallback(() => {
    const value = input.current.data
    if (value?.status !== 'ok' || value.room?.phase !== 'lobby' || !value.room.sound) return
    // Resume is requested inside this tap. Unmuting and remembering happen before the one test cue.
    const ready = unlock()
    input.current = { ...input.current, muted: false }
    setMuted(false)
    try { localStorage.setItem(PHONE_MUTE_KEY, 'false') } catch { /* Remembering is optional. */ }
    engine.current?.mute(false)
    return ready.then(() => {
      const latest = input.current
      if (latest.data?.status === 'ok' && latest.data.room?.phase === 'lobby' && phoneSoundOn({ ...latest, hidden: document.hidden })) engine.current?.play('right')
    }).catch(() => {})
  }, [unlock])
  // The button exists only while a sound can follow: the operator's Sound is on and the game has not finished.
  const available = Boolean(room?.sound) && playing
  return { unlock, toggle, muted, available, test }
}
