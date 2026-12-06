import type { PlayerState } from './contract'
import { eventStage } from './event-flow'

export const PHONE_MUTE_KEY = 'orientation-phone-muted'
/** Events that count as a tap or key press on a phone. A touch pointerdown or touchstart never does, so neither is listed. */
export const PHONE_UNLOCK_EVENTS = ['touchend', 'pointerup', 'click', 'keydown'] as const
const CUE_LIMIT = 256
const URGENT_SECONDS = 5
export type PhoneCue = { key: string; kind: 'tick' | 'urgent' | 'right' | 'not-right' }
/** What one phone knows when it checks for a sound: its last reply, its own answer and its device settings. */
export type PhoneSoundInput = {
  data: PlayerState | null; sentAt: number | null; receivedAt: number | null
  selected: number | null; choosing: boolean; muted: boolean; hidden: boolean
}

/** Stored preferences are optional and untrusted. */
export function phoneMuted(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return JSON.parse(storage?.getItem(PHONE_MUTE_KEY) ?? 'false') === true } catch { return false }
}

/** Only the present second or newly marked answer can sound; never schedule a backlog. */
export function phoneCues(data: PlayerState | null, now: number, selected: number | null, choosing: boolean, latency = 0): PhoneCue[] {
  if (data?.status !== 'ok' || !data.room || !data.question || data.room.phase !== 'live') return []
  const q = data.question, stage = eventStage(data.room, now), prefix = data.eventId + ':' + q.id
  if (stage === 'answering' && q.correct === null && selected === null && !choosing) {
    const seconds = Math.ceil((Date.parse(q.closesAt) - now - Math.max(0, latency)) / 1000)
    if (seconds > 0) return [{ key: prefix + ':tick:' + seconds, kind: seconds <= URGENT_SECONDS ? 'urgent' : 'tick' }]
  }
  if (stage === 'answer' && q.correct !== null && Date.parse(data.serverNow) >= Date.parse(q.closesAt)) {
    return [{ key: prefix + ':result', kind: selected === q.correct ? 'right' : 'not-right' }]
  }
  return []
}

/** The operator's Sound switch, the device mute and a hidden page each silence this phone. */
export function phoneSoundOn(input: PhoneSoundInput): boolean {
  return input.data?.status === 'ok' && Boolean(input.data.room?.sound) && !input.muted && !input.hidden
}

/**
 * One check on the phone's own clock (the reply's server time plus monotonic time since it arrived), using the same
 * round-trip charge as the phone's timer. Every due cue is consumed, so silenced cues never replay; only audible ones return.
 */
export function audibleCues(input: PhoneSoundInput, monotonicNow: number, ledger: PhoneCueLedger): PhoneCue[] {
  if (input.data?.status !== 'ok' || input.receivedAt === null) return []
  const now = Date.parse(input.data.serverNow) + Math.max(0, monotonicNow - input.receivedAt)
  const latency = input.sentAt === null ? 0 : Math.max(0, input.receivedAt - input.sentAt)
  const audible = phoneSoundOn(input), cues: PhoneCue[] = []
  for (const cue of phoneCues(input.data, now, input.selected, input.choosing, latency)) if (ledger.take(cue.key) && audible) cues.push(cue)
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
