import { Flame, Gift, Star, Target, Trophy, Zap } from 'lucide-react'
import { DEPARTMENTS_ENABLED, QUESTION_COUNT, WINNERS_PER_PAGE } from '@/lib/orientation/contract'
import type { GameStat, Room } from '@/lib/orientation/contract'
import type { EventStage } from '@/lib/orientation/event-flow'
import { gameStatsOf, statsFact } from '@/lib/orientation/event-flow'
import { factHeading } from '@/lib/orientation/facts'
import { ordinal } from '@/lib/orientation/personal'
import { Leaderboard } from './Leaderboard'

/** Public result fragments use only the room projection. */
export function RoomAnswer({ room }: { room: Room }) {
  const q=room.question
  if(!q || q.correct===null) return null
  return <div className="orientation-room-answer">
    {q.right!==null && <p>{q.right} of {q.players} got it right</p>}
    {q.fastest && <p>Fastest: {q.fastest.name} · {q.fastest.seconds.toFixed(1)} s</p>}
  </div>
}

/** Three parts only: the fastest correct answer (or the same empty space), the share who got it right, and a fact when there is one. */
export function RoomStats({ room }: { room: Room }) {
  const q=room.question
  if(!q) return null
  const fact=statsFact(room), heading=fact?factHeading(fact,q.number):null
  return <section className="orientation-stats" aria-label={`Stats for question ${q.number}`}>
    <div className="orientation-stats-top">{q.fastest && <div className="orientation-stats-fastest">
      <span className="orientation-show-icon"><Zap aria-hidden="true" /></span>
      <span><span>Fastest correct</span><strong>{q.fastest.name} · {q.fastest.seconds.toFixed(1)} s</strong></span>
    </div>}</div>
    <div className="orientation-stats-centre">{q.players===0?<p className="orientation-stats-none">Nobody answered</p>
      :q.right!==null && <><p className="orientation-stats-figure">{Math.floor(q.right*100/q.players)}%</p><p>got it right</p></>}</div>
    {fact && <section className="orientation-stats-fact">{heading && <h2>{heading}</h2>}<p>{fact.text}</p></section>}
  </section>
}

export function RoomTop({ room,final=false,own }: { room: Room; final?: boolean; own?: Room['top'][number] }) {
  const rows=final?room.top.filter(row=>row.position>=4 && row.position<=10):room.top
  return <section className="orientation-board"><h2>{final?'Just off the podium':'As it stands'}</h2>
    <p className="orientation-board-note">{final?<><Trophy aria-hidden="true" />The top 3 are next</>:`${QUESTION_COUNT-(room.question?.number??0)} questions to go`}</p>
    <Leaderboard rows={rows} own={own && own.position>10?own:undefined} animate={!final} />
  </section>
}

/** Stays mounted through 3rd, 2nd and 1st: only the newly current block rises. */
export function RoomPodium({ room,place }: { room: Room; place: 1|2|3 }) {
  const names=room.podium.filter(row=>row.position===place)
  return <section className="orientation-podium" data-place={place}>
    <div className="orientation-podium-reveal" key={place}>
      <p className="orientation-podium-place"><Trophy aria-hidden="true" />{ordinal(place)} place</p>
      {names.map((row,index)=><div key={index}><h2>{row.name}</h2><p>{row.score} of {QUESTION_COUNT} correct</p></div>)}
    </div>
    <div className="orientation-podium-blocks">{([2,1,3] as const).map(position=><div key={position} className="orientation-podium-column" data-position={position}
      data-current={position===place||undefined} data-shown={position>=place||undefined}>
      <span>{position>=place?room.podium.filter(row=>row.position===position).map(row=>row.name).join(' and '):''}</span>
      <div>{position}</div>
    </div>)}</div>
  </section>
}

const GAME_STAT = {
  toughest: { Icon: Target, heading: 'Toughest question' },
  fastest: { Icon: Zap, heading: 'Fastest answer' },
  streak: { Icon: Flame, heading: 'Longest run' },
  perfect: { Icon: Star, heading: 'Perfect scores' },
  easiest: { Icon: Target, heading: 'Easiest question' },
  climb: { Icon: Trophy, heading: 'Biggest climb' },
  close_finish: { Icon: Trophy, heading: 'Close finish' },
  quickest: { Icon: Zap, heading: 'Quickest on average' },
  answers: { Icon: Target, heading: 'Answers given' },
}
function statFigure(stat: GameStat): [string,string] {
  if(stat.kind==='toughest'||stat.kind==='easiest') return [`${stat.percentage}%`,`got question ${stat.number} right`]
  if(stat.kind==='fastest') return [`${stat.seconds.toFixed(1)} s`,`${stat.name}, question ${stat.number}`]
  if(stat.kind==='streak') return [String(stat.streak),`right in a row, by ${stat.name}`]
  if(stat.kind==='climb') return [String(stat.places),`${stat.places===1?'place':'places'} gained by ${stat.name}`]
  if(stat.kind==='close_finish') return stat.gap===0?['Level','1st and 2nd finished level on correct answers.']:[String(stat.gap),`${stat.gap===1?'correct answer':'correct answers'} between 1st and 2nd`]
  if(stat.kind==='quickest') return [`${stat.seconds.toFixed(1)} s`,`${stat.name}, per right answer`]
  if(stat.kind==='answers') return [String(stat.count),`${stat.count===1?'answer':'answers'} across the quiz`]
  return [String(stat.count),`${stat.count===1?'player':'players'} got every question right`]
}
export function RoomGameStat({ room,index }: { room: Room; index: number }) {
  const stats=gameStatsOf(room), stat=stats[index]
  if(!stat) return null
  const { Icon,heading }=GAME_STAT[stat.kind], [figure,line]=statFigure(stat)
  return <section className="orientation-game-stat">
    <p className="orientation-game-stat-count">Quiz stats · {index+1} of {stats.length}</p>
    <span className="orientation-show-icon"><Icon aria-hidden="true" /></span>
    <h2>{heading}</h2><p className="orientation-game-stat-figure">{figure}</p><p>{line}</p>
  </section>
}

export function RoomDepartments({ room,department }: { room: Room; department?: string | null }) {
  if(!DEPARTMENTS_ENABLED) return null
  return <section className="orientation-board orientation-departments"><h2>Top departments</h2><p className="orientation-board-note">Average right answers per player</p>
    <ol>{room.departments.slice(0,10).map((row,index)=><li key={index} data-me={row.name===department||undefined} data-place={row.position<=3?row.position:undefined}>
      <b>{row.position}</b><span><strong>{row.name}</strong><small>{row.name===department?'Your department · ':''}{row.players} {row.players===1?'player':'players'}</small></span><strong>{row.average.toFixed(1)}</strong>
    </li>)}</ol>
  </section>
}

export function RoomWinners({ room,page }: { room: Room; page?: number }) {
  return <section className="orientation-board orientation-winners"><h2>Prize winners</h2><ol>{(page===undefined?room.winners:room.winners.slice(page*WINNERS_PER_PAGE,(page+1)*WINNERS_PER_PAGE)).map((row,index)=><li key={index}>
    <b>{row.position}</b><span><strong>{row.name}</strong><span>{row.prize}</span></span>
  </li>)}</ol><p className="orientation-winners-note"><Gift aria-hidden="true" />Your result comes next. Winners get a prize code to show at the CampusIntell table.</p></section>
}

/** Every public finale page; the phones and both laptop views share it. */
export function RoomFinale({ room,stage,index=0,page,department }: { room: Room; stage: EventStage; index?: number; page?: number; department?: string | null }) {
  if(stage==='draw') return <section className="orientation-phone-centre orientation-finale"><h2>Confirming the final positions</h2></section>
  if(stage==='third'||stage==='second'||stage==='first') return <RoomPodium room={room} place={stage==='third'?3:stage==='second'?2:1} />
  if(stage==='game-stat') return <RoomGameStat room={room} index={index} />
  if(stage==='departments') return <RoomDepartments room={room} department={department} />
  return <RoomWinners room={room} page={page} />
}
