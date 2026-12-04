'use client'
import { useEffect } from 'react'
/** Wake locks are optional, released on exit, and reacquired after returning to the game. */
export function useKeepAwake(enabled: boolean) {
  useEffect(()=>{
    if(!enabled || !('wakeLock' in navigator)) return
    let current: WakeLockSentinel|null=null, cancelled=false
    const acquire=async()=>{
      if(document.visibilityState!=='visible' || current) return
      try {
        const lock=await navigator.wakeLock.request('screen')
        if(cancelled) { await lock.release(); return }
        current=lock; lock.addEventListener('release',()=>{ if(current===lock) current=null })
      } catch { /* The game continues when the browser refuses a wake lock. */ }
    }
    const visible=()=>{ void acquire() }
    void acquire(); document.addEventListener('visibilitychange',visible)
    return ()=>{ cancelled=true; document.removeEventListener('visibilitychange',visible); if(current) void current.release().catch(()=>{}) }
  },[enabled])
}
