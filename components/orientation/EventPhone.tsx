'use client'
import type { PlayerState, Rating } from '@/lib/orientation/contract'
import { eventStage } from '@/lib/orientation/event-flow'
import { nudgeLine } from '@/lib/orientation/personal'
import { useEventClock } from './useEventClock'
import { EventQuestion } from './EventQuestion'
import { StartCountdown } from './StartCountdown'
import { RoomAnswer, RoomFacts, RoomFinale, RoomTop } from './RoomCards'
import { PhoneFinal } from './PhoneFinal'
/** Personal information leads; room cards are local when the projector switch is off. */
export function EventPhone({ data,sentAt,receivedAt,selected,pending,uncertain,disconnected,notice,onAnswer,onRate }: {
  data: Extract<PlayerState,{status:'ok'}>; sentAt: number|null; receivedAt: number|null; selected: number|null
  pending: boolean; uncertain: boolean; disconnected: boolean; notice: string
  onAnswer: (option: number)=>void; onRate: (rating: Rating)=>void
}) {
  const now=useEventClock(data.serverNow,receivedAt), room=data.room
  if(!room) return null
  const stage=eventStage(room,now), q=data.question
  const card=['facts','top','final-top'].includes(stage)
  const finale=room.phase==='ended'||room.phase==='off'
  const marked=q && q.correct!==null && Date.parse(data.serverNow)>=Date.parse(q.closesAt)
  const movement=data.personal?.movement, streak=data.personal?.streak??0, nudge=nudgeLine(data)
  return <div className="orientation-phone-game grid gap-5">
    {disconnected && <p role="status" className="orientation-reconnecting">Reconnecting…</p>}
    {data.kind==='practice' && <p className="font-semibold text-student-text-secondary">Practice</p>}
    {finale?<>
      {room.phase==='off' && room.finalizedAt?<><RoomFinale room={room} stage="first" /><RoomFinale room={room} stage="departments" /><RoomFinale room={room} stage="winners" /></>:room.bigScreen && room.phase!=='off'?<p className="text-xl font-bold">Look at the screen</p>:stage==='off'?<h1 className="text-2xl font-bold">The quiz has ended</h1>:<RoomFinale room={room} stage={stage} />}
      <PhoneFinal data={data} room={room} now={now} stage={stage} pending={pending} onRate={onRate} />
    </>:stage==='lobby'?<>
      <h1 className="text-2xl font-bold">You’re in</h1><p className="text-xl font-semibold">{data.me.name}</p>
      <p>Waiting for the host.</p><p className="font-semibold">{data.joined} joined</p>
    </>:stage==='start'||!q?<StartCountdown startsAt={data.startsAt} serverNow={data.serverNow} receivedAt={receivedAt} />:<>
      <EventQuestion key={q.id} q={q} serverNow={data.serverNow} sentAt={sentAt} receivedAt={receivedAt} selected={selected}
        busy={pending} uncertain={uncertain} disconnected={disconnected} onAnswer={onAnswer} compact={card} />
      {marked && <div className="orientation-personal grid gap-2" aria-label="Your position">
        <p className="text-xl font-bold">Position {data.me.position}{movement!==null && movement!==undefined && movement!==0?<span> · {movement>0?'▲':'▼'} {Math.abs(movement)} {Math.abs(movement)===1?'place':'places'}</span>:null}</p>
        {streak>=2 && <p className="font-bold">{streak} in a row</p>}
        {nudge && <p>{nudge}</p>}
      </div>}
      {marked && !room.bigScreen && !card && <RoomAnswer room={room} />}
      {card && (room.bigScreen?<p className="text-xl font-bold">Look at the screen</p>:stage==='facts'?<RoomFacts room={room} />:<RoomTop room={room} final={stage==='final-top'} />)}
    </>}
    {notice && <p role="status">{notice}</p>}
  </div>
}
