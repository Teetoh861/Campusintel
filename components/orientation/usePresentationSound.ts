'use client'
import { useEffect, useRef, useState } from 'react'
import type { Room } from '@/lib/orientation/contract'
import { CueLedger, EventAudio, stageCues } from '@/lib/orientation/sound'
const VOLUME_KEY='orientation-screen-volume'
/** Browser activation is an explicit Start/Resume click; event mute and device volume are independent. */
export function usePresentationSound(room: Room|null,now: number) {
  const engine=useRef<EventAudio|null>(null), ledger=useRef<CueLedger|null>(null)
  const [volume,setVolume]=useState(0.45), [active,setActive]=useState(false)
  useEffect(()=>{
    try { const value: unknown=JSON.parse(localStorage.getItem(VOLUME_KEY)??'null'); if(typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1) setVolume(value) } catch { /* Default volume is safe without storage. */ }
    return ()=>{ if(engine.current) void engine.current.context.close().catch(()=>{}) }
  },[])
  useEffect(()=>{ if(engine.current) engine.current.volume=volume },[volume])
  useEffect(()=>{
    if(!active || !room || !ledger.current) return
    engine.current?.mute(!room.sound)
    for(const cue of stageCues(room,now)) if(ledger.current.take(cue.key) && room.sound) engine.current?.play(cue.kind)
  },[room,now,active])
  async function enable() {
    try {
      if(!engine.current) {
        engine.current=new EventAudio(new AudioContext()); engine.current.volume=volume
        let storage: Storage|null=null
        try { storage=sessionStorage } catch { /* In-memory keys still prevent repeats. */ }
        ledger.current=new CueLedger(storage)
      }
      await engine.current.context.resume(); setActive(true)
    } catch { setActive(false) }
  }
  function changeVolume(value: number) {
    if(!Number.isFinite(value)||value<0||value>1) return
    setVolume(value)
    try { localStorage.setItem(VOLUME_KEY,JSON.stringify(value)) } catch { /* Device volume still works. */ }
  }
  return {enable,active,volume,changeVolume}
}
