import type { Question } from '@/lib/orientation/contract'
import { QuestionTiles } from './QuestionTiles'
import { quizSecondary } from './parts'
const LONG_PROMPT_CHARACTERS = 180
/**
 * One page from the open to the end of the answer: only the rows change, nothing is written underneath, and a hidden
 * live region says the outcome once. A receipt always belongs to this question.
 */
export function EventQuestion({ q, open, selected, choice = null, busy, uncertain, disconnected, onAnswer }: {
  q: Question; open: boolean; selected: number | null; choice?: number | null
  busy: boolean; uncertain: boolean; disconnected: boolean; onAnswer: (option: number) => void
}) {
  const marked = q.correct !== null
  const outcome = !marked ? '' : selected === q.correct ? 'Correct' : selected === null ? 'No answer' : 'Not this time'
  return <section className="orientation-phone-question" aria-label={q.number === 15 ? 'Final question' : `Question ${q.number}`}>
    <h1 data-length={q.prompt.length > LONG_PROMPT_CHARACTERS ? 'long' : undefined}>{q.prompt}</h1>
    <QuestionTiles options={q.options} correct={q.correct} selected={selected ?? choice} confirmed={selected !== null}
      disabled={!open || disconnected || busy || uncertain || selected !== null} onAnswer={onAnswer} />
    <p className="sr-only" role="status">{outcome}</p>
    {uncertain && selected === null && !marked && <div className="orientation-answer-retry">
      <p role="status">Your answer hasn’t been confirmed.</p>
      {open && !disconnected && <button className={quizSecondary} onClick={() => onAnswer(-1)}>Try this answer again</button>}
    </div>}
  </section>
}
