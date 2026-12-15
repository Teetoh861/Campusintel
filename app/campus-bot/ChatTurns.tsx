// app/campus-bot/ChatTurns.tsx — A Campus Bot page chat's turns. Campus Bot's turns are cards, the student's are bubbles
// on the right, the names for screen readers only. A Campus Bot card opens with how it marked the answer before it (a
// plain line: an icon and a word, never colour alone) or, for an answer from beyond the study guide, the line that says
// so (a reply saved before 14 December 2026 keeps its "not covered" line); then the reply, its memory trick and the
// study guide places it drew on. Its check question is a card of its own; flashcards are a card of their own.
import { CircleCheck, CircleX } from 'lucide-react'
import Link from 'next/link'
import { Fragment } from 'react'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { sourceLine } from '@/lib/campus-bot/page-view'
import { BoldText, replyParagraphs } from '../courses/[slug]/notes/AskCampusBot'
import { ChatFlashcards } from '../courses/[slug]/notes/ChatFlashcards'
import type { PageSource, PageTurn } from '@/lib/campus-bot/page-view'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY
const VERDICT = {
  correct: { label: CAMPUS_BOT_COPY.correct, Icon: CircleCheck },
  'not-quite': { label: CAMPUS_BOT_COPY.notQuite, Icon: CircleX },
} as const

/** "From the ACC101 study guide · Lessons 5.3 and 6.1", each place a link while its topic is in the guide. */
function SourceLine({ code, slug, sources }: { code: string; slug: string; sources: ReadonlyArray<PageSource> }):
  ReactElement {
  const { lead, parts, joiners } = sourceLine(slug, sources)
  return <p className="campus-bot-source">{page.source(code)}{lead}{parts.map((part, index) => <Fragment key={index}>
    {part.href ? <Link href={part.href} prefetch={false} className="campus-bot-source-link">{part.text}</Link> : part.text}
    {joiners[index]}</Fragment>)}</p>
}

export function ChatTurns({ turns, code, slug }: { turns: ReadonlyArray<PageTurn>; code: string; slug: string }):
  ReactElement {
  return <>{turns.map(turn => {
    if (turn.role === 'student') return <div key={turn.id} className="campus-bot-turn" data-role="student">
      <p className="sr-only">{CAMPUS_BOT_COPY.you}</p>
      <p className="campus-bot-text">{turn.text}</p>
    </div>
    if (turn.cards) return <div key={turn.id} className="campus-bot-turn" data-role="bot" data-kind="flashcards">
      <p className="sr-only">{CAMPUS_BOT_COPY.name}</p>
      <ChatFlashcards cards={turn.cards} />
    </div>
    const verdict = turn.verdict === 'correct' || turn.verdict === 'not-quite' ? VERDICT[turn.verdict] : null
    // Only an answer or pushback is from the study guide; a reply saved before kinds says so itself.
    const fromGuide = turn.kind === undefined ? turn.inNotes !== false : turn.kind === 'answer' || turn.kind === 'pushback'
    const sources = fromGuide ? turn.sources ?? [] : []
    const outside = turn.kind === 'beyond' ? page.beyondGuide
      : turn.kind === undefined && turn.inNotes === false ? page.notCovered(code) : null
    return <Fragment key={turn.id}>
      <div className="campus-bot-turn" data-role="bot" data-kind={turn.kind}>
        <p className="sr-only">{CAMPUS_BOT_COPY.name}</p>
        {verdict ? <p className="campus-bot-verdict"><verdict.Icon aria-hidden="true" size={18} strokeWidth={1.75} />
          {verdict.label}</p>
          : outside !== null ? <p className="campus-bot-outside">{outside}</p> : null}
        {replyParagraphs(turn.text, turn.verdict).map((paragraph, index) =>
          <p key={index} className="campus-bot-text"><BoldText text={paragraph} /></p>)}
        {turn.memoryTrick ? <p className="campus-bot-text">{CAMPUS_BOT_COPY.memoryTrick} <BoldText text={turn.memoryTrick} />
        </p> : null}
        {sources.length > 0 ? <SourceLine code={code} slug={slug} sources={sources} /> : null}
      </div>
      {turn.check ? <div className="campus-bot-turn" data-role="bot" data-kind="check">
        <p className="campus-bot-eyebrow">{verdict ? CAMPUS_BOT_COPY.tryAnother : CAMPUS_BOT_COPY.quickCheck}</p>
        <p className="campus-bot-text"><BoldText text={turn.check} /></p>
      </div> : null}
    </Fragment>
  })}</>
}
