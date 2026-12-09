import { ChevronDown } from 'lucide-react'
import { z } from 'zod'
import { studentFocusControl } from '@/components/student/ui'
import type { HostState, Room } from '@/lib/orientation/contract'
import { personalFinalVisible } from '@/lib/orientation/event-flow'

type Quiz = HostState['events'][number]
/** The page address names the quiz on screen as ?event=<id>, which the host route reads too. */
const QUIZ_PARAM = 'event'
/** The host route refuses any other form of id. */
const quizId = z.string().uuid()
/** A quiz that has started says where it stands; one not yet started says nothing more. */
const STANDING: Partial<Record<Quiz['phase'], string>> = { lobby: 'Lobby open', live: 'In progress', ended: 'Ended', off: 'Switched off' }

/** "<title> · Practice" or "<title> · Official", then " · Lobby open", " · In progress", " · Ended" or " · Switched off". */
export function quizLabel(quiz: Quiz): string {
  const standing = STANDING[quiz.phase]
  return `${quiz.title} · ${quiz.kind === 'practice' ? 'Practice' : 'Official'}${standing ? ` · ${standing}` : ''}`
}

/**
 * There is another quiz to switch to, and nothing of the quiz on screen is playing: it has not opened, it is switched
 * off, or it has ended and its finale is over (prize collection). An ended quiz's draw and finale still play on every
 * phone, so until then the page stays as it is in the lobby and the questions.
 */
export function quizPickerShown(quizzes: readonly Quiz[], room: Room, now: number): boolean {
  if (quizzes.length < 2) return false
  return room.phase === 'draft' || room.phase === 'off' || (room.phase === 'ended' && personalFinalVisible(room, now))
}

/** The quiz a page address names: its id when the host route would accept it, or `refused` when it names one in any other form. */
export function quizFromAddress(search: string): { id: string | null; refused: boolean } {
  const value = new URLSearchParams(search).get(QUIZ_PARAM)
  if (value === null) return { id: null, refused: false }
  return quizId.safeParse(value).success ? { id: value.toLowerCase(), refused: false } : { id: null, refused: true }
}

/**
 * Keeps the quiz on screen in the page address, so a reload opens it again; null takes it out. The router must already
 * hold the browser history: a replace made before then wipes its record of this entry.
 */
export function keepQuizInAddress(id: string | null) {
  const url = new URL(window.location.href)
  if (id === null) url.searchParams.delete(QUIZ_PARAM)
  else url.searchParams.set(QUIZ_PARAM, id)
  if (url.href !== window.location.href) window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
}

/** Every imported quiz, newest first as the server lists them, on one line as wide as the setup column's content. */
export function HostQuizPicker({ quizzes, value, disabled, onChoose }: {
  quizzes: readonly Quiz[]; value: string; disabled: boolean; onChoose: (id: string) => void
}) {
  return <label className="flex min-w-0 max-w-[640px] items-center gap-3">
    <span className="flex-none text-[15px] font-bold text-student-text-secondary">Quiz</span>
    <span className="student-filter-control min-w-0 flex-1">
      {/* A label too long for the line ends in an ellipsis rather than a cut letter; the open list shows it whole. */}
      <select className={'student-filter-select truncate ' + studentFocusControl} value={value} disabled={disabled}
        onChange={event => { const id = event.target.value; if (quizzes.some(quiz => quiz.id === id)) onChoose(id) }}>
        {quizzes.map(quiz => <option key={quiz.id} value={quiz.id}>{quizLabel(quiz)}</option>)}
      </select>
      <ChevronDown aria-hidden="true" size={18} strokeWidth={1.75} />
    </span>
  </label>
}
