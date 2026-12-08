import type { GameStat, Room } from './contract'
import { QUESTION_COUNT } from './contract'
import { optionLetter } from './clock'
import { eventStage, finaleAt, gameStatsOf, statsFact, timeline } from './event-flow'
import { factHeading } from './facts'
import { ordinal } from './personal'

/** One Quiz stats page, read aloud the way the phones word it. */
export function gameStatLine(stat: GameStat): string {
  if (stat.kind === 'toughest') return `Toughest question: ${stat.percentage}% got question ${stat.number} right.`
  if (stat.kind === 'easiest') return `Easiest question: ${stat.percentage}% got question ${stat.number} right.`
  if (stat.kind === 'fastest') return `Fastest answer: ${stat.name}, ${stat.seconds.toFixed(1)} seconds on question ${stat.number}.`
  if (stat.kind === 'streak') return `Longest run: ${stat.streak} right in a row, by ${stat.name}.`
  if (stat.kind === 'climb') return `Biggest climb: ${stat.name} moved up ${stat.places} ${stat.places === 1 ? 'place' : 'places'}.`
  if (stat.kind === 'close_finish') return stat.gap === 0 ? '1st and 2nd finished level on correct answers.'
    : stat.gap === 1 ? 'Just 1 correct answer between 1st and 2nd.' : `Close finish: ${stat.gap} correct answers between 1st and 2nd.`
  if (stat.kind === 'quickest') return `Quickest on average: ${stat.name}, ${stat.seconds.toFixed(1)} seconds per right answer.`
  if (stat.kind === 'answers') return `Answers given: ${stat.count} ${stat.count === 1 ? 'answer' : 'answers'} across the quiz.`
  return `Perfect scores: ${stat.count} ${stat.count === 1 ? 'player' : 'players'} got every question right.`
}

/** Read aloud only the public room projection, including its server-confirmed answer reveal. */
export function mcLine(room: Room, now: number, joinAddress: string): string | null {
  const stage = eventStage(room, now), q = room.question
  if (room.phase === 'off' || stage === 'draft') return null
  if (stage === 'lobby') return `Go to ${joinAddress} and enter Game PIN ${(room.pin ?? '').split('').join(' ')}. Turn your volume up and tap Test sound.`
  // Question 1 opens as the countdown ends; there is no Get ready before it.
  if (stage === 'start') return 'The quiz is starting. Question 1 opens when the countdown ends.'
  if (stage === 'ready' && q) return `Question ${q.number} of ${QUESTION_COUNT} is coming. Get ready.`
  if (stage === 'answering' && q) return `Question ${q.number} of ${QUESTION_COUNT}. ${q.prompt} ${q.options.map((option, index) => `${optionLetter(index)}, ${option}.`).join(' ')}`
  if (stage === 'answer' && q) {
    const closesAt = timeline(room).closesAt
    if (q.correct === null || closesAt === null || timeline(room).serverNow < closesAt) return "Time's up. The answer is coming."
    const fastest = q.fastest ? ` Fastest was ${q.fastest.name} in ${q.fastest.seconds.toFixed(1)} seconds.` : ''
    const right = q.right === null ? '' : ` ${q.right} of ${q.players} got it right.`
    return `The answer is ${optionLetter(q.correct)}, ${q.options[q.correct]}.${right}${fastest}`
  }
  if (stage === 'stats' && q) {
    const fact = statsFact(room)
    if (fact) {
      // Read aloud as two sentences: a heading without end punctuation takes a full stop.
      const heading = factHeading(fact, q.number)
      return heading ? `${/[.!?…]$/.test(heading) ? heading : heading + '.'} ${fact.text}` : fact.text
    }
    if (q.players === 0) return 'Nobody answered.'
    return q.right === null ? null : `${Math.floor(q.right * 100 / q.players)}% got it right.`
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
    return rows.length ? `In ${ordinal(place)} place, with ${rows[0].score} of ${QUESTION_COUNT} correct… ${rows.map(row => row.name).join(' and ')}!` : null
  }
  if (stage === 'game-stat') {
    const stat = gameStatsOf(room)[finaleAt(room, now).index]
    return stat ? gameStatLine(stat) : null
  }
  if (stage === 'departments') {
    const top = room.departments[0]
    return top ? `Top department: ${top.name}, with an average of ${top.average.toFixed(1)} right answers per player.` : null
  }
  if (stage === 'winners') return room.winners.length ? `Congratulations to our prize winners: ${room.winners.map(row => `${row.name}, ${row.prize}`).join('; ')}. Winners, your prize code shows on your phone next.` : null
  return null
}
