const { test }=require('node:test')
const assert=require('node:assert/strict')
const { eventStage,nextControl,spaceCanAdvance,hostRoom,personalFinalVisible,finishAction,finaleAt,finaleLength,nextChangeAt,nextUnlockAt,displayHold,
  secondsDue,stageLabel,statsFact,timeline }=require('./event-flow.ts')
const { roomSchema,screenStateSchema,ANSWER_REVEAL_MS,GET_READY_MS,START_COUNTDOWN_MS,NEXT_GATE_MS,PODIUM_STEP_MS,GAME_STAT_MS,DEPARTMENT_MS,
  WINNERS_PAGE_MS,RATING_OPENS_MS }=require('./contract.ts')
const t=Date.parse('2026-12-07T10:00:00Z')
const at=ms=>new Date(t+ms).toISOString()
// Every poll brings a new room object, so each case builds its own rather than changing the times of a room already read.
// Question 1 opens when the start countdown ends; later questions open after their Get ready.
function room(number=1,extra={}) {
  const { question:changes={},...rest }=extra
  const question=changes===null?null:{ id:crypto.randomUUID(),number,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),
    answered:240,players:240,correct:0,counts:[186,24,20,10],right:186,fastest:{name:'Ada O.',seconds:1.2},closedEarly:false,...changes }
  return { eventId:crypto.randomUUID(),title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:240,joiners:[],
    serverNow:at(0),startsAt:number===1?at(0):at(-600000),finalizedAt:null,bigScreen:false,sound:true,top:[],facts:[],moments:[],podium:[],departments:[],winners:[],
    drawPending:false,question,...rest }
}
// Stats after 2, 8 and 12; As it stands after 5 and 10; the final standings after 15. After every other question the answer stays.
const PAGE={2:'stats',8:'stats',12:'stats',5:'top',10:'top',15:'final-top'}
const holdOf=number=>number===15?5000:[5,10].includes(number)?6000:[2,8,12].includes(number)?4000:0
// From the close: the answer for 3 s, then the page's hold; with no page, the server's 6 s gate.
const unlockOf=number=>PAGE[number]?3000+holdOf(number):6000

test('the answer shows on its question for 3 s, then the page after it (or the answer itself) stays until Next',()=>{
  for(let n=1;n<=15;n++) {
    const value=room(n), page=PAGE[n]??'answer', name=`question ${n}`
    assert.equal(eventStage(value,t-1),n===1?'start':'ready',name)
    assert.equal(eventStage(value,t),'answering',name)
    assert.equal(eventStage(value,t+14999),'answering',name)
    assert.equal(eventStage(value,t+15000),'answer',name)
    assert.equal(eventStage(value,t+17999),'answer',name)
    assert.equal(eventStage(value,t+18000),page,name)
    assert.equal(eventStage(value,t+999999),page,name)
  }
  assert.equal(ANSWER_REVEAL_MS,3000)
})
test('question 1 comes straight from the 5 s countdown; from question 2 Get ready lasts 5 s',()=>{
  assert.equal(START_COUNTDOWN_MS,5000);assert.equal(GET_READY_MS,5000)
  const first=room(1)
  for(const ms of [-5000,-2500,-1]) assert.equal(eventStage(first,t+ms),'start')
  for(let ms=-5000;ms<18000;ms+=250) {
    assert.notEqual(eventStage(first,t+ms),'ready',`${ms} ms`)
    assert.doesNotMatch(stageLabel(first,t+ms),/Get ready/,`${ms} ms`)
    assert.doesNotMatch(nextControl(first,t+ms).label,/Get ready/,`${ms} ms`)
  }
  assert.equal(eventStage(first,t),'answering')
  assert.equal(nextControl(first,t-1).label,'The quiz is starting')
  // The countdown re-renders each shown second and then at the open, with no Get ready in between.
  assert.equal(nextChangeAt(first,t-5000),t-4000)
  assert.equal(nextChangeAt(first,t-1000),t)
  const second=room(2,{question:{opensAt:at(GET_READY_MS),closesAt:at(GET_READY_MS+15000)}})
  assert.equal(eventStage(second,t),'ready')
  assert.equal(stageLabel(second,t),'Get ready for question 2')
  assert.equal(nextControl(second,t).label,'Get ready · 5 s')
  assert.equal(eventStage(second,t+GET_READY_MS),'answering')
  // Stages follow server times only: a database that still opens question 1 later shows its own Get ready.
  assert.equal(eventStage(room(1,{startsAt:at(-4000)}),t-1),'ready')
})
test('Next unlocks when the page after the question ends; an early close brings it forward; Space never ends, repeats or types',()=>{
  for(let n=1;n<=15;n++) for(const early of [false,true]) for(const hasFact of [false,true]) {
    const close=early?6000:15000, name=`question ${n}, early ${early}, fact ${hasFact}`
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
    assert.deepEqual([control.action,control.disabled],[n===15?'end':'next',false],name)
    if(n<15) assert.equal(control.label,`Next question (${n+1} of 15)`)
    assert.equal(spaceCanAdvance(value,t+unlock,false,false),n!==15,name)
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
  assert.equal(nextControl(room(2),t+15000).label,'Answer shown · 7 s')
  assert.equal(nextControl(room(2),t+17999).label,'Answer shown · 5 s')
  assert.equal(nextControl(room(2),t+18000).label,'Stats · 4 s')
  assert.equal(nextControl(room(2),t+21001).label,'Stats · 1 s')
  assert.equal(nextControl(room(5),t+18000).label,'As it stands · 6 s')
  assert.equal(nextControl(room(10),t+23001).label,'As it stands · 1 s')
  assert.equal(nextControl(room(15),t+18000).label,'Just off the podium · 5 s')
  // With no page after the question, the answer stays and the countdown runs to the server's gate.
  for(const n of [1,3,4,6,7,9,11,13,14]) {
    assert.equal(nextControl(room(n),t+15000).label,'Answer shown · 6 s',`question ${n}`)
    assert.equal(nextControl(room(n),t+18000).label,'Answer shown · 3 s',`question ${n}`)
    assert.equal(nextControl(room(n),t+20001).label,'Answer shown · 1 s',`question ${n}`)
    assert.equal(stageLabel(room(n),t+20000),`Answer for question ${n}`)
  }
  // A late reveal poll keeps the countdown on the actual close, stays on the answer and never enables Next.
  const late=room(2,{question:{correct:null}})
  assert.equal(nextControl(late,t+17500).label,'Answer shown · 5 s')
  assert.equal(nextControl(late,t+21000).label,'Answer shown · 1 s')
  assert.deepEqual(nextControl(late,t+22000),{action:null,label:'Answer shown',disabled:true})
  assert.equal(eventStage(late,t+999999),'answer')
  assert.equal(stageLabel(room(2),t+1),'Question 2')
  assert.equal(stageLabel(room(2),t+15000),'Answer for question 2')
  assert.equal(stageLabel(room(2),t+18000),'Stats for question 2')
  assert.equal(stageLabel(room(5),t+18000),'As it stands')
  assert.equal(stageLabel(room(15),t+18000),'Just off the podium')
})
test('Stats carries the room fact after every Stats question, and stays empty until the database supplies one',()=>{
  const fact={kind:'perfect',text:'Two players have every answer right.'}
  for(let n=1;n<=15;n++) {
    assert.deepEqual(statsFact(room(n,{facts:[fact]})),[2,8,12].includes(n)?fact:null,`question ${n}`)
    assert.equal(statsFact(room(n)),null,`question ${n} without a fact`)
  }
  assert.equal(statsFact(room(2,{question:null,facts:[fact]})),null)
})
test('after question 15 the laptop ends the quiz by itself, and runs the draw when the room asks for one',()=>{
  assert.equal(finishAction(room(15),t+22999),null)
  assert.equal(finishAction(room(15),t+23000),'end')
  for(let n=1;n<15;n++) assert.equal(finishAction(room(n),t+999999),null,`question ${n} waits for Next`)
  assert.equal(finishAction(room(15,{question:{correct:null}}),t+999999),null)
  assert.equal(finishAction(room(15,{phase:'ended',drawPending:true}),t),'draw')
  assert.equal(finishAction(room(15,{phase:'ended',finalizedAt:at(0)}),t),null)
  for(const phase of ['draft','lobby','off']) assert.equal(finishAction(room(15,{phase}),t+999999),null,phase)
})
test('the finale runs from the frozen result time: podium, one page per Quiz stat, winners, then each result',()=>{
  const stats=[{kind:'toughest',number:7,percentage:18},{kind:'fastest',name:'Ada O.',number:4,seconds:1.2},{kind:'streak',name:'Tobi A.',streak:9}]
  for(const count of [0,1,3]) {
    const value=room(15,{phase:'ended',finalizedAt:at(0),gameStats:stats.slice(0,count)})
    const statsEnd=12000+count*5000, end=statsEnd+10000, name=`${count} stats`
    assert.equal(finaleLength(value),end,name)
    const steps=[[0,'third'],[3999,'third'],[4000,'second'],[7999,'second'],[8000,'first'],[11999,'first']]
    for(let i=0;i<count;i++) steps.push([12000+i*5000,'game-stat'],[12000+i*5000+4999,'game-stat'])
    steps.push([statsEnd,'winners'],[end-1,'winners'],[end+999999,'winners'])
    for(const [ms,stage] of steps) assert.equal(eventStage(value,t+ms),stage,`${name}, ${ms} ms`)
    for(let i=0;i<count;i++) assert.deepEqual(finaleAt(value,t+12000+i*5000),{stage:'game-stat',index:i,endsAt:t+12000+(i+1)*5000})
    assert.equal(personalFinalVisible(value,t+end-1),false,name)
    assert.equal(personalFinalVisible(value,t+end),true,name)
    assert.equal(nextChangeAt(value,t+end),end<RATING_OPENS_MS?t+RATING_OPENS_MS:null,'a shorter finale wakes the phone again when ratings open')
  }
  const value=room(15,{phase:'ended',finalizedAt:at(0)})
  assert.equal(eventStage({...value,finalizedAt:null,drawPending:true},t+999999),'draw')
  assert.equal(eventStage({...value,finalizedAt:null},t+999999),'draw')
  assert.equal(eventStage({...value,phase:'off'},t),'winners')
  assert.equal(personalFinalVisible({...value,phase:'off'},t),true)
  assert.equal(stageLabel(room(15,{phase:'ended',finalizedAt:at(0),gameStats:stats}),t+17000),'Quiz stats, 2 of 3')
  assert.equal(stageLabel(value,t+4000),'Podium, 2nd place')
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
  const value=room(5)
  assert.equal(nextChangeAt(value,t-2500),t-2000)
  // Phones count the open question on their own clock (question-clock.ts); from the reply they wake only for the close.
  assert.equal(nextChangeAt(value,t),t+15000)
  assert.equal(nextChangeAt(value,t,{host:true}),t+1000)
  assert.equal(nextChangeAt(value,t+14500),t+15000)
  assert.equal(nextChangeAt(value,t+15000),t+18000)
  assert.equal(nextChangeAt(value,t+18000),null,'a held page waits for the next reply')
  assert.equal(nextChangeAt(value,t+15000,{host:true}),t+16000)
  assert.equal(nextChangeAt(value,t+18000,{host:true}),t+19000)
  assert.equal(nextChangeAt(value,t+23500,{host:true}),t+24000)
  assert.equal(nextChangeAt(value,t+24000,{host:true}),null)
  // With no page after question 6, the host counts to the server's gate and then waits.
  assert.equal(nextChangeAt(room(6),t+20500,{host:true}),t+21000)
  assert.equal(nextChangeAt(room(6),t+21000,{host:true}),null)
  assert.equal(nextChangeAt(room(6),t+18000),null,'the answer that stays waits for the next reply')
  const finale=room(15,{phase:'ended',finalizedAt:at(0)})
  assert.deepEqual([0,4000,12000,22000,25000].map(ms=>nextChangeAt(finale,t+ms)),[t+4000,t+8000,t+22000,t+25000,null])
  assert.equal(nextChangeAt(finale,t,{host:true}),t+1000)
  assert.equal(nextChangeAt(room(6,{phase:'ended',drawPending:true}),t),null)
  assert.equal(secondsDue(t+10000,t),t+1000);assert.equal(secondsDue(t+10000,t+9999),t+10000);assert.equal(secondsDue(t,t),null)
})
module.exports={room,at,t}
