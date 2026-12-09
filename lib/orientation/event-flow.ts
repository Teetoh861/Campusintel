import { ANSWER_REVEAL_MS, DEPARTMENTS_ENABLED, DEPARTMENT_MS, GAME_STATS_ENABLED, GAME_STAT_MS, NEXT_GATE_MS, PODIUM_STEP_MS, QUESTION_COUNT, RATING_OPENS_MS, WINNERS_PAGE_MS } from './contract'
import type { GameStat, HostState, Room } from './contract'

/** Stats would follow these questions, with the room's fact when it has one. None does: no Stats page and no fact. */
export const STATS_QUESTIONS: number[] = []
export const FACT_QUESTIONS = STATS_QUESTIONS
/** As it stands follows these questions and Just off the podium follows the last. After every other question the answer stays until Next. */
export const TOP_QUESTIONS = [2,4,6,8]
export const STATS_HOLD_MS = 4_000
export const TOP_HOLD_MS = 5_000
export const FINAL_TOP_HOLD_MS = 5_000
export type EventStage = 'draft'|'lobby'|'start'|'ready'|'answering'|'answer'|'stats'|'top'|'final-top'|'draw'|'third'|'second'|'first'|'game-stat'|'departments'|'winners'|'off'
export type FinaleStage = Extract<EventStage,'third'|'second'|'first'|'game-stat'|'departments'|'winners'>
type Page = Extract<EventStage,'stats'|'top'|'final-top'>

/** One reply's server times. */
export type Timeline = { serverNow: number; startsAt: number|null; finalizedAt: number|null; opensAt: number|null; closesAt: number|null }
const timelines = new WeakMap<Room, Timeline>()
const parse = (value: string|null|undefined) => value ? Date.parse(value) : null
/** Each reply is parsed once: every poll brings a new room object, and renders reuse its parsed times. */
export function timeline(room: Room): Timeline {
  let value = timelines.get(room)
  if (!value) {
    value = { serverNow: Date.parse(room.serverNow), startsAt: parse(room.startsAt), finalizedAt: parse(room.finalizedAt),
      opensAt: parse(room.question?.opensAt), closesAt: parse(room.question?.closesAt) }
    timelines.set(room, value)
  }
  return value
}
/** The finale's Quiz stats: none while they are switched off, whatever the reply carries. */
export function gameStatsOf(room: Room): GameStat[] { return GAME_STATS_ENABLED ? room.gameStats ?? [] : [] }
/** The page after this question, or null when its answer stays on screen until Next. */
export function pageAfter(number: number): Page|null {
  return number >= QUESTION_COUNT ? 'final-top' : TOP_QUESTIONS.includes(number) ? 'top' : STATS_QUESTIONS.includes(number) ? 'stats' : null
}
/** How long the page after this question holds; 0 when there is no page. */
export function holdAfter(number: number): number {
  const page = pageAfter(number)
  return page === 'final-top' ? FINAL_TOP_HOLD_MS : page === 'top' ? TOP_HOLD_MS : page === 'stats' ? STATS_HOLD_MS : 0
}
/** From the close to Next: the answer, then the page hold; never before the server accepts Next. */
export function unlockAfter(number: number): number {
  return Math.max(NEXT_GATE_MS, ANSWER_REVEAL_MS + holdAfter(number))
}
export function pageTitle(page: Page): string {
  return page === 'final-top' ? 'Just off the podium' : page === 'top' ? 'As it stands' : 'Stats'
}
/** The fact on this question's Stats page, if the room has one. */
export function statsFact(room: Room): Room['facts'][number] | null {
  const number = room.question?.number
  return number !== undefined && FACT_QUESTIONS.includes(number)
    ? room.facts.find(fact => DEPARTMENTS_ENABLED || fact.kind !== 'department') ?? null : null
}

/** Stages advance on the device from server times; the operator alone starts a new question. */
export function eventStage(room: Room, now: number): EventStage {
  if (room.phase === 'off') return room.finalizedAt ? 'winners' : 'off'
  if (room.phase === 'draft' || room.phase === 'lobby') return room.phase
  const t = timeline(room)
  if (room.phase === 'ended') return room.drawPending || t.finalizedAt === null ? 'draw' : finaleAt(room, now).stage
  const q = room.question
  // Question 1 opens when the start countdown ends, so it goes straight from the countdown to the question.
  if (!q || t.opensAt === null || t.closesAt === null || (t.startsAt !== null && now < t.startsAt)) return 'start'
  if (now < t.opensAt) return 'ready'
  if (now < t.closesAt) return 'answering'
  if (q.correct === null || now < t.closesAt + ANSWER_REVEAL_MS) return 'answer'
  return pageAfter(q.number) ?? 'answer'
}
/** The hold of the page after the current question. */
export function displayHold(room: Room): number {
  return room.question ? holdAfter(room.question.number) : 0
}
/** When Next unlocks (or the laptop ends the quiz after the last question): the actual close, the answer on the question, then any page hold. */
export function nextUnlockAt(room: Room): number|null {
  const closesAt = timeline(room).closesAt
  return room.phase === 'live' && room.question && closesAt !== null ? closesAt + unlockAfter(room.question.number) : null
}
/** A single action for both consoles; destructive/finalizing actions always need a click and confirmation. */
export function nextControl(room: Room, now: number): { action: 'lobby'|'start'|'next'|'end'|'draw'|null; label: string; disabled: boolean } {
  if (room.phase === 'draft') return { action:'lobby',label:'Open lobby',disabled:false }
  if (room.phase === 'lobby') return { action:'start',label:'Start quiz',disabled:false }
  if (room.phase === 'ended') return { action:room.drawPending?'draw':null,label:room.drawPending?'Start draw':'Quiz ended',disabled:!room.drawPending }
  if (room.phase === 'off') return { action:null,label:'Quiz switched off',disabled:true }
  const q=room.question, t=timeline(room), stage=eventStage(room,now)
  if (!q || stage==='start' || t.opensAt===null || t.closesAt===null) return { action:null,label:'The quiz is starting',disabled:true }
  if (stage==='ready' || stage==='answering') {
    const seconds=Math.ceil(Math.max(0,(stage==='ready'?t.opensAt:t.closesAt)-now)/1000)
    return { action:null,label:`${stage==='ready'?'Get ready':'Waiting for answers'} · ${seconds} s`,disabled:true }
  }
  const revealEnd=t.closesAt+ANSWER_REVEAL_MS, unlockAt=t.closesAt+unlockAfter(q.number), page=pageAfter(q.number)
  // The countdown runs on the actual close even while the reveal poll is late; Next still waits for that poll.
  if (now < unlockAt) {
    const label=now<revealEnd || q.correct===null || page===null ? 'Answer shown' : pageTitle(page)
    return { action:null,label:`${label} · ${Math.ceil((unlockAt-now)/1000)} s`,disabled:true }
  }
  if (q.correct===null) return { action:null,label:'Answer shown',disabled:true }
  return q.number===QUESTION_COUNT
    ? { action:'end',label:'End quiz',disabled:false }
    : { action:'next',label:`Next question (${q.number+1} of ${QUESTION_COUNT})`,disabled:false }
}
/** After the last question nothing is pressed: the laptop sends End once the final standings hold ends, and Draw when the room asks for one. */
export function finishAction(room: Room, now: number): 'end'|'draw'|null {
  const control=nextControl(room,now)
  return (control.action==='end' || control.action==='draw') && !control.disabled ? control.action : null
}
/** A repeat or a Space in a form control must never advance the game. */
export function spaceCanAdvance(room: Room, now: number, repeat: boolean, editing: boolean): boolean {
  const control=nextControl(room,now)
  return !repeat && !editing && control.action==='next' && !control.disabled
}
/** What the phones show, named the way the laptop's "On phones now" card and the presentation bar title it. */
export function stageLabel(room: Room, now: number): string {
  const stage=eventStage(room,now), number=room.question?.number
  if (stage==='ready') return `Get ready for question ${number}`
  if (stage==='answering') return `Question ${number}`
  if (stage==='answer') return `Answer for question ${number}`
  if (stage==='stats') return `Stats for question ${number}`
  if (stage==='third'||stage==='second'||stage==='first') return `Podium, ${stage==='third'?'3rd':stage==='second'?'2nd':'1st'} place`
  if (stage==='game-stat') return `Quiz stats, ${finaleAt(room,now).index+1} of ${gameStatsOf(room).length}`
  return ({ draft:'Ready to open',lobby:'Lobby',start:'Start countdown',top:'As it stands','final-top':'Just off the podium',
    draw:'Confirming the final positions',departments:'Top departments',winners:'Prize winners',off:'Quiz switched off' } as Partial<Record<EventStage,string>>)[stage] ?? 'Quiz'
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

/** The finale's length from the frozen result time; the department page is optional. */
export function finaleLength(room: Room): number {
  return PODIUM_STEP_MS*3 + gameStatsOf(room).length*GAME_STAT_MS + (DEPARTMENTS_ENABLED ? DEPARTMENT_MS : 0) + WINNERS_PAGE_MS
}
/** The finale page at `now`, its Quiz stats index and when it ends. Prize winners stays once the finale is over. */
export function finaleAt(room: Room, now: number): { stage: FinaleStage; index: number; endsAt: number } {
  let at=timeline(room).finalizedAt ?? timeline(room).serverNow
  for (const stage of ['third','second','first'] as const) { at+=PODIUM_STEP_MS; if (now<at) return { stage,index:0,endsAt:at } }
  const stats=gameStatsOf(room).length
  for (let index=0; index<stats; index++) { at+=GAME_STAT_MS; if (now<at) return { stage:'game-stat',index,endsAt:at } }
  if (DEPARTMENTS_ENABLED) {
    at+=DEPARTMENT_MS
    if (now<at) return { stage:'departments',index:0,endsAt:at }
  }
  return { stage:'winners',index:0,endsAt:at+WINNERS_PAGE_MS }
}
/** Every phone finishes the public finale before its private result. */
export function personalFinalVisible(room: Room, now: number): boolean {
  const finalizedAt=timeline(room).finalizedAt
  return room.phase==='off' || (finalizedAt!==null && now>=finalizedAt+finaleLength(room))
}

/** When a whole-second countdown to `target` next shows a different number, or null once it has run out. */
export function secondsDue(target: number, now: number): number|null {
  const left=target-now
  return left>0 ? target-(Math.ceil(left/1000)-1)*1000 : null
}
/**
 * The next server time at which this room's view changes by itself, or null when only a reply can change it.
 * Phones wake for stage boundaries and the start and Get ready counts; their question countdown runs on their own clock
 * (question-clock.ts). The host and the hall screen also count down the question, every stage and the unlock.
 */
export function nextChangeAt(room: Room, now: number, { host=false }: { host?: boolean }={}): number|null {
  const t=timeline(room), q=room.question, stage=eventStage(room,now)
  let next: number|null=null
  const add=(value: number|null) => { if (value!==null && value>now && (next===null || value<next)) next=value }
  if (room.phase==='live') {
    if (stage==='start' && t.startsAt!==null) add(secondsDue(t.startsAt,now))
    if (q && t.opensAt!==null && t.closesAt!==null) {
      if (stage==='start' || stage==='ready') add(secondsDue(t.opensAt,now))
      if (stage==='answering') { if (host) add(secondsDue(t.closesAt,now)); add(t.closesAt) }
      if (q.correct!==null) add(t.closesAt+ANSWER_REVEAL_MS)
      if (host) { const unlockAt=nextUnlockAt(room); if (unlockAt!==null) add(secondsDue(unlockAt,now)) }
    }
  }
  if (room.phase==='ended' && !room.drawPending && t.finalizedAt!==null) {
    const end=t.finalizedAt+finaleLength(room)
    if (now<end) add(host ? secondsDue(end,now) : finaleAt(room,now).endsAt)
    // With no stats the private result arrives before ratings open; wake the phone for that gate too.
    if (!host && now>=end) add(t.finalizedAt+RATING_OPENS_MS)
  }
  return next
}
