'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ZodType, ZodTypeDef } from 'zod'
import { quizRequest, QuizRequestError, reloadOnceForSession } from '@/lib/orientation/client'

type Pollable = { status: string; serverNow?: string; phase?: string }
/** One request at a time, randomized cadence, and generation cancellation for obsolete responses. */
export function useQuizPoll<T extends Pollable>(initial: T | null, schema: ZodType<T, ZodTypeDef, unknown>, path: string,
  interval: (data: T | null) => number | null) {
  const [reading,setReading] = useState<{ data: T | null; sentAt: number | null; receivedAt: number | null }>({ data: initial,sentAt: null,receivedAt: null })
  const [error,setError] = useState('')
  const [signedOut,setSignedOut] = useState(false)
  const latest = useRef(initial)
  const generation = useRef(0)
  // A refresh asks for a reply now; an adopted reply is already fresh, so the next poll keeps the normal cadence.
  const restart = useRef<{ generation: number; cadence: boolean }>({ generation: 0,cadence: false })
  const [revision,setRevision] = useState(0)
  const refresh = useCallback(() => { restart.current = { generation: ++generation.current,cadence: false }; setRevision(value => value + 1) },[])
  const adopt = useCallback((data: T, sentAt: number) => {
    restart.current = { generation: ++generation.current,cadence: true }
    latest.current = data; setReading({ data,sentAt,receivedAt: performance.now() }); setError(''); setRevision(value => value + 1)
  },[])
  useEffect(() => {
    const version = generation.current
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = latest.current
    const tick = async () => {
      if (document.hidden) { timer = setTimeout(() => { void tick() },1_000); return }
      const sentAt = performance.now()
      try {
        const value = schema.parse(await quizRequest(path,undefined,undefined,controller.signal))
        if (controller.signal.aborted || version !== generation.current) return
        last = value; latest.current = value; setReading({ data: value,sentAt,receivedAt: performance.now() }); setError(''); setSignedOut(false)
      } catch (failure) {
        if (controller.signal.aborted || version !== generation.current) return
        if (failure instanceof QuizRequestError && failure.signedOut) {
          let storage: Storage | null = null
          try { storage = window.sessionStorage } catch { /* Without storage the sign-in screen shows at once. */ }
          if (reloadOnceForSession(storage,() => window.location.reload())) return
          latest.current = null; setReading({ data: null,sentAt: null,receivedAt: null }); setSignedOut(true); return
        }
        setError('Reconnecting…')
      }
      const delay = interval(last)
      if (!controller.signal.aborted && delay !== null) timer = setTimeout(() => { void tick() },delay * (0.9 + Math.random() * 0.2))
    }
    const first = restart.current.generation === version && restart.current.cadence ? interval(last) : undefined
    if (first !== null) timer = setTimeout(() => { void tick() },first === undefined ? Math.random() * 250 : first * (0.9 + Math.random() * 0.2))
    const resume = () => { if (!document.hidden) { setReading(value => ({ ...value,sentAt: null,receivedAt: null })); refresh() } }
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('online',resume)
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange',resume); window.removeEventListener('online',resume) }
    // Initial data seeds the first render; each successful exchange replaces it. Identity changes remount the gated page.
  },[schema,path,interval,revision,refresh,initial])
  return { ...reading,error,signedOut,refresh,adopt }
}
