const { test }=require('node:test')
const assert=require('node:assert/strict')
const { eventStage,nextControl,spaceCanAdvance,hostRoom,personalFinalVisible }=require('./event-flow.ts')
const { roomSchema,screenStateSchema,ANSWER_REVEAL_MS,PODIUM_STEP_MS,DEPARTMENT_MS }=require('./contract.ts')
const t=Date.parse('2026-12-07T10:00:00Z')
const at=ms=>new Date(t+ms).toISOString()
function room(number=1,extra={}) {
  return { eventId:crypto.randomUUID(),title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:240,joiners:[],
    serverNow:at(0),startsAt:at(-4000),finalizedAt:null,bigScreen:false,sound:true,top:[],facts:[],moments:[],podium:[],departments:[],winners:[],drawPending:false,
    question:{ id:crypto.randomUUID(),number,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),
      answered:240,players:240,correct:0,counts:[186,24,20,10],right:186,fastest:{name:'Ada O.',seconds:1.2},closedEarly:false },...extra }
}
test('the answer stays on its question for six seconds; every scheduled card then stays until Next',()=>{
  const facts=[2,4,6,8,12,14], top=[5,10]
  for(let n=1;n<=15;n++) {
    const value=room(n,{facts:facts.includes(n)?[{kind:'perfect',text:'Still going'}]:[]})
    assert.equal(eventStage(value,t-1),'ready')
    assert.equal(eventStage(value,t),'answering')
    assert.equal(eventStage(value,t+14999),'answering')
    assert.equal(eventStage(value,t+15000),'answer')
    assert.equal(eventStage(value,t+20999),'answer')
    const expected=n===15?'final-top':facts.includes(n)?'facts':top.includes(n)?'top':'answer'
    assert.equal(eventStage(value,t+21000),expected)
    assert.equal(eventStage(value,t+999999),expected)
  }
})
test('Next has the same six-second gate after early finish; Space cannot Start, End, draw, repeat or edit',()=>{
  const value=room(6); value.question.closesAt=at(6000); value.question.closedEarly=true
  for(const ms of [-1000,0,5999,6000,11999]) assert.equal(nextControl(value,t+ms).disabled,true)
  assert.equal(nextControl(value,t+12000).action,'next')
  assert.equal(spaceCanAdvance(value,t+12000,false,false),true)
  assert.equal(spaceCanAdvance(value,t+12000,true,false),false)
  assert.equal(spaceCanAdvance(value,t+12000,false,true),false)
  for(const phase of ['draft','lobby','ended','off']) assert.equal(spaceCanAdvance(room(6,{phase,drawPending:true}),t+999999,false,false),false)
  assert.equal(spaceCanAdvance(room(15),t+21000,false,false),false)
  assert.equal(nextControl(room(15),t+20999).disabled,true)
  assert.equal(nextControl(room(15),t+28999).disabled,true)
  assert.equal(nextControl(room(15),t+29000).action,'end')
  const missing=room(6); missing.question.correct=null
  assert.equal(nextControl(missing,t+999999).disabled,true,'a missed reveal poll cannot enable Next')
})
test('finale derives from frozen result time including after a draw, reload or Switch off',()=>{
  const value=room(15,{phase:'ended',finalizedAt:at(0)})
  for(const [ms,stage] of [[0,'third'],[4999,'third'],[5000,'second'],[10000,'first'],[15000,'departments'],[24999,'departments'],[25000,'winners']])
    assert.equal(eventStage(value,t+ms),stage)
  assert.equal(personalFinalVisible(value,t+9999),false)
  assert.equal(personalFinalVisible(value,t+10000),false)
  assert.equal(personalFinalVisible(value,t+34900),false)
  assert.equal(personalFinalVisible(value,t+35000),true)
  assert.equal(eventStage({...value,finalizedAt:null,drawPending:true},t+999999),'draw')
  assert.equal(eventStage({...value,phase:'off'},t),'winners')
  assert.equal(personalFinalVisible({...value,phase:'off'},t),true)
  assert.equal(ANSWER_REVEAL_MS,6000); assert.equal(PODIUM_STEP_MS,5000); assert.equal(DEPARTMENT_MS,10000)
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
module.exports={room,at,t}

test('every display hold uses the actual close, fact presence and exact millisecond boundary for click and Space',()=>{
  for(let number=1;number<=15;number++) for(const hasFact of [true,false]) for(const early of [true,false]) {
    const close=early?6000:15000
    const value=room(number,{facts:hasFact?[{kind:null,text:'A legacy fact'}]:[]})
    value.question.closesAt=at(close);value.question.closedEarly=early
    const hold=number===15||[5,10].includes(number)?8000:hasFact&&[2,4,6,8,12,14].includes(number)?5000:0
    const unlock=close+6000+hold, name=`round ${number}, fact ${hasFact}, early ${early}`
    for(const ms of [close,close+5999,unlock-1]) {
      assert.equal(nextControl(value,t+ms).disabled,true,name)
      assert.equal(spaceCanAdvance(value,t+ms,false,false),false,name)
      assert.match(nextControl(value,t+ms).label,/· \d+ s$/,name)
    }
    assert.equal(nextControl(value,t+unlock).action,number===15?'end':'next',name)
    assert.equal(nextControl(value,t+unlock).disabled,false,name)
    assert.equal(spaceCanAdvance(value,t+unlock,false,false),number!==15,name)
    const snapshot=structuredClone(value)
    nextControl(value,t+unlock+100000)
    assert.deepEqual(value,snapshot,'the gate never mutates room timing or facts')
    if([2,4,6,8,12,14].includes(number)) assert.equal(eventStage(value,t+close+6000),hasFact?'facts':'answer',name)
  }
})
test('the hold countdown reaches one second and survives a delayed reveal poll',()=>{
  const value=room(2,{facts:[{kind:'perfect',text:'Still perfect'}]})
  assert.equal(nextControl(value,t+21000).label,'Fact shown · 5 s')
  assert.equal(nextControl(value,t+25001).label,'Fact shown · 1 s')
  value.question.correct=null
  // A late reveal poll keeps the countdown on the actual close, names the answer stage it is still in, and never enables Next.
  assert.equal(nextControl(value,t+17500).label,'Answer shown · 9 s')
  assert.equal(nextControl(value,t+23000).label,'Answer shown · 3 s')
  assert.deepEqual(nextControl(value,t+26000),{action:null,label:'Answer shown',disabled:true})
  assert.equal(nextControl(value,t+999999).disabled,true)
  value.question.correct=0
  assert.equal(nextControl(value,t+999999).action,'next')
  assert.equal(nextControl(room(5),t+21000).label,'As it stands · 8 s')
  assert.equal(nextControl(room(15),t+21000).label,'Just off the podium · 8 s')
})
test('one unlock time per round drives both consoles: actual close, answer reveal, then the hold, only while live',()=>{
  const { displayHold,nextUnlockAt,stageLabel }=require('./event-flow.ts')
  for(let number=1;number<=15;number++) for(const hasFact of [true,false]) {
    const value=room(number,{facts:hasFact?[{kind:'close',text:'Neck and neck'}]:[]})
    const hold=number===15||[5,10].includes(number)?8000:hasFact&&[2,4,6,8,12,14].includes(number)?5000:0
    assert.equal(displayHold(value),hold,`round ${number}, fact ${hasFact}`)
    assert.equal(nextUnlockAt(value),t+15000+6000+hold)
    value.question.closesAt=at(6000);value.question.closedEarly=true
    assert.equal(nextUnlockAt(value),t+6000+6000+hold,'an early close brings the unlock forward with it')
    const control=nextControl(value,nextUnlockAt(value)-1)
    assert.equal(control.disabled,true);assert.match(control.label,/· 1 s$/)
    assert.equal(nextControl(value,nextUnlockAt(value)).disabled,false)
  }
  for(const phase of ['draft','lobby','ended','off']) assert.equal(nextUnlockAt(room(5,{phase})),null,phase)
  assert.equal(nextUnlockAt(room(5,{question:null})),null);assert.equal(displayHold(room(5,{question:null})),0)
  // The operator's status line names each held screen the way the phones and MC panel title it.
  assert.equal(stageLabel(room(2,{facts:[{kind:null,text:'A legacy fact'}]}),t+21000),'Fact')
  assert.equal(stageLabel(room(5),t+21000),'As it stands')
  assert.equal(stageLabel(room(15),t+21000),'Just off the podium')
})
