import Image from 'next/image'
import type { Room } from '@/lib/orientation/contract'
import { ANSWERING_MS, QUESTION_COUNT, WINNERS_PAGE_MS, WINNERS_PER_PAGE } from '@/lib/orientation/contract'
import { eventStage, finaleAt, timeline } from '@/lib/orientation/event-flow'
import { quizQrPath } from '@/lib/orientation/qr'
import { QuestionTiles } from './QuestionTiles'
import { RoomAnswer, RoomFinale, RoomStats, RoomTop } from './RoomCards'
/** Everything here comes from the room-only projection. No operator or player records are accepted. */
export function PresentationView({room,now,joinUrl}: {room: Room; now: number; joinUrl: string}) {
  const stage=eventStage(room,now), q=room.question, t=timeline(room)
  const qr=room.pin && joinUrl?quizQrPath(joinUrl+'#pin='+room.pin):null
  const left=(target: number|null)=>target===null?0:Math.ceil(Math.max(0,target-now)/1000)
  const startLeft=left(t.startsAt), readyLeft=left(t.opensAt), answerLeft=left(t.closesAt)
  const question=stage==='ready'||stage==='answering'||stage==='answer'
  const finale=t.finalizedAt!==null && (room.phase==='ended'||room.phase==='off')?finaleAt(room,now):null
  const pages=Math.max(1,Math.ceil(room.winners.length/WINNERS_PER_PAGE))
  // Prize winners pages turn every WINNERS_PAGE_MS from the moment that page starts.
  const page=finale?.stage==='winners'?Math.floor(Math.max(0,now-(finale.endsAt-WINNERS_PAGE_MS))/WINNERS_PAGE_MS)%pages:0
  return <div className="orientation-hall" data-stage={stage}>
    <header className="orientation-hall-header"><span className="orientation-hall-brand"><Image src="/brand/campusintell-mark.png" alt="" width={60} height={60} priority /><b>CampusIntell</b></span>
      {room.kind==='practice' && <strong>Practice</strong>}
      {room.pin && room.phase==='live' && <span className="orientation-late-join">{joinUrl.replace(/^https?:\/\//,'')} · PIN {room.pin}</span>}
    </header>
    {stage==='lobby'||stage==='draft'?<section className="orientation-lobby">
      <div className="orientation-lobby-main"><div><h1>{room.title}</h1><p>Open CampusIntell. The quiz is the first card on your Dashboard.</p><p className="orientation-pin">{room.pin??'Lobby opens soon'}</p><p className="orientation-joined">{room.joined} joined</p></div>
        {qr && <svg viewBox="0 0 45 45" role="img" aria-label="Join the orientation quiz with its PIN" shapeRendering="crispEdges"><path d={qr} fill="var(--student-text-primary)" /></svg>}</div>
      <div className="orientation-joiners" aria-label="Recent joiners">{room.joiners.map((name,index)=><span key={index}>{name}</span>)}</div>
    </section>:stage==='start'?<section className="orientation-countdown"><h1>The quiz is starting</h1><p role="timer">{startLeft}</p></section>
      :question && q?<section className="orientation-hall-question">
        <div className="orientation-hall-question-bar"><strong>{q.number===QUESTION_COUNT?'Final question':`Question ${q.number} of ${QUESTION_COUNT}`}</strong>
          <span role="timer">{stage==='ready'?`Get ready · ${readyLeft} s`:stage==='answering'?`${answerLeft} s`:'Answer shown'}</span></div>
        <h1 data-length={q.prompt.length>190?'long':q.prompt.length>85?'medium':'short'}>{q.prompt}</h1>
        {stage==='ready'?<p className="orientation-ready-number" role="timer">{readyLeft}</p>:<QuestionTiles options={q.options} correct={stage==='answer'?q.correct:null} counts={stage==='answer'?q.counts:null} />}
        <footer className="orientation-hall-question-footer">{stage==='answer' && q.correct!==null?<RoomAnswer room={room}/>:<><p>{q.answered} of {q.players} answered</p><div className="orientation-time-track"><span style={{transform:`scaleX(${t.closesAt===null?0:Math.max(0,Math.min(1,(t.closesAt-now)/ANSWERING_MS))})`}} /></div></>}</footer>
      </section>:stage==='stats'?<RoomStats room={room}/>:stage==='top'||stage==='final-top'?<RoomTop room={room} final={stage==='final-top'}/>
        :stage==='off'?<section className="orientation-finale"><h1>The quiz has ended</h1></section>
        :<RoomFinale room={room} stage={stage} index={finale?.index??0} page={page}/>}
  </div>
}
