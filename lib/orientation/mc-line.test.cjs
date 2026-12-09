const {test}=require('node:test'),assert=require('node:assert/strict')
const {mcLine,gameStatLine}=require('./mc-line.ts')
const t=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(t+ms).toISOString(),address='localhost:3000/orientation'
// Each case builds a fresh room, the way every poll brings a new one.
function room(extra={}) {
  const {question,...rest}=extra
  return {phase:'live',pin:'482913',startsAt:at(-600000),finalizedAt:null,serverNow:at(15000),drawPending:false,
    question:{number:6,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),correct:1,right:214,players:300,
      fastest:{name:'Ada Okafor',seconds:2.14},...question},
    top:[{name:'Ada',position:1,score:5},{name:'Tobi',position:2,score:4},{name:'Chidi',position:3,score:3},{name:'Zainab',position:4,score:2}],
    facts:[{kind:'perfect',text:'Two players have every answer right.'}],
    podium:[{name:'Ada',position:1,score:9},{name:'Tobi',position:2,score:8},{name:'Chidi',position:3,score:7},{name:'Ife',position:3,score:7}],
    departments:[{name:'Accounting',average:9.23}],winners:[{name:'Ada',prize:'Books'},{name:'Tobi',prize:'Voucher'}],...rest}
}
test('MC line covers draft, off, lobby with spaced PIN, the start countdown, and Get ready from question 2',()=>{
  for(const phase of ['draft','off'])assert.equal(mcLine(room({phase}),t,address),null)
  assert.equal(mcLine(room({phase:'lobby'}),t,address),'Go to localhost:3000/orientation and enter Game PIN 4 8 2 9 1 3. Turn your volume up and tap Test sound.')
  // Question 1 opens as the 5 s countdown ends, with no Get ready before it.
  const first=room({startsAt:at(0),question:{number:1}})
  for(let ms=-5000;ms<0;ms+=500) assert.equal(mcLine(first,t+ms,address),'The quiz is starting. Question 1 opens when the countdown ends.')
  assert.equal(mcLine(first,t,address),'Question 1 of 10. Which option? A, First. B, Second. C, Third. D, Fourth.')
  assert.equal(mcLine(room(),t-1,address),'Question 6 of 10 is coming. Get ready.')
  assert.equal(mcLine(room({question:{number:2}}),t-3000,address),'Question 2 of 10 is coming. Get ready.')
  assert.equal(mcLine(room({question:{number:10}}),t-1,address),'Question 10 of 10 is coming. Get ready.')
})
test('question options have letters, never answer marks; delayed reveals never disclose the answer',()=>{
  assert.equal(mcLine(room(),t,address),'Question 6 of 10. Which option? A, First. B, Second. C, Third. D, Fourth.')
  const late=room({question:{correct:null}})
  for(const ms of [15000,17999,18000,99999]) assert.equal(mcLine(late,t+ms,address),"Time's up. The answer is coming.")
  assert.equal(mcLine(room({serverNow:at(14999)}),t+15000,address),"Time's up. The answer is coming.",'a reply from before the close')
  assert.equal(mcLine(room(),t+15000,address),'The answer is B, Second. 214 of 300 got it right. Fastest was Ada Okafor in 2.1 seconds.')
  assert.equal(mcLine(room(),t+17999,address),'The answer is B, Second. 214 of 300 got it right. Fastest was Ada Okafor in 2.1 seconds.')
  assert.equal(mcLine(room({question:{fastest:null}}),t+15000,address),'The answer is B, Second. 214 of 300 got it right.')
})
test('As it stands after 2, 4, 6 and 8 and the final standings after 10 use only public room data; no fact is ever read',()=>{
  const standings='As it stands: Ada 1st with 5, Tobi 2nd with 4, Chidi 3rd with 3.'
  for(const [number,left] of [[2,8],[4,6],[6,4],[8,2]]) assert.equal(mcLine(room({question:{number}}),t+18000,address),`${standings} ${left} questions to go.`,`question ${number}`)
  assert.equal(mcLine(room({question:{number:10}}),t+18000,address),'Just off the podium in 4th: Zainab. The top 3 are next.')
  assert.equal(mcLine(room({question:{number:10},top:[]}),t+18000,address),'The top 3 are next.')
  // With no page after the question, the answer line stays until Next.
  const answer='The answer is B, Second. 214 of 300 got it right. Fastest was Ada Okafor in 2.1 seconds.'
  for(const number of [1,3,5,7,9]) for(const ms of [18000,60000]) assert.equal(mcLine(room({question:{number}}),t+ms,address),answer,`question ${number}`)
  // A fact in the reply is never read, after any question, with or without a heading.
  const facts=[{kind:'perfect',text:'Two players have every answer right.'},{kind:'new_leader',text:'Ada leads.'},{kind:null,text:'A legacy fact.'}]
  for(let number=1;number<=10;number++) for(const fact of facts) for(const ms of [15000,18000,60000])
    assert.doesNotMatch(mcLine(room({question:{number},facts:[fact]}),t+ms,address),/every answer right|Ada leads|legacy fact|Still perfect|new leader|got it right\.$/,`question ${number}, ${ms} ms`)
})
test('all finale steps include tied podium names and public prizes, never Quiz stats, departments or codes',()=>{
  const r=room({phase:'ended',finalizedAt:at(0)})
  assert.equal(mcLine({...r,drawPending:true},t,address),'Confirming the final positions.')
  const winners='Congratulations to our prize winners: Ada, Books; Tobi, Voucher. Winners, your prize code shows on your phone next.'
  for(const [ms,line] of [
    [0,'In 3rd place, with 7 of 10 correct… Chidi and Ife!'],[4000,'In 2nd place, with 8 of 10 correct… Tobi!'],
    [8000,'In 1st place, with 9 of 10 correct… Ada!'],
    [12000,winners],[20000,winners],
  ])assert.equal(mcLine(r,t+ms,address),line)
  // Quiz stats in the reply are ignored: the prize winners follow the podium.
  const gameStats=[{kind:'toughest',number:7,percentage:18},{kind:'fastest',name:'Ada Okafor',number:4,seconds:1.23}]
  const withStats=room({phase:'ended',finalizedAt:at(0),gameStats})
  for(const ms of [12000,16999,17000,22000,30000]) assert.equal(mcLine(withStats,t+ms,address),winners,`${ms} ms`)
  assert.equal(gameStatLine({kind:'streak',name:'Tobi',streak:9}),'Longest run: 9 right in a row, by Tobi.')
  assert.equal(gameStatLine({kind:'perfect',count:1}),'Perfect scores: 1 player got every question right.')
  assert.equal(gameStatLine({kind:'perfect',count:3}),'Perfect scores: 3 players got every question right.')
  Object.defineProperties(r,{questions:{get(){throw Error('Host questions read')}},claimCode:{get(){throw Error('Code read')}}})
  assert.ok(mcLine(r,t+20000,address))
  assert.equal(mcLine({...r,phase:'off'},t+20000,address),null)
})
