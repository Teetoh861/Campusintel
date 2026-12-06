import { Clock3, Gift, Trophy } from 'lucide-react'
import { QUESTION_COUNT, WINNERS_PER_PAGE } from '@/lib/orientation/contract'
import type { Room } from '@/lib/orientation/contract'
import type { EventStage } from '@/lib/orientation/event-flow'
import { factHeading } from '@/lib/orientation/facts'
import { ordinal } from '@/lib/orientation/personal'
import { Leaderboard } from './Leaderboard'

/** Public result fragments use only the room projection. */
export function RoomAnswer({ room,brief=false }: { room: Room; brief?: boolean }) {
  const q=room.question
  if(!q || q.correct===null) return null
  return <div className="orientation-room-answer">
    {q.right!==null && <p>{q.right} of {q.players} got it right</p>}
    {!brief && q.fastest && <p>Fastest: {q.fastest.name} · {q.fastest.seconds.toFixed(1)} s</p>}
    {!brief && room.moments.map((moment,index)=><p key={index}>{moment}</p>)}
  </div>
}

export function RoomFacts({ room }: { room: Room }) {
  const fact=room.facts[0]
  if(!fact) return null
  const heading=factHeading(fact)
  return <section className="orientation-facts" data-long={fact.text.length>150||undefined}>
    {heading && <h2>{heading}</h2>}<p>{fact.text}</p>
    <p className="orientation-waiting" role="status"><Clock3 aria-hidden="true" />Next question soon</p>
  </section>
}

export function RoomTop({ room,final=false,own }: { room: Room; final?: boolean; own?: Room['top'][number] }) {
  const rows=final?room.top.filter(row=>row.position>=4 && row.position<=10):room.top
  return <section className="orientation-board"><h2>{final?'Just off the podium':'As it stands'}</h2>
    <p className="orientation-board-note">{final?<><Trophy aria-hidden="true" />The top 3 are next</>:`${QUESTION_COUNT-(room.question?.number??0)} questions to go`}</p>
    <Leaderboard rows={rows} own={own && own.position>10?own:undefined} animate={!final} />
  </section>
}

export function RoomFinale({ room,stage,page,department }: { room: Room; stage: EventStage; page?: number; department?: string | null }) {
  if(stage==='draw') return <section className="orientation-finale"><h2>Confirming the final positions</h2></section>
  if(stage==='third'||stage==='second'||stage==='first') {
    const place=stage==='third'?3:stage==='second'?2:1
    const names=room.podium.filter(row=>row.position===place)
    return <section className="orientation-podium" data-place={place}>
      <p className="orientation-podium-place"><Trophy aria-hidden="true" />{ordinal(place)} place</p>
      <div className="orientation-podium-reveal">{names.map((row,index)=><div key={index}>
        <h2>{row.name}</h2><p>{row.score} of {QUESTION_COUNT} correct</p>
      </div>)}</div>
      <div className="orientation-podium-blocks">{[2,1,3].map(position=><div key={position} className="orientation-podium-column" data-position={position} data-current={position===place||undefined}>
        <span>{position>=place?room.podium.filter(row=>row.position===position).map(row=>row.name).join(' and '):''}</span>
        <div>{position}</div>
      </div>)}</div>
    </section>
  }
  if(stage==='departments') return <section className="orientation-board orientation-departments"><h2>Top departments</h2><p className="orientation-board-note">Average right answers per player</p>
    <ol>{room.departments.slice(0,10).map((row,index)=><li key={index} data-me={row.name===department||undefined} data-place={row.position<=3?row.position:undefined}>
      <b>{row.position}</b><span><strong>{row.name}</strong><small>{row.name===department?'Your department · ':''}{row.players} {row.players===1?'player':'players'}</small></span><strong>{row.average.toFixed(1)}</strong>
    </li>)}</ol>
  </section>
  return <section className="orientation-board orientation-winners"><h2>Prize winners</h2><ol>{(page===undefined?room.winners:room.winners.slice(page*WINNERS_PER_PAGE,(page+1)*WINNERS_PER_PAGE)).map((row,index)=><li key={index}>
    <b>{row.position}</b><span><strong>{row.name}</strong><span>{row.prize}</span></span>
  </li>)}</ol><p className="orientation-winners-note"><Gift aria-hidden="true" />Your result comes next. Winners get a prize code to show at the CampusIntell table.</p></section>
}
