'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import type { PlayerState, Rating, Room } from '@/lib/orientation/contract'
import { QUESTION_COUNT } from '@/lib/orientation/contract'
import { personalFinalVisible } from '@/lib/orientation/event-flow'
import { ordinal } from '@/lib/orientation/personal'
import { shareResult } from '@/lib/orientation/share'
import { Claim, quizSecondary } from './parts'
import { RoomFinale } from './RoomCards'
/** Prize and result details wait for the first-place reveal; switching off reveals the complete result. */
export function PhoneFinal({ data,room,now,stage,pending,onRate }: {
  data: Extract<PlayerState,{status:'ok'}>; room: Room; now: number; stage: string; pending: boolean; onRate: (rating: Rating)=>void
}) {
  const [sharing,setSharing]=useState(false), [notice,setNotice]=useState('')
  if(!personalFinalVisible(room,now)) return null
  const department=data.personal?.department
  const finished=stage==='winners'||room.phase==='off'
  return <div className="orientation-phone-final">
    <section className="orientation-final-position" aria-label="Your final result"><h1>Your result</h1>
      <p><strong>{ordinal(data.me.position)}</strong><span>of {data.joined}</span></p><p>{data.me.score} of {QUESTION_COUNT} correct</p>
    </section>
    <Claim me={data.me} />
    {department && (stage==='departments'||finished) && <p className="text-lg font-semibold">{department.name} · {ordinal(department.position)} of {department.total} departments</p>}
    {finished && <>
      <section className="orientation-rating"><h2>How was the quiz?</h2><div>
        {(['loved','okay','not-for-me'] as const).map(rating=><button key={rating} className={quizSecondary} disabled={pending||room.phase==='off'} aria-pressed={data.rating===rating}
          onClick={()=>onRate(rating)}>{data.rating===rating && <Check size={18} aria-hidden="true" />}{rating==='loved'?'Loved it':rating==='okay'?'It was okay':'Not for me'}</button>)}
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
    {!room.bigScreen && <details className="orientation-answer-details"><summary>Room results</summary><div className="orientation-answer-content">
      <RoomFinale room={room} stage={stage==='departments'?'departments':'winners'} />
    </div></details>}
  </div>
}
