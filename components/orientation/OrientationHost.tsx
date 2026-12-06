'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { HOST_POLL_MS, hostStateSchema, MESSAGES } from '@/lib/orientation/contract'
import type { EventCommand, HostState } from '@/lib/orientation/contract'
import { quizRequest } from '@/lib/orientation/client'
import { useQuizPoll } from './useQuizPoll'
import { useEventClock } from './useEventClock'
import { OperatorPlay } from './OperatorPlay'
import { HostPlayTools } from './HostPlayTools'
import { quizButton } from './parts'

const interval=()=>HOST_POLL_MS
/** Commands retain their round ID; stale replies are harmless when two operator pages are open. */
export function OrientationHost({ token,initial=null }: { token: string; initial?: HostState|null }) {
  const [eventId,setEventId]=useState<string|null>(null)
  const [pending,setPending]=useState(false), [notice,setNotice]=useState(''), [prizesDirty,setPrizesDirty]=useState(false)
  const [origin,setOrigin]=useState('')
  const [prizeDraft,setPrizeDraft]=useState<string[]|undefined>()
  const lock=useRef(false)
  const poll=useQuizPoll(initial,hostStateSchema,'/api/orientation/host'+(eventId?'?event='+eventId:''),interval)
  const data=poll.data, room=data?.room??null
  const now=useEventClock(room?.serverNow,poll.receivedAt)
  useEffect(()=>setOrigin(window.location.origin),[])
  useEffect(()=>{ setPrizesDirty(false); setPrizeDraft(undefined) },[data?.eventId])
  useEffect(()=>{ if(data?.phase==='draft') { setPrizesDirty(false); setPrizeDraft(undefined) } },[data?.phase])
  useEffect(()=>{ if(eventId===null && data?.eventId) setEventId(data.eventId) },[eventId,data?.eventId])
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
  if(poll.signedOut) return <div className="grid gap-4"><h1 className="text-2xl font-bold">Host access required</h1><Link className={quizButton} href="/login?next=/admin">Sign in</Link></div>
  if(!data) return <p role="status">{poll.error||'Loading the host screen…'}</p>
  const selected=!eventId || data.eventId===eventId
  const disabled=pending || Boolean(poll.error) || !selected
  if(!selected) return <p role="status">Loading the selected quiz…</p>
  if(room && selected) return <OperatorPlay data={data} room={room} now={now} pending={pending} disabled={disabled} notice={poll.error||notice}
    finalizeBlocked={prizesDirty || (data.phase==='lobby' && !data.winnerCount)} origin={origin} onCommand={action=>{ void command(action) }}
    tools={<HostPlayTools data={data} eventId={eventId} origin={origin} pending={disabled} onSelect={setEventId} prizeDraft={prizeDraft} prizesDirty={prizesDirty} onDraft={setPrizeDraft}
      onDirty={dirty=>{ setPrizesDirty(dirty); if(!dirty) setPrizeDraft(undefined) }} command={command} />} />
  if(data.status==='empty') return <div className="orientation-host grid gap-6"><h1 className="text-3xl font-bold">Orientation quiz host</h1>
    <p>Import a checked question pack with scripts/orientation/import.cjs, then reload this page.</p>
  </div>
  return <p role="status">{poll.error||'Loading the host screen…'}</p>
}
