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
/** Drive host selection effects and polling replies without mounting unrelated controls; `search` is the page address's query. */
function hostFixture(initial,run,{search=''}={}) {return fixture(async()=>{
  const load=Module._load,oldWindow=global.window,state={data:initial,paths:[],frames:[],intervals:[],requests:[],reply:{status:'reset-off'},adopted:[],refreshes:0,addresses:[]}
  let slots=[],index=0,effects=[],changed=false
  const hooks={
    useState(initial){const slot=index++;slots[slot]??={value:typeof initial==='function'?initial():initial};return [slots[slot].value,value=>{
      const next=typeof value==='function'?value(slots[slot].value):value
      if(!Object.is(next,slots[slot].value)){slots[slot].value=next;changed=true}
    }]},
    useRef(value){const slot=index++;return slots[slot]??={current:value}},
    useEffect(effect,deps){const slot=index++,prior=slots[slot];if(!prior||deps.some((d,i)=>!Object.is(d,prior.deps[i])))effects.push(()=>{slots[slot]={deps};effect()})},
  }
  const location={origin:'http://localhost:3000',pathname:'/admin/orientation',search,hash:'',get href(){return this.origin+this.pathname+this.search+this.hash}}
  // An address write leaves the router's own record of the entry alone (null state); each one is kept for the assertions.
  global.window={location,history:{replaceState(data,unused,url){
    assert.equal(data,null);const next=new URL(url,location.href);location.search=next.search;state.addresses.push(next.pathname+next.search)
  }}}
  Module._load=function(name,...args){
    if(name==='react')return {...React,...hooks}
    if(name==='./useQuizPoll')return {useQuizPoll:(initial,schema,path,interval)=>{
      if(state.paths.at(-1)!==path)state.paths.push(path)
      state.intervals.push(interval)
      assert.equal(interval(state.data),1000,'host polling keeps its existing cadence')
      return {data:state.data,error:'',signedOut:false,receivedAt:null,refresh(){state.refreshes++},adopt(...args){state.adopted.push(args)}}
    }}
    if(name==='@/lib/orientation/client')return {quizRequest:async(...args)=>{state.requests.push(args);return state.reply}}
    if(name==='./useEventClock')return {useEventClock:()=>state.now??t+35000}
    if(name==='./OperatorPlay')return {OperatorPlay:({data})=>React.createElement('main',null,data.title)}
    return load.call(this,name,...args)
  }
  try {
    const {OrientationHost}=require('./OrientationHost.tsx')
    state.settle=()=>{
      for(let turn=0;turn<10;turn++){
        index=0;effects=[];changed=false
        const tree=OrientationHost({token:'rendered-session',initial}),html=renderToStaticMarkup(tree)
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
  assert.equal(state.tree.props.notice,'Reset is only available on the test site.')
}))
const missing='90000000-0000-4000-8000-000000000005',nextTask=()=>new Promise(resolve=>setTimeout(resolve))
test('the quiz picker shows only with two or more quizzes, and never from the lobby until the finale is over',async()=>{
  for(const phase of ['draft','lobby','live','ended','off'])for(const count of [1,2,3]) {
    const events=quizList.slice(0,count).map((quiz,index)=>index===0?{...quiz,phase}:quiz)
    await hostFixture(hostData(events),state=>{
      state.settle()
      assert.equal(Boolean(state.tree.props.picker),count>=2&&!['lobby','live'].includes(phase),`${count} quizzes, ${phase}`)
    })
  }
  // An ended quiz's finale still plays on every phone: the picker comes with prize collection.
  const {finaleLength}=require('../../lib/orientation/event-flow.ts')
  await hostFixture(hostData(quizList,quizList[1]),state=>{
    const over=t+finaleLength(state.data.room)
    for(const [now,shown] of [[t,false],[over-1,false],[over,true]]){state.now=now;state.settle();assert.equal(Boolean(state.tree.props.picker),shown,`finale, ${now-t} ms`)}
  })
  // Nor while its prize draw is pending, which the page still sends by itself.
  const drawing=hostData(quizList,quizList[1]);drawing.room={...drawing.room,finalizedAt:null,drawPending:true}
  await hostFixture(drawing,async state=>{
    state.settle();assert.equal(state.tree.props.picker,null)
    await nextTask();assert.deepEqual(state.requests.map(([,body])=>[body.action,body.eventId]),[['draw',id]])
  })
})
test('the picker line sits between the header and the page, in line with the setup column before the lobby opens; with no picker the page is unchanged',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{HostQuizPicker}=require('./HostQuizPicker.tsx')
  const picker=React.createElement(HostQuizPicker,{quizzes:quizList,value:newest,disabled:false,onChoose(){}})
  for(const phase of ['draft','lobby','live','ended','off']) {
    const p=props(room({phase,finalizedAt:['ended','off'].includes(phase)?at(0):null}),t+35000)
    // Generated ids below the line are compared too: the page keeps its place in the tree.
    const page=renderToStaticMarkup(React.createElement(OperatorPlay,p))
    assert.equal(renderToStaticMarkup(React.createElement(OperatorPlay,{...p,picker:null})),page,phase)
    assert.doesNotMatch(page,/<select/)
    const html=renderToStaticMarkup(React.createElement(OperatorPlay,{...p,picker}))
    const line=/<\/header><div class="([^"]*)"><label[^>]*><span[^>]*>Quiz<\/span>[\s\S]*?<\/select>[\s\S]*?<\/label><\/div><main /.exec(html)
    assert.ok(line,phase);assert.equal(line[1].split(' ').includes('max-w-[696px]'),phase==='draft',phase)
    assert.equal(html.replace(line[0],'</header><main '),page,'the line adds nothing else to the page')
  }
}))
test('each option names the quiz and its kind, then how far it has gone; newest first, with the quiz on screen selected',()=>fixture(()=>{
  const {HostQuizPicker}=require('./HostQuizPicker.tsx')
  const quizzes=[{id:imported,title:'Orientation quiz',kind:'official',phase:'draft'},{id:newest,title:'Practice copy',kind:'practice',phase:'lobby'},
    {id,title:'Monday rehearsal',kind:'practice',phase:'live'},{id:oldest,title:'Past quiz',kind:'official',phase:'ended'},{id:missing,title:'First run',kind:'practice',phase:'off'}]
  const html=renderToStaticMarkup(React.createElement(HostQuizPicker,{quizzes,value:oldest,disabled:false,onChoose(){}}))
  const options=[...html.matchAll(/<option value="([^"]+)"( selected="")?>([^<]*)<\/option>/g)]
  assert.deepEqual(options.map(option=>option[3]),['Orientation quiz · Official','Practice copy · Practice · Lobby open','Monday rehearsal · Practice · In progress',
    'Past quiz · Official · Ended','First run · Practice · Switched off'])
  assert.deepEqual(options.map(option=>option[1]),quizzes.map(quiz=>quiz.id),'newest first, as the server lists them')
  assert.deepEqual(options.filter(option=>option[2]).map(option=>option[1]),[oldest],'the quiz on screen is the one selected')
  assert.match(html,/^<label[^>]*><span[^>]*>Quiz<\/span>/);assert.equal(html.match(/<select/g).length,1)
  assert.doesNotMatch(html,/<button|role="(radio|tab)/,'a native select, no pills')
  const chosen=[],select=elementNodes(HostQuizPicker({quizzes,value:oldest,disabled:false,onChoose:value=>chosen.push(value)})).find(node=>node.type==='select')
  select.props.onChange({target:{value:newest}});select.props.onChange({target:{value:'90000000-0000-4000-8000-000000000099'}})
  assert.deepEqual(chosen,[newest],'only a listed quiz can be chosen')
}))
test('by default the page shows the newest quiz and leaves the address alone; the picker waits while a command is sent',()=>hostFixture(hostData(quizList),async state=>{
  state.settle()
  assert.deepEqual(state.paths,['/api/orientation/host']);assert.equal(state.tree.props.data.eventId,newest)
  assert.equal(state.tree.props.picker.props.value,newest);assert.equal(state.tree.props.picker.props.disabled,false)
  const sent=state.tree.props.tools.props.command('prizes',undefined,{prizes:['Books']})
  state.settle();assert.equal(state.tree.props.picker.props.disabled,true)
  await sent;state.settle();assert.equal(state.tree.props.picker.props.disabled,false)
  await nextTask();assert.deepEqual(state.addresses,[])
}))
test('choosing another quiz polls it straight away and keeps it in the address; every command then names it, and a reload opens it again',async()=>{
  await hostFixture(hostData(quizList),async state=>{
    state.settle()
    state.tree.props.picker.props.onChoose(oldest);state.settle()
    assert.deepEqual(state.paths,['/api/orientation/host','/api/orientation/host?event='+oldest]);assert.equal(state.refreshes,1,'asked for at once')
    assert.deepEqual(state.addresses,['/admin/orientation?event='+oldest])
    // Until its reply arrives, the page keeps the quiz it had and sends nothing for either.
    assert.equal(state.tree.props.data.eventId,newest);assert.equal(state.tree.props.picker.props.value,oldest);assert.equal(state.tree.props.disabled,true)
    assert.equal(await state.tree.props.tools.props.command('off'),false);state.tree.props.onCommand('off');assert.deepEqual(state.requests,[])
    state.data=hostData(quizList,quizList[2]);assert.match(state.settle(),/Past quiz/)
    assert.equal(state.tree.props.disabled,false);assert.equal(state.tree.props.picker.props.value,oldest)
    await state.tree.props.tools.props.command('prizes',undefined,{prizes:['Books']});state.settle()
    await state.tree.props.tools.props.command('staff-add',undefined,{email:'staff@example.com'});state.settle()
    state.tree.props.onCommand('off');await nextTask()
    assert.deepEqual(state.requests.map(([,body])=>[body.action,body.eventId]),[['prizes',oldest],['staff-add',oldest],['off',oldest]])
    assert.ok(state.frames.every(frame=>frame.eventId===newest||frame.eventId===oldest))
  })
  // A reload, also of an address whose id is in capitals, asks for that quiz in the form the server answers with.
  const lettered={id:'9000000a-0000-4000-8000-00000000000b',title:'Lettered quiz',kind:'practice',phase:'off'},listed=[...quizList,lettered]
  for(const [quiz,search] of [[quizList[2],'?event='+oldest],[lettered,'?event='+lettered.id.toUpperCase()]])await hostFixture(null,state=>{
    state.settle();assert.equal(state.paths.at(-1),'/api/orientation/host?event='+quiz.id)
    state.data=hostData(listed,quiz);assert.match(state.settle(),new RegExp(quiz.title))
    assert.equal(state.tree.props.disabled,false);assert.equal(state.tree.props.picker.props.value,quiz.id);assert.deepEqual(state.addresses,[])
  },{search})
})
test('a refused or unknown quiz in the address opens the newest quiz with no error, and leaves the address',async()=>{
  await hostFixture(hostData(quizList),async state=>{
    assert.match(state.settle(),/Switched-off quiz/);assert.deepEqual(state.paths,['/api/orientation/host'],'a refused id is never asked for')
    assert.equal(state.tree.props.notice,'');assert.deepEqual(state.addresses,[],'the router takes the history first')
    await nextTask();assert.deepEqual(state.addresses,['/admin/orientation'])
  },{search:'?event=not-a-quiz'})
  await hostFixture(null,state=>{
    state.settle();assert.equal(state.paths.at(-1),'/api/orientation/host?event='+missing)
    // The server knows no such quiz: its reply lists the others and the page asks for the newest, saying only that it is loading.
    state.data={status:'empty',events:quizList,resetAllowed:false}
    const html=state.settle()
    assert.equal(html,'<p role="status">Loading the host screen…</p>')
    assert.equal(state.paths.at(-1),'/api/orientation/host');assert.deepEqual(state.addresses,['/admin/orientation'])
    state.data=hostData(quizList);assert.match(state.settle(),/Switched-off quiz/)
    assert.equal(state.tree.props.notice,'');assert.equal(state.tree.props.picker.props.value,newest)
  },{search:'?event='+missing})
  await hostFixture({status:'empty',events:[],resetAllowed:false},state=>{
    assert.match(state.settle(),/Import a checked question pack/,'with nothing imported the page still says so')
  })
})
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
    if(phase==='draft'){
      for(const label of ['2 questions and 1 spare','2 prizes set','1 staff can collect prizes','Open lobby','Students can join once the lobby opens. Nothing starts until you press Start quiz.'])assert.ok(html.includes(label),label)
      assert.doesNotMatch(html,/aria-label="MC line"|On phones now|Rehearsals and past quizzes/)
    }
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
test('the main controls offer a confirmed reset for either kind only when resetAllowed is true and the phase is ended or off',()=>fixture(()=>{
  const {OperatorPlay}=require('./OperatorPlay.tsx'),{OperatorSwitches}=require('./OperatorSwitches.tsx')
  for(const kind of ['practice','official'])for(const resetAllowed of [true,false,undefined])for(const phase of ['draft','lobby','live','ended','off']) {
    const r=room({kind,phase,finalizedAt:['ended','off'].includes(phase)?at(0):null}),calls=[],p=props(r,t+35000)
    p.data.resetAllowed=resetAllowed
    const html=renderToStaticMarkup(React.createElement(OperatorPlay,p))
    const canReset=resetAllowed===true&&['ended','off'].includes(phase)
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
  html=render(room({phase:'off',finalizedAt:at(0)}),t);assert.match(html,/Prize collection/);assert.doesNotMatch(html,/Switch off quiz/)
  html=render(room({phase:'off',finalizedAt:at(0),kind:'practice'}),t,{resetAllowed:true});assert.match(html,/>Reset quiz<\/button>/)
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
