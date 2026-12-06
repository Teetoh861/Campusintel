import type { Room } from './contract'
import type { EventStage } from './event-flow'
import { eventStage, nextChangeAt, secondsDue, timeline } from './event-flow'

/**
 * One phone's estimate of when the current question opens and closes, on its own monotonic clock (performance.now()).
 * The server stamped each reply at some moment between the request leaving (sentAt) and the reply arriving (receivedAt), so
 * sentAt + (closesAt - serverNow) is never after the true close, and receivedAt + (opensAt - serverNow) is never before the
 * true open. The countdown therefore never outlasts the server's, and taps never open early.
 */
export type QuestionClock = { id: string; open: number; close: number }
/** What one reply tells the phone about its question: server times in ms, and the phone's own send and receipt times. */
export type ClockSample = { id: string; opensAt: number; closesAt: number; serverNow: number; sentAt: number; receivedAt: number }
/** A better sample moves the estimate only by this much or more, so small differences between polls never touch the countdown. */
export const QUESTION_CLOCK_STEP_MS = 250

/**
 * A new question takes its first reply's bounds. Until the question opens on this phone, a later reply can tighten them:
 * the close only moves later and the open only moves earlier, each by at least QUESTION_CLOCK_STEP_MS. From the open on,
 * both stay fixed for the question, so an ordinary poll never restarts or shifts the countdown.
 */
export function updateQuestionClock(clock: QuestionClock | null, sample: ClockSample, now: number): QuestionClock {
  const close = sample.sentAt + (sample.closesAt - sample.serverNow)
  const open = sample.receivedAt + (sample.opensAt - sample.serverNow)
  if (!clock || clock.id !== sample.id) return { id: sample.id, open, close }
  if (now >= clock.open) return clock
  const later = close - clock.close >= QUESTION_CLOCK_STEP_MS ? close : clock.close
  const earlier = clock.open - open >= QUESTION_CLOCK_STEP_MS ? open : clock.open
  return later === clock.close && earlier === clock.open ? clock : { id: clock.id, open: earlier, close: later }
}

/** The sample one reply carries, from its room's times (parsed once per reply); null without a question or a measured exchange. */
export function questionSample(room: Room | undefined, sentAt: number | null, receivedAt: number | null): ClockSample | null {
  const q = room?.question
  if (!room || !q || sentAt === null || receivedAt === null) return null
  const t = timeline(room)
  if (t.opensAt === null || t.closesAt === null) return null
  return { id: q.id, opensAt: t.opensAt, closesAt: t.closesAt, serverNow: t.serverNow, sentAt, receivedAt }
}

/** Milliseconds left on this phone's countdown for question `id` at local time `local`; null before it opens here or without its clock. */
export function questionRemaining(clock: QuestionClock | null, id: string | null | undefined, local: number): number | null {
  if (!clock || clock.id !== id || local < clock.open) return null
  return Math.max(0, clock.close - local)
}

/** Taps count from this phone's open until its close. */
export function questionOpen(clock: QuestionClock | null, id: string | null | undefined, local: number): boolean {
  return Boolean(clock) && clock!.id === id && local >= clock!.open && local < clock!.close
}

/** The next local instant at which taps open, or the countdown shows a new second or reaches zero; null after the close. */
export function questionClockDue(clock: QuestionClock | null, local: number): number | null {
  if (!clock) return null
  return local < clock.open ? clock.open : secondsDue(clock.close, local)
}

/**
 * The stage a phone shows: the latest reply's (`now`, server clock), except that a question that has opened on this phone
 * (`local`, its monotonic clock) never goes back to its Get ready or start count. A reply stamped just before the open can
 * arrive after it; following it would take the question away and restart the countdown.
 */
export function phoneStage(room: Room, now: number, clock: QuestionClock | null, local: number | null): EventStage {
  const stage = eventStage(room, now)
  if (stage !== 'start' && stage !== 'ready') return stage
  return local !== null && Boolean(clock) && clock!.id === room.question?.id && local >= clock!.open ? 'answering' : stage
}

/**
 * The next server-clock instant a phone's view changes by itself: a stage boundary from the latest reply or, from the
 * question's Get ready to its close, its own open and countdown. `receivedAt` is the latest reply's arrival on the phone's
 * monotonic clock.
 */
export function phoneChangeAt(room: Room, now: number, clock: QuestionClock | null, receivedAt: number): number | null {
  const stage = nextChangeAt(room, now)
  if (!clock || clock.id !== room.question?.id) return stage
  const serverNow = timeline(room).serverNow, local = receivedAt + (now - serverNow), shown = phoneStage(room, now, clock, local)
  if (shown !== 'start' && shown !== 'ready' && shown !== 'answering') return stage
  const due = questionClockDue(clock, local), own = due === null ? null : serverNow + (due - receivedAt)
  return own === null ? stage : stage === null ? own : Math.min(stage, own)
}
