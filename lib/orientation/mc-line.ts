import type { Room } from './contract'
import { QUESTION_COUNT } from './contract'
import { optionLetter } from './clock'
import { eventStage } from './event-flow'
import { factHeading } from './facts'
import { ordinal } from './personal'

/** Read aloud only the public room projection, including its server-confirmed answer reveal. */
export function mcLine(room: Room, now: number, joinAddress: string): string | null {
  const stage = eventStage(room, now), q = room.question
  if (room.phase === 'off' || stage === 'draft') return null
  if (stage === 'lobby') return `Go to ${joinAddress} and enter Game PIN ${(room.pin ?? '').split('').join(' ')}. Turn your volume up and tap Test sound.`
  if (stage === 'start') return 'Get ready. Question 1 is coming.'
  if (stage === 'ready' && q) return `Question ${q.number} of ${QUESTION_COUNT} is coming. Get ready.`
  if (stage === 'answering' && q) return `Question ${q.number} of ${QUESTION_COUNT}. ${q.prompt} ${q.options.map((option, index) => `${optionLetter(index)}, ${option}.`).join(' ')}`
  if (stage === 'answer' && q) {
    if (q.correct === null || Date.parse(room.serverNow) < Date.parse(q.closesAt)) return "Time's up. The answer is coming."
    const fastest = q.fastest ? ` Fastest was ${q.fastest.name} in ${q.fastest.seconds.toFixed(1)} seconds.` : ''
    const right = q.right === null ? '' : ` ${q.right} of ${q.players} got it right.`
    return `The answer is ${optionLetter(q.correct)}, ${q.options[q.correct]}.${right}${fastest}`
  }
  if (stage === 'facts') {
    const fact = room.facts[0]
    return fact ? [factHeading(fact), fact.text].filter(Boolean).join(' ') : null
  }
  if (stage === 'top') return `As it stands: ${room.top.slice(0, 3).map(row => `${row.name} ${ordinal(row.position)} with ${row.score}`).join(', ')}. ${QUESTION_COUNT - (q?.number ?? 0)} questions to go.`
  if (stage === 'final-top') {
    const names = room.top.filter(row => row.position === 4).map(row => row.name).join(' and ')
    return names ? `Just off the podium in 4th: ${names}. The top 3 are next.` : 'The top 3 are next.'
  }
  if (stage === 'draw') return 'Confirming the final positions.'
  if (stage === 'third' || stage === 'second' || stage === 'first') {
    const place = stage === 'third' ? 3 : stage === 'second' ? 2 : 1
    const rows = room.podium.filter(row => row.position === place)
    return rows.length ? `In ${ordinal(place)} place, with ${rows[0].score} of ${QUESTION_COUNT} correct: ${rows.map(row => row.name).join(' and ')}!` : null
  }
  if (stage === 'departments') {
    const top = room.departments[0]
    return top ? `Top department: ${top.name}, with an average of ${top.average.toFixed(1)} right answers per player.` : null
  }
  if (stage === 'winners') return room.winners.length ? `Congratulations to our prize winners: ${room.winners.map(row => `${row.name}, ${row.prize}`).join('; ')}. Winners, your prize code shows on your phone next.` : null
  return null
}
