'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { HOST_POLL_MS, hostStateSchema, MESSAGES } from '@/lib/orientation/contract'
import type { EventCommand, HostState } from '@/lib/orientation/contract'
import { quizRequest } from '@/lib/orientation/client'
import { finishAction, nextChangeAt, timeline } from '@/lib/orientation/event-flow'
import { useQuizPoll } from './useQuizPoll'
import { useEventClock } from './useEventClock'
import { OperatorPlay } from './OperatorPlay'
import { HostPlayTools } from './HostPlayTools'
import { quizButton } from './parts'

const interval=()=>HOST_POLL_MS
/** End and Draw after the last question are sent once each, with one retry this long after a failure. */
const FINISH_RETRY_MS=2_000
const FINISH_TRIES=2
/** Commands retain their round ID; stale replies are harmless when two operator pages are open. */
export function OrientationHost({ token,initial=null }: { token: string; initial?: HostState|null }) {
  const [pending,setPending]=useState(false), [notice,setNotice]=useState(''), [prizesDirty,setPrizesDirty]=useState(false)
  const [origin,setOrigin]=useState('')
  const [prizeDraft,setPrizeDraft]=useState<string[]|undefined>()
  const [finish,setFinish]=useState({ key:'',tries:0 })
  const lock=useRef(false)
  const poll=useQuizPoll(initial,hostStateSchema,'/api/orientation/host',interval)
  const data=poll.data, room=data?.room??null
  const now=useEventClock(room?timeline(room).serverNow:null,poll.receivedAt,at=>room?nextChangeAt(room,at,{host:true}):null)
  useEffect(()=>setOrigin(window.location.origin),[])
  useEffect(()=>{ setPrizesDirty(false); setPrizeDraft(undefined) },[data?.eventId])
  useEffect(()=>{ if(data?.phase==='draft') { setPrizesDirty(false); setPrizeDraft(undefined) } },[data?.phase])
  async function command(action: EventCommand,target?: string,extra: { prizes?: string[]; email?: string }={}): Promise<boolean> {
    if(lock.current || !data?.eventId) return false
    lock.current=true; setPending(true); setNotice('')
    const sentAt=performance.now()
    try {
      const value=await quizRequest('/api/orientation',{ action,eventId:data.eventId,questionId:data.questionId??null,target,...extra },token)
      const parsed=hostStateSchema.safeParse(value)
      if(parsed.success) { poll.adopt(parsed.data,sentAt); return true }
      if(value && typeof value==='object' && 'status' in value && value.status==='stale') return false
      setNotice(value && typeof value==='object' && 'status' in value && typeof value.status==='string'
        ? MESSAGES[value.status]??'The command was not completed. Check the current quiz.':'The command was not completed.')
    } catch { setNotice('The command could not be confirmed. Check the current quiz before trying again.') }
    finally { lock.current=false; setPending(false); poll.refresh() }
    return false
  }
  const send=useRef(command)
  send.current=command
  // After the last question nothing is pressed: End goes once the final standings hold ends, and Draw once the room asks for one.
  // Each is sent at most twice (once, then one retry); after that the host gets the button.
  const finalizeBlocked=prizesDirty || (data?.phase==='lobby' && !data.winnerCount)
  const finishing=room?finishAction(room,now):null, finishKey=room && finishing?`${room.eventId}:${finishing}`:''
  const tries=finish.key===finishKey?finish.tries:0
  const waiting=!finishing || tries>=FINISH_TRIES || pending || Boolean(poll.error) || finalizeBlocked
  useEffect(()=>{
    if(waiting || !finishing) return
    const timer=setTimeout(()=>{ setFinish({ key:finishKey,tries:tries+1 }); void send.current(finishing) },tries===0?0:FINISH_RETRY_MS)
    return ()=>clearTimeout(timer)
  },[waiting,finishing,finishKey,tries])
  if(poll.signedOut) return <div className="grid gap-4"><h1 className="text-2xl font-bold">Host access required</h1><Link className={quizButton} href="/login?next=/admin">Sign in</Link></div>
  if(!data) return <p role="status">{poll.error||'Loading the host screen…'}</p>
  const disabled=pending || Boolean(poll.error)
  if(room) return <OperatorPlay data={data} room={room} now={now} token={token} pending={pending} disabled={disabled} notice={poll.error||notice}
    finalizeBlocked={finalizeBlocked} finishing={finishing?tries>=FINISH_TRIES && !pending?'stuck':'auto':null} origin={origin} onCommand={action=>{ void command(action) }}
    tools={<HostPlayTools data={data} origin={origin} pending={disabled} prizeDraft={prizeDraft} prizesDirty={prizesDirty} onDraft={setPrizeDraft}
      onDirty={dirty=>{ setPrizesDirty(dirty); if(!dirty) setPrizeDraft(undefined) }} command={command} />} />
  if(data.status==='empty') return <div className="orientation-host grid gap-6"><h1 className="text-3xl font-bold">Orientation quiz host</h1>
    <p>Import a checked question pack with scripts/orientation/import.cjs, then reload this page.</p>
  </div>
  return <p role="status">{poll.error||'Loading the host screen…'}</p>
}
