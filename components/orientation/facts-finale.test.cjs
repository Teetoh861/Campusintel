const {test}=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const {withTsx}=require('../../lib/test/tsx-loader.cjs')
const {playerStateSchema}=require('../../lib/orientation/contract.ts')
const {mcLine,gameStatLine}=require('../../lib/orientation/mc-line.ts')
const t=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(t+ms).toISOString()
const id='90000000-0000-4000-8000-000000000001',qid='90000000-0000-4000-8000-000000000002'
function game({number=2,ms=18000,phase='live',facts=[],gameStats,bigScreen=false,prize=null}={}) {
  const question={id:qid,number,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),selected:0,correct:0,gotIt:true}
  return playerStateSchema.parse({status:'ok',eventId:id,title:'Orientation quiz',kind:'official',phase,serverNow:at(ms),startsAt:at(-600000),joined:287,
    question,me:{name:'Amara Okafor',position:2,score:13,prize,prizePosition:prize?2:null,claimCode:prize?'K7P3XM':null,collected:prize?false:null},top:[],drawPending:false,rating:null,
    personal:{streak:4,movement:2,tenthScore:8,department:{name:'Finance',position:3,total:23}},
    room:{eventId:id,title:'Orientation quiz',kind:'official',phase,pin:'123456',joined:287,joiners:[],serverNow:at(ms),startsAt:at(-600000),
      finalizedAt:phase==='ended'?at(0):null,bigScreen,sound:true,drawPending:false,
      question:{id:qid,number,prompt:question.prompt,options:question.options,opensAt:at(0),closesAt:at(15000),correct:0,
        answered:287,players:287,counts:[180,30,40,37],right:180,fastest:{name:'Bola A.',seconds:1.2},closedEarly:false},
      top:[],facts,moments:[],gameStats,podium:[{name:'Ada Okafor',position:1,score:14},{name:'Amara Okafor',position:2,score:13},{name:'Chidi A.',position:3,score:12}],
      departments:[{name:'Taxation',position:1,players:48,average:9.2}],winners:[{name:'Amara Okafor',position:2,prize:'Book voucher'}]}})
}
async function fixture(run) {
  const load=Module._load
  Module._load=function(name,...args) {
    if(name.endsWith('.css'))return {}
    if(name==='next/image')return {__esModule:true,default:({priority,...props})=>React.createElement('img',props)}
    if(name==='next/link')return {__esModule:true,default:({children,...props})=>React.createElement('a',props,children)}
    return load.call(this,name,...args)
  }
  try {await withTsx(run)} finally {Module._load=load}
}
function phone(data) {
  const {EventPhone}=require('./EventPhone.tsx')
  return renderToStaticMarkup(React.createElement(EventPhone,{data,receivedAt:null,clock:null,selected:data.question.selected,
    pending:false,uncertain:false,disconnected:false,notice:'',onAnswer(){},onRate(){}}))
}
function views(data) {
  const {OnPhonesNow}=require('./OnPhonesNow.tsx'),{PresentationView}=require('./PresentationView.tsx'),room=data.room,now=Date.parse(room.serverNow)
  return [phone(data),renderToStaticMarkup(React.createElement(OnPhonesNow,{room,now,origin:'',joinAddress:'/orientation'})),
    renderToStaticMarkup(React.createElement(PresentationView,{room,now,joinUrl:''}))]
}
function host(data) {
  const {OperatorPlay}=require('./OperatorPlay.tsx'),room=data.room
  return renderToStaticMarkup(React.createElement(OperatorPlay,{data:{status:'ok',events:[],eventId:id,phase:room.phase,room,winners:[]},
    room,now:Date.parse(room.serverNow),token:'rendered-session',pending:false,disabled:false,notice:'',finalizeBlocked:false,origin:'',onCommand(){},tools:null}))
}

test('no question shows a supplied fact or its heading on phone, host or hall, and the MC never reads it',()=>fixture(()=>{
  const headings={perfect:['Still perfect','No misses yet'],new_leader:['A new leader!','Taking the lead'],only_one:['One of a kind','One sharp answer'],
    clean_sweep:['Everyone got it!','All correct!'],popular_wrong:['A popular pick','A tricky choice']}
  for(let number=1;number<=10;number++)for(const [kind,choices]of Object.entries(headings))for(const bigScreen of [false,true]) {
    const text='The database chose this fact.'
    const data=game({number,bigScreen,facts:[{kind,text}]})
    for(const html of [...views(data),host(data)]) {
      assert.ok(!html.includes(text),`${kind}, question ${number}`);assert.doesNotMatch(html,/orientation-stats-fact/)
      for(const heading of choices) assert.ok(!html.includes(`<h2>${heading}</h2>`),`${kind}, question ${number}: ${heading}`)
    }
    assert.ok(!mcLine(data.room,t+18000,'').includes(text),`${kind}, question ${number}`)
  }
}))

test('phones, host and hall agree on the page after each of the 10 questions; no Stats page and no fact',()=>fixture(()=>{
  const facts=[{kind:'perfect',text:'The database chose this fact.'}]
  for(let number=1;number<=10;number++) {
    const page=[2,4,6,8].includes(number)?'top':number===10?'final-top':'answer'
    // The answer shows on every view for 3 s after the close, then the page after it, which stays until Next.
    for(const [ms,stage] of [[15000,'answer'],[17999,'answer'],[18000,page],[60000,page]]) {
      const data=game({number,facts,ms})
      for(const html of [...views(data),host(data)]) {
        assert.ok(html.includes(`data-stage="${stage}"`),`question ${number} at ${ms} ms: ${stage}`)
        assert.doesNotMatch(html,/data-stage="stats"|The database chose this fact\./,`question ${number} at ${ms} ms`)
      }
    }
  }
}))

test('As it stands after 2, 4, 6 and 8 counts the questions left on every view, never a Stats page',()=>fixture(()=>{
  for(const number of [2,4,6,8])for(const html of views(game({number}))) {
    assert.match(html,/As it stands/);assert.ok(html.includes(`${10-number} questions to go`),`question ${number}`)
    assert.doesNotMatch(html,/Fastest correct|>62%<|orientation-stats-fact/)
  }
}))

test('an unknown or department fact never renders on any view; the department card stays empty',()=>fixture(()=>{
  const text='Future wording <script>example</script>'
  for(const kind of ['future_fact','__proto__','constructor','department'])for(const number of [2,3])for(const html of views(game({number,facts:[{kind,text}]}))) {
    assert.doesNotMatch(html,/Future wording|<script>|orientation-stats-fact|What a department/,`${kind}, question ${number}`)
  }
  const {RoomDepartments}=require('./RoomCards.tsx')
  assert.equal(renderToStaticMarkup(React.createElement(RoomDepartments,{room:game().room})), '')
}))

test('a Quiz stat in the reply is ignored on every view and in the MC line: the prize winners follow the podium',()=>fixture(()=>{
  const cases=[
    [{kind:'easiest',number:4,percentage:96},'Easiest question','Easiest question: 96% got question 4 right.'],
    [{kind:'climb',name:'Amara Okafor',places:12},'Biggest climb','Biggest climb: Amara Okafor moved up 12 places.'],
    [{kind:'close_finish',gap:0},'Close finish','1st and 2nd finished level on correct answers.'],
    [{kind:'close_finish',gap:1},'Close finish','Just 1 correct answer between 1st and 2nd.'],
    [{kind:'close_finish',gap:4},'Close finish','Close finish: 4 correct answers between 1st and 2nd.'],
    [{kind:'quickest',name:'Bola A.',seconds:23.4},'Quickest on average','Quickest on average: Bola A., 23.4 seconds per right answer.'],
    [{kind:'answers',count:4305},'Answers given','Answers given: 4305 answers across the quiz.'],
  ]
  for(const [stat,heading,mc]of cases) {
    const data=game({phase:'ended',ms:12000,gameStats:[stat]})
    for(const html of views(data)) {
      assert.match(html,/Prize winners/,heading);assert.doesNotMatch(html,/orientation-game-stat|Quiz stats ·|Top departments|K7P/,heading)
      assert.ok(!html.includes(`<h2>${heading}</h2>`),heading)
    }
    assert.match(mcLine(data.room,t+12000,''),/^Congratulations to our prize winners:/,heading)
    // The wording stays ready for a quiz that switches the stats on.
    assert.equal(gameStatLine(stat),mc)
  }
  for(const [stat,line]of [
    [{kind:'climb',name:'Amara',places:1},'Biggest climb: Amara moved up 1 place.'],
    [{kind:'close_finish',gap:1},'Just 1 correct answer between 1st and 2nd.'],
    [{kind:'answers',count:1},'Answers given: 1 answer across the quiz.'],
  ])assert.equal(gameStatLine(stat),line)
}))

test('host, phone and hall share every finale boundary, the same with zero, one or three stats in the reply, and no department step',()=>fixture(()=>{
  const stats=[{kind:'toughest',number:7,percentage:18},{kind:'answers',count:4305},{kind:'quickest',name:'Bola A.',seconds:23.4}]
  for(const count of [0,1,3]) {
    const steps=[[0,'third'],[3999,'third'],[4000,'second'],[7999,'second'],[8000,'first'],[11999,'first'],[12000,'winners'],[21999,'winners']]
    for(const [ms,stage]of steps) {
      const data=game({phase:'ended',ms,gameStats:stats.slice(0,count),bigScreen:true,prize:'Book voucher'})
      for(const html of [...views(data),host(data)]) {
        assert.ok(html.includes(`data-stage="${stage}"`),`${count} stats at ${ms} ms: ${stage}`)
        assert.doesNotMatch(html,/data-stage="game-stat"|Quiz stats ·|Top departments|Top department|Your department|Finance|Taxation|K7P|Share my result/)
      }
    }
    const data=game({phase:'ended',ms:22000,gameStats:stats.slice(0,count),prize:'Book voucher'})
    const final=phone(data),operator=host(data),hall=views(data)[2]
    assert.match(final,/data-stage="personal"/);assert.match(final,/You won a prize/);assert.match(final,/K7P 3XM/)
    assert.doesNotMatch(final,/Top department|Your department|Finance|Taxation|orientation-final-departments/)
    assert.match(operator,/Prize collection/);assert.doesNotMatch(operator,/On phones now|K7P/)
    assert.match(hall,/data-stage="winners"/);assert.match(hall,/Prize winners/)
  }
}))

test('a 22-second finale shows results immediately and exposes ratings only when the 25-second server gate opens',()=>fixture(()=>{
  for(const ms of [22000,24999]) {
    const html=phone(game({phase:'ended',ms}))
    assert.match(html,/Your result/);assert.match(html,/Share my result/)
    assert.doesNotMatch(html,/How was the quiz|Loved it|Not for me/)
  }
  const html=phone(game({phase:'ended',ms:25000}))
  assert.match(html,/How was the quiz/);assert.match(html,/>Loved it<\/button>/)
  assert.doesNotMatch(html,/disabled=""/)
}))

test('a misshapen new stat is dropped before rendering; the finale and MC line continue to the prize winners',()=>fixture(()=>{
  const data=game({phase:'ended',ms:12000,gameStats:[{kind:'climb',name:'Amara',places:0,playerId:'private'}]})
  assert.deepEqual(data.room.gameStats,[])
  for(const html of views(data)) {
    assert.match(html,/Prize winners/);assert.doesNotMatch(html,/Biggest climb|Quiz stats ·|private|K7P/)
  }
  assert.match(mcLine(data.room,t+12000,''),/^Congratulations to our prize winners:/)
}))
