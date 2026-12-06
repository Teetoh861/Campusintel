import { Users, Zap } from 'lucide-react'
import type { Room } from '@/lib/orientation/contract'
import type { EventStage } from '@/lib/orientation/event-flow'
import { eventStage, finaleAt, stageLabel, timeline } from '@/lib/orientation/event-flow'
import { quizQrPath } from '@/lib/orientation/qr'
import { CBrandTexture } from '@/components/student/CBrandTexture'
import { QuestionTiles } from './QuestionTiles'
import { RoomFinale, RoomStats, RoomTop } from './RoomCards'

/** Pages that are navy on the phones are navy here too. */
const SHOW: EventStage[] = ['start','stats','top','final-top','draw','third','second','first','game-stat','departments','winners','off']
const left = (target: number | null, now: number) => target === null ? '…' : Math.ceil(Math.max(0, target - now) / 1000)

/** A single full-size room view: no private player state or host question pack enters this component. */
export function OnPhonesNow({ room, now, origin, joinAddress }: { room: Room; now: number; origin: string; joinAddress: string }) {
  const stage = eventStage(room, now), q = room.question, t = timeline(room)
  const marked = Boolean(q && q.correct !== null && t.closesAt !== null && now >= t.closesAt && t.serverNow >= t.closesAt)
  const step = room.phase === 'ended' && stage === 'game-stat' ? finaleAt(room, now).index : 0
  // Encoding work and the QR itself belong only to the lobby.
  const qr = stage === 'lobby' && room.pin && origin ? quizQrPath(origin + '/orientation#pin=' + room.pin) : null
  // As on the phones, the question stays mounted through its answer and the podium through its three places.
  const page = stage === 'answering' || stage === 'answer' ? 'question:' + q?.id : stage === 'third' || stage === 'second' || stage === 'first' ? 'podium'
    : stage === 'game-stat' ? 'stat:' + step : `${stage}:${q?.id ?? ''}`
  return <section className="orientation-on-phones" aria-label="On phones now">
    <p className="orientation-on-phones-label">On phones now<span> · {stageLabel(room, now)}</span></p>
    <div className={SHOW.includes(stage) ? 'orientation-room-stage orientation-show' : 'orientation-room-stage'} key={page} data-stage={stage}>
      {SHOW.includes(stage) && <CBrandTexture />}
      {stage === 'lobby' ? <div className="orientation-operator-lobby">
        <div className="orientation-operator-join">
          {qr && <div className="orientation-operator-qr"><svg viewBox="0 0 45 45" width="180" height="180" role="img" aria-label="Join the orientation quiz with its PIN" shapeRendering="crispEdges"><path d={qr} fill="currentColor" /></svg><p>Scan to join</p></div>}
          <div><p>Go to</p><p className="orientation-join-address">{joinAddress}</p><p className="orientation-operator-pin-label">Game PIN</p><p className="orientation-operator-game-pin">{room.pin}</p></div>
        </div>
        {room.joiners.length > 0 && <div className="orientation-operator-joiners"><h2>Just joined</h2><ul>{room.joiners.slice(0, 10).map((name, index) => <li key={index}>{name}</li>)}</ul></div>}
      </div> : stage === 'start' ? <section className="orientation-phone-centre orientation-phone-countdown"><h2>The quiz is starting</h2><p role="timer">{left(t.startsAt, now)}</p></section>
        : stage === 'ready' ? <section className="orientation-phone-centre orientation-phone-ready"><h2>Get ready</h2><p role="timer">{left(t.opensAt, now)}</p></section>
        : (stage === 'answering' || stage === 'answer') && q ? <section className="orientation-operator-question" data-marked={marked || undefined}>
          <h2>{q.prompt}</h2><QuestionTiles options={q.options} correct={marked ? q.correct : null} counts={marked ? q.counts : null} everyWrong />
          <footer><p><Users aria-hidden="true" />{q.answered} of {q.players} answered</p>
            {marked && q.fastest && <p><Zap aria-hidden="true" />Fastest correct: {q.fastest.name}, {q.fastest.seconds.toFixed(1)} s</p>}</footer>
        </section> : stage === 'stats' ? <RoomStats room={room} /> : stage === 'top' || stage === 'final-top' ? <RoomTop room={room} final={stage === 'final-top'} />
          : stage === 'off' ? <section className="orientation-phone-centre orientation-phone-ended"><h2>The quiz has ended</h2></section>
          : <RoomFinale room={room} stage={stage} index={step} />}
    </div>
  </section>
}
