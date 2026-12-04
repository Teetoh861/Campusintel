'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { HOST_POLL_MS, hostStateSchema, MESSAGES } from '@/lib/orientation/contract'
import type { EventCommand, HostState } from '@/lib/orientation/contract'
import { quizRequest } from '@/lib/orientation/client'
import { hostRoom } from '@/lib/orientation/event-flow'
import { optionLetter } from '@/lib/orientation/clock'
import { useQuizPoll } from './useQuizPoll'
import { useEventClock } from './useEventClock'
import { EventConsole } from './EventConsole'
import { HostQuestions } from './HostQuestions'
import { HostResults } from './HostResults'
import { HostPrizes } from './HostPrizes'
import { HostJoining } from './HostJoining'
import { HostStaff } from './HostStaff'
import { OperatorPlay } from './OperatorPlay'
import { HostPlayTools } from './HostPlayTools'
import { quizButton, quizInput, quizSecondary } from './parts'

const interval=()=>HOST_POLL_MS
/** Commands retain their round ID; stale replies are harmless when two operator pages are open. */
export function OrientationHost({ token,initial=null }: { token: string; initial?: HostState|null }) {
  const [eventId,setEventId]=useState<string|null>(null)
  const [pending,setPending]=useState(false), [notice,setNotice]=useState(''), [prizesDirty,setPrizesDirty]=useState(false)
  const [origin,setOrigin]=useState('')
  const [prizeDraft,setPrizeDraft]=useState<string[]|undefined>()
  const lock=useRef(false)
  const poll=useQuizPoll(initial,hostStateSchema,'/api/orientation/host'+(eventId?'?event='+eventId:''),interval)
  const data=poll.data, room=data?hostRoom(data):null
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
  const q=room?.question
  if(room && selected && data.phase!=='draft') return <OperatorPlay data={data} room={room} now={now} sentAt={poll.sentAt} receivedAt={poll.receivedAt} pending={pending} disabled={disabled} notice={poll.error||notice}
    finalizeBlocked={prizesDirty || (data.phase==='lobby' && !data.winnerCount)} origin={origin} onCommand={action=>{ void command(action) }}
    tools={<HostPlayTools data={data} eventId={eventId} origin={origin} pending={disabled} onSelect={setEventId} prizeDraft={prizeDraft} prizesDirty={prizesDirty} onDraft={setPrizeDraft}
      onDirty={dirty=>{ setPrizesDirty(dirty); if(!dirty) setPrizeDraft(undefined) }} command={command} />} />
  return <div className="orientation-host grid gap-6">
    {room && selected && <EventConsole room={room} now={now} disabled={disabled} pending={pending} notice={poll.error||notice}
      switchesAvailable={Boolean(data.room)} finalizeBlocked={prizesDirty || (data.phase==='lobby' && !data.winnerCount)}
      onCommand={action=>{ void command(action) }} />}
    <h1 className="text-3xl font-bold">Orientation quiz host</h1>
    <details className="student-surface" open={data.phase==='draft'||undefined}><summary className="min-h-11 cursor-pointer text-xl font-bold">Quiz setup</summary>
      <div className="mt-4 grid gap-5"><label className="grid max-w-xl gap-2 font-semibold">Imported quiz<select className={quizInput} value={eventId??data.eventId??''} disabled={pending} onChange={event=>setEventId(event.target.value)}>
        {data.events.map(event=><option key={event.id} value={event.id}>{event.title} · {event.kind} · {event.phase}</option>)}
      </select></label>
      {selected && <><HostPrizes key={data.eventId} state={data} pending={disabled} draft={prizeDraft} initialDirty={prizesDirty} onDraft={setPrizeDraft}
        onDirty={dirty=>{ setPrizesDirty(dirty); if(!dirty) setPrizeDraft(undefined) }} save={prizes=>command('prizes',undefined,{ prizes })} />
        <HostStaff key={'staff-'+data.eventId} state={data} pending={disabled} add={email=>command('staff-add',undefined,{ email })} remove={id=>{ void command('staff-remove',id) }} />
        <HostJoining origin={origin} pin={data.pin} /><HostQuestions state={data} /></>}
      </div>
    </details>
    {data.status==='empty'?<p>Import a checked question pack with scripts/orientation/import.cjs, then reload this page.</p>:!selected?<p role="status">Loading the selected quiz…</p>:<>
      {data.pin && data.phase==='lobby' && <p className="text-xl font-semibold">Game PIN <span className="font-mono text-3xl tracking-wider">{data.pin}</span></p>}
      {q && data.phase==='live' && <details className="student-surface"><summary className="min-h-11 cursor-pointer text-xl font-bold">Current question</summary>
        <p className="my-4 break-words text-xl font-bold">{q.prompt}</p><ol className="grid gap-2">{q.options.map((text,index)=><li key={index}>{optionLetter(index)}. {text}{index===q.correct && room && Date.parse(room.serverNow)>=Date.parse(q.closesAt) && <strong> · Correct</strong>}</li>)}</ol>
      </details>}
      <details className="student-surface"><summary className="min-h-11 cursor-pointer text-xl font-bold">Players and results</summary>
        <div className="mt-4"><HostResults state={data} pending={disabled} showDrawAction={false} command={(action,target)=>{ void command(action,target) }} /></div>
      </details>
      {(data.phase==='ended'||data.phase==='off') && data.ratings && <section className="student-surface grid gap-3"><h2 className="text-xl font-bold">Quiz ratings</h2>
        {data.ratings.map(row=><p key={row.rating}>{row.rating==='loved'?'Loved it':row.rating==='okay'?'It was okay':'Not for me'} · {row.count} ({row.percentage.toFixed(1)}%)</p>)}
      </section>}
      <details className="student-surface"><summary className="min-h-11 cursor-pointer text-xl font-bold">Other controls</summary><div className="mt-4 grid gap-3">
        {data.phase==='live' && <button className={quizSecondary} disabled={disabled} onClick={()=>{ if(window.confirm('Replace this question with an unused spare? This question will not count.')) void command('skip') }}>Skip to a spare</button>}
        {data.phase!=='off' && <button className={quizSecondary} disabled={disabled} onClick={()=>{ if(window.confirm(data.ties?.needed?'The prize draw is still pending. Switch off and cancel the prizes?':'Switch off this quiz? Joining and play will stop.')) void command('off') }}>Switch off</button>}
        {data.kind==='practice' && data.phase!=='draft' && <button className={quizSecondary} disabled={disabled} onClick={()=>{ if(window.confirm('Reset this practice quiz? Everyone who joined, their answers and the results are removed. The questions, prizes and staff stay.')) void command('reset') }}>Reset practice quiz</button>}
      </div></details>
    </>}
  </div>
}
