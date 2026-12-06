'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Check, CircleCheck, Share2, Trophy } from 'lucide-react'
import type { PlayerState, Rating, Room } from '@/lib/orientation/contract'
import { QUESTION_COUNT } from '@/lib/orientation/contract'
import { formatClaimCode } from '@/lib/orientation/clock'
import { personalFinalVisible } from '@/lib/orientation/event-flow'
import { ordinal } from '@/lib/orientation/personal'
import { shareResult } from '@/lib/orientation/share'
import type { ShareFormat } from '@/lib/orientation/share'
import { quizButton, quizSecondary } from './parts'
import { Leaderboard } from './Leaderboard'

type Player = Extract<PlayerState,{status:'ok'}>
/** The private prize card leads the winner's result, after every public finale screen has played. */
export function PhoneFinal({ data,room,now,pending,onRate }: {
  data: Player; room: Room; now: number; pending: boolean; onRate: (rating: Rating)=>void
}) {
  const [sharing,setSharing]=useState(false), [notice,setNotice]=useState('')
  if(!personalFinalVisible(room,now)) return null
  const me=data.me, department=data.personal?.department, winner=Boolean(me.prize)
  const podium=room.podium.filter(row=>row.position<=3)
  const ownIndex=podium.findIndex(row=>row.position===me.position && row.name===me.name && row.score===me.score)
  const rows=podium.map((row,index)=>({...row,movement:null,isMe:index===ownIndex}))
  const own=ownIndex<0?{name:me.name,position:me.position,score:me.score,movement:null,isMe:true}:undefined
  async function share(format: ShareFormat) {
    if(sharing) return
    setSharing(true); setNotice('')
    try { await shareResult({position:me.position,total:data.joined,correct:me.score,winner},format) }
    catch { setNotice('The image could not be created. Try again.') }
    finally { setSharing(false) }
  }
  return <div className="orientation-phone-final">
    {winner && <section className="orientation-final-prize" aria-label="Your prize">
      <Trophy className="orientation-prize-icon" aria-hidden="true" /><h1>You won a prize</h1>
      <p className="orientation-prize-label">Your prize</p><p className="orientation-prize-name">{me.prize}</p>
      <p className="orientation-ticket-owner">{me.name}</p>
      <div className="orientation-ticket-code">{me.collected?<p className="orientation-collected" role="status"><CircleCheck aria-hidden="true" />Collected</p>:me.claimCode?<><span>Prize code</span><p className="orientation-claim-code">{formatClaimCode(me.claimCode)}</p></>:null}</div>
      {!me.collected && <p className="orientation-prize-instruction">Show this at the CampusIntell table. Staff will check your name.</p>}
    </section>}
    <section className="orientation-final-position" aria-label="Your final result">
      {!winner && <><h1>Your result</h1><strong>{ordinal(me.position)}</strong></>}
      <p>{winner?`${ordinal(me.position)} of ${data.joined}`:`of ${data.joined}`} · {me.score} of {QUESTION_COUNT} correct</p>
    </section>
    <section className="orientation-final-standings"><h2>Final standings</h2><Leaderboard rows={rows} own={own} />
      <dl className="orientation-final-departments">
        {room.departments[0] && <div><dt>Top department</dt><dd>{room.departments[0].name}</dd></div>}
        {department && <div><dt>Your department</dt><dd>{department.name}, <span className="orientation-department-place">{ordinal(department.position)} of {department.total}</span></dd></div>}
      </dl>
    </section>
    <section className="orientation-rating"><h2>How was the quiz?</h2><div>
      {(['loved','okay','not-for-me'] as const).map(rating=><button key={rating} className={quizSecondary} disabled={pending||room.phase==='off'} aria-pressed={data.rating===rating}
        onClick={()=>onRate(rating)}>{data.rating===rating && <Check size={18} aria-hidden="true" />}{rating==='loved'?'Loved it':rating==='okay'?'It was okay':'Not for me'}</button>)}
    </div>{pending && <p role="status">Updating your rating…</p>}</section>
    <div className="orientation-final-actions">
      {data.kind==='official' && <><button className={quizButton} disabled={sharing} onClick={()=>{void share('story')}}><Share2 aria-hidden="true" />{sharing?'Creating your image…':'Share my result'}</button>
        <button className="orientation-text-button" disabled={sharing} onClick={()=>{void share('square')}}>Square version</button></>}
      {notice && <p role="status">{notice}</p>}
      <Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link>
    </div>
  </div>
}
