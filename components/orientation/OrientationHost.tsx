'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { HOST_POLL_MS, hostStateSchema, MESSAGES } from '@/lib/orientation/contract'
import type { EventCommand, HostState } from '@/lib/orientation/contract'
import { quizRequest, QuizRequestError } from '@/lib/orientation/client'
import { finishAction, nextChangeAt, timeline } from '@/lib/orientation/event-flow'
import { useQuizPoll } from './useQuizPoll'
import { useEventClock } from './useEventClock'
import { OperatorPlay } from './OperatorPlay'
import { HostPlayTools } from './HostPlayTools'
import { NewQuiz } from './NewQuiz'
import type { QuizDepartment } from './NewQuiz'
import { quizButton } from './parts'

const interval=()=>HOST_POLL_MS
/** End and Draw after the last question are sent once each, with one retry this long after a failure. */
const FINISH_RETRY_MS=2_000
const FINISH_TRIES=2
/** Why a quiz was not created from the question bank; nothing was made in any of these cases. */
const NOT_CREATED: Record<string,string>={
  'quiz-open':'Another quiz is open. Try again once it has ended.',
  'no-bank':'The question bank isn’t loaded yet.',
  'no-department':'That department isn’t available. Choose another.',
}
/** Commands retain their round ID; stale replies are harmless when two operator pages are open. */
export function OrientationHost({ token,initial=null,departments=[] }: { token: string; initial?: HostState|null; departments?: readonly QuizDepartment[] }) {
  const [pending,setPending]=useState(false), [notice,setNotice]=useState(''), [prizesDirty,setPrizesDirty]=useState(false)
  const [creating,setCreating]=useState(false), [createNotice,setCreateNotice]=useState('')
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
  /** A new official draft from the question bank; the reply is its host state, so the page shows it at once. */
  async function create(department: string) {
    if(lock.current) return
    lock.current=true; setPending(true); setCreating(true); setCreateNotice('')
    const sentAt=performance.now()
    try {
      const value=await quizRequest('/api/orientation',{ action:'create',department },token)
      const parsed=hostStateSchema.safeParse(value)
      if(parsed.success) { poll.adopt(parsed.data,sentAt); return }
      const status=value && typeof value==='object' && 'status' in value && typeof value.status==='string'?value.status:''
      setCreateNotice(NOT_CREATED[status]??'The quiz was not created. Try again.')
    } catch(error) {
      // A reply from the site means nothing was created; without one, the quiz may exist, and the refresh shows it.
      setCreateNotice(!(error instanceof QuizRequestError) || error.status===undefined?'The quiz could not be confirmed. Check this page before trying again.'
        :error.status===401 || error.status===409?error.message:'The quiz was not created. Try again.')
    } finally { lock.current=false; setPending(false); setCreating(false); poll.refresh() }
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
  // Offered only before any quiz exists or once the newest one is switched off, so no quiz in progress is left behind.
  const newQuiz=<NewQuiz departments={departments} creating={creating} disabled={disabled} notice={createNotice} onCreate={department=>{ void create(department) }} />
  if(room) return <OperatorPlay data={data} room={room} now={now} token={token} pending={pending} disabled={disabled} notice={poll.error||notice}
    newQuiz={data.phase==='off'?newQuiz:null}
    finalizeBlocked={finalizeBlocked} finishing={finishing?tries>=FINISH_TRIES && !pending?'stuck':'auto':null} origin={origin} onCommand={action=>{ void command(action) }}
    tools={<HostPlayTools data={data} origin={origin} pending={disabled} prizeDraft={prizeDraft} prizesDirty={prizesDirty} onDraft={setPrizeDraft}
      onDirty={dirty=>{ setPrizesDirty(dirty); if(!dirty) setPrizeDraft(undefined) }} command={command} />} />
  if(data.status==='empty') return <div className="orientation-host grid gap-6"><h1 className="text-3xl font-bold">Orientation quiz host</h1>
    {newQuiz}{poll.error && <p role="status">{poll.error}</p>}
  </div>
  return <p role="status">{poll.error||'Loading the host screen…'}</p>
}
