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
  return renderToStaticMarkup(React.createElement(EventPhone,{data,sentAt:null,receivedAt:null,selected:data.question?.selected??null,pending:false,uncertain:false,disconnected:false,notice:'',onAnswer(){},onRate(){}}))
}
test('personal result leads with the outcome, position, streak and room line; answer details are closed',async()=>fixture(()=>{
  const data=game();data.serverNow=data.room.serverNow=at(17000)
  const html=phone(data)
  for(const text of ['Not this time','data-mark="correct"','data-mark="incorrect"','Up','4','places','3 in a row','2 more correct puts you level with 10th','180 of 287 got it right']) assert.ok(html.includes(text),text)
  assert.match(html,/<details class="orientation-answer-details"><summary>Show answer/)
  assert.ok(html.indexOf('Not this time')<html.indexOf('orientation-result-position'))
  assert.ok(html.indexOf('orientation-result-position')<html.indexOf('3 in a row'))
  assert.ok(html.indexOf('3 in a row')<html.indexOf('180 of 287 got it right'))
  assert.doesNotMatch(html,/Look at the screen/)
}))
test('facts are one clean card; the projector setup replaces it with Look at the screen',async()=>fixture(()=>{
  const data=game();data.room.bigScreen=true
  const html=phone(data)
  assert.match(html,/Look at the screen/)
  assert.doesNotMatch(html,/Taxation students are on a roll/)
  data.room.bigScreen=false
  const facts=phone(data);assert.match(facts,/Taxation students are on a roll/)
  assert.doesNotMatch(facts,/orientation-result-position|data-mark="incorrect"/)
}))
test('final top 10 never renders positions one to three, even if supplied by an older projection',async()=>fixture(()=>{
  const { RoomTop }=require('./RoomCards.tsx'), data=game()
  data.room.top=[{position:1,name:'Secret podium',score:15,movement:null},{position:4,name:'Dayo A.',score:11,movement:3,isMe:true}]
  const html=renderToStaticMarkup(React.createElement(RoomTop,{room:data.room,final:true}))
  assert.doesNotMatch(html,/Secret podium/); assert.match(html,/Dayo A\./); assert.match(html,/data-me="true"/); assert.match(html,/Up 3/)
}))
test('finale conceals the private result and code until first place, then shows prizes, department, rating and official share',async()=>fixture(()=>{
  const data=game(); data.phase=data.room.phase='ended';data.room.finalizedAt=at(0)
  data.me.claimCode='K7P3XM';data.me.prize='Book voucher';data.me.prizePosition=2
  data.serverNow=data.room.serverNow=at(5000)
  let html=phone(data); assert.doesNotMatch(html,/You finished|K7P|Share my result|How was the quiz/)
  data.serverNow=data.room.serverNow=at(10000)
  html=phone(data);assert.match(html,/12th/);assert.match(html,/of 287/);assert.match(html,/K7P 3XM/)
  data.serverNow=data.room.serverNow=at(15000)
  html=phone(data);assert.match(html,/Finance/);assert.match(html,/3rd of 23 departments/)
  data.serverNow=data.room.serverNow=at(25000)
  html=phone(data);for(const text of ['Loved it','It was okay','Not for me','Share my result','Continue to CampusIntell']) assert.ok(html.includes(text),text)
  data.kind=data.room.kind='practice';assert.doesNotMatch(phone(data),/Share my result/)
  data.phase=data.room.phase='off';data.serverNow=data.room.serverNow=at(5000);assert.match(phone(data),/Your result/)
}))
test('nudges respect remaining questions and result-image text contains no other names',()=>{
  const { nudgeLine }=require('../../lib/orientation/personal.ts'), { resultLines }=require('../../lib/orientation/share.ts')
  const data=game()
  assert.equal(nudgeLine(data),'2 more correct puts you level with 10th')
  data.question.number=14; assert.equal(nudgeLine(data),null)
  data.personal.tenthScore=6; assert.equal(nudgeLine(data),'Level with 10th on correct answers: speed decides')
  assert.deepEqual(resultLines({position:12,total:287,correct:11,otherName:'Bola'}),['Orientation quiz','I finished 12th of 287','11 of 15 correct','campusintell.com'])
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
    const render=now=>renderToStaticMarkup(React.createElement(PresentationView,{room:data.room,now,joinUrl:'https://campusintell.com/orientation'}))
    assert.doesNotMatch(render(t+1000),/data-mark="correct"|180 of 287 got it right|Bola A\./)
    const closed=render(t+15000); assert.match(closed,/data-mark="correct"/); assert.match(closed,/180 of 287 got it right/); assert.match(closed,/Bola A\./)
    data.room.question.number=15;data.room.top=[{position:1,name:'Hidden podium',score:15,movement:null},{position:4,name:'Dayo A.',score:11,movement:3}]
    const final=render(t+21000);assert.doesNotMatch(final,/Hidden podium/);assert.match(final,/Dayo A\./)
  } finally {Module._load=load}
}))

test('Space suppresses native Start, End and Draw clicks and advances only an eligible Next',async()=>fixture(()=>{
  const load=Module._load, previousWindow=global.window, previousElement=global.HTMLElement
  let handler, cleanup, calls=[]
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
    mount(data.room,t+21000);assert.equal(press('body'),true);assert.deepEqual(calls,['next'])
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
  } finally {cleanup?.();Module._load=load;global.window=previousWindow;global.HTMLElement=previousElement}
}))
