const { test }=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'), Module=require('node:module'), ts=require('typescript'), React=require('react')
const { renderToStaticMarkup }=require('react-dom/server')
const t=Date.parse('2026-12-07T10:00:00Z'), at=ms=>new Date(t+ms).toISOString()
const id='90000000-0000-4000-8000-000000000001', qid='90000000-0000-4000-8000-000000000002'
function game(extra={}) {
  const question={id:qid,number:2,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),selected:1,correct:0,gotIt:false}
  const room={eventId:id,title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:287,joiners:[],serverNow:at(21000),startsAt:at(-4000),finalizedAt:null,bigScreen:false,sound:true,drawPending:false,
    question:{...question,answered:250,players:287,counts:[180,30,20,20],right:180,fastest:{name:'Bola A.',seconds:1.21},closedEarly:false},top:[],facts:[{kind:null,text:'Taxation students are on a roll: 88% correct so far'}],moments:[],podium:[],
    departments:[{name:'Taxation',position:1,average:11.5,players:2}],winners:[]}
  delete room.question.selected; delete room.question.gotIt
  return {status:'ok',eventId:id,title:'Orientation quiz',kind:'official',phase:'live',serverNow:at(21000),startsAt:at(-4000),joined:287,question,
    me:{name:'Amara Okafor',score:6,position:12,prize:null,prizePosition:null,claimCode:null,collected:null},top:[],drawPending:false,room,
    personal:{streak:3,movement:4,tenthScore:8,department:{name:'Finance',position:3,total:23}},rating:null,...extra}
}
async function fixture(run) {
  const original=Module._load, extension=Module._extensions['.tsx'], cache=new Set(Object.keys(require.cache))
  Module._extensions['.tsx']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true
  }}).outputText,file)
  Module._load=function(name,...args) {
    if(name.endsWith('.css')) return {}
    if(name==='next/image') return {__esModule:true,default:({priority,...props})=>React.createElement('img',props)}
    if(name==='next/link') return {__esModule:true,default:({children,...props})=>React.createElement('a',props,children)}
    return original.call(this,name,...args)
  }
  try { await run() } finally {
    Module._load=original; if(extension) Module._extensions['.tsx']=extension; else delete Module._extensions['.tsx']
    for(const name of Object.keys(require.cache)) if(!cache.has(name)) delete require.cache[name]
  }
}
function phone(data) {
  const { EventPhone }=require('./EventPhone.tsx')
  // Every poll brings a new room object, so a test can change the server time between renders.
  const reply={...data,room:data.room&&{...data.room}}
  return renderToStaticMarkup(React.createElement(EventPhone,{data:reply,receivedAt:null,clock:null,selected:data.question?.selected??null,pending:false,uncertain:false,disconnected:false,notice:'',onAnswer(){},onRate(){}}))
}
test('the answer shows on its question for 3 s: the correct row, your own wrong pick and a hidden outcome, nothing written underneath',async()=>fixture(()=>{
  const data=game();data.serverNow=data.room.serverNow=at(17000);data.room.moments=['Tough one!']
  const html=phone(data)
  assert.match(html,/data-look="play"/)
  assert.match(html,/data-state="correct"[\s\S]*aria-label="Correct answer"/)
  assert.match(html,/data-state="wrong"[\s\S]*aria-label="Your answer, not correct"/)
  assert.equal(html.match(/data-state="muted"/g)?.length,2)
  assert.match(html,/<p class="sr-only" role="status">Not this time<\/p>/)
  assert.match(html,/<span role="timer">0 s<\/span>/)
  assert.doesNotMatch(html,/You&#x27;re 12th|Up 4 places|3 right in a row|180 of 287|Tough one!|Look at the screen|Next question soon|<details|Show answer/)
  // Stats follows: the fastest correct answer, the share who got it right and, after question 2, the fact. Nothing else.
  data.serverNow=data.room.serverNow=at(18000)
  const stats=phone(data)
  assert.match(stats,/data-look="show"/);assert.match(stats,/Fastest correct/);assert.match(stats,/Bola A\. · 1\.2 s/)
  assert.match(stats,/>62%</);assert.match(stats,/>got it right</);assert.match(stats,/Taxation students are on a roll/)
  assert.doesNotMatch(stats,/data-state=|Second|Third|You&#x27;re|Tough one!|Next question soon|orientation-option|180 of 287/)
}))
test('facts stay on the phone with either bigScreen setting',async()=>fixture(()=>{
  const data=game()
  for(const bigScreen of [true,false]) {
    data.room.bigScreen=bigScreen
    const html=phone(data)
    assert.match(html,/Taxation students are on a roll/)
    assert.doesNotMatch(html,/Look at the screen|orientation-result-position|data-mark="incorrect"/)
  }
}))
test('final top 10 never renders positions one to three, even if supplied by an older projection',async()=>fixture(()=>{
  const { RoomTop }=require('./RoomCards.tsx'), data=game()
  data.room.top=[{position:1,name:'Secret podium',score:15,movement:null},{position:4,name:'Dayo A.',score:11,movement:3,isMe:true}]
  const html=renderToStaticMarkup(React.createElement(RoomTop,{room:data.room,final:true}))
  assert.doesNotMatch(html,/Secret podium/); assert.match(html,/Dayo A\./); assert.match(html,/data-me="true"/); assert.match(html,/Up 3/)
}))
test('every public finale page precedes the private winner result, even with bigScreen on',async()=>fixture(()=>{
  const data=game();data.phase=data.room.phase='ended';data.room.finalizedAt=at(0);data.room.bigScreen=true
  data.me.claimCode='K7P3XM';data.me.prize='Book voucher';data.me.prizePosition=2
  data.room.podium=[{name:'Ada',position:1,score:14},{name:'Tobi',position:2,score:13},{name:'Chidi',position:3,score:12}]
  data.room.winners=[{name:'Ada',position:1,prize:'Books'}]
  for(const [ms,line] of [[0,'3rd place'],[4000,'2nd place'],[8000,'1st place'],[12000,'Prize winners'],[20000,'Prize winners'],[21999,'Prize winners']]) {
    data.serverNow=data.room.serverNow=at(ms)
    const html=phone(data);assert.ok(html.includes(line),line)
    assert.match(html,/data-look="show"/);assert.match(html,/Final results/)
    assert.doesNotMatch(html,/Look at the screen|K7P|Share my result|How was the quiz|You won a prize|Room results|Next question soon/)
  }
  data.serverNow=data.room.serverNow=at(30000)
  let html=phone(data)
  for(const line of ['You won a prize','Book voucher','Amara Okafor','K7P 3XM','12th of 287','Final standings','Loved it','Share my result','Square version',"We'll check your name."])assert.ok(html.includes(line.replaceAll("'",'&#x27;')),line)
  assert.ok(html.indexOf('orientation-final-position')<html.indexOf('orientation-final-prize'),'the result heads the prize card')
  assert.doesNotMatch(html,/Room results|Top department|Your department|Finance|Taxation|3rd of 23/)
  data.me.collected=true;html=phone(data);assert.match(html,/Collected/);assert.doesNotMatch(html,/K7P 3XM/);assert.match(html,/lucide-circle-check/)
  data.kind=data.room.kind='practice';html=phone(data);assert.match(html,/Share my result/);assert.match(html,/Square version/)
  data.phase=data.room.phase='off';data.serverNow=data.room.serverNow=at(5000);assert.match(phone(data),/You won a prize/)
  // Each Quiz stats item adds one 5 s page after the podium, and the private result waits for them all.
  const stats={...data,phase:'ended',room:{...data.room,phase:'ended',gameStats:[{kind:'toughest',number:7,percentage:18},{kind:'streak',name:'Tobi A.',streak:9}]}}
  const shown=ms=>{stats.serverNow=stats.room.serverNow=at(ms);return phone(stats)}
  html=shown(12000);assert.match(html,/Quiz stats · 1 of 2/);assert.match(html,/Toughest question/);assert.match(html,/>18%</);assert.match(html,/got question 7 right/)
  html=shown(17000);assert.match(html,/Quiz stats · 2 of 2/);assert.match(html,/Longest run/);assert.match(html,/right in a row, by Tobi A\./)
  assert.match(shown(22000),/Prize winners/);assert.doesNotMatch(shown(31999),/You won a prize/);assert.match(shown(32000),/You won a prize/)
}))
test('practice players get both share buttons on their own final result after the finale',async()=>fixture(()=>{
  const data=game({kind:'practice',phase:'ended'});data.room.kind='practice';data.room.phase='ended';data.room.finalizedAt=at(0)
  data.serverNow=data.room.serverNow=at(21999)
  assert.doesNotMatch(phone(data),/Share my result|Square version/)
  data.serverNow=data.room.serverNow=at(22000)
  const html=phone(data)
  assert.match(html,/>Share my result<\/button>/);assert.match(html,/>Square version<\/button>/)
  assert.match(html,/Your result/);assert.doesNotMatch(html,/Prize code|orientation-claim-code/)
}))
test('result-image text contains no other names',()=>{
  const { resultLines }=require('../../lib/orientation/share.ts')
  assert.deepEqual(resultLines({position:12,total:287,correct:11,winner:false,otherName:'Bola'}),['I just competed in the','CampusIntell','Orientation Quiz','12th','out of 287 players','11 of 15 correct','campusintell.com'])
})

test('switching off before finalization gives a neutral exit instead of a final position',async()=>fixture(()=>{
  const data=game();data.phase=data.room.phase='off';data.room.finalizedAt=null
  const html=phone(data)
  assert.match(html,/The quiz has ended/);assert.match(html,/href="\/dashboard"/)
  assert.doesNotMatch(html,/Your result|12th|Prize code/)
}))

test('presentation page uses its room-only RPC, keeps staff view-only, and refuses players on the server',async()=>fixture(async()=>{
  const load=Module._load, calls=[], state={operator:false,error:null}
  let props
  Module._load=function(name,...args) {
    if(name==='next/navigation') return {notFound(){throw Error('not-found')},redirect(){throw Error('redirect')}}
    if(name==='@/components/auth/AuthShell') return {AuthUnavailable:()=>React.createElement('p',null,'Unavailable')}
    if(name==='@/components/auth/AuthFlowSync') return {AuthFlowSync:()=>null}
    if(name==='@/lib/auth/account-continuity') return {issueAccountContinuityToken:()=> 'session-token'}
    if(name==='@/lib/auth/mutation-context') return {getLiveSessionContext:async()=>({status:'ready',context:{user:{id},sessionId:qid,client:{rpc:async(...input)=>{
      calls.push(input);return {data:{status:'ok',operator:state.operator,room:game().room},error:state.error}
    }}}})}
    if(name==='@/components/orientation/OrientationScreen') return {OrientationScreen:value=>{props=value;return React.createElement('p',null,'Presentation')}}
    return load.call(this,name,...args)
  }
  try {
    const page=require('../../app/orientation/screen/page.tsx').default
    assert.match(renderToStaticMarkup(await page({searchParams:Promise.resolve({event:id})})),/Presentation/)
    assert.equal(props.initial.operator,false)
    assert.deepEqual(calls,[['orientation_screen',{p_event:id}]])
    state.operator=true
    renderToStaticMarkup(await page({searchParams:Promise.resolve({event:id})}));assert.equal(props.initial.operator,true)
    state.error={code:'42501'}
    await assert.rejects(()=>page({searchParams:Promise.resolve({event:id})}),/not-found/)
    state.error={code:'PGRST202'}
    assert.match(renderToStaticMarkup(await page({searchParams:Promise.resolve({event:id})})),/Unavailable/)
  } finally {Module._load=load}
}))
test('presentation sign-in preserves the selected event in a return path accepted by the shared auth guard',async()=>fixture(async()=>{
  const load=Module._load
  Module._load=function(name,...args){
    if(name==='next/navigation')return {notFound(){throw Error('not-found')},redirect(path){throw Error('redirect:'+path)}}
    if(name==='@/lib/auth/mutation-context')return {getLiveSessionContext:async()=>({status:'signed-out'})}
    if(name==='@/components/auth/AuthShell')return {AuthUnavailable:()=>null}
    if(name==='@/components/auth/AuthFlowSync')return {AuthFlowSync:()=>null}
    if(name==='@/lib/auth/account-continuity')return {issueAccountContinuityToken:()=> 'unused'}
    if(name==='@/components/orientation/OrientationScreen')return {OrientationScreen:()=>null}
    return load.call(this,name,...args)
  }
  try{
    const page=require('../../app/orientation/screen/[event]/page.tsx').default
    const destination='/orientation/screen/'+id
    const {getSafeReturnPath}=require('../../lib/auth/redirect.ts')
    assert.equal(getSafeReturnPath(destination),destination)
    await assert.rejects(()=>page({params:Promise.resolve({event:id})}),error=>error.message==='redirect:/login?next='+encodeURIComponent(destination))
    await assert.rejects(()=>page({params:Promise.resolve({event:'not-an-event'})}),/not-found/)
  }finally{Module._load=load}
}))
test('hall shows no answer marks before the question closes and filters the final top 10',async()=>fixture(()=>{
  const load=Module._load
  Module._load=function(name,...args) {
    if(name==='next/image') return {__esModule:true,default:({priority,...props})=>React.createElement('img',props)}
    return load.call(this,name,...args)
  }
  try {
    const {PresentationView}=require('./PresentationView.tsx'), data=game()
    const render=(now,room=data.room)=>renderToStaticMarkup(React.createElement(PresentationView,{room:{...room},now,joinUrl:'https://campusintell.com/orientation'}))
    assert.doesNotMatch(render(t+1000),/data-state="correct"|180 of 287 got it right|Bola A\./)
    const closed=render(t+15000); assert.match(closed,/data-state="correct"/); assert.match(closed,/180 of 287 got it right/); assert.match(closed,/Bola A\./)
    const top=[{position:1,name:'Hidden podium',score:15,movement:null},{position:4,name:'Dayo A.',score:11,movement:3}]
    const final=render(t+18000,{...data.room,question:{...data.room.question,number:15},top});assert.doesNotMatch(final,/Hidden podium/);assert.match(final,/Dayo A\./)
  } finally {Module._load=load}
}))

test('Space suppresses native Start, End and Draw clicks and advances only an eligible Next',async()=>fixture(()=>{
  const load=Module._load, previousWindow=global.window, previousElement=global.HTMLElement, previousDocument=global.document
  let handler, cleanup, calls=[], dialogOpen=false
  class Element {
    constructor(kind){this.kind=kind}
    closest(selector){
      if(selector.includes('input')) return this.kind==='input'?this:null
      if(selector==='button,a,summary') return ['start','end','draw','switch','next'].includes(this.kind)?this:null
      if(selector==='[data-orientation-next]') return this.kind==='next'?this:null
      return null
    }
  }
  global.HTMLElement=Element
  global.document={querySelector(){return dialogOpen?{}:null}}
  global.window={addEventListener(name,fn){if(name==='keydown')handler=fn},removeEventListener(){}}
  Module._load=function(name,...args) {
    if(name==='react') return {...React,useRef:value=>({current:value}),useEffect:fn=>{cleanup=fn()}}
    return load.call(this,name,...args)
  }
  try {
    const {EventConsole}=require('./EventConsole.tsx')
    const mount=(room,now)=>{cleanup?.();EventConsole({room,now,disabled:false,pending:false,notice:'',onCommand:action=>calls.push(action)})}
    const press=(kind,repeat=false)=>{let prevented=false;handler({code:'Space',target:new Element(kind),repeat,preventDefault(){prevented=true}});return prevented}
    const data=game()
    mount(data.room,t+1000);assert.equal(press('body'),true);assert.equal(calls.length,0)
    mount(data.room,t+26000);assert.equal(press('body'),true);assert.deepEqual(calls,['next'])
    dialogOpen=true;assert.equal(press('body'),true);assert.equal(calls.length,1);dialogOpen=false
    assert.equal(press('body',true),true);assert.equal(calls.length,1)
    assert.equal(press('input'),false);assert.equal(calls.length,1)
    assert.equal(press('switch'),true);assert.equal(calls.length,1)
    assert.equal(press('next'),true);assert.equal(calls.length,2)
    for(const phase of ['lobby','ended']) {
      data.room.phase=phase;data.room.drawPending=true
      mount(data.room,t+21000)
      assert.equal(press(phase==='lobby'?'start':'draw'),true);assert.equal(calls.length,2)
    }
    data.room.phase='live';data.room.question.number=15;mount(data.room,t+21000)
    assert.equal(press('end'),true);assert.equal(calls.length,2)
  } finally {cleanup?.();Module._load=load;global.window=previousWindow;global.HTMLElement=previousElement;global.document=previousDocument}
}))

test('right and missed answers mark only the correct row and your own pick; the hidden status says the outcome once',async()=>fixture(()=>{
  const data=game();data.serverNow=data.room.serverNow=at(17000)
  data.question.selected=0
  let html=phone(data)
  assert.match(html,/<p class="sr-only" role="status">Correct<\/p>/);assert.equal(html.match(/data-state="correct"/g)?.length,1)
  assert.doesNotMatch(html,/data-state="wrong"|Your answer, not correct|Not this time/)
  data.question.selected=null
  html=phone(data);assert.match(html,/<p class="sr-only" role="status">No answer<\/p>/);assert.match(html,/data-state="correct"/)
  assert.doesNotMatch(html,/data-state="wrong"/);assert.equal(html.match(/data-state="muted"/g)?.length,3)
}))
test('top cards show the remaining questions and keep the podium hidden',async()=>fixture(()=>{
  const {RoomTop}=require('./RoomCards.tsx'), data=game()
  for(const number of [5,10,15]) {
    data.room.question.number=number
    const html=renderToStaticMarkup(React.createElement(RoomTop,{room:data.room,final:number===15}))
    assert.ok(html.includes(number===15?'Just off the podium':'As it stands'))
    assert.ok(html.includes(number===15?'The top 3 are next':`${15-number} questions to go`))
  }
}))
test('all fact kinds share their heading on the phone Stats page, the laptop and the hall; legacy text has none',async()=>fixture(()=>{
  const load=Module._load
  Module._load=function(name,...args){if(name==='next/image')return {__esModule:true,default:({priority,...props})=>React.createElement('img',props)};return load.call(this,name,...args)}
  try {
    const {RoomStats}=require('./RoomCards.tsx'),{OnPhonesNow}=require('./OnPhonesNow.tsx'),{PresentationView}=require('./PresentationView.tsx')
    const headings={toughest:'Quite tough!',perfect:'Still perfect',close:'Neck and neck',climber:'Big climb',streak:'On a roll',fastest:'Lightning fast',trend_up:'Warming up',trend_down:'Getting tougher',stakes:'All to play for',new_leader:'A new leader!',only_one:'One of a kind',clean_sweep:'Everyone got it!',popular_wrong:'A popular pick'}
    const data=game()
    for(const [kind,heading]of Object.entries(headings)) {
      const room={...data.room,facts:[{kind,text:'The chosen fact'},{kind:'stakes',text:'Must stay hidden'}]}
      for(const element of [React.createElement(RoomStats,{room}),React.createElement(OnPhonesNow,{room,now:t+18000,origin:'',joinAddress:'/orientation'}),React.createElement(PresentationView,{room,now:t+18000,joinUrl:''})]) {
        const html=renderToStaticMarkup(element);assert.ok(html.includes(heading),kind);assert.match(html,/The chosen fact/);assert.doesNotMatch(html,/Must stay hidden/)
      }
    }
    let html=renderToStaticMarkup(React.createElement(RoomStats,{room:{...data.room,facts:[{kind:null,text:'Legacy wording'}]}}))
    assert.match(html,/Legacy wording/);assert.doesNotMatch(html,/<h[12]/)
    html=renderToStaticMarkup(React.createElement(RoomStats,{room:{...data.room,facts:[]}}));assert.doesNotMatch(html,/orientation-stats-fact/)
    // Standings pages never carry a Stats fact.
    html=renderToStaticMarkup(React.createElement(RoomStats,{room:{...data.room,question:{...data.room.question,number:6}}}));assert.doesNotMatch(html,/Taxation students|orientation-stats-fact/)
    const lobby=renderToStaticMarkup(React.createElement(PresentationView,{room:{...data.room,phase:'lobby'},now:t,joinUrl:'https://campusintell.com/orientation'}))
    assert.match(lobby,/Open CampusIntell\. The quiz is the first card on your Dashboard\./);assert.doesNotMatch(lobby,/>campusintell.com\/orientation</)
  } finally {Module._load=load}
}))
test('each confirmation cancels safely, refuses Space and only dispatches once on a deliberate confirmation',async()=>fixture(()=>{
  const load=Module._load
  let closed=0,commands=0
  Module._load=function(name,...args){
    if(name==='react')return {...React,useRef:()=>({current:null}),useState:()=>[true,value=>{if(!value)closed++}]}
    if(name==='@/components/ui/dialog')return Object.fromEntries(['Dialog','DialogContent','DialogDescription','DialogFooter','DialogHeader','DialogTitle','DialogTrigger'].map(key=>[key,({children})=>React.createElement('div',null,children)]))
    return load.call(this,name,...args)
  }
  try {
    const {ConfirmAction}=require('./ConfirmAction.tsx')
    const copy={start:['Start the quiz?','38 players have joined.','Start quiz'],end:['End the quiz?','The results will be frozen.','End quiz'],
      draw:['Start the draw?','This draw decides the tied positions and prizes and can only happen once.','Start draw'],
      skip:['Skip to a spare?','This question will not count and an unused spare will replace it.','Skip question'],
      off:['Switch off the quiz?','The prize draw is still pending; switching off cancels the prizes.','Switch off'],
      reset:['Reset this quiz?','Players, answers and results will be removed; questions, prizes and staff will stay.','Reset quiz'],
      collect:['Mark this prize as collected?','Ada Okafor · Book voucher','Mark collected']}
    for(const action of ['start','end','draw','skip','off','reset','collect']) {
      const props={action,children:React.createElement('button',null,'Trigger'),disabled:false,joined:38,name:'Ada Okafor',prize:'Book voucher',drawPending:true,onConfirm(){commands++}}
      const tree=ConfirmAction(props), content=tree.props.children[1], footer=content.props.children[1], [cancel,confirm]=footer.props.children
      let prevented=0,stopped=0
      const key=(code,keyName)=>({code,key:keyName,preventDefault(){prevented++},stopPropagation(){stopped++}})
      // A focused button is pressed by Space on keyup, so both halves stop inside the dialog; other keys pass.
      content.props.onKeyDownCapture(key('Space',' '));content.props.onKeyUpCapture(key('Space',' '))
      assert.equal(prevented,2);assert.equal(stopped,2);assert.equal(commands,0)
      content.props.onKeyDownCapture(key('Enter','Enter'));content.props.onKeyUpCapture(key('Escape','Escape'))
      assert.equal(prevented,2);assert.equal(stopped,2)
      cancel.props.onClick();assert.equal(commands,0)
      confirm.props.onClick();assert.equal(commands,1);commands=0
      const blocked=ConfirmAction({...props,disabled:true}).props.children[1].props.children[1].props.children[1]
      blocked.props.onClick();assert.equal(commands,0)
      const html=renderToStaticMarkup(tree), [title,body,button]=copy[action]
      for(const text of [title,body,`>${button}</button>`,'>Not yet</button>']) assert.ok(html.includes(text),`${action}: ${text}`)
      assert.ok(html.indexOf('>Not yet<')<html.indexOf(`>${button}<`),'the safe choice comes first')
    }
    assert.equal(closed,14)
    const render=props=>renderToStaticMarkup(ConfirmAction({action:'collect',children:React.createElement('button'),disabled:false,onConfirm(){},...props}))
    const unnamed=render({name:'Ada Okafor'});assert.match(unnamed,/>Ada Okafor</);assert.doesNotMatch(unnamed,/ · /)
    assert.match(render({action:'start',joined:1}),/1 player has joined\./)
    assert.match(render({action:'off',drawPending:false}),/Joining and play will stop\./)
  } finally {Module._load=load}
}))
test('the operator timer and the main button count down to the same unlock through the answer and the page after it',async()=>fixture(()=>{
  const load=Module._load
  Module._load=function(name,...args){
    if(name==='@/components/ui/dialog')return Object.fromEntries(['Dialog','DialogContent','DialogDescription','DialogFooter','DialogHeader','DialogTitle','DialogTrigger'].map(key=>[key,['Dialog','DialogTrigger'].includes(key)?({children})=>children:()=>null]))
    return load.call(this,name,...args)
  }
  try {
    const {EventConsole}=require('./EventConsole.tsx')
    const render=(room,now)=>renderToStaticMarkup(React.createElement(EventConsole,{room:{...room},now,disabled:false,pending:false,notice:'',onCommand(){}}))
    const shows=(html,label,timer)=>{
      assert.ok(html.includes(`>${label}</button>`),label)
      if(timer===null) assert.doesNotMatch(html,/role="timer"/,label); else assert.ok(html.includes(`<span role="timer">${timer}</span>`),`${label}: ${timer}`)
    }
    const data=game(), question=changes=>({...data.room,question:{...data.room.question,...changes}})
    // Question 2: the answer shows for 3 s, then Stats for 4 s; one countdown runs through both.
    for(const [ms,label,timer] of [[1000,'Waiting for answers · 14 s','14 s'],[15000,'Answer shown · 7 s','7 s'],[17500,'Answer shown · 5 s','5 s'],
      [18000,'Stats · 4 s','4 s'],[21001,'Stats · 1 s','1 s'],[22000,'Next question (3 of 15)',null]]) shows(render(data.room,t+ms),label,timer)
    assert.match(render(data.room,t+18000),/<strong>Stats for question 2<\/strong>/)
    shows(render(question({correct:null}),t+21000),'Answer shown · 1 s','1 s');shows(render(question({correct:null}),t+22000),'Answer shown',null)
    shows(render(question({number:5}),t+18000),'As it stands · 6 s','6 s');shows(render(question({number:5}),t+24000),'Next question (6 of 15)',null)
    // Question 3 has no page after it: the answer stays, and one countdown runs to the server's gate 6 s after the close.
    for(const [ms,label,timer] of [[15000,'Answer shown · 6 s','6 s'],[18000,'Answer shown · 3 s','3 s'],[20001,'Answer shown · 1 s','1 s'],
      [21000,'Next question (4 of 15)',null]]) shows(render(question({number:3}),t+ms),label,timer)
    assert.match(render(question({number:3}),t+20000),/<strong>Answer for question 3<\/strong>/)
    shows(render(question({number:15}),t+18000),'Just off the podium · 5 s','5 s');shows(render(question({number:15}),t+23000),'End quiz',null)
    assert.match(render(question({number:15}),t+18000),/<strong>Just off the podium<\/strong>/)
  } finally {Module._load=load}
}))
test('the phone sound button names its action in visible text and is absent when no sound can follow',async()=>fixture(()=>{
  const {PhoneHeader}=require('./PhoneHeader.tsx'), toggle=()=>{}
  const render=sound=>renderToStaticMarkup(React.createElement(PhoneHeader,{look:'play',label:'Question 3 of 15',remaining:9000,sound}))
  for(const [muted,text] of [[false,'Mute'],[true,'Unmute']]) {
    const html=render({muted,available:true,toggle}), button=html.match(/<button[\s\S]*?<\/button>/)?.[0]
    assert.ok(button,text);assert.ok(button.includes(`<span>${text}</span>`),text);assert.match(button,/type="button"/)
    // The visible words are the accessible name; no hidden label or pressed state can disagree with them.
    assert.doesNotMatch(button,/aria-label|aria-pressed|disabled/)
  }
  const hidden=render({muted:false,available:false,toggle});assert.doesNotMatch(hidden,/<button/)
  const none=render(undefined);assert.doesNotMatch(none,/<button|data-sound/)
  assert.match(none,/Question 3 of 15/);assert.match(none,/>9 s</);assert.match(none,/role="progressbar"/)
  // Show pages carry the white wordmark and no timer.
  const show=renderToStaticMarkup(React.createElement(PhoneHeader,{look:'show',label:'Orientation quiz',sound:{muted:false,available:true,toggle}}))
  assert.match(show,/alt="CampusIntell"/);assert.match(show,/campusintell-wordmark-white/);assert.doesNotMatch(show,/role="timer"|progressbar/);assert.match(show,/<span>Mute<\/span>/)
}))

test('standings animate from previous positions with one CSS offset and pin only a player outside the top ten',async()=>fixture(()=>{
  const data=game();data.question.number=data.room.question.number=5
  data.me.position=34;data.personal.movement=6
  data.room.top=[{name:'A',position:1,score:5,movement:1},{name:'B',position:2,score:4,movement:1},{name:'C',position:3,score:4,movement:-2},{name:'D',position:4,score:3,movement:10}]
  let html=phone(data)
  assert.match(html,/As it stands/);assert.match(html,/10 questions to go/)
  const offsets=[...html.matchAll(/style="--orientation-row-from:([^"]+)"/g)].map(match=>match[1])
  assert.deepEqual(offsets,['50px','50px','-100px','50px'])
  assert.match(html,/data-new="true"/);assert.match(html,/orientation-pinned-player/);assert.match(html,/aria-label="Up 6"/)
  assert.match(html,/Amara Okafor<small> · You/)
  data.me.position=4;data.room.top[3].isMe=true;data.room.top[3].name=data.me.name
  html=phone(data);assert.doesNotMatch(html,/orientation-pinned-player/);assert.match(html,/data-me="true"/)
  data.room.bigScreen=true;assert.doesNotMatch(phone(data),/Look at the screen/)
  data.question.number=data.room.question.number=15;assert.doesNotMatch(phone(data),/Look at the screen|Next question soon/)
  const css=fs.readFileSync('styles/orientation-phone.css','utf8')
  assert.match(css,/650ms cubic-bezier\(\.2,0,0,1\) 400ms backwards/)
  assert.match(css,/200ms ease-out 1050ms backwards/)
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)/)
  assert.doesNotMatch(fs.readFileSync('components/orientation/Leaderboard.tsx','utf8'),/setTimeout|setInterval|getBoundingClientRect/)
}))
test('the lobby alone offers the sound test when available; answer tiles use letters with explicit result marks',async()=>fixture(()=>{
  const {EventPhone}=require('./EventPhone.tsx'),data=game()
  const render=(available=true)=>renderToStaticMarkup(React.createElement(EventPhone,{data,receivedAt:null,clock:null,selected:null,pending:false,uncertain:false,disconnected:false,notice:'',onAnswer(){},onRate(){},sound:{available,muted:false,toggle(){},test(){}}}))
  data.phase=data.room.phase='lobby'
  const lobby=render()
  assert.match(lobby,/Test sound/);assert.match(lobby,/Volume up, silent mode off\./);assert.match(lobby,/How it works/);assert.match(lobby,/Waiting for the host/)
  for(const rule of ['There are 15 questions, with 15 seconds for each.','Your first answer is final.','The highest score wins. Ties go to the fastest player.','Prizes go to the top players.']) assert.ok(lobby.includes(rule),rule)
  assert.doesNotMatch(render(false),/Test sound/)
  data.phase=data.room.phase='live';assert.doesNotMatch(render(),/Test sound/)
  const {QuestionTiles}=require('./QuestionTiles.tsx')
  let html=renderToStaticMarkup(React.createElement(QuestionTiles,{options:['First','Second'],selected:1,correct:null}))
  assert.match(html,/Locked in/);assert.match(html,/lucide-lock/);assert.doesNotMatch(html,/data-option|lucide-(triangle|diamond|square|circle)\b/)
  assert.match(html,/>A<\/span>/);assert.match(html,/>B<\/span>/)
  html=renderToStaticMarkup(React.createElement(QuestionTiles,{options:['First','Second','Third'],selected:1,correct:0}))
  assert.match(html,/Correct answer/);assert.match(html,/Your answer, not correct/)
  assert.match(html,/data-state="correct"/);assert.match(html,/data-state="wrong"/);assert.match(html,/data-state="muted"/)
}))
test('Join quiz has the exact leaderboard-only name notice',async()=>fixture(()=>{
  const {JoinQuiz}=require('./JoinQuiz.tsx')
  const html=renderToStaticMarkup(React.createElement(JoinQuiz,{firstName:null,pending:false,error:'',onJoin(){}}))
  assert.match(html,/Your name will appear on the leaderboard\./);assert.doesNotMatch(html,/big screen/)
}))

test('a rapid answer tap dispatches once and the receipt renders Locked in on the new phone screen',async()=>fixture(async()=>{
  const load=Module._load,data=game();data.serverNow=data.room.serverNow=at(1000);data.question.correct=data.room.question.correct=null;data.question.selected=null
  let slots=[],index=0,requests=0,confirm
  const poll={data,sentAt:1000,receivedAt:1000,error:'',signedOut:false,refresh(){},adopt(){}}
  const hooks={useState(initial){const i=index++;slots[i]??={value:initial};return [slots[i].value,v=>{slots[i].value=v}]},useRef(value){const i=index++;return slots[i]??={current:value}},useEffect(){},useCallback:fn=>fn,
    useMemo(fn){const i=index++;return (slots[i]??={value:fn()}).value}}
  Module._load=function(name,...args){
    if(name==='react')return {...React,...hooks}
    if(name==='./useQuizPoll')return {useQuizPoll:()=>poll}
    if(name==='./useKeepAwake')return {useKeepAwake(){}}
    if(name==='./usePhoneSound')return {usePhoneSound:()=>({unlock(){},toggle(){},test(){},muted:false,available:true})}
    if(name==='@/lib/orientation/client')return {quizRequest:()=>{requests++;return new Promise(resolve=>{confirm=resolve})},QuizRequestError:class extends Error{}}
    return load.call(this,name,...args)
  }
  try{
    const {OrientationPhone}=require('./OrientationPhone.tsx')
    const render=()=>{index=0;return OrientationPhone({initial:data,eventId:id,token:'rendered-session'})}
    const first=render();first.props.onAnswer(1);first.props.onAnswer(1);assert.equal(requests,1)
    confirm({status:'locked',selected:1});await new Promise(resolve=>setImmediate(resolve))
    const result=render();assert.equal(result.props.selected,1)
    assert.match(renderToStaticMarkup(result),/Locked in/)
  }finally{Module._load=load}
}))

/** Runs OrientationPhone on stand-in hooks over a scripted run of replies, with the phone's performance.now() under test control. */
async function phoneRun(run) {
  const load=Module._load,saved=Object.getOwnPropertyDescriptor(globalThis,'performance'),same=(a,b)=>a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]))
  const state={local:0,poll:null,slots:[],index:0,headers:[],questions:[]}
  const hooks={useState(initial){const i=state.index++;state.slots[i]??={value:initial};return [state.slots[i].value,v=>{state.slots[i].value=typeof v==='function'?v(state.slots[i].value):v}]},
    useRef(value){const i=state.index++;return state.slots[i]??={current:value}},useEffect(){},useCallback:fn=>fn,
    useMemo(fn,deps){const i=state.index++;if(!state.slots[i]||!same(state.slots[i].deps,deps))state.slots[i]={deps,value:fn()};return state.slots[i].value}}
  // The phone page OrientationPhone returns renders with React's own hooks, as in the browser; its header and question
  // are wrapped to record the props each render gives them.
  Module._load=function(name,parent,...rest){
    const from=parent?.filename??''
    if(name==='react'&&from.endsWith('OrientationPhone.tsx'))return {...React,...hooks}
    if(name==='./useQuizPoll')return {useQuizPoll:()=>state.poll}
    if(name==='./useKeepAwake')return {useKeepAwake(){}}
    if(name==='./usePhoneSound')return {usePhoneSound:()=>({unlock(){},toggle(){},test(){},muted:false,available:false})}
    if(name==='@/lib/orientation/client')return {quizRequest:async()=>({}),QuizRequestError:class extends Error{}}
    if(from.endsWith('EventPhone.tsx')&&(name==='./PhoneHeader'||name==='./EventQuestion')) {
      const real=load.call(this,name,parent,...rest),key=name.slice(2),log=key==='PhoneHeader'?state.headers:state.questions
      return {...real,[key]:props=>{log.push(props);return React.createElement(real[key],props)}}
    }
    return load.call(this,name,parent,...rest)
  }
  Object.defineProperty(globalThis,'performance',{value:{now:()=>state.local},configurable:true,writable:true})
  try { return await run(state,require('./OrientationPhone.tsx').OrientationPhone) }
  finally { Module._load=load; if(saved) Object.defineProperty(globalThis,'performance',saved); else delete globalThis.performance }
}
// Local time is server time + 10000: Next at 7000, the true open at 10000 and the true close at 25000.
const TRUE_OPEN=10000,TRUE_CLOSE=25000
function served(stamp) {
  const data=game(),closed=stamp>=TRUE_CLOSE
  data.serverNow=data.room.serverNow=at(stamp-TRUE_OPEN)
  data.question.selected=null;data.question.gotIt=null;data.question.correct=data.room.question.correct=closed?0:null
  if(!closed) Object.assign(data.room.question,{counts:null,right:null,fastest:null})
  return data
}
/**
 * One question on one phone: each exchange is [sent, up, down] on the phone's clock. The page renders at every arrival
 * and every 50 ms; each render is checked against the true open and close.
 */
function playQuestion(state,OrientationPhone,exchanges,label) {
  state.slots=[];state.poll=null
  const arrivals=new Map(exchanges.map(([sent,up,down])=>[sent+up+down,{sent,stamp:sent+up}]))
  const first=Math.min(...arrivals.keys()),times=new Set(arrivals.keys())
  for(let time=first;time<=TRUE_CLOSE+2500;time+=50) times.add(time)
  let firstBar=null,barKey=null,lastSeconds=Infinity,opened=0,clock=null
  for(const time of [...times].sort((a,b)=>a-b)) {
    state.local=time
    const exchange=arrivals.get(time)
    if(exchange) state.poll={data:served(exchange.stamp),sentAt:exchange.sent,receivedAt:time,error:'',signedOut:false,refresh(){},adopt(){}}
    state.index=0
    const page=OrientationPhone({initial:null,eventId:id,token:'session'}),questions=state.questions.length
    const html=renderToStaticMarkup(page),header=state.headers.at(-1),question=state.questions.length>questions?state.questions.at(-1):null
    const stage=html.match(/data-stage="([^"]+)"/)?.[1],seconds=html.match(/<span role="timer">(\d+) s<\/span>/)?.[1]
    clock=page.props.clock
    if(clock && (clock.open<TRUE_OPEN || clock.close>TRUE_CLOSE)) assert.fail(`${label}: clock ${clock.open}-${clock.close} outside the true question`)
    if(question?.open) { opened++; if(time<TRUE_OPEN||time>=TRUE_CLOSE) assert.fail(`${label}: taps open at ${time}`) }
    if(seconds!==undefined && (stage==='answering'||stage==='answer')) {
      if(Number(seconds)>lastSeconds) assert.fail(`${label}: the seconds went up from ${lastSeconds} to ${seconds} at ${time}`)
      lastSeconds=Number(seconds)
    }
    // From the moment the bar first shows until this phone's close, every render shows it under the same key.
    const bar=header.look==='play' && header.remaining!==null && header.remaining>0
    if(bar) {
      firstBar??=time; barKey??=header.barKey
      if(stage!=='answering') assert.fail(`${label}: the bar on the ${stage} page at ${time}`)
      if(header.barKey!==barKey) assert.fail(`${label}: the bar restarted at ${time}`)
    } else if(firstBar!==null && time<clock.close) assert.fail(`${label}: the bar left the ${stage} page at ${time}, before the close at ${clock.close}`)
  }
  assert.ok(firstBar!==null && barKey,`${label}: the bar showed`)
  assert.ok(clock.close-firstBar>=13000,`${label}: the bar ran ${clock.close-firstBar} ms`)
  assert.ok(opened>0,`${label}: taps opened`)
  assert.equal(lastSeconds,0,`${label}: the count ended at 0`)
  return {firstBar,clock}
}
test('replies with latency varying from 80 to 900 ms leave the bar mounted, and the shown seconds never go up while the question is open',async()=>fixture(()=>phoneRun((state,OrientationPhone)=>{
  // Scripted: the first reply is quick, so the phone opens at 10040; the next was stamped 100 ms before the true open but
  // arrives at 10760, after it. Followed alone, that reply would put Get ready back until 10860 and restart the bar.
  const scripted=[[7100,40,40],[9860,40,860],[12800,300,300],[15400,80,800],[18200,450,450],[21100,20,60],[23200,800,100],[26100,100,100]]
  const {firstBar,clock}=playQuestion(state,OrientationPhone,scripted,'scripted')
  assert.deepEqual(clock,{id:qid,open:10040,close:24960})
  assert.ok(firstBar>=clock.open && firstBar<clock.open+50,`the bar shows at the first render after this phone's open: ${firstBar}`)
  // Random runs on hall Wi-Fi: every round trip from 80 to 900 ms, split unevenly, polls every 1.8 to 2.2 s.
  const random=seed=>()=>{seed=(seed+0x6D2B79F5)|0;let x=Math.imul(seed^(seed>>>15),1|seed);x=(x+Math.imul(x^(x>>>7),61|x))^x;return ((x^(x>>>14))>>>0)/4294967296}
  for(let run=1;run<=24;run++) {
    const r=random(run),exchanges=[]
    for(let sent=7000+Math.floor(r()*1000);sent<TRUE_CLOSE+1500;) {
      const latency=80+Math.floor(r()*821),up=Math.floor(latency*(0.05+0.9*r()))
      exchanges.push([sent,up,latency-up]);sent+=latency+Math.floor(2000*(0.9+0.2*r()))
    }
    playQuestion(state,OrientationPhone,exchanges,`run ${run}`)
  }
})))
test('a tap counts only inside this phone\'s own open and close for the question, even from a render made earlier',async()=>fixture(()=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,'performance')
  let local=0
  Object.defineProperty(globalThis,'performance',{value:{now:()=>local},configurable:true,writable:true})
  try {
    const {EventQuestion}=require('./EventQuestion.tsx'),data=game(),clock={id:qid,open:10040,close:24900}
    data.question.selected=null;data.question.correct=null
    const press=(props,moments)=>{
      const taps=[],tree=EventQuestion({q:data.question,open:true,clock,selected:null,busy:false,uncertain:true,disconnected:false,...props,onAnswer:option=>taps.push([local,option])})
      const [,tiles,,retry]=tree.props.children
      for(const time of moments) { local=time; tiles.props.onAnswer(1); retry?.props.children[1]?.props?.onClick() }
      return taps
    }
    // One render made while taps were open; its buttons are pressed before, during and after this phone's window.
    assert.deepEqual(press({},[10039,10040,24899,24900,30000]),[[10040,1],[10040,-1],[24899,1],[24899,-1]])
    assert.deepEqual(press({open:false},[12000]),[],'a closed render takes no tap')
    assert.deepEqual(press({clock:null},[12000]),[],'no tap without the phone\'s own clock')
    assert.deepEqual(press({clock:{...clock,id:'another'}},[12000]),[],'nor with another question\'s')
  } finally { if(saved) Object.defineProperty(globalThis,'performance',saved); else delete globalThis.performance }
}))
