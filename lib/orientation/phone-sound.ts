import type { PlayerState } from './contract'
import { timeline } from './event-flow'
import type { QuestionClock } from './question-clock'
import { phoneChangeAt, phoneStage, questionRemaining } from './question-clock'

export const PHONE_MUTE_KEY = 'orientation-phone-muted'
/** Events that count as a tap or key press on a phone. A touch pointerdown or touchstart never does, so neither is listed. */
export const PHONE_UNLOCK_EVENTS = ['touchend', 'pointerup', 'click', 'keydown'] as const
const CUE_LIMIT = 256
const URGENT_SECONDS = 5
export type PhoneCue = { key: string; kind: 'tick' | 'urgent' | 'right' | 'not-right' }
/** What one phone knows when it checks for a sound: its last reply, its own clock for the question, its answer and its device settings. */
export type PhoneSoundInput = {
  data: PlayerState | null; receivedAt: number | null; clock: QuestionClock | null
  selected: number | null; choosing: boolean; muted: boolean; hidden: boolean
}

/** Stored preferences are optional and untrusted. */
export function phoneMuted(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return JSON.parse(storage?.getItem(PHONE_MUTE_KEY) ?? 'false') === true } catch { return false }
}

/**
 * Only the present second or newly marked answer can sound; never schedule a backlog. The stage is the one the phone shows
 * (the latest reply's, `now`, server clock); the ticks count the same seconds as its timer, on its own clock for the
 * question (`local`).
 */
export function phoneCues(data: PlayerState | null, now: number, selected: number | null, choosing: boolean, clock: QuestionClock | null, local: number): PhoneCue[] {
  if (data?.status !== 'ok' || !data.room || !data.question || data.room.phase !== 'live') return []
  const q = data.question, t = timeline(data.room), stage = phoneStage(data.room, now, clock, local), prefix = data.eventId + ':' + q.id
  if (t.closesAt === null) return []
  if (stage === 'answering' && q.correct === null && selected === null && !choosing) {
    const left = questionRemaining(clock, q.id, local), seconds = left === null ? 0 : Math.ceil(left / 1000)
    if (seconds > 0) return [{ key: prefix + ':tick:' + seconds, kind: seconds <= URGENT_SECONDS ? 'urgent' : 'tick' }]
  }
  if (stage === 'answer' && q.correct !== null && t.serverNow >= t.closesAt) {
    return [{ key: prefix + ':result', kind: selected === q.correct ? 'right' : 'not-right' }]
  }
  return []
}

/** Milliseconds until the next moment a cue can fall due on this phone's clock, or null until the next reply. */
export function phoneSoundDelay(input: Pick<PhoneSoundInput, 'data' | 'receivedAt' | 'clock'>, monotonicNow: number): number | null {
  if (input.data?.status !== 'ok' || !input.data.room || input.receivedAt === null || input.data.room.phase !== 'live') return null
  const room = input.data.room, now = timeline(room).serverNow + Math.max(0, monotonicNow - input.receivedAt)
  const due = phoneChangeAt(room, now, input.clock, input.receivedAt)
  return due === null ? null : Math.max(0, due - now) + 1
}

/** The operator's Sound switch, the device mute and a hidden page each silence this phone. */
export function phoneSoundOn(input: PhoneSoundInput): boolean {
  return input.data?.status === 'ok' && Boolean(input.data.room?.sound) && !input.muted && !input.hidden
}

/**
 * One check: stages from the latest reply (its server time plus monotonic time since it arrived), ticks from the same
 * question clock as the phone's timer. Every due cue is consumed, so silenced cues never replay; only audible ones return.
 */
export function audibleCues(input: PhoneSoundInput, monotonicNow: number, ledger: PhoneCueLedger): PhoneCue[] {
  if (input.data?.status !== 'ok' || !input.data.room || input.receivedAt === null) return []
  const local = Math.max(input.receivedAt, monotonicNow), now = timeline(input.data.room).serverNow + (local - input.receivedAt)
  const audible = phoneSoundOn(input), cues: PhoneCue[] = []
  for (const cue of phoneCues(input.data, now, input.selected, input.choosing, input.clock, local)) if (ledger.take(cue.key) && audible) cues.push(cue)
  return cues
}

/** Muted, hidden and locked cues are consumed too, so enabling never replays them. */
export class PhoneCueLedger {
  private keys = new Set<string>()
  take(key: string): boolean {
    if (this.keys.has(key)) return false
    this.keys.add(key)
    if (this.keys.size > CUE_LIMIT) this.keys.delete(this.keys.values().next().value ?? '')
    return true
  }
}

/** Plain Web Audio preserves iOS's default silent-switch behavior; no media/session override. */
export class PhoneAudio {
  private muted = false
  private voices = new Set<OscillatorNode>()
  constructor(readonly context: AudioContext) {}
  /** Called inside a tap: resume, and start a one-frame silent buffer, which older iOS versions also need. */
  unlock(): Promise<void> {
    if (this.context.state === 'running') return Promise.resolve()
    const source = this.context.createBufferSource()
    source.buffer = this.context.createBuffer(1, 1, this.context.sampleRate)
    source.connect(this.context.destination)
    source.onended = () => source.disconnect()
    source.start()
    return this.context.resume()
  }
  mute(value: boolean) {
    this.muted = value
    if (value) for (const voice of this.voices) voice.stop()
    if (value) this.voices.clear()
  }
  play(kind: PhoneCue['kind']) {
    if (this.muted || this.context.state !== 'running') return
    const shape = {
      tick: { frequencies: [740], duration: 0.04, peak: 0.08 },
      urgent: { frequencies: [880], duration: 0.05, peak: 0.11 },
      right: { frequencies: [660, 880], duration: 0.09, peak: 0.22 },
      'not-right': { frequencies: [392, 330], duration: 0.11, peak: 0.18 },
    }[kind]
    const at = this.context.currentTime
    shape.frequencies.forEach((frequency, index) => {
      const start = at + index * shape.duration, end = start + shape.duration
      const voice = this.context.createOscillator(), envelope = this.context.createGain()
      voice.type = 'sine'
      voice.frequency.setValueAtTime(frequency, start)
      envelope.gain.setValueAtTime(0.0001, start)
      envelope.gain.exponentialRampToValueAtTime(shape.peak, start + 0.005)
      envelope.gain.exponentialRampToValueAtTime(0.0001, end)
      voice.connect(envelope); envelope.connect(this.context.destination)
      this.voices.add(voice)
      voice.onended = () => { this.voices.delete(voice); voice.disconnect(); envelope.disconnect() }
      voice.start(start); voice.stop(end)
    })
  }
}
