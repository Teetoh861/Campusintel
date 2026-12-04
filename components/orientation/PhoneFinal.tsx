'use client'
import { useState } from 'react'
import Link from 'next/link'
import type { PlayerState, Rating, Room } from '@/lib/orientation/contract'
import { personalFinalVisible } from '@/lib/orientation/event-flow'
import { ordinal } from '@/lib/orientation/personal'
import { shareResult } from '@/lib/orientation/share'
import { Claim, quizSecondary } from './parts'
/** Prize and result details wait for the first-place reveal; switching off reveals the complete result. */
export function PhoneFinal({ data,room,now,stage,pending,onRate }: {
  data: Extract<PlayerState,{status:'ok'}>; room: Room; now: number; stage: string; pending: boolean; onRate: (rating: Rating)=>void
}) {
  const [sharing,setSharing]=useState(false), [notice,setNotice]=useState('')
  if(!personalFinalVisible(room,now)) return null
  const department=data.personal?.department
  const finished=stage==='winners'||room.phase==='off'
  return <div className="grid gap-5">
    <p className="text-xl font-bold">You finished {ordinal(data.me.position)} of {data.joined} · {data.me.score} correct</p>
    <Claim me={data.me} />
    {department && (stage==='departments'||finished) && <p className="text-lg font-semibold">{department.name} · {ordinal(department.position)} of {department.total} departments</p>}
    {finished && <>
      <section className="grid gap-3"><h2 className="text-xl font-bold">How was the quiz?</h2><div className="grid gap-2">
        {(['loved','okay','not-for-me'] as const).map(rating=><button key={rating} className={quizSecondary} disabled={pending||room.phase==='off'} aria-pressed={data.rating===rating}
          onClick={()=>onRate(rating)}>{rating==='loved'?'Loved it':rating==='okay'?'It was okay':'Not for me'}{data.rating===rating?' ✓':''}</button>)}
      </div>{pending && <p role="status">Updating your rating…</p>}</section>
      {data.kind==='official' && <button className={quizSecondary} disabled={sharing} onClick={async()=>{
        if(sharing) return
        setSharing(true); setNotice('')
        try { await shareResult({position:data.me.position,total:data.joined,correct:data.me.score}) }
        catch { setNotice('The image could not be created. Try again.') }
        finally { setSharing(false) }
      }}>{sharing?'Creating your image…':'Share my result'}</button>}
      {notice && <p role="status">{notice}</p>}
      <Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link>
    </>}
  </div>
}
