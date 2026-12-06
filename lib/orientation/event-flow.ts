import { ANSWER_REVEAL_MS, DEPARTMENT_MS, PODIUM_STEP_MS, QUESTION_COUNT, WINNERS_PAGE_MS } from './contract'
import type { HostState, Room } from './contract'

export const FACT_QUESTIONS = [2,4,6,8,12,14]
export const TOP_QUESTIONS = [5,10]
export const FACT_HOLD_MS = 5_000
export const TOP_HOLD_MS = 8_000
export type EventStage = 'draft'|'lobby'|'start'|'ready'|'answering'|'answer'|'facts'|'top'|'final-top'|'draw'|'third'|'second'|'first'|'departments'|'winners'|'off'
/** Stages advance on the device; the operator alone starts a new question. */
export function eventStage(room: Room, now: number): EventStage {
  if (room.phase === 'off') return room.finalizedAt ? 'winners' : 'off'
  if (room.phase === 'draft' || room.phase === 'lobby') return room.phase
  if (room.phase === 'ended') {
    if (room.drawPending || !room.finalizedAt) return 'draw'
    const elapsed = now - Date.parse(room.finalizedAt)
    if (elapsed < PODIUM_STEP_MS) return 'third'
    if (elapsed < PODIUM_STEP_MS * 2) return 'second'
    if (elapsed < PODIUM_STEP_MS * 3) return 'first'
    if (elapsed < PODIUM_STEP_MS * 3 + DEPARTMENT_MS) return 'departments'
    return 'winners'
  }
  if (!room.question || (room.startsAt && now < Date.parse(room.startsAt))) return 'start'
  const q = room.question
  if (now < Date.parse(q.opensAt)) return 'ready'
  if (now < Date.parse(q.closesAt)) return 'answering'
  if (q.correct === null || now < Date.parse(q.closesAt) + ANSWER_REVEAL_MS) return 'answer'
  if (q.number === QUESTION_COUNT) return 'final-top'
  if (FACT_QUESTIONS.includes(q.number) && room.facts.length > 0) return 'facts'
  if (TOP_QUESTIONS.includes(q.number)) return 'top'
  return 'answer'
}
/** App-only display hold after the answer: a shown fact, the standings after 5 and 10, the final standings after 15. */
export function displayHold(room: Room): number {
  const number=room.question?.number
  if (number===undefined) return 0
  if (number===QUESTION_COUNT || TOP_QUESTIONS.includes(number)) return TOP_HOLD_MS
  return FACT_QUESTIONS.includes(number) && room.facts.length>0 ? FACT_HOLD_MS : 0
}
/** When Next (End after the last question) unlocks: the actual close, the answer reveal, then the display hold. */
export function nextUnlockAt(room: Room): number|null {
  const q=room.question
  return room.phase==='live' && q ? Date.parse(q.closesAt)+ANSWER_REVEAL_MS+displayHold(room) : null
}
/** A single action for both consoles; destructive/finalizing actions always need a click and confirmation. */
export function nextControl(room: Room, now: number): { action: 'lobby'|'start'|'next'|'end'|'draw'|null; label: string; disabled: boolean } {
  if (room.phase === 'draft') return { action:'lobby',label:'Open lobby',disabled:false }
  if (room.phase === 'lobby') return { action:'start',label:'Start quiz',disabled:false }
  if (room.phase === 'ended') return { action:room.drawPending?'draw':null,label:room.drawPending?'Start draw':'Quiz ended',disabled:!room.drawPending }
  if (room.phase === 'off') return { action:null,label:'Quiz switched off',disabled:true }
  const q=room.question, stage=eventStage(room,now)
  if (!q || stage==='start') return { action:null,label:'The quiz is starting',disabled:true }
  const seconds=Math.ceil(Math.max(0,Date.parse(stage==='ready'?q.opensAt:q.closesAt)-now)/1000)
  if (stage==='ready' || stage==='answering') return { action:null,label:`${stage==='ready'?'Get ready':'Waiting for answers'} · ${seconds} s`,disabled:true }
  const revealAt = Date.parse(q.closesAt) + ANSWER_REVEAL_MS
  const unlockAt = revealAt + displayHold(room)
  // The countdown runs on the actual close even while the reveal poll is late; Next still waits for that poll.
  if (now < unlockAt) {
    const label = now < revealAt || q.correct === null ? 'Answer shown' : q.number === QUESTION_COUNT ? 'Just off the podium' : TOP_QUESTIONS.includes(q.number) ? 'As it stands' : 'Fact shown'
    return { action:null,label:`${label} · ${Math.ceil((unlockAt-now)/1000)} s`,disabled:true }
  }
  if (q.correct===null) return { action:null,label:'Answer shown',disabled:true }
  return q.number===QUESTION_COUNT
    ? { action:'end',label:'End quiz',disabled:false }
    : { action:'next',label:`Next question (${q.number+1} of ${QUESTION_COUNT})`,disabled:false }
}
/** A repeat or a Space in a form control must never advance the game. */
export function spaceCanAdvance(room: Room, now: number, repeat: boolean, editing: boolean): boolean {
  const control=nextControl(room,now)
  return !repeat && !editing && control.action==='next' && !control.disabled
}
/** Meaningful status labels, shared with the presentation's operator bar. */
export function stageLabel(room: Room, now: number): string {
  const stage=eventStage(room,now), number=room.question?.number
  if (stage==='ready' || stage==='answering' || stage==='answer') return `Question ${number} · ${stage==='ready'?'get ready':stage==='answer'?'answer shown':'answering'}`
  return ({ draft:'Ready to open',lobby:'Lobby',start:'Start countdown',facts:'Fact',top:'As it stands','final-top':'Just off the podium',
    draw:'Confirming the final positions',third:'Podium · 3rd place',second:'Podium · 2nd place',first:'Podium · 1st place',
    departments:'Top departments',winners:'Prize winners',off:'Quiz switched off' } as Partial<Record<EventStage,string>>)[stage] ?? 'Quiz'
}
/** Keep the newer app usable during deployment to the phase-2 database. */
export function hostRoom(state: HostState): Room | null {
  if (state.room) return state.room
  if (!state.eventId || !state.phase || !state.serverNow) return null
  const current=state.questions?.find(q=>q.current)
  const closed=Boolean(state.closesAt && Date.parse(state.serverNow)>=Date.parse(state.closesAt))
  return { eventId:state.eventId,title:state.title??'Orientation quiz',kind:state.kind==='practice'?'practice':'official',
    phase:state.phase,serverNow:state.serverNow,pin:state.pin??null,joined:state.players?.length??0,joiners:[],
    startsAt:state.startsAt??null,finalizedAt:state.draw?.startedAt??null,bigScreen:false,sound:true,drawPending:Boolean(state.ties?.needed),
    question:current && state.questionId && state.opensAt && state.closesAt && state.number ? {
      id:state.questionId,number:state.number,prompt:current.prompt,options:current.options,opensAt:state.opensAt,closesAt:state.closesAt,
      answered:state.answered??0,players:state.players?.length??0,correct:closed?current.correct:null,counts:null,right:null,fastest:null,closedEarly:false,
    }:null,top:[],facts:[],moments:[],podium:[],departments:[],winners:[] }
}
/** Every phone finishes the podium, departments and prize winners before its private result. */
export function personalFinalVisible(room: Room, now: number): boolean {
  return room.phase==='off' || Boolean(room.finalizedAt && now>=Date.parse(room.finalizedAt)+PODIUM_STEP_MS*3+DEPARTMENT_MS+WINNERS_PAGE_MS)
}
