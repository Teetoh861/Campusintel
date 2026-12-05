import { CircleCheck, CircleX, Clock3 } from 'lucide-react'
import type { PlayerState, Question, Room } from '@/lib/orientation/contract'
import { nudgeLine, ordinal } from '@/lib/orientation/personal'
import { QuestionTiles } from './QuestionTiles'
import { RoomAnswer } from './RoomCards'

/** The personal outcome, correct answer and own wrong pick are immediately visible. */
export function PhoneResult({ data, q, room, selected }: { data: Extract<PlayerState, { status: 'ok' }>; q: Question; room: Room; selected: number | null }) {
  const correct = selected === q.correct, missed = selected === null
  const Icon = correct ? CircleCheck : missed ? Clock3 : CircleX
  const movement = data.personal?.movement ?? 0, streak = data.personal?.streak ?? 0, nudge = nudgeLine(data)
  return <section className="orientation-result" data-result={correct ? 'correct' : missed ? 'missed' : 'incorrect'}>
    <div className="orientation-result-state" role="status"><Icon aria-hidden="true" /><h1>{correct ? 'Correct' : missed ? 'No answer' : 'Not this time'}</h1></div>
    <p className="orientation-result-position">You’re {ordinal(data.me.position)}{movement !== 0 ? `, ${movement > 0 ? 'up' : 'down'} ${Math.abs(movement)} ${Math.abs(movement) === 1 ? 'place' : 'places'}` : ''}</p>
    {streak >= 2 && <p className="orientation-streak">{streak} in a row</p>}
    <RoomAnswer room={room} brief />
    {room.moments.map((moment, index) => <p className="orientation-result-moment" key={index}>{moment}</p>)}
    {nudge && <p className="orientation-result-nudge">{nudge}</p>}
    <div className="orientation-answer-content"><QuestionTiles options={q.options} correct={q.correct} selected={selected} relevantOnly /></div>
  </section>
}
