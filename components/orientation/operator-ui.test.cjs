const {test}=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const {withTsx}=require('../../lib/test/tsx-loader.cjs'),{elementNodes}=require('../../lib/test/element-walker.cjs')
const t=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(t+ms).toISOString(),id='90000000-0000-4000-8000-000000000001'
function room(extra={}) {
  return {eventId:id,title:'Orientation quiz',kind:'official',phase:'live',pin:'482913',joined:300,joiners:['Ada','Tobi'],serverNow:at(17000),startsAt:at(-4000),finalizedAt:null,bigScreen:true,sound:true,drawPending:false,
    question:{id,number:6,prompt:'Which option?',options:['First','Second','Third','Fourth'],opensAt:at(0),closesAt:at(15000),answered:294,players:300,correct:0,counts:[214,31,40,9],right:214,fastest:{name:'Ada',seconds:2.14},closedEarly:false},
    facts:[{kind:'perfect',text:'Two players are still perfect.'}],top:[{name:'Ada',position:1,score:5,movement:1,isMe:true}],moments:[],
    podium:[{name:'Ada',position:1,score:14},{name:'Tobi',position:2,score:13},{name:'Chidi',position:3,score:12}],departments:[{name:'Finance',position:1,players:48,average:9.2}],winners:[{name:'Ada',position:1,prize:'Books'}],...extra}
}
async function fixture(run,{fakeMC=false}={}) {
  const load=Module._load,state={mc:true}
  Module._load=function(name,...args){
    if(name.endsWith('.css'))return {}
    if(name==='next/image')return {__esModule:true,default:({priority,...props})=>React.createElement('img',props)}
    if(name==='next/link')return {__esModule:true,default:({children,...props})=>React.createElement('a',props,children)}
    if(fakeMC&&name==='./useMCLine')return {useMCLine:()=>[state.mc,()=>{state.mc=!state.mc}]}
    return load.call(this,name,...args)
  }
  try{await withTsx(()=>run(state))}finally{Module._load=load}
}
function props(r,now=t+17000) {
  return {room:r,now,data:{status:'ok',events:[],eventId:id,phase:r.phase,room:r,questions:[{spare:false},{spare:false},{spare:true}],prizes:['Books','Voucher'],staff:[{}]},pending:false,disabled:false,notice:'',finalizeBlocked:false,origin:'http://localhost:3000',onCommand(){},tools:React.createElement('p',null,'Setup')}
}
test('every selected phase including draft uses one coordinated screen, with no retired panels or presentation links',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{OrientationHost}=require('./OrientationHost.tsx')
  for(const phase of ['draft','lobby','live','ended','off']) {
    const r=room({phase,finalizedAt:phase==='ended'?at(0):null})
    const p=props(r),html=renderToStaticMarkup(React.createElement(OperatorPlay,p))
    assert.match(html,/orientation-operator/);assert.match(html,/Orientation quiz host/);assert.match(html,/Quiz setup and results/)
    assert.doesNotMatch(html,/MC panel|Phone preview|Big screen|Open presentation|\/orientation\/screen/)
    assert.doesNotMatch(html,/<select|K7P 3XM/)
    assert.equal((html.match(/role="switch"/g)||[]).length,2)
    assert.match(html,/Phone sound/);assert.match(html,/MC line/)
    if(phase==='draft'){for(const label of ['2 questions and 1 spare','2 prizes set','1 staff can collect prizes','Open lobby'])assert.ok(html.includes(label),label);assert.doesNotMatch(html,/aria-label="MC line"|On phones now/)}
    else assert.match(html,/On phones now/)
    const host=renderToStaticMarkup(React.createElement(OrientationHost,{token:'rendered-session',initial:p.data}))
    assert.match(host,/orientation-operator/);assert.doesNotMatch(host,/<select/)
  }
}))
test('MC switch hides and restores the line; live views never read the host question pack',()=>fixture(state=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{OperatorSwitches}=require('./OperatorSwitches.tsx')
  const r=room(),p=props(r)
  Object.defineProperty(p.data,'questions',{get(){throw Error('Host pack read during play')}})
  const render=()=>renderToStaticMarkup(React.createElement(OperatorPlay,p))
  assert.match(render(),/aria-label="MC line"/)
  const switches=OperatorSwitches({room:r,disabled:false,mc:state.mc,toggleMC(){state.mc=!state.mc},onCommand(){}})
  elementNodes(switches).find(n=>n.props.id==='orientation-mc-line').props.onCheckedChange(false)
  assert.doesNotMatch(render(),/aria-label="MC line"/)
  state.mc=true;assert.match(render(),/aria-label="MC line"/)
},{fakeMC:true}))
test('room card never marks a correct answer before both the close and the room reveal, then shows counts and fastest',()=>fixture(()=>{
  const {OnPhonesNow}=require('./OnPhonesNow.tsx'),r=room()
  const render=now=>renderToStaticMarkup(React.createElement(OnPhonesNow,{room:r,now,origin:'http://localhost:3000',joinAddress:'localhost:3000/orientation'}))
  assert.doesNotMatch(render(t+1000),/Correct answer|Fastest correct|214<\/strong>/)
  r.question.correct=null;assert.doesNotMatch(render(t+17000),/Correct answer|Fastest correct/)
  r.question.correct=0;r.serverNow=at(14999);assert.doesNotMatch(render(t+17000),/Correct answer|Fastest correct/)
  r.serverNow=at(15000);let html=render(t+17000)
  for(const line of ['Correct answer','214','294 of 300 answered','Fastest correct: Ada, 2.1 s'])assert.ok(html.includes(line),line)
  r.phase='lobby';assert.match(render(t),/Scan to join/);assert.match(render(t),/localhost:3000\/orientation/)
  r.phase='ended';r.finalizedAt=at(0);assert.doesNotMatch(render(t),/Scan to join| · You/)
}))
test('main button keeps its next-action label while locked, with the existing unlock deadline and confirmations',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx')
  const render=(r,now,extra={})=>renderToStaticMarkup(React.createElement(OperatorPlay,{...props(r,now),...extra}))
  let html=render(room(),t+17500)
  assert.match(html,/disabled=""[^>]*>Next question \(7 of 15\)<\/button>/)
  assert.match(html,/Unlocks in 9 s\./);assert.match(html,/role="timer">9 s/)
  html=render(room(),t+26000);assert.match(html,/data-orientation-next="true"/);assert.doesNotMatch(html,/Unlocks in/)
  html=render(room({phase:'lobby'}),t);assert.match(html,/>Start quiz<\/button>/)
  html=render(room({phase:'lobby'}),t,{finalizeBlocked:true});assert.match(html,/disabled=""[^>]*>Start quiz/)
  const {OperatorSwitches}=require('./OperatorSwitches.tsx'),calls=[]
  const tree=OperatorSwitches({room:room(),disabled:false,mc:true,toggleMC(){},onCommand:action=>calls.push(action)})
  const confirms=elementNodes(tree).filter(n=>n.type?.name==='ConfirmAction')
  assert.deepEqual(confirms.map(n=>n.props.action),['skip','off']);assert.deepEqual(calls,[])
  confirms[0].props.onConfirm();confirms[1].props.onConfirm();assert.deepEqual(calls,['skip','off'])
  const sound=elementNodes(tree).find(n=>n.props.id==='orientation-phone-sound')
  sound.props.onCheckedChange(false);assert.equal(calls.at(-1),'sound-off')
  const {EventMainAction}=require('./EventMainAction.tsx')
  for(const [phase,number,drawPending,action] of [['lobby',6,false,'start'],['live',15,false,'end'],['ended',15,true,'draw']]) {
    const r=room({phase,drawPending});r.question.number=number
    const control={action,disabled:false,label:action},controls={control,blocked:false,click(){}}
    const element=EventMainAction({room:r,pending:false,controls})
    assert.equal(element.type.name,'ConfirmAction');assert.equal(element.props.action,action)
  }
}))
test('finale replaces the button with all steps and public podium names',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),r=room({phase:'ended',finalizedAt:at(0)})
  const html=renderToStaticMarkup(React.createElement(OperatorPlay,props(r,t+11000)))
  for(const text of ['3rd place','2nd place','1st place','Top departments','Prize winners','Each phone shows its own result','Nothing to press.'])assert.ok(html.includes(text),text)
  assert.match(html,/aria-current="step"/);assert.doesNotMatch(html,/>End quiz<\/button>|>Quiz ended<\/button>|K7P/)
}))
test('MC preference defaults on, validates optional storage, and writes only its new key',()=>fixture(()=>{
  const load=Module._load,stored=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),writes=[]
  let enabled=true,effect,raw='off'
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>key==='orientation-mc-line'?raw:null,setItem:(...args)=>writes.push(args)}})
  Module._load=function(name,...args){if(name==='react')return {useState:()=>[enabled,v=>{enabled=v}],useEffect:fn=>{effect=fn}};return load.call(this,name,...args)}
  try{
    const {useMCLine}=require('./useMCLine.ts')
    assert.equal(useMCLine()[0],true);effect();assert.equal(useMCLine()[0],false)
    useMCLine()[1]();assert.deepEqual(writes,[['orientation-mc-line','on']])
    raw='malformed';effect();assert.equal(useMCLine()[0],true)
  }finally{Module._load=load;if(stored)Object.defineProperty(globalThis,'localStorage',stored);else delete globalThis.localStorage}
}))
