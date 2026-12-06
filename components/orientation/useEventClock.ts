'use client'
import { useEffect, useReducer } from 'react'

/**
 * Server time from the last reply (parsed once per reply by the caller) plus monotonic time since it arrived, so a
 * dropped connection never trusts the device's wall clock. The page re-renders only at the next instant `due` names,
 * a stage boundary or a shown second, never on a fixed loop.
 */
export function useEventClock(serverNow: number | null, receivedAt: number | null, due: (now: number) => number | null): number {
  const [, wake] = useReducer((count: number) => count + 1, 0)
  const now = serverNow === null ? 0 : serverNow + (receivedAt === null ? 0 : Math.max(0, performance.now() - receivedAt))
  // Without a fresh exchange the clock waits for the next reply instead of guessing.
  const next = serverNow !== null && receivedAt !== null ? due(now) : null
  useEffect(() => {
    if (next === null) return
    const timer = setTimeout(wake, Math.max(0, next - now) + 1)
    return () => clearTimeout(timer)
  }, [next, now])
  return now
}
