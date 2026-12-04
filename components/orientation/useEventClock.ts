'use client'
import { useEffect, useState } from 'react'
/** A monotonic clock continues through a dropped connection without trusting the device's wall clock. */
export function useEventClock(serverNow: string | undefined, receivedAt: number | null): number {
  const [tick,setTick]=useState<number|null>(null)
  useEffect(()=>{ const update=()=>setTick(performance.now()); update(); const timer=setInterval(update,100); return ()=>clearInterval(timer) },[])
  return Date.parse(serverNow??'') + (tick!==null && receivedAt!==null ? Math.max(0,tick-receivedAt) : 0)
}
