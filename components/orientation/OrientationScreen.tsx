'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { EventCommand, ScreenState } from '@/lib/orientation/contract'
import { CONTROLS_HIDE_MS, MESSAGES, SCREEN_POLL_MS, screenStateSchema } from '@/lib/orientation/contract'
import { quizRequest } from '@/lib/orientation/client'
import { nextChangeAt, timeline } from '@/lib/orientation/event-flow'
import { useQuizPoll } from './useQuizPoll'
import { useEventClock } from './useEventClock'
import { useKeepAwake } from './useKeepAwake'
import { usePresentationSound } from './usePresentationSound'
import { EventConsole } from './EventConsole'
import { PresentationView } from './PresentationView'
import { ConfirmAction } from './ConfirmAction'
import { quizButton, quizSecondary, SignedOut } from './parts'
const interval=()=>SCREEN_POLL_MS
/** One laptop can drive the event from this page; staff receive the room without any controls. */
export function OrientationScreen({initial,token,eventId}: {initial: ScreenState; token: string; eventId: string|null}) {
  const poll=useQuizPoll(initial,screenStateSchema,'/api/orientation/screen'+(eventId?'?event='+eventId:''),interval)
  const room=poll.data?.room??null, operator=poll.data?.operator??false
  const now=useEventClock(room?timeline(room).serverNow:null,poll.receivedAt,at=>room?nextChangeAt(room,at,{host:true}):null)
  const sound=usePresentationSound(room,now)
  const [entered,setEntered]=useState(false), [resume,setResume]=useState(false), [controls,setControls]=useState(true)
  const [barHeight,setBarHeight]=useState(0), [pending,setPending]=useState(false), [notice,setNotice]=useState(''), [joinUrl,setJoinUrl]=useState('')
  const lock=useRef(false), hide=useRef<ReturnType<typeof setTimeout>|null>(null), bar=useRef<HTMLDivElement|null>(null)
  useKeepAwake(entered)
  useEffect(()=>{ setJoinUrl(window.location.origin+'/orientation'); try { setResume(sessionStorage.getItem('orientation-screen-started')==='1') } catch { /* Start still works. */ } },[])
  const reveal=useCallback(()=>{
    if(!operator || !entered) return
    setControls(true)
    if(hide.current) clearTimeout(hide.current)
    hide.current=setTimeout(()=>setControls(false),CONTROLS_HIDE_MS)
  },[operator,entered])
  useEffect(()=>{ reveal(); return ()=>{ if(hide.current) clearTimeout(hide.current) } },[reveal])
  useEffect(()=>{
    if(!bar.current) return
    const element=bar.current, update=()=>setBarHeight(element.getBoundingClientRect().height)
    update(); const observer=new ResizeObserver(update); observer.observe(element)
    return ()=>observer.disconnect()
  },[entered,operator,room?.eventId])
  async function start() {
    const audio=sound.enable()
    const full=document.fullscreenElement?Promise.resolve():document.documentElement.requestFullscreen?.().catch(()=>{})
    await Promise.allSettled([audio,full]); setEntered(true)
    try { sessionStorage.setItem('orientation-screen-started','1') } catch { /* Resume is optional. */ }
  }
  async function command(action: EventCommand) {
    if(lock.current || !operator || !room) return
    lock.current=true; setPending(true); setNotice('')
    try {
      const value=await quizRequest('/api/orientation/screen',{action,eventId:room.eventId,questionId:poll.data?.questionId??room.question?.id??null},token)
      if(value && typeof value==='object' && 'status' in value) {
        if(value.status==='ok'||value.status==='stale') { poll.refresh(); return }
        if(typeof value.status==='string') { setNotice(MESSAGES[value.status]??'The command was not completed.'); return }
      }
      setNotice('The command was not completed.')
    } catch { setNotice('The command could not be confirmed. Check the quiz before trying again.') }
    finally { lock.current=false; setPending(false); poll.refresh() }
  }
  const offset=entered && operator && controls?barHeight:0
  return <div className="orientation-presentation" data-student-app data-orientation-game data-controls={controls?'visible':'hidden'} onPointerMove={reveal} onFocusCapture={reveal} onKeyDownCapture={reveal}>
    {poll.error && <p className="orientation-screen-reconnecting" role="status">Reconnecting…</p>}
    {!entered?<section className="orientation-screen-start"><p>CampusIntell</p><h1>{room?.title??'Orientation quiz'}</h1>
      <button className={quizButton} onClick={()=>{ void start() }}>{resume?'Click to resume':'Start'}</button>
    </section>:!room?<section className="orientation-screen-start">{poll.signedOut?<SignedOut/>:<h1>No quiz is open</h1>}</section>:<>
      {operator && <div className="orientation-screen-controls" ref={bar}><EventConsole compact room={room} now={now} disabled={Boolean(poll.error)||poll.signedOut} pending={pending} notice={notice} onCommand={action=>{ void command(action) }} />
        <div className="orientation-device-row"><details className="orientation-operator-more"><summary>Other controls</summary><div className="orientation-operator-menu">
          {room.phase==='live' && <ConfirmAction key={'skip-'+room.question?.id} action="skip" disabled={pending||Boolean(poll.error)} onConfirm={()=>{ void command('skip') }}><button className={quizSecondary} disabled={pending||Boolean(poll.error)}>Skip to a spare</button></ConfirmAction>}
          {room.phase!=='off' && <ConfirmAction action="off" disabled={pending||Boolean(poll.error)} drawPending={room.drawPending} onConfirm={()=>{ void command('off') }}><button className={quizSecondary} disabled={pending||Boolean(poll.error)}>Switch off</button></ConfirmAction>}
          {/* This page's state has no resetAllowed (the site's setting is host-only), so Reset follows the rule every site
            shares: only once the quiz has ended, and never once it is switched off. */}
          {room.phase==='ended' && <ConfirmAction action="reset" disabled={pending||Boolean(poll.error)||(!poll.data?.questionId&&!room.question)} onConfirm={()=>{ void command('reset') }}><button className={quizSecondary} disabled={pending||Boolean(poll.error)||(!poll.data?.questionId&&!room.question)}>Reset quiz</button></ConfirmAction>}
        </div></details><label className="orientation-volume">Volume on this device <input type="range" min="0" max="1" step="0.05" value={sound.volume} onChange={event=>sound.changeVolume(Number(event.target.value))}/></label></div>
      </div>}
      {!operator && <details className="orientation-device-controls"><summary>Volume on this device</summary><input aria-label="Volume on this device" type="range" min="0" max="1" step="0.05" value={sound.volume} onChange={event=>sound.changeVolume(Number(event.target.value))}/></details>}
      <div className="orientation-hall-frame" style={{marginTop:offset,height:`calc(100dvh - ${offset}px)`}}><PresentationView room={room} now={now} joinUrl={joinUrl}/></div>
    </>}
  </div>
}
