const {test}=require('node:test'),assert=require('node:assert/strict')
const f=require('./database-fixture.cjs')
const {screenStateSchema}=require('./contract.ts')
const opt={skip:!f.enabled,timeout:60_000}
const screen=(x,person=x.host)=>f.call(person,`public.orientation_screen('${x.event}')`)
const shift=(x,round,seconds=7)=>f.sql(`update private.orientation_rounds set opens_at=opens_at-interval '${seconds} seconds',closes_at=closes_at-interval '${seconds} seconds' where id='${round}'`)
const rate=(x,person,rating)=>f.call(person,`public.orientation_rate('${x.event}',${f.literal(rating)})`)

const factKinds=['toughest','perfect','close','climber','streak','fastest','trend_up','trend_down','stakes','new_leader','only_one','clean_sweep','popular_wrong']
const statsQuestions=[2,8,12]
function facts(x,room){
  assert.ok(room.facts.length<=1,'at most one stored fact per round')
  for(const fact of room.facts){
    assert.deepEqual(Object.keys(fact).sort(),['kind','text'])
    assert.ok(factKinds.includes(fact.kind));assert.equal(typeof fact.text,'string');assert.ok(fact.text.length>0)
    assert.ok(statsQuestions.includes(room.question.number),'facts appear only after Stats questions')
    const selected=JSON.parse(f.sql(`select fact_context from private.orientation_round_stats where round_id='${room.question.id}'`))
    const previous=JSON.parse(f.sql(`select coalesce((select s.fact_context from private.orientation_round_stats s join private.orientation_rounds r on r.id=s.round_id where s.event_id='${x.event}' and not r.voided and r.number in (${statsQuestions}) and r.number<${room.question.number} and jsonb_array_length(s.facts)>0 order by r.number desc limit 1),'{}'::jsonb)`))
    assert.notEqual(fact.kind,previous.kind,'previous facts-screen kind cannot repeat')
    if(selected.playerId&&fact.kind!=='stakes')assert.notEqual(selected.playerId,previous.playerId,'previous person cannot repeat')
    if(fact.kind==='climber')assert.ok(selected.movement>=Math.max(2,Math.ceil(room.joined*.05)))
    if(fact.kind==='streak')assert.ok(selected.streak>=4)
    if(fact.kind==='stakes')assert.equal(room.question.number,14)
  }
}


test('early finish closes once under concurrent final answers; mid-question joiner counts; Next and End are gated',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1)
  for(const p of x.players.slice(0,3))x.join(p)
  let state=x.command('start'),q=state.questionId
  assert.equal(x.command('next',q).status,'still-open')
  assert.equal(x.command('end',q).status,'not-finished')
  x.age(q,1);x.answer(x.players[0],q,0);x.answer(x.players[1],q,1)
  x.join(x.players[3])
  assert.equal(f.sql(`select participant_count from private.orientation_rounds where id='${q}'`),'4')
  x.answer(x.players[2],q,0)
  assert.equal(x.poll(x.players[0]).question.correct,null)
  const last=await Promise.all(Array.from({length:6},(_,i)=>f.background(f.as(x.players[3],`public.orientation_answer('${x.event}','${q}',${i%2})`))))
  assert.ok(last.map(JSON.parse).every(v=>v.status==='locked'))
  assert.equal(f.sql(`select answer_count || ':' || closed_early from private.orientation_rounds where id='${q}'`),'4:true')
  const closed=f.sql(`select closes_at::text from private.orientation_rounds where id='${q}'`)
  x.answer(x.players[3],q,0);assert.equal(f.sql(`select closes_at::text from private.orientation_rounds where id='${q}'`),closed)
  assert.equal(x.command('next',q).status,'answer-shown')
  assert.equal(x.poll(x.players[0]).question.correct,0)
  shift(x,q)
  const moved=(await Promise.all([0,1].map(()=>f.background(f.as(x.host,`public.orientation_host_command('${x.event}','next','${q}')`))))).map(JSON.parse)
  assert.deepEqual(moved.map(v=>v.status).sort(),['ok','stale'])
  state=x.state();q=state.questionId;x.age(q,1)
  for(const p of x.players.slice(0,3))x.answer(p,q,0)
  assert.equal(f.sql(`select extract(epoch from closes_at-opens_at) from private.orientation_rounds where id='${q}'`),'15.000000')
  assert.equal(x.poll(x.players[0]).question.correct,null)
  x.age(q,16);assert.equal(x.command('next',q).status,'answer-shown')
  x.age(q);assert.equal(x.command('next',q).number,3)
},['Ada','Bola','Chidi','Dayo']))

test('presentation is staff view-only, excludes secrets and early answers, and switches are operator-only',opt,async()=>f.fixture(async x=>{
  assert.throws(()=>screen(x,x.players[0]),/staff authorization required/)
  assert.throws(()=>screen(x,x.staff),/staff authorization required/)
  x.command('staff-add',null,null,null,x.staff.email)
  assert.equal(screen(x).operator,true);assert.equal(screen(x,x.staff).operator,false)
  x.command('lobby',null,null,1);for(const person of x.players)x.join(person)
  const lobby=screen(x)
  assert.equal(lobby.room.bigScreen,false);assert.equal(lobby.room.sound,true)
  assert.ok(lobby.room.joiners.every(name=>name.endsWith(' L.')))
  const q=x.command('start').questionId
  const ready=screen(x).room.question
  assert.equal(ready.number,1);assert.equal(ready.correct,null);assert.equal(ready.counts,null);assert.equal(ready.fastest,null)
  x.age(q,1);x.answer(x.players[0],q,0)
  const open=screen(x)
  screenStateSchema.parse(open)
  assert.equal(open.room.question.correct,null);assert.equal(open.room.question.counts,null);assert.equal(open.room.question.fastest,null)
  assert.doesNotMatch(JSON.stringify(open),/claimCode|collectedBy|startedBy|@example|"staff"|"questions"/)
  assert.throws(()=>f.call(x.staff,`public.orientation_host_command('${x.event}','big-screen-on','${q}')`),/Operator authorization required/)
  x.command('big-screen-on',q);x.command('sound-off',q)
  assert.equal(screen(x,x.staff).room.bigScreen,true);assert.equal(x.poll(x.players[0]).room.bigScreen,true);assert.equal(x.poll(x.players[0]).room.sound,false)
  x.command('big-screen-off',q);x.command('sound-on',q)
  x.age(q)
  const closed=screen(x);assert.equal(closed.room.question.correct,0);assert.equal(closed.room.question.right,1)
  assert.deepEqual(closed.room.question.counts,[1,0])
  assert.equal(closed.room.question.fastest.name,'Amara Local')
  assert.ok(closed.room.moments.some(value=>value.includes('Only 33%')))
  assert.equal(f.sql(`select count(*) from private.orientation_round_stats where round_id='${q}'`),'1')
  const player=x.state().players.find(p=>p.name==='Amara Local').id
  x.command('hide',q,player)
  const masked=screen(x);assert.equal(masked.room.question.fastest.name,'Name hidden');assert.ok(!masked.room.joiners.includes('Amara L.'))
  screenStateSchema.parse(masked)
}))

test('streak ignores a skipped round and breaks on a missed answer; question movement is stored',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1);x.join(x.players[0])
  let state=x.command('start'),q=state.questionId
  x.age(q,1);x.answer(x.players[0],q,0)
  assert.equal(x.poll(x.players[0]).personal.streak,1)
  shift(x,q);state=x.command('next',q);q=state.questionId
  x.age(q,1);x.answer(x.players[0],q,1);state=x.command('skip',q);q=state.questionId
  assert.equal(x.poll(x.players[0]).personal.streak,1)
  x.age(q,1);x.answer(x.players[0],q,0)
  assert.equal(x.poll(x.players[0]).personal.streak,2)
  assert.equal(x.poll(x.players[0]).personal.movement,0)
  shift(x,q);state=x.command('next',q);q=state.questionId;x.age(q)
  assert.equal(x.poll(x.players[0]).personal.streak,0)
  state=x.command('next',q);q=state.questionId;x.age(q,1);x.answer(x.players[0],q,0)
  assert.equal(x.poll(x.players[0]).personal.streak,1)
}))

test('one eligible fact avoids the previous facts screen; fastest answer and movement use stored results',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1);for(const p of x.players)x.join(p)
  let state=x.command('start')
  for(let n=1;n<=8;n++){
    const q=state.questionId;x.age(q,1)
    for(let i=0;i<x.players.length;i++){
      const correct=n===1?i!==0:n===2?i===0:n===3||n===7?[0,4,5,6].includes(i):false
      x.answer(x.players[i],q,correct?0:1)
    }
    const cases=x.players.map((p,i)=>`when p.user_id='${p.user}' then ${n===1?[1,1,2,3,4,5,7,6][i]*1000000:n===3&&i===0?500000:n===7&&i===0?400000:1000000}`).join(' ')
    f.sql(`update private.orientation_answers a set elapsed_us=case ${cases} end from private.orientation_players p where p.id=a.player_id and a.round_id='${q}'`)
    x.age(q)
    const poll=x.poll(x.players[0])
    if([1,2,3,7].includes(n))assert.equal(poll.room.question.fastest.name,n===1?'Bravo Local':'Alpha Local')
    else assert.equal(poll.room.question.fastest,null)
    if(n===2)assert.ok(poll.room.moments.some(value=>value.includes('Only 12%')))
    if(n===3){
      assert.equal(f.sql(`select s.movement_two from private.orientation_tally_scores s join private.orientation_tallies t on t.id=s.tally_id join private.orientation_players p on p.id=s.player_id where t.round_id='${q}' and p.user_id='${x.players[5].user}'`),'2')
      assert.deepEqual(poll.room.facts,[])
    }
    if(n===4)assert.deepEqual(poll.room.facts,[])
    if(n===8){
      facts(x,poll.room)
      assert.equal(poll.room.facts.length,1)
      assert.equal(poll.room.facts[0].kind,'fastest')
      assert.match(poll.room.facts[0].text,/Alpha Local got question 7 right in 0\.4 s, the fastest of the game\./)
      const snapshot=f.sql(`select to_jsonb(s)::text from private.orientation_round_stats s where round_id='${q}'`)
      for(let k=0;k<3;k++)x.poll(x.players[k])
      assert.equal(f.sql(`select to_jsonb(s)::text from private.orientation_round_stats s where round_id='${q}'`),snapshot)
    }else state=x.command('next',q)
  }
},['Alpha','Bravo','Charlie','Delta','Echo','Foxtrot','Golf','Hotel']))

test('department averages rank a solo player, tie equal rounded averages across different sizes, skip the next place and omit no answers',opt,async()=>f.fixture(async x=>{
  const keys=['finance','business-administration','business-administration','accounting','taxation','insurance']
  for(const [i,p]of x.players.entries())f.sql(`update public.profiles set department_id=(select id from public.departments where key='${keys[i]}') where id='${p.user}'`)
  x.command('lobby',null,null,1);for(const p of x.players)x.join(p)
  const q=x.command('start').questionId;x.age(q,1)
  for(const p of x.players.slice(0,5))x.answer(p,q,0)
  f.sql(`update public.profiles set department_id=(select id from public.departments where key='accounting') where id='${x.players[0].user}'`)
  assert.equal(f.sql(`select department_name from private.orientation_players where event_id='${x.event}' and user_id='${x.players[0].user}'`),'Finance')
  const rows=x.state().players, scores=[4,2,2,2,1,15]
  const values=x.players.map((p,i)=>`('${x.event}','${rows.find(r=>r.name===p.name+' Local').id}',${scores[i]},1000000,${i+1})`).join(',')
  f.sql(`insert into private.orientation_final_scores(event_id,player_id,score,time_us,position) values ${values}`)
  const board=JSON.parse(f.sql(`select private.orientation_department_board('${x.event}')`))
  assert.deepEqual(board.map(row=>[row.name,row.players,row.average,row.position]),[
    ['Finance',1,4,1],['Accounting',1,2,2],['Business Administration',2,2,2],['Taxation',1,1,4]
  ])
},['Ada','Bola','Chidi','Dayo','Emeka','Funmi']))

test('all fifteen questions, final 4th–10th projection, one draw, finale clock, rating changes and retention',opt,async()=>f.fixture(async x=>{
  f.sql(`update private.orientation_events set kind='official' where id='${x.event}'`)
  f.sql(`update public.profiles set department_id=(select id from public.departments where key='finance') where id='${x.players[0].user}'`)
  x.command('lobby',null,null,2);for(const p of x.players)x.join(p)
  let state=x.command('start')
  for(let n=1;n<=15;n++){
    const q=state.questionId
    if(n===15)assert.equal(x.command('end',q).status,'not-finished')
    x.age(q,1)
    if(n===15)assert.equal(x.command('end',q).status,'not-finished')
    for(let i=0;i<x.players.length;i++)x.answer(x.players[i],q,i===0&&n%2?0:1)
    if(n===15)assert.equal(x.command('end',q).status,'not-finished')
    shift(x,q)
    if(n===5)assert.ok(screen(x).room.top.every(row=>row.movement===null))
    if([10,15].includes(n))assert.ok(screen(x).room.top.every(row=>typeof row.movement==='number'))
    {const room=screen(x).room;facts(x,room);assert.equal(room.facts.length,statsQuestions.includes(n)?1:0,'a fact after questions 2, 8 and 12 only')}
    if(n===15){
      assert.ok(screen(x).room.top.every(row=>row.position>=4))
      assert.deepEqual(screen(x).room.podium,[])
      state=x.command('end',q)
    }else state=x.command('next',q)
  }
  assert.equal(state.ties.needed,true);assert.equal(screen(x).room.drawPending,true);assert.equal(screen(x).room.finalizedAt,null)
  assert.equal(rate(x,x.players[0],'loved').status,'not-ready')
  state=x.command('draw',state.questionId)
  const final=screen(x);assert.ok(final.room.finalizedAt);assert.equal(final.room.podium.length,3)
  assert.doesNotMatch(JSON.stringify(final),/claimCode|"code"|@example/)
  const when=final.room.finalizedAt, replay=x.command('draw',state.questionId)
  assert.equal(screen(x).room.finalizedAt,when);assert.deepEqual(replay.draw,state.draw)
  assert.equal(rate(x,x.players[0],'loved').status,'not-ready')
  f.sql(`update private.orientation_events set finalized_at=clock_timestamp()-interval '26 seconds' where id='${x.event}'`)
  assert.equal(rate(x,x.players[0],'loved').rating,'loved');assert.equal(rate(x,x.players[0],'okay').rating,'okay')
  assert.equal(rate(x,x.players[1],'not-for-me').rating,'not-for-me')
  assert.equal(f.sql(`select count(*) from private.orientation_ratings where event_id='${x.event}'`),'2')
  const ratings=x.state().ratings;assert.equal(ratings.reduce((n,r)=>n+r.count,0),2);assert.equal(ratings.reduce((n,r)=>n+r.percentage,0),100)
  x.command('off',state.questionId);assert.equal(rate(x,x.players[0],'loved').status,'closed')
  const purged=JSON.parse(f.sql(`select public.admin_orientation_purge('${x.event}','Local operator','Retention test')`))
  assert.equal(purged.removed.ratings,2);assert.equal(purged.removed.questionStats,15)
  assert.equal(f.sql(`select (select count(*) from private.orientation_round_stats where event_id='${x.event}')+(select count(*) from private.orientation_ratings where event_id='${x.event}')`),'0')
  x.state()
  assert.equal(f.sql(`select count(*) from private.orientation_round_stats where event_id='${x.event}'`),'0','a host poll cannot recreate purged stats')
  assert.equal(f.sql(`select big_screen::text || ':' || sound::text || ':' || (department_board is null)::text from private.orientation_events where id='${x.event}'`),'false:true:true')
}))

test('exactly forty percent is not a tough-one moment; everyone-correct and one eligible fact are preserved',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1);for(const p of x.players)x.join(p)
  let state=x.command('start'),q=state.questionId
  x.age(q,1)
  for(let i=0;i<x.players.length;i++)x.answer(x.players[i],q,i<2?0:1)
  assert.ok(!x.poll(x.players[0]).room.moments.some(value=>value.includes('Tough one')))
  shift(x,q);state=x.command('next',q);q=state.questionId;x.age(q,1)
  for(const p of x.players)x.answer(p,q,0)
  const poll=x.poll(x.players[0])
  assert.ok(poll.room.moments.includes('Everyone got it!'))
  facts(x,poll.room)
  assert.equal(poll.room.facts.length,1)
  assert.equal(poll.room.facts[0].kind,'fastest')
  assert.match(poll.room.facts[0].text,/got question [12] right in [0-9.]+ s, the fastest of the game\./)
},['Ada','Bola','Chidi','Dayo','Emeka']))

test('a populated final board projects only places four to ten and keeps the podium for End',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1);for(const p of x.players)x.join(p)
  const q=x.command('start').questionId;x.age(q,1);for(const p of x.players)x.answer(p,q,0)
  f.sql(`update private.orientation_rounds set number=15 where id='${q}'`)
  shift(x,q);x.poll(x.players[0])
  const top=Array.from({length:10},(_,i)=>({playerId:crypto.randomUUID(),name:'Player '+(i+1),position:i+1,score:15-i,movement:1}))
  f.sql(`update private.orientation_round_stats set top=${f.literal(JSON.stringify(top))}::jsonb where round_id='${q}'`)
  const result=screen(x);screenStateSchema.parse(result)
  assert.deepEqual(result.room.top.map(row=>row.position),[4,5,6,7,8,9,10])
  assert.deepEqual(result.room.podium,[]);assert.deepEqual(result.room.winners,[])
  assert.ok(result.room.top.every(row=>!('playerId' in row)))
}))


test('different players answering together close once and preserve both accepted answers',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1)
  for(const person of x.players)x.join(person)
  const q=x.command('start').questionId;x.age(q,1)
  const replies=(await Promise.all(x.players.map(person=>f.background(f.as(person,
    "public.orientation_answer('"+x.event+"','"+q+"',0)"))))).map(JSON.parse)
  assert.ok(replies.every(reply=>reply.status==='locked'))
  assert.equal(f.sql("select answer_count || ':' || closed_early from private.orientation_rounds where id='"+q+"'"),'2:true')
  assert.equal(f.sql("select count(*) from private.orientation_answers where round_id='"+q+"'"),'2')
  const closed=f.sql("select closes_at::text from private.orientation_rounds where id='"+q+"'")
  x.poll(x.players[0]);x.poll(x.players[1])
  assert.equal(f.sql("select closes_at::text from private.orientation_rounds where id='"+q+"'"),closed)
  assert.equal(f.sql("select count(*) from private.orientation_round_stats where round_id='"+q+"'"),'1')
},['Ada','Bola']))

test('presentation commands return status only, staff cannot mutate, and the operator can reset after switch-off',opt,async()=>f.fixture(async x=>{
  const command=(person,action,question=null)=>f.call(person,
    "public.orientation_screen_command('"+x.event+"',"+f.literal(action)+","+(question?f.literal(question):'null')+")")
  x.command('staff-add',null,null,null,x.staff.email)
  x.command('prizes',null,null,['Prize 1'])
  assert.throws(()=>command(x.staff,'lobby'),/Operator authorization required/)
  assert.throws(()=>command(x.players[0],'lobby'),/Operator authorization required/)
  assert.deepEqual(command(x.host,'prizes'),{status:'invalid'})
  assert.deepEqual(command(x.host,'lobby'),{status:'ok'})
  x.join(x.players[0])
  assert.deepEqual(command(x.host,'start'),{status:'ok'})
  const q=screen(x).questionId
  assert.ok(q);assert.equal(screen(x,x.staff).questionId,null)
  assert.deepEqual(command(x.host,'next',q),{status:'still-open'})
  assert.deepEqual(command(x.host,'big-screen-on',q),{status:'ok'})
  assert.deepEqual(command(x.host,'sound-off',q),{status:'ok'})
  assert.deepEqual(command(x.host,'off',q),{status:'ok'})
  const off=screen(x)
  assert.equal(off.room.question,null);assert.equal(off.questionId,q)
  // The reset permission is local to this command's transaction and is restored before commit.
  const resetSql=f.as(x.host,`public.orientation_screen_command('${x.event}','reset','${q}')`)
    .replace('begin;','begin; create temporary table prior_reset_setting as select reset_allowed from private.orientation_settings for update; update private.orientation_settings set reset_allowed=true;')
    .replace('commit;','reset role; update private.orientation_settings set reset_allowed=(select reset_allowed from prior_reset_setting); commit;')
  assert.deepEqual(JSON.parse(f.sql(resetSql)),{status:'ok'})
  const reset=screen(x)
  assert.equal(reset.room.phase,'draft');assert.equal(reset.room.joined,0);assert.equal(reset.questionId,null)
}))

test('cached public facts match the room and hide names without changing stored scores',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1);for(const person of x.players)x.join(person)
  let q=x.command('start').questionId;x.age(q,1)
  x.answer(x.players[0],q,0);x.answer(x.players[1],q,1);x.answer(x.players[2],q,1)
  const first=x.poll(x.players[0]).room;facts(x,first)
  assert.deepEqual(first.facts,[])
  shift(x,q);q=x.command('next',q).questionId;x.age(q,5)
  x.answer(x.players[0],q,0);x.answer(x.players[1],q,0);x.answer(x.players[2],q,1)
  const poll=x.poll(x.players[0]),player=x.state().players.find(p=>p.name==='Amara Local').id
  const cached=()=>JSON.parse(f.sql(`select public_facts from private.orientation_round_stats where round_id='${q}'`))
  const scores=()=>f.sql(`select jsonb_agg(jsonb_build_object('player',s.player_id,'score',s.score,'time',s.time_us,'position',s.position) order by s.player_id) from private.orientation_tally_scores s join private.orientation_tallies t on t.id=s.tally_id where t.round_id='${q}'`)
  const before=scores()
  assert.deepEqual(cached(),poll.room.facts);assert.match(cached().map(fact=>fact.text).join(' '),/Amara Local got question 1 right in [0-9.]+ s, the fastest of the game\./)
  for(let i=0;i<3;i++)assert.deepEqual(x.poll(x.players[0]).room.facts,cached())
  x.command('hide',q,player)
  const hidden=x.poll(x.players[0]).room.facts
  assert.deepEqual(hidden,cached());assert.doesNotMatch(hidden.map(fact=>fact.text).join(' '),/Amara Local/);assert.match(hidden.map(fact=>fact.text).join(' '),/Name hidden/)
  assert.equal(scores(),before)
}))

test('stored leader projections whitelist fields, highlight only me and refresh hidden names',opt,async()=>f.fixture(async x=>{
  x.command('lobby',null,null,1);for(const person of x.players)x.join(person)
  const q=x.command('start').questionId;x.age(q,1)
  x.answer(x.players[0],q,0);x.answer(x.players[1],q,1);x.answer(x.players[2],q,1)
  const before=x.poll(x.players[0]),player=x.state().players.find(p=>p.name==='Amara Local').id
  assert.equal(before.room.top.filter(row=>row.isMe).length,1)
  assert.equal(before.room.top.find(row=>row.isMe).name,'Amara Local')
  f.sql(`update private.orientation_round_stats set top=jsonb_set(top,'{0,claimCode}','"should stay private"'::jsonb) where round_id='${q}'`)
  const injected=x.poll(x.players[0])
  assert.doesNotMatch(JSON.stringify(injected.room),/"(?:claimCode|playerId|top_members|public_top|legacy_top)"/)
  assert.doesNotMatch(JSON.stringify(injected.top),/claimCode|should stay private/)
  screenStateSchema.parse(screen(x))
  x.command('hide',q,player)
  const hidden=x.poll(x.players[0])
  assert.equal(hidden.room.top.find(row=>row.isMe).name,'Name hidden')
  assert.equal(hidden.top[0].name,'Name hidden')
  assert.deepEqual(hidden.me,before.me)
  assert.equal(x.poll(x.players[1]).room.top.find(row=>row.name==='Name hidden').isMe,false)
}))
