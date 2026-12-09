const { test }=require('node:test')
const assert=require('node:assert/strict')
const { eventStage,nextControl,spaceCanAdvance,hostRoom,personalFinalVisible,finishAction,finaleAt,finaleLength,nextChangeAt,nextUnlockAt,displayHold,
  secondsDue,stageLabel,statsFact,timeline,gameStatsOf,pageAfter }=require('./event-flow.ts')
const { roomSchema,screenStateSchema,ANSWER_REVEAL_MS,GET_READY_MS,START_COUNTDOWN_MS,NEXT_GATE_MS,PODIUM_STEP_MS,GAME_STAT_MS,DEPARTMENT_MS,
  WINNERS_PAGE_MS,RATING_OPENS_MS,ANSWERING_MS,QUESTION_COUNT }=require('./contract.ts')
const t=Date.parse('2026-12-07T10:00:00Z')
const at=ms=>new Date(t+ms).toISOString()
// Every poll brings a new room object, so each case builds its own rather than changing the times of a room already read.
// Question 1 opens when the start countdown ends; later questions open after their Get ready. Each question is open for 12 s.
function room(number=1,extra={}) {
  const { question:changes={},...rest }=extra
  const question=changes===null?null:{ id:crypto.randomUUID(),number,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(12000),
    answered:240,players:240,correct:0,counts:[186,24,20,10],right:186,fastest:{name:'Ada O.',seconds:1.2},closedEarly:false,...changes }
  return { eventId:crypto.randomUUID(),title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:240,joiners:[],
    serverNow:at(0),startsAt:number===1?at(0):at(-600000),finalizedAt:null,bigScreen:false,sound:true,top:[],facts:[],moments:[],podium:[],departments:[],winners:[],
    drawPending:false,question,...rest }
}
// As it stands after 2, 4, 6 and 8; the final standings after 10. After every other question the answer stays.
const PAGE={2:'top',4:'top',6:'top',8:'top',10:'final-top'}
const holdOf=number=>PAGE[number]?5000:0
// From the close: the answer for 3 s, then the page's 5 s hold; with no page, the server's 4 s gate.
const unlockOf=number=>PAGE[number]?3000+holdOf(number):4000

test('the answer shows on its question for 3 s, then the page after it (or the answer itself) stays until Next',()=>{
  assert.equal(QUESTION_COUNT,10)
  for(let n=1;n<=10;n++) {
    const value=room(n), page=PAGE[n]??'answer', name=`question ${n}`
    assert.equal(pageAfter(n),PAGE[n]??null,name)
    assert.equal(eventStage(value,t-1),n===1?'start':'ready',name)
    assert.equal(eventStage(value,t),'answering',name)
    assert.equal(eventStage(value,t+11999),'answering',name)
    assert.equal(eventStage(value,t+12000),'answer',name)
    assert.equal(eventStage(value,t+14999),'answer',name)
    assert.equal(eventStage(value,t+15000),page,name)
    assert.equal(eventStage(value,t+999999),page,name)
  }
  assert.equal(ANSWER_REVEAL_MS,3000)
})
test('question 1 comes straight from the 5 s countdown; from question 2 Get ready lasts 3 s; every question is open for 12 s',()=>{
  assert.equal(START_COUNTDOWN_MS,5000);assert.equal(GET_READY_MS,3000);assert.equal(ANSWERING_MS,12000)
  const first=room(1)
  for(const ms of [-5000,-2500,-1]) assert.equal(eventStage(first,t+ms),'start')
  for(let ms=-5000;ms<15000;ms+=250) {
    assert.notEqual(eventStage(first,t+ms),'ready',`${ms} ms`)
    assert.doesNotMatch(stageLabel(first,t+ms),/Get ready/,`${ms} ms`)
    assert.doesNotMatch(nextControl(first,t+ms).label,/Get ready/,`${ms} ms`)
  }
  assert.equal(eventStage(first,t),'answering')
  assert.equal(nextControl(first,t-1).label,'The quiz is starting')
  // The countdown re-renders each shown second and then at the open, with no Get ready in between.
  assert.equal(nextChangeAt(first,t-5000),t-4000)
  assert.equal(nextChangeAt(first,t-1000),t)
  // Next at t: Get ready counts 3, 2, 1, then the question is open for 12 s.
  const second=room(2,{question:{opensAt:at(GET_READY_MS),closesAt:at(GET_READY_MS+ANSWERING_MS)}})
  assert.equal(eventStage(second,t),'ready')
  assert.equal(stageLabel(second,t),'Get ready for question 2')
  assert.equal(nextControl(second,t).label,'Get ready · 3 s')
  assert.equal(nextControl(second,t+2001).label,'Get ready · 1 s')
  assert.equal(eventStage(second,t+GET_READY_MS),'answering')
  assert.equal(nextControl(second,t+GET_READY_MS).label,'Waiting for answers · 12 s')
  assert.equal(eventStage(second,t+GET_READY_MS+ANSWERING_MS),'answer')
  // Stages follow server times only: a database that still opens question 1 later shows its own Get ready.
  assert.equal(eventStage(room(1,{startsAt:at(-4000)}),t-1),'ready')
})
test('Next unlocks when the page after the question ends; an early close brings it forward; Space never ends, repeats or types',()=>{
  assert.equal(NEXT_GATE_MS,4000)
  for(let n=1;n<=10;n++) for(const early of [false,true]) for(const hasFact of [false,true]) {
    const close=early?6000:12000, name=`question ${n}, early ${early}, fact ${hasFact}`
    const value=room(n,{question:{closesAt:at(close),closedEarly:early},facts:hasFact?[{kind:null,text:'A legacy fact'}]:[]})
    const hold=holdOf(n), unlock=close+unlockOf(n)
    assert.equal(displayHold(value),hold,name)
    assert.equal(nextUnlockAt(value),t+unlock,name)
    assert.ok(unlock-close>=NEXT_GATE_MS,'every page ends after the server accepts Next')
    if(!PAGE[n]) assert.equal(unlock-close,NEXT_GATE_MS,'with no page, Next unlocks at the server\'s gate')
    for(const ms of [close,close+2999,close+3000,unlock-1]) {
      assert.equal(nextControl(value,t+ms).disabled,true,name)
      assert.equal(spaceCanAdvance(value,t+ms,false,false),false,name)
      assert.match(nextControl(value,t+ms).label,/· \d+ s$/,name)
    }
    assert.match(nextControl(value,t+unlock-1).label,/· 1 s$/,name)
    const control=nextControl(value,t+unlock)
    assert.deepEqual([control.action,control.disabled],[n===10?'end':'next',false],name)
    if(n<10) assert.equal(control.label,`Next question (${n+1} of 10)`)
    assert.equal(spaceCanAdvance(value,t+unlock,false,false),n!==10,name)
    assert.equal(spaceCanAdvance(value,t+unlock,true,false),false,name)
    assert.equal(spaceCanAdvance(value,t+unlock,false,true),false,name)
    const snapshot=structuredClone(value)
    nextControl(value,t+unlock+100000)
    assert.deepEqual(value,snapshot,'the gate never changes the room')
  }
  for(const phase of ['draft','lobby','ended','off']) {
    assert.equal(spaceCanAdvance(room(6,{phase,drawPending:true}),t+999999,false,false),false,phase)
    assert.equal(nextUnlockAt(room(5,{phase})),null,phase)
  }
  assert.equal(nextControl(room(6,{question:{correct:null}}),t+999999).disabled,true,'a missed reveal poll cannot enable Next')
  assert.equal(nextUnlockAt(room(5,{question:null})),null);assert.equal(displayHold(room(5,{question:null})),0)
})
test('the host countdown names what the phones show: the answer first, then the page',()=>{
  // Question 2: the answer shows for 3 s, then As it stands for 5 s; Next unlocks 8 s after the close.
  assert.equal(nextControl(room(2),t+12000).label,'Answer shown · 8 s')
  assert.equal(nextControl(room(2),t+14999).label,'Answer shown · 6 s')
  assert.equal(nextControl(room(2),t+15000).label,'As it stands · 5 s')
  assert.equal(nextControl(room(2),t+19001).label,'As it stands · 1 s')
  for(const n of [4,6,8]) assert.equal(nextControl(room(n),t+15000).label,'As it stands · 5 s',`question ${n}`)
  assert.equal(nextControl(room(10),t+15000).label,'Just off the podium · 5 s')
  // With no page after the question, the answer stays and the countdown runs to the server's gate 4 s after the close.
  for(const n of [1,3,5,7,9]) {
    assert.equal(nextControl(room(n),t+12000).label,'Answer shown · 4 s',`question ${n}`)
    assert.equal(nextControl(room(n),t+15001).label,'Answer shown · 1 s',`question ${n}`)
    assert.equal(stageLabel(room(n),t+15000),`Answer for question ${n}`)
    assert.equal(nextControl(room(n),t+16000).label,`Next question (${n+1} of 10)`,`question ${n}`)
  }
  // A late reveal poll keeps the countdown on the actual close, stays on the answer and never enables Next.
  const late=room(2,{question:{correct:null}})
  assert.equal(nextControl(late,t+15500).label,'Answer shown · 5 s')
  assert.equal(nextControl(late,t+19000).label,'Answer shown · 1 s')
  assert.deepEqual(nextControl(late,t+20000),{action:null,label:'Answer shown',disabled:true})
  assert.equal(eventStage(late,t+999999),'answer')
  assert.equal(stageLabel(room(2),t+1),'Question 2')
  assert.equal(stageLabel(room(2),t+12000),'Answer for question 2')
  assert.equal(stageLabel(room(2),t+15000),'As it stands')
  assert.equal(stageLabel(room(10),t+15000),'Just off the podium')
})
test('no question has a Stats page or a fact, even when the room carries one',()=>{
  const fact={kind:'perfect',text:'Two players have every answer right.'}
  for(let n=1;n<=10;n++) {
    assert.equal(statsFact(room(n,{facts:[fact]})),null,`question ${n}`)
    for(const ms of [12000,15000,999999]) {
      assert.notEqual(eventStage(room(n,{facts:[fact]}),t+ms),'stats',`question ${n} at ${ms} ms`)
      assert.doesNotMatch(stageLabel(room(n,{facts:[fact]}),t+ms),/Stats/,`question ${n} at ${ms} ms`)
    }
  }
  assert.equal(statsFact(room(2,{question:null,facts:[fact]})),null)
})
test('after question 10 the laptop ends the quiz by itself once the final standings end, and runs the draw when the room asks for one',()=>{
  // The answer for 3 s and the final standings for 5 s: End goes 8 s after the close, after the server's 4 s gate.
  assert.equal(finishAction(room(10),t+19999),null)
  assert.equal(finishAction(room(10),t+20000),'end')
  assert.ok(20000-12000>=NEXT_GATE_MS)
  for(let n=1;n<10;n++) assert.equal(finishAction(room(n),t+999999),null,`question ${n} waits for Next`)
  assert.equal(finishAction(room(10,{question:{correct:null}}),t+999999),null)
  assert.equal(finishAction(room(10,{phase:'ended',drawPending:true}),t),'draw')
  assert.equal(finishAction(room(10,{phase:'ended',finalizedAt:at(0)}),t),null)
  for(const phase of ['draft','lobby','off']) assert.equal(finishAction(room(10,{phase}),t+999999),null,phase)
})
test('the finale runs from the frozen result time: the podium, then the prize winners, then each result; Quiz stats in a reply are ignored',()=>{
  const stats=[{kind:'toughest',number:7,percentage:18},{kind:'fastest',name:'Ada O.',number:4,seconds:1.2},{kind:'streak',name:'Tobi A.',streak:9}]
  for(const count of [0,1,3]) {
    const value=room(10,{phase:'ended',finalizedAt:at(0),gameStats:stats.slice(0,count)}), name=`${count} stats`
    assert.deepEqual(gameStatsOf(value),[],name)
    assert.equal(finaleLength(value),22000,name)
    const steps=[[0,'third'],[3999,'third'],[4000,'second'],[7999,'second'],[8000,'first'],[11999,'first'],[12000,'winners'],[21999,'winners'],[999999,'winners']]
    for(const [ms,stage] of steps) assert.equal(eventStage(value,t+ms),stage,`${name}, ${ms} ms`)
    assert.deepEqual(finaleAt(value,t+12000),{stage:'winners',index:0,endsAt:t+22000},name)
    for(let ms=0;ms<30000;ms+=500) assert.doesNotMatch(stageLabel(value,t+ms),/Quiz stats/,`${name}, ${ms} ms`)
    assert.equal(personalFinalVisible(value,t+21999),false,name)
    assert.equal(personalFinalVisible(value,t+22000),true,name)
    assert.equal(nextChangeAt(value,t+22000),t+RATING_OPENS_MS,'the finale ends before ratings open, so the phone wakes again then')
  }
  const value=room(10,{phase:'ended',finalizedAt:at(0)})
  assert.equal(eventStage({...value,finalizedAt:null,drawPending:true},t+999999),'draw')
  assert.equal(eventStage({...value,finalizedAt:null},t+999999),'draw')
  assert.equal(eventStage({...value,phase:'off'},t),'winners')
  assert.equal(personalFinalVisible({...value,phase:'off'},t),true)
  assert.equal(stageLabel(value,t+4000),'Podium, 2nd place')
  assert.equal(stageLabel(value,t+12000),'Prize winners')
  assert.deepEqual([PODIUM_STEP_MS,GAME_STAT_MS,DEPARTMENT_MS,WINNERS_PAGE_MS],[4000,5000,8000,10000])
})
test('Quiz stats come from room.gameStats: an older database sends none, and an unreadable item or list is dropped',()=>{
  const value=room()
  assert.equal(roomSchema.parse(value).gameStats,undefined)
  const good=[{kind:'toughest',number:7,percentage:18},{kind:'perfect',count:2}]
  assert.deepEqual(roomSchema.parse({...value,gameStats:good}).gameStats,good)
  assert.deepEqual(roomSchema.parse({...value,gameStats:[{kind:'fastest',name:'Ada',number:4,seconds:1.2,playerId:crypto.randomUUID()},...good]}).gameStats,good,
    'an item carrying an account id is dropped')
  assert.deepEqual(roomSchema.parse({...value,gameStats:[{kind:'unknown'},{kind:'toughest',number:16,percentage:5},...good]}).gameStats,good)
  assert.equal(roomSchema.parse({...value,gameStats:[...good,...good]}).gameStats.length,3)
  assert.equal(roomSchema.parse({...value,gameStats:'broken'}).gameStats,undefined)
})
test('presentation contract rejects claim codes, staff, emails, a roster and future questions',()=>{
  const value=room()
  assert.equal(roomSchema.safeParse(value).success,true)
  for(const key of ['claimCode','staff','emails','players','questions']) assert.equal(roomSchema.safeParse({...value,[key]:[]}).success,false,key)
  assert.equal(screenStateSchema.safeParse({status:'ok',operator:false,room:value}).success,true)
  assert.equal(screenStateSchema.safeParse({status:'ok',operator:false,room:value,code:'K7P3XM'}).success,false)
})
test('host compatibility projection hides a legacy answer until its server timestamp closes',()=>{
  const base={status:'ok',events:[],eventId:crypto.randomUUID(),phase:'live',serverNow:at(0),number:1,questionId:crypto.randomUUID(),
    opensAt:at(0),closesAt:at(15000),questions:[{current:true,prompt:'Which?',options:['First','Second'],correct:0}],players:[]}
  assert.equal(hostRoom(base).question.correct,null)
  assert.equal(hostRoom({...base,serverNow:at(15000)}).question.correct,0)
})
test('each reply is parsed once, however often the screen renders',()=>{
  const value=room(6), parse=Date.parse
  let calls=0
  Date.parse=text=>{ calls++; return parse(text) }
  try {
    for(let ms=-3000;ms<30000;ms+=50) { eventStage(value,t+ms); nextControl(value,t+ms); stageLabel(value,t+ms); nextChangeAt(value,t+ms,{host:true}) }
  } finally { Date.parse=parse }
  assert.ok(calls>0 && calls<=5,`${calls} parses`)
  assert.equal(timeline(value),timeline(value))
  assert.notEqual(timeline({...value}),timeline(value),'a new reply is parsed afresh')
})
test('screens re-render only when what they show changes: phones at stage boundaries and shown seconds, the host each second it counts',()=>{
  const value=room(4)
  assert.equal(nextChangeAt(value,t-2500),t-2000)
  // Phones count the open question on their own clock (question-clock.ts); from the reply they wake only for the close.
  assert.equal(nextChangeAt(value,t),t+12000)
  assert.equal(nextChangeAt(value,t,{host:true}),t+1000)
  assert.equal(nextChangeAt(value,t+11500),t+12000)
  assert.equal(nextChangeAt(value,t+12000),t+15000)
  assert.equal(nextChangeAt(value,t+15000),null,'a held page waits for the next reply')
  assert.equal(nextChangeAt(value,t+12000,{host:true}),t+13000)
  assert.equal(nextChangeAt(value,t+15000,{host:true}),t+16000)
  assert.equal(nextChangeAt(value,t+19500,{host:true}),t+20000)
  assert.equal(nextChangeAt(value,t+20000,{host:true}),null)
  // With no page after question 5, the host counts to the server's gate and then waits.
  assert.equal(nextChangeAt(room(5),t+15500,{host:true}),t+16000)
  assert.equal(nextChangeAt(room(5),t+16000,{host:true}),null)
  assert.equal(nextChangeAt(room(5),t+15000),null,'the answer that stays waits for the next reply')
  const finale=room(10,{phase:'ended',finalizedAt:at(0)})
  assert.deepEqual([0,4000,12000,22000,25000].map(ms=>nextChangeAt(finale,t+ms)),[t+4000,t+8000,t+22000,t+25000,null])
  assert.equal(nextChangeAt(finale,t,{host:true}),t+1000)
  assert.equal(nextChangeAt(room(6,{phase:'ended',drawPending:true}),t),null)
  assert.equal(secondsDue(t+10000,t),t+1000);assert.equal(secondsDue(t+10000,t+9999),t+10000);assert.equal(secondsDue(t,t),null)
})
module.exports={room,at,t}
