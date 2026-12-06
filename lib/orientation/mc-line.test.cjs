const {test}=require('node:test'),assert=require('node:assert/strict')
const {mcLine}=require('./mc-line.ts')
const t=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(t+ms).toISOString(),address='localhost:3000/orientation'
function room(extra={}) {
  return {phase:'live',pin:'482913',startsAt:at(-4000),finalizedAt:null,serverNow:at(15000),drawPending:false,
    question:{number:6,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),correct:1,right:214,players:300,fastest:{name:'Ada Okafor',seconds:2.14}},
    top:[{name:'Ada',position:1,score:5},{name:'Tobi',position:2,score:4},{name:'Chidi',position:3,score:3},{name:'Zainab',position:4,score:2}],
    facts:[{kind:'perfect',text:'Two players have every answer right.'}],
    podium:[{name:'Ada',position:1,score:14},{name:'Tobi',position:2,score:13},{name:'Chidi',position:3,score:12},{name:'Ife',position:3,score:12}],
    departments:[{name:'Accounting',average:9.23}],winners:[{name:'Ada',prize:'Books'},{name:'Tobi',prize:'Voucher'}],...extra}
}
test('MC line covers draft, off, lobby with spaced PIN, and both countdowns',()=>{
  for(const phase of ['draft','off'])assert.equal(mcLine(room({phase}),t,address),null)
  assert.equal(mcLine(room({phase:'lobby'}),t,address),'Go to localhost:3000/orientation and enter Game PIN 4 8 2 9 1 3. Turn your volume up and tap Test sound.')
  assert.equal(mcLine(room({startsAt:at(4000)}),t,address),'Get ready. Question 1 is coming.')
  assert.equal(mcLine(room(),t-1,address),'Question 6 of 15 is coming. Get ready.')
})
test('question options have letters, never answer marks; delayed reveals never disclose the answer',()=>{
  const r=room()
  assert.equal(mcLine(r,t,address),'Question 6 of 15. Which option? A, First. B, Second. C, Third. D, Fourth.')
  r.question.correct=null
  for(const ms of [15000,21000,99999]) assert.equal(mcLine(r,t+ms,address),"Time's up. The answer is coming.")
  r.question.correct=1;r.serverNow=at(14999)
  assert.equal(mcLine(r,t+15000,address),"Time's up. The answer is coming.")
  r.serverNow=at(15000)
  assert.equal(mcLine(r,t+15000,address),'The answer is B, Second. 214 of 300 got it right. Fastest was Ada Okafor in 2.1 seconds.')
  r.question.fastest=null
  assert.equal(mcLine(r,t+15000,address),'The answer is B, Second. 214 of 300 got it right.')
})
test('facts, standings and final top use only the public room data',()=>{
  const r=room()
  assert.equal(mcLine(r,t+21000,address),'Still perfect Two players have every answer right.')
  r.facts[0].kind=null
  assert.equal(mcLine(r,t+21000,address),'Two players have every answer right.')
  r.question.number=5
  assert.equal(mcLine(r,t+21000,address),'As it stands: Ada 1st with 5, Tobi 2nd with 4, Chidi 3rd with 3. 10 questions to go.')
  r.question.number=15
  assert.equal(mcLine(r,t+21000,address),'Just off the podium in 4th: Zainab. The top 3 are next.')
})
test('all finale steps include tied podium names, department average and public prizes, never codes',()=>{
  const r=room({phase:'ended',finalizedAt:at(0)})
  assert.equal(mcLine({...r,drawPending:true},t,address),'Confirming the final positions.')
  for(const [ms,line] of [
    [0,'In 3rd place, with 12 of 15 correct: Chidi and Ife!'],[5000,'In 2nd place, with 13 of 15 correct: Tobi!'],
    [10000,'In 1st place, with 14 of 15 correct: Ada!'],
    [15000,'Top department: Accounting, with an average of 9.2 right answers per player.'],
    [25000,'Congratulations to our prize winners: Ada, Books; Tobi, Voucher. Winners, your prize code shows on your phone next.'],
  ])assert.equal(mcLine(r,t+ms,address),line)
  Object.defineProperties(r,{questions:{get(){throw Error('Host questions read')}},claimCode:{get(){throw Error('Code read')}}})
  assert.ok(mcLine(r,t+25000,address))
  assert.equal(mcLine({...r,phase:'off'},t+25000,address),null)
})
