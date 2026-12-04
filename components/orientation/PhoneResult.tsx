import { CircleCheck, CircleX, Clock3 } from 'lucide-react'
import type { PlayerState, Question, Room } from '@/lib/orientation/contract'
import { nudgeLine } from '@/lib/orientation/personal'
import { QuestionTiles } from './QuestionTiles'
import { RoomAnswer } from './RoomCards'

/** The personal outcome leads; the answer and room details are available on request. */
export function PhoneResult({ data, q, room, selected }: { data: Extract<PlayerState, { status: 'ok' }>; q: Question; room: Room; selected: number | null }) {
  const correct = selected === q.correct, missed = selected === null
  const Icon = correct ? CircleCheck : missed ? Clock3 : CircleX
  const movement = data.personal?.movement ?? 0, streak = data.personal?.streak ?? 0, nudge = nudgeLine(data)
  return <section className="orientation-result" data-result={correct ? 'correct' : missed ? 'missed' : 'incorrect'}>
    <div className="orientation-result-state" role="status"><Icon aria-hidden="true" /><h1>{correct ? 'Correct' : missed ? 'No answer' : 'Not this time'}</h1></div>
    <div className="orientation-result-position"><p>Position <strong>{data.me.position}</strong></p>
      {movement !== 0 && <span>{movement > 0 ? 'Up' : 'Down'} {Math.abs(movement)} {Math.abs(movement) === 1 ? 'place' : 'places'}</span>}
    </div>
    {streak >= 2 && <p className="orientation-streak">{streak} in a row</p>}
    <RoomAnswer room={room} brief />
    <details className="orientation-answer-details"><summary>Show answer</summary>
      <div className="orientation-answer-content"><h2>{q.prompt}</h2><QuestionTiles options={q.options} correct={q.correct} selected={selected} />
        {nudge && <p>{nudge}</p>}
        {room.question?.fastest && <p>Fastest: {room.question.fastest.name} · {room.question.fastest.seconds.toFixed(2)} s</p>}
        {room.moments.map((moment, index) => <p key={index}>{moment}</p>)}
      </div>
    </details>
  </section>
}
