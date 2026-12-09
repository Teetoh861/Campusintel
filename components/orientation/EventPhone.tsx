'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import type { PlayerState, Rating } from '@/lib/orientation/contract'
import { ANSWERING_MS, QUESTION_COUNT } from '@/lib/orientation/contract'
import { CircleCheck, Clock3, Users, Volume2 } from 'lucide-react'
import { finaleAt, personalFinalVisible, timeline } from '@/lib/orientation/event-flow'
import type { QuestionClock } from '@/lib/orientation/question-clock'
import { phoneChangeAt, phoneStage, questionOpen, questionRemaining } from '@/lib/orientation/question-clock'
import { CBrandTexture } from '@/components/student/CBrandTexture'
import { useEventClock } from './useEventClock'
import { EventQuestion } from './EventQuestion'
import { StartCountdown } from './StartCountdown'
import { RoomFinale, RoomStats, RoomTop } from './RoomCards'
import { PhoneFinal } from './PhoneFinal'
import { PhoneHeader } from './PhoneHeader'

const RULES = [`There are ${QUESTION_COUNT} questions, with ${ANSWERING_MS / 1000} seconds for each.`,'Your first answer is final.','The highest score wins. Ties go to the fastest player.','Prizes go to the top players.']
type Sound = { muted: boolean; available: boolean; toggle: () => void; test: () => void }

function PhoneLobby({ name, joined, sound }: { name: string; joined: number; sound?: Sound }) {
  return <section className="orientation-phone-lobby">
    <div className="orientation-lobby-intro"><CircleCheck className="orientation-lobby-check" aria-hidden="true" />
      <h1>You&apos;re in</h1><p className="orientation-player-name">{name}</p>
      <p className="orientation-player-count"><Users aria-hidden="true" />{joined} joined</p></div>
    <section className="orientation-rules" aria-labelledby="orientation-rules"><h2 id="orientation-rules">How it works</h2>
      <ul>{RULES.map(rule => <li key={rule}>{rule}</li>)}</ul></section>
    {sound?.available && <div className="orientation-test-sound"><button type="button" className="orientation-show-button" onClick={sound.test}><Volume2 aria-hidden="true" />Test sound</button>
      <p>Volume up, silent mode off.</p></div>}
    <p className="orientation-waiting" role="status"><Clock3 aria-hidden="true" />Waiting for the host</p>
  </section>
}

/**
 * Every phone shows the full public finale before revealing its player's private result. Stages follow the latest reply;
 * the question's countdown and its taps follow this phone's own clock for the question (`clock`, on performance.now()).
 */
export function EventPhone({ data,receivedAt,clock,selected,choice=null,pending,uncertain,disconnected,notice,onAnswer,onRate,sound }: {
  data: Extract<PlayerState,{status:'ok'}>; receivedAt: number|null; clock: QuestionClock|null; selected: number|null
  choice?: number|null; pending: boolean; uncertain: boolean; disconnected: boolean; notice: string
  onAnswer: (option: number)=>void; onRate: (rating: Rating)=>void; sound?: Sound
}) {
  const room=data.room, t=room?timeline(room):null
  const now=useEventClock(t?.serverNow??null,receivedAt,at=>room && receivedAt!==null?phoneChangeAt(room,at,clock,receivedAt):null)
  // This render's moment on the phone's monotonic clock, where its own clock for the question runs.
  const local=t && receivedAt!==null?receivedAt+(now-t.serverNow):null
  const stage=room?phoneStage(room,now,clock,local):null, q=data.question
  const finale=room?.phase==='ended'||room?.phase==='off'
  const personal=Boolean(room && finale && stage!=='off' && personalFinalVisible(room,now))
  const step=room && room.phase==='ended' && stage==='game-stat'?finaleAt(room,now).index:0
  // The question page stays mounted through its reveal and the podium through its three places.
  const page=!stage?null:personal?'personal':stage==='answering'||stage==='answer'?'question:'+q?.id:stage==='third'||stage==='second'||stage==='first'?'podium'
    :stage==='game-stat'?'stat:'+step:stage==='stats'||stage==='top'||stage==='final-top'||stage==='ready'?stage+':'+room?.question?.id:stage
  useEffect(()=>{ if(page) window.scrollTo({top:0,behavior:'instant'}) },[page])
  if(!room || !t || !stage) return null
  const play=stage==='ready'||stage==='answering'||stage==='answer'
  const opensAt=t.opensAt, id=room.question?.id
  // The count starts when taps open here and reaches zero at this phone's close, which is never after the server's.
  const remaining=stage==='answer'?0:stage==='answering' && local!==null?questionRemaining(clock,id,local):null
  const open=stage==='answering' && local!==null && questionOpen(clock,id,local)
  // The bar mounts once per question: the clock is fixed from the open on, so no ordinary poll can restart it.
  const barKey=clock && clock.id===id?`${id}:${Math.round(clock.close)}`:null
  const label=finale?stage==='off'?'Orientation quiz':'Final results':room.question && room.phase==='live' && stage!=='start'?`Question ${room.question.number} of ${QUESTION_COUNT}`:'Orientation quiz'
  return <div className={play?'orientation-phone-game':'orientation-phone-game orientation-show'} data-look={play?'play':'show'}>
    {!play && <CBrandTexture />}
    <PhoneHeader look={play?'play':'show'} label={label} remaining={remaining} barKey={barKey} practice={data.kind==='practice'} sound={sound} />
    <div className="orientation-phone-stage" key={page} data-stage={personal?'personal':stage}>
      {disconnected && <p role="status" className="orientation-reconnecting">Reconnecting…</p>}
      {stage==='off'?<section className="orientation-phone-centre orientation-phone-ended"><h1>The quiz has ended</h1><p>Thanks for playing.</p>
          <Link className="orientation-show-button" href="/dashboard">Continue to CampusIntell</Link></section>
        :personal?<PhoneFinal data={data} room={room} now={now} pending={pending} onRate={onRate} />
        :finale?<RoomFinale room={room} stage={stage} index={step} department={data.personal?.department?.name} />
        :stage==='lobby'?<PhoneLobby name={data.me.name} joined={data.joined} sound={sound} />
        :stage==='start' || !q?<StartCountdown seconds={t.startsAt===null?null:Math.ceil(Math.max(0,t.startsAt-now)/1000)} />
        :stage==='ready'?<section className="orientation-phone-centre orientation-phone-ready"><h1>Get ready</h1><p role="timer">{opensAt===null?'…':Math.ceil(Math.max(0,opensAt-now)/1000)}</p></section>
        :stage==='stats'?<RoomStats room={room} />
        :stage==='top'||stage==='final-top'?<RoomTop room={room} final={stage==='final-top'} own={{name:data.me.name,position:data.me.position,score:data.me.score,movement:data.personal?.movement??null,isMe:true}} />
        :<EventQuestion q={q} open={open} clock={clock} selected={selected} choice={choice} busy={pending} uncertain={uncertain} disconnected={disconnected} onAnswer={onAnswer} />}
      {notice && <p role="status" className="orientation-phone-notice">{notice}</p>}
    </div>
  </div>
}
