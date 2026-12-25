const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const fs = require('node:fs')
const React = require('react')
const { withTsx } = require('../../lib/test/tsx-loader.cjs')
const { elementNodes } = require('../../lib/test/element-walker.cjs')
const { QuizRequestError } = require('../../lib/orientation/client.ts')
const event=crypto.randomUUID(),other=crypto.randomUUID()
const open={status:'open',eventId:event,title:'Welcome to CampusIntell',recheckAfter:20,staff:null}
const winner={status:'ok',winner:{name:'Ada Okafor',position:1,prize:'Book voucher',collectedAt:null}}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
function text(node){if(Array.isArray(node))return node.map(text).join('');if(node===null||node===undefined||typeof node==='boolean')return '';return typeof node==='object'?text(node.props?.children):String(node)}

async function fixture(run,{realProvider=false}={}) {
  const load=Module._load,oldWindow=global.window,raf=global.requestAnimationFrame
  const state={path:'/dashboard',notice:null,session:{signedIn:true,version:1,continuityToken:'rendered-session'},requests:[],answers:[],polls:[],assigned:[],focus:0,scroll:0}
  let slots=[],index=0,effects=[],tree
  const hooks={
    useState(initial){const slot=index++;if(!slots[slot])slots[slot]={value:typeof initial==='function'?initial():initial};return [slots[slot].value,value=>{slots[slot].value=typeof value==='function'?value(slots[slot].value):value}]},
    useRef(value){const slot=index++;return slots[slot]??=( {current:value} )},
    useEffect(effect,deps){const slot=index++,prior=slots[slot];if(!prior||deps.some((d,i)=>!Object.is(d,prior.deps[i])))effects.push(()=>{prior?.cleanup?.();slots[slot]={deps,cleanup:effect()}})},
  }
  const storage=new Map()
  global.window={location:{hash:'',assign:url=>state.assigned.push(url)},addEventListener(){},removeEventListener(){},sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}}
  global.requestAnimationFrame=fn=>{fn();return 1}
  Module._load=function(name,...args){
    if(name.endsWith('.css'))return {}
    if(name==='react')return {...React,...hooks}
    if(name==='next/navigation')return {usePathname:()=>state.path,redirect:href=>{throw Error('redirect:'+href)}}
    if(name==='@/components/auth/NavigationSession')return {useNavigationSession:()=>state.session}
    if(name.endsWith('QuizNoticeProvider')&&!realProvider)return {useQuizNotice:()=>state.notice,isQuizNoticePage:pathname=>Boolean(pathname&&!/^\/(?:admin|orientation)(?:\/|$)/.test(pathname))}
    if(name==='@/lib/orientation/notice-poll')return {pollQuizNotice:publish=>{const poll={publish,stopped:false};state.polls.push(poll);return ()=>{poll.stopped=true}}}
    if(name==='@/lib/orientation/client')return {QuizRequestError,quizRequest:async(...args)=>{state.requests.push(args);const answer=state.answers.shift();if(answer instanceof Error)throw answer;return await answer}}
    return load.call(this,name,...args)
  }
  try{await withTsx(async()=>{
    const f={state,storage,
      render(Component,props={}){index=0;effects=[];tree=Component(props);return tree},
      reset(){for(const slot of slots)slot?.cleanup?.();slots=[];index=0},
      effects(){for(const effect of effects)effect();effects=[]},
      nodes(){return elementNodes(tree)},
      button(label){const node=elementNodes(tree).find(n=>n.type==='button'&&text(n)===label);assert.ok(node,'Button '+label);return node},
      input(){return elementNodes(tree).find(n=>n.type==='input')},
      form(){return elementNodes(tree).find(n=>n.type==='form')},
      text(){return text(tree)},
    }
    try{await run(f)}finally{f.reset()}
  })}finally{Module._load=load;if(oldWindow===undefined)delete global.window;else global.window=oldWindow;if(raf===undefined)delete global.requestAnimationFrame;else global.requestAnimationFrame=raf}
}

test('the first Dashboard card uses its shared frame and offers only a PIN join, the current quiz or its result',()=>fixture(async f=>{
  const {QuizCardClient}=require('./QuizCardClient.tsx')
  assert.equal(f.render(QuizCardClient),null)
  f.state.notice={status:'none',recheckAfter:300,staff:null};assert.equal(f.render(QuizCardClient),null)
  f.state.notice=open;const tree=f.render(QuizCardClient)
  assert.match(tree.props.className,/rounded-2xl border border-student-border/);assert.equal(tree.props.id,'orientation-quiz')
  assert.equal(f.input().props.maxLength,6);assert.match(f.input().props.className,/tabular-nums tablet:w-\[calc\(6ch\+4rem\)\]/)
  assert.equal(f.input().props.value,'');assert.equal(f.text().includes('Welcome to CampusIntell'),true)
  f.input().props.onChange({target:{value:'12a3456'}});f.render(QuizCardClient)
  f.form().props.onSubmit({preventDefault(){}});assert.deepEqual(f.state.assigned,['/orientation#pin=123456'])
  for(const phase of ['lobby','live','ended']){
    f.state.notice={...open,status:'joined',phase};f.render(QuizCardClient)
    assert.equal(f.input(),undefined)
    const link=f.nodes().find(n=>n.props.href==='/orientation/'+event)
    assert.equal(text(link),phase==='ended'?'See your result':'Open quiz')
  }
  f.state.notice=null;assert.equal(f.render(QuizCardClient),null,'the card disappears without a reload')
  const page=fs.readFileSync('app/dashboard/page.tsx','utf8')
  assert.ok(page.indexOf("import('@/components/orientation/QuizCard')")<page.indexOf('{freeMonth !== null && <FreeMonthCard'))
}))

test('a staff-only response opens exactly its assigned quiz collection modal; no staff flag gives no button',()=>fixture(async f=>{
  const {QuizCardClient}=require('./QuizCardClient.tsx')
  f.state.notice={status:'none',recheckAfter:300,staff:{eventId:event,title:'Finished orientation'}};f.render(QuizCardClient)
  const modal=f.nodes().find(n=>n.type?.name==='PrizeCollectionDialog')
  assert.deepEqual(modal.props.event,{id:event,title:'Finished orientation'})
  assert.equal(modal.key,event,'switching collection events remounts and closes the dialog')
  f.state.notice=open;f.render(QuizCardClient);assert.equal(f.nodes().some(n=>n.type?.name==='PrizeCollectionDialog'),false)
}))

test('notice exclusions, quiz-specific dismissal, guarded storage and the 44px close button',()=>fixture(async f=>{
  const {QuizNotice,quizNoticeDismissed,dismissQuizNotice}=require('./QuizNotice.tsx')
  f.state.notice=open
  const page=f.render(QuizNotice),NoticeForPage=page.type
  for(const path of ['/dashboard','/orientation','/orientation/'+event,'/admin','/admin/orientation']){f.state.path=path;assert.equal(f.render(NoticeForPage,page.props),null,path)}
  f.state.path='/courses/finance';let notice=f.render(NoticeForPage,page.props)
  const OpenNotice=notice.type;f.reset();f.render(OpenNotice,notice.props)
  assert.match(f.text(),/The orientation quiz is open/)
  assert.ok(f.nodes().some(n=>n.props.href==='/dashboard#orientation-quiz'&&text(n)==='Join'))
  const close=f.nodes().find(n=>n.props['aria-label']==='Dismiss orientation quiz notice')
  assert.match(close.props.className,/h-11 w-11/);close.props.onClick();assert.equal(f.render(OpenNotice,notice.props),null)
  assert.equal(quizNoticeDismissed(window.sessionStorage,event),true);assert.equal(quizNoticeDismissed(window.sessionStorage,other),false)
  f.reset();assert.equal(f.render(OpenNotice,{eventId:event}),null,'dismissal survives remount')
  f.reset();assert.notEqual(f.render(OpenNotice,{eventId:other}),null,'a different official quiz can announce itself')
  const broken={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}
  assert.equal(quizNoticeDismissed(broken,event),false);assert.doesNotThrow(()=>dismissQuizNotice(broken,event))
  f.storage.set('orientation-notice-dismissed:'+other,'{"dismissed":true}');assert.equal(quizNoticeDismissed(window.sessionStorage,other),false)
}))

test('the notice hides with the back links in an exam or a Campus Bot set, and beside a theory answer box; it stays in flow with no motion',()=>{
  const notice=fs.readFileSync('components/orientation/QuizNotice.tsx','utf8'),css=fs.readFileSync('styles/student-app.css','utf8')
  for(const selector of [':has([data-exam-open])',':has(.ai-practice-run):not(:has(.ai-practice-summary))']){
    assert.ok(css.includes('.student-page-root'+selector),selector)
    assert.ok(notice.includes(selector+'_&]:hidden'),selector)
  }
  // The back links leave a theory page only while a box holds unsubmitted text; the notice stays away from the box itself.
  assert.ok(notice.includes(':has(.student-page-workspace>div>div:not([hidden])_textarea)_&]:hidden'))
  assert.doesNotMatch(notice,/\bfixed\b|\bsticky\b|animate-/)
  assert.match(notice,/safe-area-inset-left/);assert.match(notice,/safe-area-inset-right/)
})

test('one StudentPage provider is shared, never polls signed-out/admin/game pages, and discards another identity',()=>fixture(async f=>{
  const {QuizNoticeProvider,isQuizNoticePage}=require('./QuizNoticeProvider.tsx')
  for(const path of ['/admin','/admin/orientation','/orientation/'+event,'/login'])assert.equal(isQuizNoticePage(path),false)
  f.state.session.signedIn=false;f.render(QuizNoticeProvider,{children:'page'});f.effects();assert.equal(f.state.polls.length,0)
  f.state.session.signedIn=true;const signedIn=f.render(QuizNoticeProvider,{children:'page'}),Subject=signedIn.type
  f.render(Subject,{children:'page',version:1});f.effects();assert.equal(f.state.polls.length,1)
  f.state.polls[0].publish(open);let tree=f.render(Subject,{children:'page',version:1});assert.deepEqual(tree.props.value,open)
  f.effects();assert.equal(f.state.polls.length,1,'consumer renders do not add a check')
  f.state.session.version=2;tree=f.render(Subject,{children:'page',version:2});assert.equal(tree.props.value,null)
  f.effects();assert.equal(f.state.polls[0].stopped,true);assert.equal(f.state.polls.length,2)
  f.state.path='/admin/orientation';tree=f.render(Subject,{children:'page',version:2});f.effects();assert.equal(tree.props.value,null);assert.equal(f.state.polls[1].stopped,true)
  f.reset();f.state.path='/dashboard';tree=f.render(Subject,{children:'page',version:undefined})
  assert.equal(tree.props.value,null,'an empty initial reading is safe even with an older chrome fixture')
},{realProvider:true}))

test('collection flows from code to the matched winner and its name check, one collection, then an empty field for the next code',()=>fixture(async f=>{
  const {StaffCollection}=require('./StaffCollection.tsx'),checking=[]
  const props={event:{id:event,title:'Orientation quiz'},token:'rendered-session',onChecking:value=>checking.push(value)}
  f.render(StaffCollection,props);assert.match(f.input().props.className,/orientation-staff-code/);assert.match(f.text(),/Prize code/)
  f.input().props.onChange({target:{value:'K7P 3XM'}});f.render(StaffCollection,props)
  f.state.answers.push(winner);f.form().props.onSubmit({preventDefault(){}});await flush();f.render(StaffCollection,props)
  for(const phrase of ['Ada Okafor','Book voucher · 1st place','Does the name on their phone match?'])assert.ok(f.text().includes(phrase),phrase)
  assert.deepEqual(checking.at(-1),winner.winner,'the host winners list shows this winner as being checked')
  f.state.answers.push({...winner,winner:{...winner.winner,collectedAt:'2026-12-07T12:00:00Z'}})
  const mark=f.button('Mark collected');mark.props.onClick();mark.props.onClick();await flush();f.render(StaffCollection,props)
  assert.match(f.text(),/Prize collected/);assert.match(f.text(),/Ada Okafor/);assert.equal(f.state.requests.length,2);assert.equal(checking.at(-1),null)
  assert.deepEqual(f.state.requests.map(r=>r.slice(0,3)),[
    ['/api/orientation/claim',{eventId:event,code:'K7P 3XM',collect:false},'rendered-session'],
    ['/api/orientation/claim',{eventId:event,code:'K7P 3XM',collect:true},'rendered-session'],
  ])
  assert.equal(f.input().props.value,'','the field is ready for the next code');assert.equal(f.nodes().some(n=>n.type==='button'&&text(n)==='Mark collected'),false)
  // Typing the next code clears the last card; Not them clears the match and the code without collecting.
  f.input().props.onChange({target:{value:'Q2R 8ZT'}});f.render(StaffCollection,props);assert.doesNotMatch(f.text(),/Ada Okafor/)
  f.state.answers.push({...winner,winner:{...winner.winner,department:'Finance'}});f.form().props.onSubmit({preventDefault(){}});await flush();f.render(StaffCollection,props)
  assert.match(f.text(),/Book voucher · 1st place · Finance/)
  f.button('Not them').props.onClick();f.render(StaffCollection,props)
  assert.equal(f.input().props.value,'');assert.doesNotMatch(f.text(),/Ada Okafor|Mark collected/);assert.equal(f.state.requests.length,3);assert.equal(checking.at(-1),null)
}))

test('not found, already collected, staff revocation and a failed collection each have a safe explicit state',()=>fixture(async f=>{
  const {StaffCollection}=require('./StaffCollection.tsx'),props={event:{id:event,title:'Orientation quiz'},token:'rendered-session'}
  for(const [answer,label] of [
    [{status:'missing'},'No winner with this code.'],
    [{...winner,winner:{...winner.winner,collectedAt:'2026-12-07T12:00:00Z'}},'Already collected'],
    [new QuizRequestError(false,'Refused',403),'Ask the host to check your staff access.'],
  ]){
    f.reset();f.render(StaffCollection,props);f.input().props.onChange({target:{value:'K7P3XM'}});f.render(StaffCollection,props)
    f.state.answers.push(answer);f.form().props.onSubmit({preventDefault(){}});await flush();f.render(StaffCollection,props)
    assert.ok(f.text().includes(label),label);assert.equal(f.nodes().some(n=>n.type==='button'&&text(n)==='Mark collected'),false)
    assert.equal(f.input().props.value,'K7P3XM',label)
  }
  f.reset();f.render(StaffCollection,props);f.input().props.onChange({target:{value:'K7P3XM'}});f.render(StaffCollection,props)
  f.state.answers.push(winner);f.form().props.onSubmit({preventDefault(){}});await flush();f.render(StaffCollection,props)
  f.state.answers.push(Error('offline'));f.button('Mark collected').props.onClick();await flush();f.render(StaffCollection,props)
  assert.match(f.text(),/Check the code again before handing over the prize/)
  assert.equal(f.nodes().some(n=>n.type==='button'&&text(n)==='Mark collected'),false)
  assert.equal(f.input().props.value,'K7P3XM')
}))

test('the shared project dialog opens the event task, resets it when closed and uses reduced-motion styling',()=>fixture(async f=>{
  const {PrizeCollectionDialog}=require('./PrizeCollectionDialog.tsx'),props={event:{id:event,title:'Orientation quiz'}}
  f.render(PrizeCollectionDialog,props);assert.equal(f.nodes().some(n=>n.type?.name==='StaffCollection'),false)
  f.nodes()[0].props.onOpenChange(true);f.render(PrizeCollectionDialog,props)
  assert.ok(f.nodes().some(n=>n.type?.name==='StaffCollection'&&n.props.event.id===event))
  assert.match(f.nodes().find(n=>n.props['data-orientation-collection']!==undefined).props.className,/motion-reduce:!animate-none/)
  let stopped=false
  f.nodes().find(n=>n.props['data-orientation-collection']!==undefined).props.onKeyDown({stopPropagation(){stopped=true}})
  assert.equal(stopped,true,'modal keys never reach host game shortcuts')
  f.nodes()[0].props.onOpenChange(false);f.render(PrizeCollectionDialog,props);assert.equal(f.nodes().some(n=>n.type?.name==='StaffCollection'),false)
  // The host collects on its main screen after the finale; its staff section only manages who else can collect.
  const host=fs.readFileSync('components/orientation/HostStaff.tsx','utf8');assert.doesNotMatch(host,/PrizeCollectionDialog|orientation\/collect|Open staff collection page/)
  assert.match(fs.readFileSync('components/orientation/HostCollection.tsx','utf8'),/<StaffCollection /)
  assert.match(fs.readFileSync('components/ui/dialog.tsx','utf8'),/bg-black\/80 motion-reduce:!animate-none/)
}))
