import { ChevronDown, ChevronUp, CircleCheck, CircleX, Clock3 } from 'lucide-react'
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
    <p className="orientation-result-position">You're {ordinal(data.me.position)}</p>
    {movement !== 0 && <p className="orientation-result-movement">{movement > 0 ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}{movement > 0 ? 'Up' : 'Down'} {Math.abs(movement)} {Math.abs(movement) === 1 ? 'place' : 'places'}</p>}
    {streak >= 2 ? <p className="orientation-streak">{streak} right in a row</p> : nudge && <p className="orientation-result-nudge">{nudge}</p>}
    <RoomAnswer room={room} brief />
    {room.moments.map((moment, index) => <p className="orientation-result-moment" key={index}>{moment}</p>)}
    <div className="orientation-answer-content"><QuestionTiles options={q.options} correct={q.correct} selected={selected} relevantOnly /></div>
  </section>
}
