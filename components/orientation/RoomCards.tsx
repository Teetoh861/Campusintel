import { QUESTION_COUNT, WINNERS_PER_PAGE } from '@/lib/orientation/contract'
import type { Room } from '@/lib/orientation/contract'
import type { EventStage } from '@/lib/orientation/event-flow'
import { factHeading } from '@/lib/orientation/facts'
/** Public result fragments are shared by the hall and the no-projector phone view. */
export function RoomAnswer({ room,brief=false }: { room: Room; brief?: boolean }) {
  const q=room.question
  if(!q || q.correct===null) return null
  return <div className="orientation-room-answer">
    {q.right!==null && <p className="font-bold">{q.right} of {q.players} got it right</p>}
    {!brief && q.fastest && <p>Fastest: {q.fastest.name} · {q.fastest.seconds.toFixed(2)} s</p>}
    {!brief && room.moments.map((moment,index)=><p className="font-semibold" key={index}>{moment}</p>)}
  </div>
}
export function RoomFacts({ room }: { room: Room }) {
  const fact=room.facts[0]
  if(!fact) return null
  const heading=factHeading(fact)
  return <section className="orientation-facts" data-long={fact.text.length>150||undefined}>{heading && <h2>{heading}</h2>}<p>{fact.text}</p></section>
}
export function RoomTop({ room,final=false }: { room: Room; final?: boolean }) {
  const rows=final?room.top.filter(row=>row.position>=4 && row.position<=10):room.top
  return <section className="orientation-board"><h2>{final?'Just off the podium':'As it stands'}</h2>
    <p className="orientation-board-note">{final?'The top 3 are next':`${QUESTION_COUNT-(room.question?.number??0)} questions to go`}</p>
    <ol>{rows.map((row,index)=><li key={index} data-place={row.position<=3?row.position:undefined} data-me={row.isMe||undefined}>
      <b>{row.position}</b><span>{row.name}{row.isMe?<small> · You</small>:null}</span><strong>{row.score}</strong>
      <span className="orientation-movement">{row.movement===null||row.movement===0?'':`${row.movement>0?'Up':'Down'} ${Math.abs(row.movement)}`}</span>
    </li>)}</ol>
  </section>
}
export function RoomFinale({ room,stage,page }: { room: Room; stage: EventStage; page?: number }) {
  if(stage==='draw') return <section className="orientation-finale"><h2>Confirming the final positions</h2></section>
  if(stage==='third'||stage==='second'||stage==='first') {
    const place=stage==='third'?3:stage==='second'?2:1
    const names=room.podium.filter(row=>row.position===place)
    return <section className="orientation-podium" data-place={place}><p>{place===1?'1st':place===2?'2nd':'3rd'} place</p>
      {names.map((row,index)=><div key={index}><h2 data-long={row.name.length>50||undefined}>{row.name}</h2><p>{row.score} correct</p></div>)}
      <div className="orientation-podium-previous">{room.podium.filter(row=>row.position>place).map((row,index)=><p key={index}>{row.position}. {row.name}</p>)}</div>
    </section>
  }
  if(stage==='departments') return <section className="orientation-board orientation-departments"><h2>Top departments</h2><p className="orientation-board-note">Average correct answers per player</p>
    <ol>{room.departments.slice(0,10).map((row,index)=><li key={index}><b>{row.position}</b><span>{row.name}</span><strong>{row.average.toFixed(1)}</strong><span>{row.players} {row.players===1?'player':'players'}</span></li>)}</ol>
  </section>
  return <section className="orientation-board orientation-winners"><h2>Prize winners</h2><ol>{(page===undefined?room.winners:room.winners.slice(page*WINNERS_PER_PAGE,(page+1)*WINNERS_PER_PAGE)).map((row,index)=><li key={index}><b>{row.position}</b><span>{row.name}</span><strong>{row.prize}</strong></li>)}</ol></section>
}
