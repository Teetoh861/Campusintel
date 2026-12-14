// app/campus-bot/TopicPicker.tsx — A new chat's starters, and the study guide topic one asks for: "Explain a topic
// simply" lists every topic; "Quiz me on a topic" and "Make flashcards" list the topics with enough text for them.
// Tapping the open starter again closes its list.
import { btnGhost } from '@/components/chrome/ui'
import { studentAction } from '@/components/student/ui'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import type { GuideTopic } from '@/lib/campus-bot/page-view'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY
export type Starter = 'explain' | 'quiz' | 'flashcards'
const LABEL: Record<Starter, string> = { explain: page.explainTopic, quiz: page.quizTopic,
  flashcards: CAMPUS_BOT_COPY.makeFlashcards }

export function Starters({ topics, quiz, open, onOpen, onPick }: {
  topics: ReadonlyArray<GuideTopic>; quiz: boolean; open: Starter | null
  onOpen: (starter: Starter | null) => void; onPick: (starter: Starter, topic: GuideTopic) => void
}): ReactElement | null {
  const practice = topics.filter(topic => topic.practice)
  const starters: Starter[] = [...(topics.length > 0 ? ['explain' as const] : []),
    ...(quiz && practice.length > 0 ? ['quiz' as const] : []), ...(practice.length > 0 ? ['flashcards' as const] : [])]
  if (starters.length === 0) return null
  const listed = open === 'explain' ? topics : practice
  return <div className="campus-bot-starters">
    <div className="campus-bot-starter-row">
      {starters.map(starter => <button key={starter} type="button" aria-expanded={open === starter}
        aria-controls={open === starter ? 'campus-bot-topics' : undefined}
        className={studentAction(btnGhost, 'bg-student-surface', 'campus-bot-starter')}
        onClick={() => onOpen(open === starter ? null : starter)}>{LABEL[starter]}</button>)}
    </div>
    {open !== null ? <div id="campus-bot-topics" className="campus-bot-picker">
      <h2 className="campus-bot-picker-heading">{page.chooseTopic}</h2>
      <ul className="campus-bot-topics">
        {listed.map(topic => <li key={topic.itemId}>
          <button type="button" className="campus-bot-topic student-focus-control" onClick={() => onPick(open, topic)}>
            {page.topicRow(topic.number, topic.title)}</button>
        </li>)}
      </ul>
    </div> : null}
  </div>
}
