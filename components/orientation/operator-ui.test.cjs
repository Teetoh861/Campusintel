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
const DEPARTMENTS=[{id:'10000000-0000-4000-8000-000000000001',name:'Accounting'},{id:'10000000-0000-4000-8000-000000000008',name:'Finance'}]
class StubRequestError extends Error {constructor(signedOut,message,status){super(message);this.signedOut=signedOut;this.status=status}}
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
/** Drive host selection effects and polling replies without mounting unrelated controls. */
function hostFixture(initial,run) {return fixture(async()=>{
  const load=Module._load,oldWindow=global.window,state={data:initial,paths:[],frames:[],intervals:[],requests:[],reply:{status:'reset-off'},adopted:[],refreshes:0,departments:DEPARTMENTS}
  let slots=[],index=0,effects=[],changed=false
  const hooks={
    useState(initial){const slot=index++;slots[slot]??={value:typeof initial==='function'?initial():initial};return [slots[slot].value,value=>{
      const next=typeof value==='function'?value(slots[slot].value):value
      if(!Object.is(next,slots[slot].value)){slots[slot].value=next;changed=true}
    }]},
    useRef(value){const slot=index++;return slots[slot]??={current:value}},
    useEffect(effect,deps){const slot=index++,prior=slots[slot];if(!prior||deps.some((d,i)=>!Object.is(d,prior.deps[i])))effects.push(()=>{slots[slot]={deps};effect()})},
  }
  global.window={location:{origin:'http://localhost:3000'}}
  Module._load=function(name,...args){
    if(name==='react')return {...React,...hooks}
    if(name==='./useQuizPoll')return {useQuizPoll:(initial,schema,path,interval)=>{
      if(state.paths.at(-1)!==path)state.paths.push(path)
      state.intervals.push(interval)
      assert.equal(interval(state.data),1000,'host polling keeps its existing cadence')
      return {data:state.data,error:'',signedOut:false,receivedAt:null,refresh(){state.refreshes++},adopt(...args){state.adopted.push(args)}}
    }}
    if(name==='@/lib/orientation/client')return {QuizRequestError:StubRequestError,quizRequest:async(...args)=>{
      state.requests.push(args);if(state.reply instanceof Error)throw state.reply;return state.reply}}
    if(name==='./useEventClock')return {useEventClock:()=>state.now??t+35000}
    if(name==='./OperatorPlay')return {OperatorPlay:({data})=>React.createElement('main',null,data.title)}
    return load.call(this,name,...args)
  }
  try {
    const {OrientationHost}=require('./OrientationHost.tsx')
    state.settle=()=>{
      for(let turn=0;turn<10;turn++){
        index=0;effects=[];changed=false
        const tree=OrientationHost({token:'rendered-session',initial,departments:state.departments}),html=renderToStaticMarkup(tree)
        state.tree=tree
        state.frames.push({html,eventId:tree.props.data?.eventId??null})
        for(const effect of effects)effect()
        if(!changed)return html
      }
      assert.fail('host selection did not settle')
    }
    await run(state)
  }finally{Module._load=load;if(oldWindow===undefined)delete global.window;else global.window=oldWindow}
})}
const newest='90000000-0000-4000-8000-000000000002',oldest='90000000-0000-4000-8000-000000000003',imported='90000000-0000-4000-8000-000000000004'
const quizList=[{id:newest,title:'Switched-off quiz',kind:'official',phase:'off'},{id,title:'Monday rehearsal',kind:'practice',phase:'ended'},{id:oldest,title:'Past quiz',kind:'practice',phase:'off'}]
function hostData(events,selected=events[0]) {
  const r=room({eventId:selected.id,title:selected.title,kind:selected.kind,phase:selected.phase,finalizedAt:at(0)})
  return {...props(r).data,...selected,eventId:selected.id,events,room:r}
}
test('host uses the newest server default even when it is off and an older practice quiz has ended',()=>hostFixture(hostData(quizList),state=>{
  assert.match(state.settle(),/Switched-off quiz/)
  for(let poll=0;poll<3;poll++){state.data=hostData([...quizList]);assert.match(state.settle(),/Switched-off quiz/)}
  assert.deepEqual(state.paths,['/api/orientation/host'],'the client never selects a quiz')
  assert.ok(state.frames.every(frame=>frame.eventId===newest))
  assert.ok(state.intervals.every(interval=>interval===state.intervals[0]),'poll callback identity stays stable')
}))
test('a newly imported pack appears when the default host poll returns it, with no client switching',()=>hostFixture(hostData(quizList),state=>{
  assert.match(state.settle(),/Switched-off quiz/)
  const events=[{id:imported,title:'New Monday practice',kind:'practice',phase:'draft'},...quizList]
  state.data=hostData(events);assert.match(state.settle(),/New Monday practice/)
  state.data=hostData([...events]);assert.match(state.settle(),/New Monday practice/)
  assert.deepEqual(state.paths,['/api/orientation/host'])
  assert.ok(state.frames.every(frame=>frame.eventId===newest||frame.eventId===imported))
}))
test('a reset-off command reply shows the host message without adopting an incomplete state',()=>hostFixture(hostData(quizList),async state=>{
  state.settle()
  const done=await state.tree.props.tools.props.command('reset')
  assert.equal(done,false);assert.deepEqual(state.adopted,[]);assert.equal(state.refreshes,1)
  assert.deepEqual(state.requests[0].slice(0,2),['/api/orientation',{action:'reset',eventId:newest,questionId:null,target:undefined}])
  state.settle()
  assert.equal(state.tree.props.notice,'You can reset a quiz after it has ended and before it is switched off.')
}))
test('every selected phase including draft uses one coordinated screen, with no retired panels or presentation links',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{OrientationHost}=require('./OrientationHost.tsx')
  for(const phase of ['draft','lobby','live','ended','off']) {
    const r=room({phase,finalizedAt:phase==='ended'?at(0):null})
    const p=props(r),html=renderToStaticMarkup(React.createElement(OperatorPlay,p))
    assert.match(html,/orientation-operator/);assert.match(html,/Orientation quiz host/);assert.match(html,/Quiz setup and results/)
    assert.doesNotMatch(html,/MC panel|Phone preview|Big screen|Open presentation|\/orientation\/screen/)
    assert.doesNotMatch(html,/<select|K7P 3XM/)
    // A switched-off quiz's screen is the start screen, with none of its controls (see the start screen test).
    assert.equal((html.match(/role="switch"/g)||[]).length,phase==='off'?0:2)
    if(phase!=='off'){assert.match(html,/Phone sound/);assert.match(html,/MC line/)}
    if(phase==='draft'){
      for(const label of ['2 questions and 1 spare','2 prizes set','1 staff can collect prizes','Open lobby','Students can join once the lobby opens. Nothing starts until you press Start quiz.'])assert.ok(html.includes(label),label)
      assert.doesNotMatch(html,/aria-label="MC line"|On phones now|Rehearsals and past quizzes/)
    }
    else if(phase==='off')assert.match(html,/<main class="orientation-operator-start">/)
    else assert.match(html,/On phones now/)
    const host=renderToStaticMarkup(React.createElement(OrientationHost,{token:'rendered-session',initial:p.data,departments:DEPARTMENTS}))
    assert.match(host,/orientation-operator/)
    // The host screen's one select is a new quiz's department, offered once the quiz is switched off; never a list of quizzes.
    assert.equal((host.match(/<select/g)||[]).length,phase==='off'?1:0,phase)
    if(phase==='off')assert.match(host,/<select id="orientation-new-quiz-department"/)
  }
}))
test('a new quiz is offered before any quiz exists and once the newest is switched off, never while one is in progress',()=>hostFixture({status:'empty',events:[]},state=>{
  const html=state.settle()
  assert.match(html,/<h1 class="text-3xl font-bold">Orientation quiz host<\/h1><section class="orientation-new-quiz" aria-labelledby="orientation-new-quiz-title"><h2 id="orientation-new-quiz-title">New quiz<\/h2>/)
  assert.match(html,/<label for="orientation-new-quiz-department" class="student-filter-label">Department<\/label>/)
  assert.match(html,/<option value="" disabled="" selected="">Choose department<\/option><option value="10000000-0000-4000-8000-000000000001">Accounting<\/option><option value="10000000-0000-4000-8000-000000000008">Finance<\/option><\/select>/)
  assert.match(html,/<button type="submit" [^>]*disabled="">Create quiz<\/button>/)
  assert.doesNotMatch(html,/Import a checked question pack|scripts\/orientation|role="status"/)
  for(const phase of ['draft','lobby','live','ended','off']) {
    state.data=hostData([{id:newest,title:'Accounting Orientation Quiz',kind:'official',phase}]);state.settle()
    assert.equal(state.tree.props.newQuiz?.type?.name??null,phase==='off'?'NewQuiz':null,phase)
  }
  state.departments=[];state.data={status:'empty',events:[]}
  const none=state.settle();assert.match(none,/<p>Reload this page to choose a department\.<\/p>/);assert.doesNotMatch(none,/<select|Create quiz/)
}))
test('Create quiz sends only the department, shows the new draft at once and refreshes; a second press while it is sending does nothing',()=>hostFixture(hostData(quizList),async state=>{
  state.settle()
  const created='90000000-0000-4000-8000-000000000005'
  const draft={status:'ok',events:[{id:created,title:'Accounting Orientation Quiz',kind:'official',phase:'draft'},...quizList],eventId:created,
    title:'Accounting Orientation Quiz',kind:'official',phase:'draft',pin:null,prizes:[],staff:[]}
  state.reply=draft
  const create=state.tree.props.newQuiz.props.onCreate
  create(DEPARTMENTS[0].id);create(DEPARTMENTS[1].id)
  state.settle();assert.equal(state.tree.props.newQuiz.props.creating,true);assert.equal(state.tree.props.newQuiz.props.disabled,true)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(state.requests,[['/api/orientation',{action:'create',department:DEPARTMENTS[0].id},'rendered-session']])
  assert.equal(state.adopted.length,1);assert.deepEqual(state.adopted[0][0],draft);assert.equal(state.refreshes,1)
  state.settle();assert.equal(state.tree.props.newQuiz.props.creating,false);assert.equal(state.tree.props.newQuiz.props.notice,'');assert.equal(state.tree.props.notice,'')
}))
test('when nothing is created the new quiz card says why, and nothing else on the host screen changes',()=>hostFixture(hostData(quizList),async state=>{
  const cases=[[{status:'quiz-open'},'Another quiz is open. Try again once it has ended.'],[{status:'no-bank'},'The question bank isn’t loaded yet.'],
    [{status:'no-department'},'That department isn’t available. Choose another.'],[{status:'invalid'},'The quiz was not created. Try again.'],
    [new StubRequestError(false,'We couldn’t reach the quiz. Try again.',503),'The quiz was not created. Try again.'],
    [new StubRequestError(false,'Reload this page to continue.',409),'Reload this page to continue.'],
    [new TypeError('Failed to fetch'),'The quiz could not be confirmed. Check this page before trying again.']]
  for(const [reply,message] of cases) {
    state.reply=reply;state.settle();state.tree.props.newQuiz.props.onCreate(DEPARTMENTS[1].id)
    await new Promise(resolve=>setImmediate(resolve));state.settle()
    const card=state.tree.props.newQuiz.props
    assert.equal(card.notice,message);assert.equal(card.creating,false);assert.equal(card.disabled,false);assert.equal(state.tree.props.notice,'')
  }
  assert.deepEqual(state.adopted,[]);assert.equal(state.refreshes,cases.length,'each attempt refreshes, so a quiz made despite a lost reply appears')
  assert.ok(state.requests.every(request=>request[1].action==='create'&&request[1].department===DEPARTMENTS[1].id))
}))
test('the new quiz card sends the chosen department once, and nothing before one is chosen, while disabled or once it is gone',()=>fixture(()=>{
  const load=Module._load,slots=[];let index=0
  Module._load=function(name,...args){
    if(name==='react')return {...React,useState(initial){const slot=index++;slots[slot]??={value:initial};return [slots[slot].value,value=>{slots[slot].value=value}]}}
    return load.call(this,name,...args)
  }
  try {
    const {NewQuiz}=require('./NewQuiz.tsx'),sent=[],submit=tree=>find(tree,'form').props.onSubmit({preventDefault(){}})
    const render=(extra={})=>{index=0;return NewQuiz({departments:DEPARTMENTS,creating:false,disabled:false,notice:'',onCreate:department=>sent.push(department),...extra})}
    const find=(tree,type)=>elementNodes(tree).find(node=>node.type===type)
    let tree=render()
    assert.equal(find(tree,'button').props.disabled,true,'nothing chosen yet');submit(tree);assert.deepEqual(sent,[])
    find(tree,'select').props.onChange({target:{value:DEPARTMENTS[1].id}})
    tree=render();assert.equal(find(tree,'select').props.value,DEPARTMENTS[1].id);assert.equal(find(tree,'button').props.disabled,false)
    submit(tree);assert.deepEqual(sent,[DEPARTMENTS[1].id])
    tree=render({disabled:true});assert.equal(find(tree,'button').props.disabled,true);assert.equal(find(tree,'select').props.disabled,true);submit(tree)
    tree=render({departments:[DEPARTMENTS[0]]});assert.equal(find(tree,'select').props.value,'');submit(tree)
    assert.deepEqual(sent,[DEPARTMENTS[1].id])
    const html=renderToStaticMarkup(React.createElement(NewQuiz,{departments:DEPARTMENTS,creating:true,disabled:true,notice:'Another quiz is open. Try again once it has ended.',onCreate(){}}))
    assert.match(html,/<select id="orientation-new-quiz-department" class="student-filter-select student-focus-control" disabled="">/)
    assert.match(html,/>Creating…<\/button><\/form><p role="status">Another quiz is open\. Try again once it has ended\.<\/p><\/section>$/)
  } finally {Module._load=load}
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
  const {OnPhonesNow}=require('./OnPhonesNow.tsx')
  // Every poll brings a new room, so each case builds its own.
  const render=(r,now)=>renderToStaticMarkup(React.createElement(OnPhonesNow,{room:r,now,origin:'http://localhost:3000',joinAddress:'localhost:3000/orientation'}))
  const question=changes=>({...room().question,...changes})
  assert.doesNotMatch(render(room(),t+1000),/Correct answer|Fastest correct|214<\/strong>/)
  assert.doesNotMatch(render(room({question:question({correct:null})}),t+17000),/Correct answer|Fastest correct/)
  assert.doesNotMatch(render(room({serverNow:at(14999)}),t+17000),/Correct answer|Fastest correct/,'a reply from before the close')
  let html=render(room({serverNow:at(15000)}),t+17000)
  for(const line of ['Correct answer','214','294 of 300 answered','Fastest correct: Ada, 2.1 s',' · Answer for question 6'])assert.ok(html.includes(line),line)
  assert.equal(html.match(/aria-label="Not correct"/g)?.length,3,'the laptop marks every wrong option')
  // Question 5 has no page after it: the marked answer stays on the phones.
  html=render(room({serverNow:at(18000),question:question({number:5})}),t+18000);assert.match(html,/ · Answer for question 5/);assert.match(html,/Fastest correct: Ada, 2\.1 s/)
  assert.doesNotMatch(html,/As it stands|orientation-show/)
  html=render(room({serverNow:at(18000)}),t+18000);assert.match(html,/As it stands/);assert.match(html,/class="orientation-room-stage orientation-show"/)
  assert.match(render(room({phase:'lobby'}),t),/Scan to join/);assert.match(render(room({phase:'lobby'}),t),/localhost:3000\/orientation/)
  assert.doesNotMatch(render(room({phase:'ended',finalizedAt:at(0)}),t),/Scan to join| · You/)
}))
test('main button keeps its next-action label while locked; the timer counts what the phones show and the unlock has its own line',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx')
  const render=(r,now,extra={})=>renderToStaticMarkup(React.createElement(OperatorPlay,{...props(r,now),...extra}))
  const fifth=extra=>{ const r=room(extra);r.question.number=5;return r }
  // Question 6 has As it stands after it: the answer for 3 s, then the standings for 5 s, and Next 8 s after the close.
  let html=render(room(),t+17500)
  assert.match(html,/disabled=""[^>]*>Next question \(7 of 10\)<\/button>/)
  assert.match(html,/Unlocks in 6 s\./);assert.match(html,/role="timer">1 s/);assert.match(html,/Then As it stands for 5 s/)
  html=render(room({serverNow:at(18000)}),t+18000);assert.match(html,/role="timer">5 s/);assert.match(html,/Unlocks in 5 s\./)
  html=render(room(),t+23000);assert.match(html,/data-orientation-next="true"/);assert.doesNotMatch(html,/Unlocks in/)
  // Question 5 has no page after it: the answer stays, and the timer counts to Next 4 s after the close.
  html=render(fifth(),t+12000);assert.match(html,/Then the answer until you press Next/)
  html=render(fifth(),t+17500);assert.match(html,/disabled=""[^>]*>Next question \(6 of 10\)<\/button>/)
  assert.match(html,/Unlocks in 2 s\./);assert.match(html,/role="timer">2 s/);assert.match(html,/Then question 6 when you press Next/)
  html=render(fifth({serverNow:at(18000)}),t+18000);assert.match(html,/role="timer">1 s/);assert.match(html,/<h2>Answer shown<\/h2>/)
  html=render(fifth(),t+19000);assert.match(html,/data-orientation-next="true"/);assert.doesNotMatch(html,/Unlocks in|role="timer"/)
  html=render(room({phase:'lobby'}),t);assert.match(html,/>Start quiz<\/button>/)
  html=render(room({phase:'lobby'}),t,{finalizeBlocked:true});assert.match(html,/disabled=""[^>]*>Start quiz/)
  // Question 1 opens as the countdown ends, with no Get ready before it.
  html=render(room({question:null,startsAt:at(10000),serverNow:at(1000)}),t+1000)
  assert.match(html,/disabled=""[^>]*>Next question \(2 of 10\)<\/button>/);assert.doesNotMatch(html,/>Start quiz<\/button>|Get ready/)
  assert.match(html,/Then question 1 for 12 s/);assert.match(html,/role="timer">9 s/)
  // After question 10 nothing is pressed: the laptop ends the quiz by itself, and offers the button only if that fails twice.
  const last=room({question:{...room().question,number:10},serverNow:at(18000)})
  html=render(last,t+18000);assert.match(html,/Then the quiz ends by itself\./);assert.doesNotMatch(html,/<button[^>]*>(End quiz|Next question)/)
  html=render(last,t+23000,{finishing:'auto'});assert.match(html,/Ending the quiz…/);assert.doesNotMatch(html,/>End quiz<\/button>/)
  html=render(last,t+23000,{finishing:'auto',finalizeBlocked:true});assert.match(html,/Save or discard the prize changes, then the quiz ends\./)
  html=render(last,t+23000,{finishing:'stuck'});assert.match(html,/The quiz did not end by itself\./);assert.match(html,/>End quiz<\/button>/)
  const {OperatorSwitches}=require('./OperatorSwitches.tsx'),calls=[]
  const tree=OperatorSwitches({room:room(),disabled:false,mc:true,toggleMC(){},onCommand:action=>calls.push(action)})
  const confirms=elementNodes(tree).filter(n=>n.type?.name==='ConfirmAction')
  assert.deepEqual(confirms.map(n=>n.props.action),['skip','off']);assert.deepEqual(calls,[])
  confirms[0].props.onConfirm();confirms[1].props.onConfirm();assert.deepEqual(calls,['skip','off'])
  const sound=elementNodes(tree).find(n=>n.props.id==='orientation-phone-sound')
  sound.props.onCheckedChange(false);assert.equal(calls.at(-1),'sound-off')
  const {EventMainAction}=require('./EventMainAction.tsx')
  for(const [phase,number,drawPending,action] of [['lobby',6,false,'start'],['live',10,false,'end'],['ended',10,true,'draw']]) {
    const r=room({phase,drawPending});r.question.number=number
    const control={action,disabled:false,label:action},controls={control,blocked:false,click(){}}
    const element=EventMainAction({room:r,pending:false,controls})
    assert.equal(element.type.name,'ConfirmAction');assert.equal(element.props.action,action)
  }
}))
test('the main controls offer a confirmed reset for either kind only when resetAllowed is true and the quiz has ended, never once it is switched off',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{OperatorSwitches}=require('./OperatorSwitches.tsx')
  for(const kind of ['practice','official'])for(const resetAllowed of [true,false,undefined])for(const phase of ['draft','lobby','live','ended','off']) {
    const r=room({kind,phase,finalizedAt:['ended','off'].includes(phase)?at(0):null}),calls=[],p=props(r,t+35000)
    p.data.resetAllowed=resetAllowed
    const html=renderToStaticMarkup(React.createElement(OperatorPlay,p))
    // An off quiz offers none even if a server still says resetAllowed, as one without this rule would.
    const canReset=resetAllowed===true&&phase==='ended'
    assert.equal(html.includes('>Reset quiz</button>'),canReset,`${kind} ${phase}`)
    if(canReset)assert.match(html,/<div class="orientation-operator-controls">[\s\S]*>Reset quiz<\/button>/)
    const switches={room:r,resetAllowed,disabled:false,mc:true,toggleMC(){},onCommand:action=>calls.push(action)}
    const reset=elementNodes(OperatorSwitches(switches)).find(n=>n.type?.name==='ConfirmAction'&&n.props.action==='reset')
    assert.equal(Boolean(reset),canReset);assert.deepEqual(calls,[])
    if(reset) {
      assert.equal(reset.props.children.props.onClick,undefined);reset.props.onConfirm();assert.deepEqual(calls,['reset'])
      const blocked=elementNodes(OperatorSwitches({...switches,disabled:true})).find(n=>n.type?.name==='ConfirmAction'&&n.props.action==='reset')
      assert.equal(blocked.props.disabled,true);assert.equal(blocked.props.children.props.disabled,true)
    }
  }
}))
/** The big screen with its poll, clock, sound and requests stubbed; its own state runs, so Start is pressed as on the laptop. */
function screenFixture(run) {return fixture(async()=>{
  const load=Module._load,oldDocument=global.document,state={data:null,requests:[]}
  let slots=[],index=0
  const hooks={
    useState(initial){const slot=index++;slots[slot]??={value:initial};return [slots[slot].value,value=>{slots[slot].value=typeof value==='function'?value(slots[slot].value):value}]},
    useRef(value){const slot=index++;return slots[slot]??={current:value}},
    useCallback(callback){index++;return callback},
    useEffect(){index++},
  }
  global.document={fullscreenElement:null,documentElement:{}}
  Module._load=function(name,...args){
    if(name==='react')return {...React,...hooks}
    if(name==='./useQuizPoll')return {useQuizPoll:()=>({data:state.data,error:'',signedOut:false,receivedAt:null,refresh(){}})}
    if(name==='./useEventClock')return {useEventClock:()=>t+35000}
    if(name==='./usePresentationSound')return {usePresentationSound:()=>({enable:async()=>{},volume:1,changeVolume(){}})}
    if(name==='./useKeepAwake')return {useKeepAwake(){}}
    if(name==='@/lib/orientation/client')return {quizRequest:async(...args)=>{state.requests.push(args);return {status:'ok'}}}
    return load.call(this,name,...args)
  }
  try {
    const {OrientationScreen}=require('./OrientationScreen.tsx')
    state.render=()=>{index=0;return OrientationScreen({initial:state.data,token:'rendered-session',eventId:null})}
    await run(state)
  }finally{Module._load=load;if(oldDocument===undefined)delete global.document;else global.document=oldDocument}
})}
test('the big screen offers Reset only once the quiz has ended, for either kind, and never once it is switched off',()=>screenFixture(async state=>{
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  const screen=(kind,phase,asked=!['draft','lobby'].includes(phase))=>({status:'ok',operator:true,questionId:asked?room().question.id:null,
    room:room({kind,phase,finalizedAt:['ended','off'].includes(phase)?at(0):null,question:asked?room().question:null})})
  state.data=screen('official','draft')
  elementNodes(state.render()).find(n=>n.type==='button'&&n.props.children==='Start').props.onClick();await flush()
  const menu=()=>elementNodes(state.render()).filter(n=>n.type?.name==='ConfirmAction')
  for(const kind of ['practice','official'])for(const phase of ['draft','lobby','live','ended','off']) {
    state.data=screen(kind,phase)
    // Skip and Switch off are as before; Reset joins them only after the end, and is gone once the quiz is switched off.
    assert.deepEqual(menu().map(n=>n.props.action),[...(phase==='live'?['skip']:[]),...(phase!=='off'?['off']:[]),
      ...(phase==='ended'?['reset']:[])],`${kind} ${phase}`)
  }
  state.data=screen('official','ended')
  const reset=menu().find(n=>n.props.action==='reset')
  assert.equal(reset.props.disabled,false);assert.equal(reset.props.children.props.children,'Reset quiz')
  assert.equal(reset.props.children.props.onClick,undefined);assert.deepEqual(state.requests,[])
  reset.props.onConfirm();await flush()
  assert.deepEqual(state.requests,[['/api/orientation/screen',{action:'reset',eventId:id,questionId:room().question.id},'rendered-session']])
  // A quiz switched off in its lobby, with no question yet, offers no control at all.
  state.data=screen('practice','off',false)
  assert.deepEqual(menu(),[])
}))
test('Square version and setup View/Edit share a navy, bold, un-underlined 44px text-button style',()=>{
  const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../styles/orientation-phone.css'),'utf8')
  const rule=/\.orientation-text-button\s*\{([^}]+)\}/.exec(css)?.[1]
  assert.ok(rule)
  assert.match(rule,/text-decoration:\s*none\s*;/)
  assert.match(rule,/color:\s*var\(--student-primary\)/)
  assert.match(rule,/font-weight:\s*700\s*;/)
  assert.match(rule,/min-height:\s*44px\s*;/)
  assert.doesNotMatch(rule,/text-decoration:\s*underline|text-underline-offset/)
})
test('the finale side card lists every step with its time while the panel shows the public pages; nothing is pressed',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx')
  const render=(r,now)=>renderToStaticMarkup(React.createElement(OperatorPlay,props(r,now)))
  let html=render(room({phase:'ended',finalizedAt:at(0)}),t+9000)
  for(const text of ['Finale','The quiz ended by itself. The finale plays on every phone. Prize collection opens when it ends.','Final standings','Prize winners','Each phone shows its own result','1st place','Ada'])assert.ok(html.includes(text),text)
  assert.match(html,/<li data-current="true" aria-current="step"><span class="orientation-step-square" aria-hidden="true"><\/span><span>Podium<\/span><small role="timer">3 s<\/small>/)
  assert.doesNotMatch(html,/Top departments/);assert.match(html,/<span>Prize winners<\/span><small>10 s<\/small>/)
  assert.doesNotMatch(html,/Quiz stats|<button[^>]*>(End quiz|Quiz ended|Start draw)|K7P/)
  // Quiz stats in the reply are ignored: the side card goes from the podium to the prize winners.
  const gameStats=[{kind:'toughest',number:7,percentage:18},{kind:'perfect',count:2},{kind:'streak',name:'Ada',streak:9}]
  html=render(room({phase:'ended',finalizedAt:at(0),gameStats}),t+9000);assert.doesNotMatch(html,/Quiz stats/);assert.match(html,/<span>Prize winners<\/span><small>10 s<\/small>/)
  html=render(room({phase:'ended',finalizedAt:at(0),gameStats}),t+13000)
  assert.match(html,/<li data-current="true" aria-current="step"><span class="orientation-step-square" aria-hidden="true"><\/span><span>Prize winners<\/span><small role="timer">9 s<\/small>/)
  assert.doesNotMatch(html,/Quiz stats|Toughest question/)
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
test('after the finale the host main area is prize collection: the winners, how many collected, no codes, and Switch off',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx')
  const winners=[{playerId:'90000000-0000-4000-8000-000000000011',position:1,prize:'Books',name:'Ada',code:'K7P3XM',collectedAt:'2026-12-07T10:20:00Z'},
    {playerId:'90000000-0000-4000-8000-000000000012',position:2,prize:'Voucher',name:'Tobi',code:'Q2R8ZT',collectedAt:null}]
  const render=(r,now,extra={})=>{const p=props(r,now);Object.assign(p.data,{winners},extra);return renderToStaticMarkup(React.createElement(OperatorPlay,p))}
  const ended=room({phase:'ended',finalizedAt:at(0)})
  let html=render(ended,t+22000)
  for(const text of ['Prize collection','Type the code on the winner&#x27;s phone.','Prize code','Check code','Winners','1 of 2 collected','Ada','Books','Collected','Tobi','Not yet','When everyone has collected, switch the quiz off.','Switch off quiz'])assert.ok(html.includes(text),text)
  assert.doesNotMatch(html,/K7P|Q2R|On phones now|Phone sound|aria-label="MC line"|Game PIN|Reset quiz/)
  html=render(ended,t+21999);assert.doesNotMatch(html,/Type the code on the winner/);assert.match(html,/On phones now/);assert.match(html,/Prize collection opens when it ends\./)
}))
const lateWinners=[{playerId:'90000000-0000-4000-8000-000000000011',position:1,prize:'Books',name:'Ada',code:'K7P3XM',collectedAt:'2026-12-07T10:20:00Z'},
  {playerId:'90000000-0000-4000-8000-000000000012',position:2,prize:'Voucher',name:'Tobi',code:'Q2R8ZT',collectedAt:null}]
test('once the quiz is switched off the host page is a start screen: New quiz, one line for that quiz, and none of its run or controls',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{HostPlayTools}=require('./HostPlayTools.tsx')
  const newQuiz=React.createElement('section',{className:'orientation-new-quiz'},React.createElement('h2',null,'New quiz'))
  for(const kind of ['practice','official'])for(const resetAllowed of [true,false,undefined])for(const finalizedAt of [at(0),null])for(const won of [true,false]) {
    // Switched off after the finale or during the lobby or questions, with or without winners.
    const r=room({kind,phase:'off',finalizedAt}),p=props(r,t+35000),label=`${kind} ${resetAllowed} ${finalizedAt?'finalized':'early'} ${won?'winners':'none'}`
    Object.assign(p.data,{resetAllowed,winners:won?lateWinners:[]})
    const html=renderToStaticMarkup(React.createElement(OperatorPlay,{...p,newQuiz}))
    assert.match(html,/<\/header><main class="orientation-operator-start"><section class="orientation-new-quiz"><h2>New quiz<\/h2><\/section><div class="orientation-last-quiz"><p><strong>Orientation quiz<\/strong> · Switched off<\/p>/,label)
    assert.equal(html.includes('>Prize collection</button>'),won,label)
    assert.match(html,/>Quiz setup and results<\/button>/,label)
    assert.doesNotMatch(html,/On phones now|role="switch"|Phone sound|MC line|Game PIN|482913|orientation-operator-progress|Switch off|Skip to a spare|Reset quiz|Type the code|Prize code|K7P|Q2R/,label)
    // Quiz setup and results keeps the quiz's results, and offers no Reset either.
    const tools=renderToStaticMarkup(React.createElement(HostPlayTools,{data:{...p.data,title:'Orientation quiz',kind},origin:'',pending:false,prizesDirty:false,
      onDirty(){},onDraft(){},command:async()=>true}))
    assert.match(tools,/Orientation quiz · (Practice|Official) · Switched off<\/p>/,label);assert.match(tools,/Players and results/,label)
    assert.doesNotMatch(tools,/Reset quiz|Switch off<\/button>/,label)
  }
  const html=renderToStaticMarkup(React.createElement(OperatorPlay,{...props(room({phase:'off'})),newQuiz,notice:'The quiz is unavailable. Try again.'}))
  assert.match(html,/· Switched off<\/p><\/div><p class="orientation-operator-notice" role="status">The quiz is unavailable\. Try again\.<\/p><\/main>/)
}))
test('Prize collection opens the collection view for winners who come late, and Back to New quiz returns to the start screen',()=>fixture(()=>{
  // The page's own state runs; hooks are slots, so each render reads what the last press set.
  const load=Module._load,slots=[];let index=0
  Module._load=function(name,...args){
    if(name==='react')return {...React,
      useState(initial){const slot=index++;slots[slot]??={value:typeof initial==='function'?initial():initial}
        return [slots[slot].value,value=>{slots[slot].value=typeof value==='function'?value(slots[slot].value):value}]},
      useRef(value){const slot=index++;return slots[slot]??={current:value}},useMemo(make){index++;return make()},useEffect(){index++}}
    return load.call(this,name,...args)
  }
  try {
    const {OperatorPlay}=require('./OperatorPlay.tsx')
    const newQuiz=React.createElement('section',{className:'orientation-new-quiz'},'New quiz')
    const off=room({phase:'off',finalizedAt:at(0)}),p=props(off,t+35000)
    Object.assign(p.data,{resetAllowed:true,winners:lateWinners})
    const render=(extra={})=>{index=0;return elementNodes(OperatorPlay({...p,token:'rendered-session',newQuiz,...extra}))}
    const collection=nodes=>nodes.filter(n=>n.type?.name==='HostCollection')
    const opener=nodes=>nodes.find(n=>n.type==='button'&&n.props.children==='Prize collection')
    let nodes=render()
    assert.ok(nodes.includes(newQuiz));assert.deepEqual(collection(nodes),[]);assert.equal(opener(nodes).props.autoFocus,false,'nothing takes focus at first')
    opener(nodes).props.onClick()
    for(let poll=0;poll<2;poll++){
      nodes=render()
      assert.equal(collection(nodes).length,1,'the collection view stays open across polls');assert.ok(!nodes.includes(newQuiz),'in place of the start screen')
    }
    const [view]=collection(nodes)
    assert.equal(view.props.room,off);assert.equal(view.props.data,p.data);assert.equal(view.props.token,'rendered-session')
    // The view's way back is the page's own, and takes focus when the view opens.
    const back=elementNodes(view,{expand:['HostCollection']}).find(n=>n.type==='button'&&[n.props.children].flat().includes('Back to New quiz'))
    assert.equal(back.props.onClick,view.props.onBack);assert.equal(back.props.autoFocus,true)
    view.props.onBack()
    nodes=render()
    assert.deepEqual(collection(nodes),[]);assert.ok(nodes.includes(newQuiz),'Back to New quiz returns to the start screen')
    assert.equal(opener(nodes).props.autoFocus,true,'focus returns to Prize collection')
    // Another quiz, once it is switched off, starts on its own start screen; the way back is only for a switched-off quiz.
    opener(nodes).props.onClick()
    const next=room({eventId:newest,phase:'off',finalizedAt:at(0)})
    nodes=render({room:next,data:{...p.data,eventId:newest,room:next}})
    assert.deepEqual(collection(nodes),[]);assert.equal(opener(nodes).props.autoFocus,false)
    const ended=room({phase:'ended',finalizedAt:at(0)})
    nodes=render({room:ended,data:{...p.data,phase:'ended',room:ended}})
    assert.equal(collection(nodes).length,1);assert.equal(collection(nodes)[0].props.onBack,undefined)
  } finally {Module._load=load}
}))
test('opened late, the collection view still collects codes and offers the way back, but no Reset or Switch off',()=>fixture(()=>{
  const {HostCollection}=require('./HostCollection.tsx')
  const off=room({phase:'off',finalizedAt:at(0)})
  for(const resetAllowed of [true,false,undefined]) {
    const view={data:{...props(off).data,resetAllowed,winners:lateWinners},room:off,token:'rendered-session',disabled:false,notice:'',onCommand(){},onBack(){}}
    const html=renderToStaticMarkup(React.createElement(HostCollection,view))
    assert.match(html,/^<main class="orientation-operator-grid" data-view="collection"><div class="orientation-collection-back"><button type="button"[^>]*><svg[^>]*>[\s\S]*?<\/svg>Back to New quiz<\/button><\/div><section class="orientation-collection"/)
    for(const text of ['Prize collection','Type the code on the winner&#x27;s phone.','Prize code','Check code','Winners','1 of 2 collected','Ada','Collected','Tobi','Not yet'])assert.ok(html.includes(text),text)
    assert.doesNotMatch(html,/Reset quiz|Switch off quiz|orientation-collection-off|K7P|Q2R/,String(resetAllowed))
  }
  // After the finale of an ended quiz the view is as before: no way back, Switch off, and Reset where allowed.
  const ended=room({phase:'ended',finalizedAt:at(0)})
  const html=renderToStaticMarkup(React.createElement(HostCollection,{data:{...props(ended).data,resetAllowed:true,winners:lateWinners},room:ended,token:'rendered-session',disabled:false,notice:'',onCommand(){}}))
  assert.doesNotMatch(html,/Back to New quiz/);assert.match(html,/>Switch off quiz<\/button>/);assert.match(html,/>Reset quiz<\/button>/)
}))
test('after question 10 the laptop sends End once when the final standings end, retries once after a failure, then offers the button; Draw follows the same rule',()=>{
  const timers=[]
  const due=()=>timers.filter(timer=>!timer.cleared&&!timer.ran)
  const fire=timer=>{timer.ran=true;timer.fn()}
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  const live=room({question:{...room().question,number:10}})
  const data={...props(live).data,events:[{id,title:'Orientation quiz',kind:'official',phase:'live'}],eventId:id,title:'Orientation quiz',kind:'official',phase:'live',room:live}
  return hostFixture(data,async state=>{
    // Timers are captured only inside this block, so the host's End and its retry are fired by hand.
    const realSet=global.setTimeout,realClear=global.clearTimeout
    global.setTimeout=(fn,ms)=>{timers.push({fn,ms,cleared:false});return timers.length}
    global.clearTimeout=handle=>{if(timers[handle-1])timers[handle-1].cleared=true}
    try {
      state.reply={status:'not-ready'}
      state.now=t+22999;state.settle();assert.equal(due().length,0,'nothing is sent before the final standings end')
      state.now=t+23000;state.settle()
      assert.deepEqual(due().map(timer=>timer.ms),[0]);fire(due()[0]);await flush();state.settle()
      assert.deepEqual(state.requests.map(request=>request[1].action),['end'])
      assert.equal(state.tree.props.finishing,'auto')
      assert.deepEqual(due().map(timer=>timer.ms),[2000],'one retry, two seconds later');fire(due()[0]);await flush();state.settle()
      assert.deepEqual(state.requests.map(request=>request[1].action),['end','end'])
      assert.equal(due().length,0,'no third try');assert.equal(state.tree.props.finishing,'stuck')
      // The draw the room asks for next has its own single try and retry.
      state.data={...data,phase:'ended',room:room({phase:'ended',drawPending:true,question:{...room().question,number:10}})}
      state.settle();assert.deepEqual(due().map(timer=>timer.ms),[0]);fire(due()[0]);await flush();state.settle()
      assert.deepEqual(state.requests.map(request=>request[1].action),['end','end','draw'])
      assert.ok(state.intervals.every(interval=>interval(state.data)===1000),'the host poll keeps its 1 s cadence')
    } finally {global.setTimeout=realSet;global.clearTimeout=realClear}
  })
})
