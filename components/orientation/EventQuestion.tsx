import type { Question } from '@/lib/orientation/contract'
import { QUESTION_COUNT } from '@/lib/orientation/contract'
import type { QuestionClock } from '@/lib/orientation/question-clock'
import { questionOpen } from '@/lib/orientation/question-clock'
import { QuestionTiles } from './QuestionTiles'
import { quizSecondary } from './parts'
const LONG_PROMPT_CHARACTERS = 180
/**
 * One page from the open to the end of the answer: only the rows change, nothing is written underneath, and a hidden
 * live region says the outcome once. A receipt always belongs to this question. A tap counts only inside this phone's own
 * open and close for the question, checked at the moment of the tap.
 */
export function EventQuestion({ q, open, clock, selected, choice = null, busy, uncertain, disconnected, onAnswer }: {
  q: Question; open: boolean; clock: QuestionClock | null; selected: number | null; choice?: number | null
  busy: boolean; uncertain: boolean; disconnected: boolean; onAnswer: (option: number) => void
}) {
  const answer = (option: number) => { if (open && questionOpen(clock, q.id, performance.now())) onAnswer(option) }
  const marked = q.correct !== null
  const outcome = !marked ? '' : selected === q.correct ? 'Correct' : selected === null ? 'No answer' : 'Not this time'
  return <section className="orientation-phone-question" aria-label={q.number === QUESTION_COUNT ? 'Final question' : `Question ${q.number}`}>
    <h1 data-length={q.prompt.length > LONG_PROMPT_CHARACTERS ? 'long' : undefined}>{q.prompt}</h1>
    <QuestionTiles options={q.options} correct={q.correct} selected={selected ?? choice} confirmed={selected !== null}
      disabled={!open || disconnected || busy || uncertain || selected !== null} onAnswer={answer} />
    <p className="sr-only" role="status">{outcome}</p>
    {uncertain && selected === null && !marked && <div className="orientation-answer-retry">
      <p role="status">Your answer hasn’t been confirmed.</p>
      {open && !disconnected && <button className={quizSecondary} onClick={() => answer(-1)}>Try this answer again</button>}
    </div>}
  </section>
}
