import { eventStage, timeline } from './event-flow'
import { GET_READY_MS } from './contract'
import type { Room } from './contract'
export type CueKind='countdown'|'open'|'tick'|'urgent'|'time-up'|'everyone'|'reveal'|'swoosh'|'podium-3'|'podium-2'|'podium-1'
export type Cue={key: string; kind: CueKind}
const LEDGER_KEY='orientation-screen-cues'
const LEDGER_LIMIT=512
/** Reconnects can deliver the same stage many times; only a new key may make a sound. */
export class CueLedger {
  private keys: Set<string>
  constructor(private storage: Pick<Storage,'getItem'|'setItem'>|null) {
    let values: unknown=null
    try { values=JSON.parse(storage?.getItem(LEDGER_KEY)??'null') } catch { /* Storage is optional. */ }
    this.keys=new Set(Array.isArray(values) && values.length<=LEDGER_LIMIT && values.every(value=>typeof value==='string' && value.length<=180)?values:[])
  }
  take(key: string): boolean {
    if(this.keys.has(key)) return false
    this.keys.add(key)
    if(this.keys.size>LEDGER_LIMIT) this.keys.delete(this.keys.values().next().value??'')
    try { this.storage?.setItem(LEDGER_KEY,JSON.stringify([...this.keys])) } catch { /* Memory still prevents repeats. */ }
    return true
  }
}
/** Only the currently visible stage emits cues; reconnecting never plays missed stages in a burst. */
export function stageCues(room: Room,now: number): Cue[] {
  const stage=eventStage(room,now), q=room.question, t=timeline(room), prefix=room.eventId+':'+(q?.id??('start:'+room.startsAt)), cues: Cue[]=[]
  // The start countdown leads straight into question 1; only later questions count down a Get ready.
  if(stage==='start' && t.startsAt!==null) {
    const second=Math.ceil((t.startsAt-now)/1000)
    if(second>0 && second<=10) cues.push({key:prefix+':start:'+second,kind:'countdown'})
  }
  if(stage==='ready' && q && t.opensAt!==null) {
    const second=Math.ceil((t.opensAt-now)/1000)
    if(second>0 && second<=GET_READY_MS/1000) cues.push({key:prefix+':ready:'+second,kind:'countdown'})
  }
  if(stage==='answering' && q && t.closesAt!==null) {
    const second=Math.ceil((t.closesAt-now)/1000)
    cues.push({key:prefix+':open',kind:'open'},{key:prefix+':tick:'+second,kind:second<=5?'urgent':'tick'})
  }
  if(stage==='answer' && q?.correct!==null && q) cues.push({key:prefix+':close',kind:q.closedEarly?'everyone':'time-up'},{key:prefix+':reveal',kind:'reveal'})
  if(stage==='stats'||stage==='top'||stage==='final-top') cues.push({key:prefix+':'+stage,kind:'swoosh'})
  if(stage==='third'||stage==='second'||stage==='first') cues.push({key:room.eventId+':'+room.finalizedAt+':'+stage,kind:stage==='third'?'podium-3':stage==='second'?'podium-2':'podium-1'})
  return cues
}
/** Synthesised tones and a generated noise buffer; the presentation is the only caller. */
export class EventAudio {
  private noise: AudioBuffer
  private level=0.45
  private muted=false
  private master: GainNode
  get volume() { return this.level }
  set volume(value: number) { this.level=value; this.master.gain.setTargetAtTime(this.muted?0:value,this.context.currentTime,0.015) }
  mute(value: boolean) { if(this.muted===value) return; this.muted=value; this.master.gain.setTargetAtTime(value?0:this.level,this.context.currentTime,0.015) }
  constructor(readonly context: AudioContext) {
    this.master=context.createGain(); this.master.gain.value=this.level; this.master.connect(context.destination)
    this.noise=context.createBuffer(1,Math.ceil(context.sampleRate*0.055),context.sampleRate)
    const samples=this.noise.getChannelData(0)
    for(let i=0;i<samples.length;i++) samples[i]=(Math.random()*2-1)*(1-i/samples.length)
  }
  private tone(frequency: number,duration: number,offset=0,gain=0.15,type: OscillatorType='sine',end=frequency) {
    const start=this.context.currentTime+offset, oscillator=this.context.createOscillator(), envelope=this.context.createGain()
    oscillator.type=type; oscillator.frequency.setValueAtTime(frequency,start); oscillator.frequency.exponentialRampToValueAtTime(end,start+duration)
    envelope.gain.setValueAtTime(0.0001,start); envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001,gain),start+0.008)
    envelope.gain.exponentialRampToValueAtTime(0.0001,start+duration)
    oscillator.connect(envelope); envelope.connect(this.master); oscillator.start(start); oscillator.stop(start+duration+0.02)
    oscillator.onended=()=>{ oscillator.disconnect(); envelope.disconnect() }
  }
  play(kind: CueKind) {
    if(this.context.state!=='running' || this.volume===0 || this.muted) return
    if(kind==='countdown') this.tone(680,0.12,0,0.12)
    else if(kind==='tick'||kind==='urgent') this.tone(kind==='urgent'?1100:780,kind==='urgent'?0.1:0.045,0,kind==='urgent'?0.12:0.035)
    else if(kind==='open') { this.tone(520,0.16); this.tone(780,0.2,0.12) }
    else if(kind==='time-up') this.tone(350,0.4,0,0.14,'triangle',130)
    else if(kind==='everyone') { this.tone(650,0.15); this.tone(900,0.2,0.12) }
    else if(kind==='reveal') { this.tone(660,0.25,0.4); this.tone(880,0.35,0.5) }
    else if(kind==='swoosh') this.tone(180,0.35,0,0.08,'triangle',1300)
    else {
      for(let i=0;i<16;i++) {
        const source=this.context.createBufferSource(), gain=this.context.createGain(), at=this.context.currentTime+i*0.045
        source.buffer=this.noise; gain.gain.setValueAtTime(0.04+i*0.005,at)
        gain.gain.exponentialRampToValueAtTime(0.0001,at+0.05); source.connect(gain); gain.connect(this.master); source.start(at)
        source.onended=()=>{ source.disconnect(); gain.disconnect() }
      }
      const root=kind==='podium-1'?523:kind==='podium-2'?440:392
      for(const [i,multiple] of [1,1.25,1.5,2].entries()) this.tone(root*multiple,0.7,0.75+i*0.09,0.16,'triangle')
    }
  }
}
