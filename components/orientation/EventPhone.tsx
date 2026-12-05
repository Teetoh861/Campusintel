'use client'
import Link from 'next/link'
import type { PlayerState, Rating } from '@/lib/orientation/contract'
import { eventStage } from '@/lib/orientation/event-flow'
import { CircleCheck, Clock3, Users } from 'lucide-react'
import { personalFinalVisible } from '@/lib/orientation/event-flow'
import { useEventClock } from './useEventClock'
import { EventQuestion } from './EventQuestion'
import { StartCountdown } from './StartCountdown'
import { RoomFacts, RoomFinale, RoomTop } from './RoomCards'
import { PhoneFinal } from './PhoneFinal'
import { PhoneHeader } from './PhoneHeader'
import { PhoneResult } from './PhoneResult'
import { quizSecondary } from './parts'
/** Personal information leads; room cards are local when the projector switch is off. */
export function EventPhone({ data,sentAt,receivedAt,selected,choice=null,pending,uncertain,disconnected,notice,onAnswer,onRate,sound }: {
  data: Extract<PlayerState,{status:'ok'}>; sentAt: number|null; receivedAt: number|null; selected: number|null
  choice?: number|null; pending: boolean; uncertain: boolean; disconnected: boolean; notice: string
  onAnswer: (option: number)=>void; onRate: (rating: Rating)=>void
  sound?: { muted: boolean; available: boolean; toggle: () => void }
}) {
  const now=useEventClock(data.serverNow,receivedAt), room=data.room
  if(!room) return null
  const stage=eventStage(room,now), q=data.question
  const finale=room.phase==='ended'||room.phase==='off'
  const marked=q && q.correct!==null && Date.parse(data.serverNow)>=Date.parse(q.closesAt)
  const answering=stage==='answering' && q
  const remaining=answering?Math.max(0,Date.parse(q.closesAt)-now-Math.max(0,(receivedAt??0)-(sentAt??0))):null
  return <div className="orientation-phone-game">
    <PhoneHeader number={finale?undefined:q?.number} remaining={remaining} practice={data.kind==='practice'} sound={sound} />
    <div className="orientation-phone-stage" key={`${q?.id??room.eventId}:${stage}:${Boolean(marked)}`} data-stage={stage}>
    {disconnected && <p role="status" className="orientation-reconnecting">Reconnecting…</p>}
    {finale?<>
      {stage==='off'?<div className="orientation-phone-centre"><h1>The quiz has ended</h1><Link className={quizSecondary} href="/dashboard">Continue to CampusIntell</Link></div>:personalFinalVisible(room,now)?<PhoneFinal data={data} room={room} now={now} stage={stage} pending={pending} onRate={onRate} />
        :room.bigScreen?<div className="orientation-phone-centre"><h1>Look at the screen</h1></div>:<RoomFinale room={room} stage={stage} />}
    </>:stage==='lobby'?<>
      <section className="orientation-phone-centre orientation-phone-lobby"><CircleCheck className="orientation-lobby-check" aria-hidden="true" />
        <h1>You’re in</h1><p className="orientation-player-name">{data.me.name}</p>
        <p className="orientation-player-count"><Users aria-hidden="true" />{data.joined} joined</p>
        <p className="orientation-waiting" role="status"><Clock3 aria-hidden="true" />Waiting for the host</p>
      </section>
    </>:stage==='start'||!q?<StartCountdown startsAt={data.startsAt} serverNow={data.serverNow} receivedAt={receivedAt} />:<>
      {stage==='ready'?<section className="orientation-phone-centre orientation-phone-ready"><h1>Get ready</h1><p role="timer">{Math.ceil(Math.max(0,Date.parse(q.opensAt)-now)/1000)}</p></section>
        :['facts','top','final-top'].includes(stage)?room.bigScreen?<div className="orientation-phone-centre"><h1>Look at the screen</h1></div>:stage==='facts'?<RoomFacts room={room} />:<RoomTop room={room} final={stage==='final-top'} />
        :marked?<PhoneResult data={data} q={q} room={room} selected={selected} />
        :<EventQuestion q={q} serverNow={data.serverNow} sentAt={sentAt} receivedAt={receivedAt} selected={selected} choice={choice}
          busy={pending} uncertain={uncertain} disconnected={disconnected} onAnswer={onAnswer} />}
    </>}
    {notice && <p role="status">{notice}</p>}
    </div>
  </div>
}
