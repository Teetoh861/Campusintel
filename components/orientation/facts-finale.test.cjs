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

test('every Stats page shows the supplied fact and the same question-selected heading on phone, host and hall',()=>fixture(()=>{
  const headings={perfect:['Still perfect','No misses yet'],new_leader:['A new leader!','Taking the lead'],only_one:['One of a kind','One sharp answer'],
    clean_sweep:['Everyone got it!','All correct!'],popular_wrong:['A popular pick','A tricky choice']}
  for(const number of [2,8,12])for(const [kind,choices]of Object.entries(headings))for(const bigScreen of [false,true]) {
    const heading=choices[number%choices.length],text='The database chose this fact.'
    const data=game({number,bigScreen,facts:[{kind,text}]})
    for(const html of views(data)) {
      assert.ok(html.includes(`<h2>${heading}</h2>`),`${kind}, question ${number}`)
      assert.equal(html.split(text).length-1,1,'the fact appears once')
      assert.match(html,/Fastest correct/);assert.match(html,/>62%</)
    }
    // Read aloud as two sentences: a heading without end punctuation takes a full stop.
    assert.equal(mcLine(data.room,t+18000,''),`${heading.endsWith('!')?heading:heading+'.'} ${text}`)
  }
  assert.equal(mcLine(game({facts:[{kind:'perfect',text:'Two players have every answer right.'}]}).room,t+18000,''),'Still perfect. Two players have every answer right.')
  assert.equal(mcLine(game({facts:[{kind:'new_leader',text:'Ada leads.'}]}).room,t+18000,''),'A new leader! Ada leads.')
}))

test('phones, host and hall agree on the page after each of the 15 questions; a fact shows only on Stats',()=>fixture(()=>{
  const facts=[{kind:'perfect',text:'The database chose this fact.'}]
  for(let number=1;number<=15;number++) {
    const page=[2,8,12].includes(number)?'stats':[5,10].includes(number)?'top':number===15?'final-top':'answer'
    const data=game({number,facts,ms:18000})
    for(const html of [...views(data),host(data)]) {
      assert.ok(html.includes(`data-stage="${page}"`),`question ${number}: ${page}`)
      assert.equal(html.includes('The database chose this fact.'),page==='stats',`question ${number} fact`)
    }
    // With no page after the question, the answer stays on every view long after the close.
    if(page==='answer') for(const html of views(game({number,facts,ms:60000}))) assert.ok(html.includes('data-stage="answer"'),`question ${number} later`)
  }
}))

test('extra Stats pages keep their existing stats and no fact until the database sends one',()=>fixture(()=>{
  for(const number of [2,8,12])for(const html of views(game({number}))) {
    assert.match(html,/Fastest correct/);assert.match(html,/Bola A\. · 1\.2 s/);assert.match(html,/>62%</)
    assert.doesNotMatch(html,/orientation-stats-fact/)
  }
}))

test('an unknown fact renders its escaped text without a heading on every view; department facts stay hidden',()=>fixture(()=>{
  const text='Future wording <script>example</script>'
  for(const kind of ['future_fact','__proto__','constructor'])for(const html of views(game({facts:[{kind,text}]}))) {
    assert.match(html,/orientation-stats-fact"><p>Future wording &lt;script&gt;example&lt;\/script&gt;<\/p>/)
    assert.doesNotMatch(html,/<script>|orientation-stats-fact"><h[12]/)
  }
  for(const html of views(game({facts:[{kind:'department',text:'Must stay hidden.'}]}))) {
    assert.doesNotMatch(html,/Must stay hidden|orientation-stats-fact|What a department/)
    assert.match(html,/>62%</)
  }
  const {RoomDepartments}=require('./RoomCards.tsx')
  assert.equal(renderToStaticMarkup(React.createElement(RoomDepartments,{room:game().room})), '')
}))

test('each new finale stat appears in the same card on every view and in its MC line',()=>fixture(()=>{
  const cases=[
    [{kind:'easiest',number:4,percentage:96},'Easiest question','96%','got question 4 right','Easiest question: 96% got question 4 right.'],
    [{kind:'climb',name:'Amara Okafor',places:12},'Biggest climb','12','places gained by Amara Okafor','Biggest climb: Amara Okafor moved up 12 places.'],
    [{kind:'close_finish',gap:0},'Close finish','Level','1st and 2nd finished level on correct answers.','1st and 2nd finished level on correct answers.'],
    [{kind:'close_finish',gap:1},'Close finish','1','correct answer between 1st and 2nd','Just 1 correct answer between 1st and 2nd.'],
    [{kind:'close_finish',gap:4},'Close finish','4','correct answers between 1st and 2nd','Close finish: 4 correct answers between 1st and 2nd.'],
    [{kind:'quickest',name:'Bola A.',seconds:23.4},'Quickest on average','23.4 s','Bola A., per right answer','Quickest on average: Bola A., 23.4 seconds per right answer.'],
    [{kind:'answers',count:4305},'Answers given','4305','answers across the quiz','Answers given: 4305 answers across the quiz.'],
  ]
  for(const [stat,heading,figure,line,mc]of cases) {
    const data=game({phase:'ended',ms:12000,gameStats:[stat]})
    for(const html of views(data)) {
      assert.match(html,/class="orientation-game-stat"/);assert.match(html,/Quiz stats · 1 of 1/)
      assert.ok(html.includes(`<h2>${heading}</h2>`),heading)
      assert.ok(html.includes(`<p class="orientation-game-stat-figure">${figure}</p>`),figure)
      assert.ok(html.includes(`<p>${line}</p>`),line)
      assert.doesNotMatch(html,/Top departments|K7P/)
    }
    assert.equal(mcLine(data.room,t+12000,''),mc)
    assert.equal(gameStatLine(stat),mc)
  }
  for(const [stat,line]of [
    [{kind:'climb',name:'Amara',places:1},'Biggest climb: Amara moved up 1 place.'],
    [{kind:'close_finish',gap:1},'Just 1 correct answer between 1st and 2nd.'],
    [{kind:'answers',count:1},'Answers given: 1 answer across the quiz.'],
  ])assert.equal(gameStatLine(stat),line)
}))

test('host, phone and hall share every finale boundary with zero, one or three stats and no department step',()=>fixture(()=>{
  const stats=[{kind:'toughest',number:7,percentage:18},{kind:'answers',count:4305},{kind:'quickest',name:'Bola A.',seconds:23.4}]
  for(const count of [0,1,3]) {
    const statsEnd=12000+count*5000,end=statsEnd+10000
    const steps=[[0,'third'],[3999,'third'],[4000,'second'],[7999,'second'],[8000,'first'],[11999,'first']]
    for(let index=0;index<count;index++)steps.push([12000+index*5000,'game-stat'],[16999+index*5000,'game-stat'])
    steps.push([statsEnd,'winners'],[end-1,'winners'])
    for(const [ms,stage]of steps) {
      const data=game({phase:'ended',ms,gameStats:stats.slice(0,count),bigScreen:true,prize:'Book voucher'})
      for(const html of [...views(data),host(data)]) {
        assert.ok(html.includes(`data-stage="${stage}"`),`${count} stats at ${ms} ms: ${stage}`)
        assert.doesNotMatch(html,/Top departments|Top department|Your department|Finance|Taxation|K7P|Share my result/)
      }
    }
    const data=game({phase:'ended',ms:end,gameStats:stats.slice(0,count),prize:'Book voucher'})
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
