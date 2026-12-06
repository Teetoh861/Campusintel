'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import type { PlayerState, Rating } from '@/lib/orientation/contract'
import { eventStage } from '@/lib/orientation/event-flow'
import { CircleCheck, Clock3, Users, Volume2 } from 'lucide-react'
import { personalFinalVisible } from '@/lib/orientation/event-flow'
import { useEventClock } from './useEventClock'
import { EventQuestion } from './EventQuestion'
import { StartCountdown } from './StartCountdown'
import { RoomFacts, RoomFinale, RoomTop } from './RoomCards'
import { PhoneFinal } from './PhoneFinal'
import { PhoneHeader } from './PhoneHeader'
import { PhoneResult } from './PhoneResult'
import { quizSecondary } from './parts'
/** Every phone shows the full public finale before revealing its player's private result. */
export function EventPhone({ data,sentAt,receivedAt,selected,choice=null,pending,uncertain,disconnected,notice,onAnswer,onRate,sound }: {
  data: Extract<PlayerState,{status:'ok'}>; sentAt: number|null; receivedAt: number|null; selected: number|null
  choice?: number|null; pending: boolean; uncertain: boolean; disconnected: boolean; notice: string
  onAnswer: (option: number)=>void; onRate: (rating: Rating)=>void
  sound?: { muted: boolean; available: boolean; toggle: () => void; test: () => void }
}) {
  const now=useEventClock(data.serverNow,receivedAt), room=data.room
  const stage=room?eventStage(room,now):null, q=data.question
  const finale=room?.phase==='ended'||room?.phase==='off'
  const personalFinal=Boolean(room && finale && stage!=='off' && personalFinalVisible(room,now))
  useEffect(()=>{ if(stage) window.scrollTo({top:0,behavior:'instant'}) },[q?.id,stage,personalFinal])
  if(!room || !stage) return null
  const marked=q && q.correct!==null && Date.parse(data.serverNow)>=Date.parse(q.closesAt)
  const answering=stage==='answering' && q
  const remaining=answering?Math.max(0,Date.parse(q.closesAt)-now-Math.max(0,(receivedAt??0)-(sentAt??0))):null
  return <div className="orientation-phone-game">
    <PhoneHeader number={finale?undefined:q?.number} final={finale && stage!=='off'} remaining={remaining} practice={data.kind==='practice'} sound={sound} />
    <div className="orientation-phone-stage" key={`${q?.id??room.eventId}:${stage}:${Boolean(marked)}:${personalFinal}`} data-stage={personalFinal?'personal':stage}>
    {disconnected && <p role="status" className="orientation-reconnecting">Reconnecting…</p>}
    {finale?<>
      {stage==='off'?<div className="orientation-phone-centre"><h1>The quiz has ended</h1><p>Thanks for playing.</p><Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link></div>:personalFinal?<PhoneFinal data={data} room={room} now={now} pending={pending} onRate={onRate} />
        :<RoomFinale room={room} stage={stage} department={data.personal?.department?.name} />}
    </>:stage==='lobby'?<>
      <section className="orientation-phone-centre orientation-phone-lobby"><CircleCheck className="orientation-lobby-check" aria-hidden="true" />
        <h1>You're in</h1><p className="orientation-player-name">{data.me.name}</p>
        <p className="orientation-player-count"><Users aria-hidden="true" />{data.joined} joined</p>
        {sound?.available && <div className="orientation-test-sound"><button type="button" className={quizSecondary} onClick={sound.test}><Volume2 aria-hidden="true" />Test sound</button>
          <p>The quiz plays soft sounds. Turn your volume up and silent mode off.</p></div>}
        <p className="orientation-waiting" role="status"><Clock3 aria-hidden="true" />Waiting for the host</p>
      </section>
    </>:stage==='start'||!q?<StartCountdown startsAt={data.startsAt} serverNow={data.serverNow} receivedAt={receivedAt} showFormat />:<>
      {stage==='ready'?<section className="orientation-phone-centre orientation-phone-ready"><h1>Get ready</h1><p role="timer">{Math.ceil(Math.max(0,Date.parse(q.opensAt)-now)/1000)}</p></section>
        :['facts','top','final-top'].includes(stage)?stage==='facts'?<RoomFacts room={room} />:<RoomTop room={room} final={stage==='final-top'} own={{name:data.me.name,position:data.me.position,score:data.me.score,movement:data.personal?.movement??null,isMe:true}} />
        :marked?<PhoneResult data={data} q={q} room={room} selected={selected} />
        :<EventQuestion q={q} serverNow={data.serverNow} sentAt={sentAt} receivedAt={receivedAt} selected={selected} choice={choice}
          busy={pending} uncertain={uncertain} disconnected={disconnected} onAnswer={onAnswer} />}
    </>}
    {notice && <p role="status">{notice}</p>}
    </div>
  </div>
}
