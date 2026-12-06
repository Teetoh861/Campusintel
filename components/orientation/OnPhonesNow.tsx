import { Clock3, Lock, Users } from 'lucide-react'
import type { Room } from '@/lib/orientation/contract'
import { eventStage, stageLabel } from '@/lib/orientation/event-flow'
import { quizQrPath } from '@/lib/orientation/qr'
import { QuestionTiles } from './QuestionTiles'
import { RoomFacts, RoomFinale, RoomTop } from './RoomCards'

/** A single full-size room view: no private player state or host question pack enters this component. */
export function OnPhonesNow({ room, now, origin, joinAddress }: { room: Room; now: number; origin: string; joinAddress: string }) {
  const stage = eventStage(room, now), q = room.question
  const marked = q && q.correct !== null && now >= Date.parse(q.closesAt) && Date.parse(room.serverNow) >= Date.parse(q.closesAt)
  const countdown = stage === 'start' ? room.startsAt : stage === 'ready' ? q?.opensAt : null
  // Encoding work and the QR itself belong only to the lobby.
  const qr = stage === 'lobby' && room.pin && origin ? quizQrPath(origin + '/orientation#pin=' + room.pin) : null
  return <section className="orientation-on-phones" aria-label="On phones now">
    <p className="orientation-on-phones-label">On phones now · {stageLabel(room, now)}</p>
    <div className="orientation-room-stage" key={`${q?.id ?? room.eventId}:${stage}:${Boolean(marked)}`} data-stage={stage}>
      {stage === 'lobby' ? <div className="orientation-operator-lobby">
        <div className="orientation-operator-join">
          {qr && <div className="orientation-operator-qr"><svg viewBox="0 0 45 45" width="180" height="180" role="img" aria-label="Join the orientation quiz with its PIN" shapeRendering="crispEdges"><path d={qr} fill="currentColor" /></svg><p>Scan to join</p></div>}
          <div><p>Go to</p><p className="orientation-join-address">{joinAddress}</p><p className="orientation-operator-pin-label">Game PIN</p><p className="orientation-operator-game-pin">{room.pin}</p></div>
        </div>
        {room.joiners.length > 0 && <div className="orientation-operator-joiners"><h2>Just joined</h2><ul>{room.joiners.slice(0, 10).map((name, index) => <li key={index}>{name}</li>)}</ul></div>}
      </div> : stage === 'start' || stage === 'ready' ? <section className="orientation-operator-countdown"><h2>{stage === 'start' ? 'The quiz is starting' : 'Get ready'}</h2><p role="timer">{countdown ? Math.ceil(Math.max(0, Date.parse(countdown) - now) / 1000) : '…'}</p></section>
        : (stage === 'answering' || stage === 'answer') && q ? <section className="orientation-operator-question" data-marked={Boolean(marked)}>
          <h2>{q.prompt}</h2><QuestionTiles options={q.options} correct={marked ? q.correct : null} counts={marked ? q.counts : null} />
          {marked ? <footer><p><Users aria-hidden="true" />{q.answered} of {q.players} answered</p>{q.fastest && <p><Clock3 aria-hidden="true" />Fastest correct: {q.fastest.name}, {q.fastest.seconds.toFixed(1)} s</p>}</footer>
            : <footer><p><Lock aria-hidden="true" />{stage === 'answer' ? "Time's up. The answer is coming." : 'The correct answer shows here when time is up.'}</p></footer>}
        </section> : stage === 'facts' ? <RoomFacts room={room} /> : stage === 'top' || stage === 'final-top' ? <RoomTop room={room} final={stage === 'final-top'} />
          : stage === 'off' ? <div className="orientation-finale"><h2>The quiz has ended</h2></div> : <RoomFinale room={room} stage={stage} />}
    </div>
  </section>
}
