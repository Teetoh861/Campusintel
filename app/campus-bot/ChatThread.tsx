// app/campus-bot/ChatThread.tsx — A Campus Bot page chat in the browser: its turns, the starters of a new chat, the
// buttons under Campus Bot's newest turn (or the topics a clarifying question offers, or the lesson pushback cites),
// and the message box. Each message carries an id of its own, so trying again after a lost answer repeats the same
// message; the chat so far is read on the server, never sent. A new chat takes its own address with its first reply; an
// open chat beside the list refreshes the list. A newer saved chat from the server (a reply an earlier try saved, or
// another tab) replaces what is shown while nothing is on its way.
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { btnGhost } from '@/components/chrome/ui'
import { CampusBotStatus } from '@/components/student/CampusBotStatus'
import { studentAction } from '@/components/student/ui'
import { topicSetPath } from '@/lib/ai-practice/topic-contract'
import { sendCourseChatMessage } from '@/lib/campus-bot/client'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { awaitsAnswer, chatPath, lessonToOpen, pageOffers, topicChoices } from '@/lib/campus-bot/page-view'
import { DEFAULT_DEPS as DEFAULT_QUIZ_DEPS, runQuiz } from '../courses/[slug]/notes/QuizMe'
import { ChatTurns } from './ChatTurns'
import { ClosedNotice } from './ClosedNotice'
import { Composer } from './Composer'
import { rememberQuizTopic, takeQuizTopic } from './quiz-topic'
import { Starters } from './TopicPicker'
import type { QuizDeps, QuizView } from '../courses/[slug]/notes/QuizMe'
import type { Starter } from './TopicPicker'
import type { CampusBotProblem, CourseChatResult, CourseTopicAction } from '@/lib/campus-bot/contract'
import type { ChatClosed, GuideTopic, PageMessage, PageOffer, PageTurn } from '@/lib/campus-bot/page-view'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY
const OFFER_LABEL: Record<PageOffer, string> = { 'explain-again': CAMPUS_BOT_COPY.explainAgain,
  flashcards: CAMPUS_BOT_COPY.makeFlashcards, quiz: CAMPUS_BOT_COPY.quiz.start }
const IN_PROGRESS_RETRIES = 6
const IN_PROGRESS_WAIT_MS = 2_500
// From here the list of chats is beside the open chat (styles/campus-bot-page.css).
const LIST_BESIDE_QUERY = '(min-width: 834px)'
// Nothing more can be sent until the student has what the notice asks for.
const CLOSING = new Set(['not-entitled', 'limit', 'locked', 'exam-open', 'signed-out', 'session-changed', 'disabled'])
// The chat was deleted or a cap is reached: a notice takes the message box's place.
const ENDS = new Set<string>(['chat-deleted', 'chat-full', 'course-full', 'saved-full'])
type ChatEnd = Extract<CourseChatResult, { status: 'chat-deleted' | 'chat-full' | 'course-full' | 'saved-full' }>
const isChatEnd = (result: CourseChatResult): result is ChatEnd => ENDS.has(result.status)

type Props = {
  courseSlug: string
  code: string
  /** The saved chat; null for a new one. */
  chatId: string | null
  /** The saved chat's message count, and its turns, as the server read them. */
  revision: number
  saved: ReadonlyArray<PageTurn>
  /** The course's study guide topics for the starters and the buttons; null when they could not be read. */
  topics: ReadonlyArray<GuideTopic> | null
  quizOn: boolean
  closed: ChatClosed | null
  continuityToken: string
  signInHref: string
  reloadHref: string
  /** Injected in tests. */
  send?: typeof sendCourseChatMessage
  newId?: () => string
  quizDeps?: QuizDeps
}
type Pending = PageMessage & { requestId: string }

export function ChatThread({ courseSlug, code, chatId, revision, saved, topics, quizOn, closed, continuityToken,
  signInHref, reloadHref, send = sendCourseChatMessage, newId = () => crypto.randomUUID(),
  quizDeps = DEFAULT_QUIZ_DEPS }: Props): ReactElement {
  const router = useRouter()
  const [view, setView] = useState({ revision, turns: saved })
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [answering, setAnswering] = useState(false)
  const [problem, setProblem] = useState<CampusBotProblem | null>(null)
  const [ended, setEnded] = useState<ChatClosed | null>(null)
  const [quiz, setQuiz] = useState<QuizView>({ writing: false, problem: null })
  const [quizOff, setQuizOff] = useState(false)
  const [starter, setStarter] = useState<Starter | null>(null)
  const run = useRef(0)
  const quizRun = useRef(0)
  const quizTopic = useRef<string | null>(null)
  const quizPending = useRef(new Map<string, string>())
  const log = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement | null>(null)
  if (revision > view.revision && !answering && pending === null) setView({ revision, turns: saved })
  useEffect(() => () => { run.current += 1; quizRun.current += 1 }, [])
  // The newest turn, the wait and any notice stay in view.
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) },
    [view.turns, answering, problem, quiz, ended])

  // A saved reply: a new chat moves to its own address; an open chat refreshes the list beside it, or reads itself again
  // when the reply was saved by an earlier try.
  const settle = useCallback((savedChat: string, reread: boolean) => {
    if (chatId === null) { router.replace(chatPath(courseSlug, savedChat), { scroll: false }); return }
    if (reread || window.matchMedia(LIST_BESIDE_QUERY).matches) router.refresh()
  }, [chatId, courseSlug, router])

  const deliver = useCallback(async (message: Pending) => {
    const mine = ++run.current
    setAnswering(true)
    setProblem(null)
    for (let attempt = 0; ; attempt += 1) {
      const result = await send({ operation: 'course-chat', courseSlug, chatId, requestId: message.requestId,
        message: message.message, ...(message.topicItemId ? { topicItemId: message.topicItemId } : {}),
        ...(message.action ? { action: message.action } : {}), ...(message.mode ? { mode: message.mode } : {}) },
      continuityToken)
      if (run.current !== mine) return
      if (result.status === 'in-progress' && attempt < IN_PROGRESS_RETRIES) {
        await new Promise(resolve => setTimeout(resolve, IN_PROGRESS_WAIT_MS))
        if (run.current !== mine) return
        continue
      }
      setAnswering(false)
      if (result.status === 'answered' || result.status === 'flashcards') {
        const id = `${message.requestId}-reply`
        const reply: PageTurn = result.status === 'flashcards' ? { id, role: 'bot', text: '', cards: result.cards }
          : { id, role: 'bot', text: result.text, kind: result.kind,
            inNotes: result.kind === 'answer' || result.kind === 'pushback', verdict: result.verdict, check: result.check,
            memoryTrick: result.memoryTrick, sources: result.sources.map(source => ({ ...source, linked: true })),
            topics: result.topics, topicAction: result.topicAction }
        setPending(null)
        // Flashcards asked for in words name their topic once made, as a starter's do.
        const asked = (turn: PageTurn): PageTurn => result.status === 'flashcards' && turn.id === message.requestId
          ? { ...turn, action: 'flashcards', topicItemId: result.topicItemId } : turn
        setView(current => ({ revision: current.revision + 2, turns: [...current.turns.map(asked), reply] }))
        settle(result.chatId, false)
        field.current?.focus()
      } else if (result.status === 'saved') {
        setPending(null)
        settle(result.chatId, true)
      } else if (isChatEnd(result)) setEnded({ kind: result.status })
      else setProblem(result)
      return
    }
  }, [chatId, courseSlug, continuityToken, send, settle])

  // A new message replaces one still waiting for Try again: its turn stays in the chat, unanswered.
  const ask = (message: PageMessage) => {
    const next: Pending = { ...message, requestId: newId() }
    setView(current => ({ ...current, turns: [...current.turns, { id: next.requestId, role: 'student', text: message.message,
      topicItemId: message.topicItemId ?? null, ...(message.action ? { action: message.action } : {}) }] }))
    setPending(next)
    setStarter(null)
    setQuiz({ writing: false, problem: null })
    void deliver(next)
  }
  // Quiz me on a topic: the topic set's page, with its way back to this chat. The same request id for the topic as
  // the study guide's own button, so two taps never write two sets.
  const startQuiz = async (itemId: string) => {
    const mine = ++quizRun.current
    quizTopic.current = itemId
    setStarter(null)
    setQuiz({ writing: true, problem: null })
    const result = await runQuiz({ courseSlug, itemId }, continuityToken, quizDeps, () => quizRun.current === mine,
      quizPending.current)
    if (result === null) return
    if (result.status === 'ready') {
      // Back in this chat, a message that follows on ("explain it") is about the topic just quizzed.
      rememberQuizTopic(courseSlug, chatId, itemId)
      router.push(`${topicSetPath(courseSlug, result.setId)}?chat=${chatId ?? 'new'}`)
      return
    }
    setQuiz({ writing: false, problem: result.status === 'disabled' ? null : result })
    if (result.status === 'disabled') setQuizOff(true)
  }
  const pickStarter = (which: Starter, topic: GuideTopic) => {
    if (which === 'quiz') { void startQuiz(topic.itemId); return }
    ask(which === 'explain'
      ? { message: page.explainTopicTurn(topic.title), action: 'explain-topic', topicItemId: topic.itemId, mode: 'reading' }
      : { message: page.flashcardsTurn(topic.title), action: 'flashcards', topicItemId: topic.itemId })
  }
  // A topic a clarifying question offers asks what a starter for it asks.
  const pickTopic = (action: CourseTopicAction, topic: GuideTopic) =>
    pickStarter(action === 'flashcards' ? 'flashcards' : 'explain', topic)
  const pickOffer = (offer: PageOffer, topicItemId: string | null) => {
    if (offer === 'quiz') { if (topicItemId !== null) void startQuiz(topicItemId); return }
    if (offer === 'flashcards') {
      if (topicItemId !== null) ask({ message: CAMPUS_BOT_COPY.makeFlashcards, action: 'flashcards', topicItemId })
      return
    }
    ask({ message: CAMPUS_BOT_COPY.explainAgain, action: 'explain-again',
      ...(topicItemId !== null ? { topicItemId, mode: 'reading' as const } : {}) })
  }

  const closedBy = closed ?? ended
  const stopped = closedBy !== null || (problem !== null && CLOSING.has(problem.status))
  const busy = answering || quiz.writing
  const submit = () => {
    const message = draft.trim()
    if (message === '' || busy || stopped) return
    setDraft('')
    // The topic this tab last quizzed on from this chat goes once, with the next message typed.
    const quizzed = takeQuizTopic(courseSlug, chatId, topics)
    ask({ message, ...(quizzed !== null ? { topicItemId: quizzed } : {}) })
  }
  // Try again repeats the waiting message with its own id: a reply already saved comes back at no cost.
  const retry = pending === null ? undefined : () => { void deliver(pending) }
  const quizRetry = () => { if (quizTopic.current !== null) void startQuiz(quizTopic.current) }
  const offersBusy = busy || stopped || problem !== null || quiz.problem !== null
  const offered = pageOffers(view.turns, topics, quizOn && !quizOff, offersBusy)
  const choices = topicChoices(view.turns, topics, offersBusy)
  const lesson = lessonToOpen(view.turns, courseSlug, offersBusy)
  const flashcards = pending?.action === 'flashcards'

  return <div className="campus-bot-chat">
    <div ref={log} className="campus-bot-log">
      <div className="campus-bot-turns" role="log" aria-live="polite" aria-relevant="additions">
        <ChatTurns turns={view.turns} code={code} slug={courseSlug} />
        {answering ? <p role="status" className="student-practice-help">
          {flashcards ? CAMPUS_BOT_COPY.flashcards.making : CAMPUS_BOT_COPY.answering}</p> : null}
        {problem !== null ? <CampusBotStatus problem={problem} feature={flashcards ? 'flashcards' : 'ask'}
          signInHref={signInHref} reloadHref={reloadHref} onRetry={retry} /> : null}
        {quiz.writing ? <p role="status" className="student-practice-help">{CAMPUS_BOT_COPY.quiz.writing}</p>
          : quiz.problem !== null ? <CampusBotStatus problem={quiz.problem} feature="quiz" signInHref={signInHref}
            reloadHref={reloadHref} onRetry={quizRetry} /> : null}
      </div>
      {offered.offers.length > 0 || lesson !== null ? <div className="campus-bot-offers">
        {offered.offers.map(offer => <button key={offer} type="button"
          className={studentAction(btnGhost, 'bg-student-surface')} onClick={() => pickOffer(offer, offered.topicItemId)}>
          {OFFER_LABEL[offer]}</button>)}
        {lesson !== null ? <Link href={lesson} prefetch={false} className={studentAction(btnGhost, 'bg-student-surface')}>
          {page.openLesson}</Link> : null}
      </div> : null}
      {choices !== null ? <ul className="campus-bot-topics" aria-label={page.chooseTopic}>
        {choices.topics.map(topic => <li key={topic.itemId}>
          <button type="button" className="campus-bot-topic student-focus-control"
            onClick={() => pickTopic(choices.action, topic)}>{page.topicRow(topic.number, topic.title)}</button>
        </li>)}
      </ul> : null}
      {view.turns.length === 0 && !stopped && !busy && topics !== null ? <Starters topics={topics}
        quiz={quizOn && !quizOff} open={starter} onOpen={setStarter} onPick={pickStarter} /> : null}
    </div>
    {closedBy !== null ? <div className="campus-bot-closed"><ClosedNotice closed={closedBy} code={code} slug={courseSlug} /></div>
      : <Composer placeholder={awaitsAnswer(view.turns) ? CAMPUS_BOT_COPY.answerPlaceholder : page.message} draft={draft}
        busy={busy} closed={stopped} fieldRef={field} onDraft={setDraft} onSend={submit} />}
  </div>
}
