import type { Room } from '@/lib/orientation/contract'
import { DEPARTMENT_MS, PODIUM_STEP_MS, WINNERS_PAGE_MS, WINNERS_PER_PAGE } from '@/lib/orientation/contract'
import { eventStage } from '@/lib/orientation/event-flow'
import { PhoneHeader } from './PhoneHeader'
import { EventQuestion } from './EventQuestion'
import { RoomAnswer, RoomFacts, RoomFinale, RoomTop } from './RoomCards'

/** Preview only the room projection; never invent a student's answer, position or prize. */
export function RoomPhonePreview({ room, now, sentAt, receivedAt }: { room: Room; now: number; sentAt: number | null; receivedAt: number | null }) {
  const stage = eventStage(room, now), q = room.question
  const countdown = stage === 'start' ? room.startsAt : stage === 'ready' ? q?.opensAt : null
  const marked = q && q.correct !== null && now >= Date.parse(q.closesAt)
  const winnersAt = Date.parse(room.finalizedAt ?? room.serverNow) + PODIUM_STEP_MS * 3 + DEPARTMENT_MS
  const page = Math.floor(Math.max(0, now - winnersAt) / WINNERS_PAGE_MS) % Math.max(1, Math.ceil(room.winners.length / WINNERS_PER_PAGE))
  return <div className="orientation-phone-game orientation-phone-preview">
    <PhoneHeader number={q?.number} remaining={stage === 'answering' && q ? Math.max(0, Date.parse(q.closesAt) - now) : null} practice={room.kind === 'practice'} />
    <div className="orientation-phone-stage" data-stage={stage}>
      {stage === 'draft' || stage === 'lobby' ? <div className="orientation-phone-centre"><h1>You’re in</h1><p className="orientation-player-count">{room.joined} joined</p><p className="orientation-waiting">Waiting for the host</p></div>
        : countdown ? <div className="orientation-phone-centre orientation-phone-ready"><h1>{stage === 'start' ? 'The quiz is starting' : 'Get ready'}</h1><p role="timer">{Math.ceil(Math.max(0, Date.parse(countdown) - now) / 1000)}</p></div>
        : stage === 'facts' ? <RoomFacts room={room} /> : stage === 'top' || stage === 'final-top' ? <RoomTop room={room} final={stage === 'final-top'} />
        : q && (stage === 'answering' || stage === 'answer') ? marked ? <section className="orientation-preview-answer"><h1>Answer shown</h1><p>{q.options[q.correct ?? 0]}</p><RoomAnswer room={room} brief /></section>
          : <EventQuestion q={{ id: q.id, number: q.number, prompt: q.prompt, options: q.options, opensAt: q.opensAt, closesAt: q.closesAt, selected: null, correct: null, gotIt: null }} serverNow={room.serverNow} sentAt={sentAt} receivedAt={receivedAt} selected={null} busy={false} uncertain={false} disconnected onAnswer={() => {}} />
          : <RoomFinale room={room} stage={stage} page={page} />}
    </div>
  </div>
}
