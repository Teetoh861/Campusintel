const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const fs = require('node:fs')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { elementNodes } = require('../../lib/test/element-walker.cjs')
const event = crypto.randomUUID(), other = crypto.randomUUID()

async function fixture(run) {
  const load = Module._load, extension = Module._extensions['.tsx'], cache = new Set(Object.keys(require.cache))
  const state = { notice:null,status:'ready',events:[{ id:event,title:'Orientation quiz' }],calls:[],props:null,failure:false,mockStaff:false }
  try {
    Module._extensions['.tsx'] = (module,file) => module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{
      compilerOptions:{ module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true },
    }).outputText,file)
    Module._load = function(name,...args) {
      if (name.endsWith('.css')) return {}
      if (name === 'next/navigation') return { redirect:href => { throw Error('redirect:'+href) } }
      if (name.endsWith('QuizNoticeProvider')) return { useQuizNotice:() => state.notice }
      if (name === 'next/link') return { __esModule:true,default:({ children,...props }) => React.createElement('a',props,children) }
      if (name === '@/components/student/StudentPage') return { StudentPage:({ children }) => React.createElement('main',null,children) }
      if (name === '@/components/auth/AuthShell') return { AuthUnavailable:() => React.createElement('p',null,'Unavailable') }
      if (name === '@/components/auth/AuthFlowSync') return { AuthFlowSync:() => null }
      if (name === '@/lib/auth/account-continuity') return { issueAccountContinuityToken:() => 'rendered-session' }
      if (name === '@/lib/auth/mutation-context') return { getLiveSessionContext:async () => ({ status:state.status,context:{ user:{ id:crypto.randomUUID() },sessionId:crypto.randomUUID(),client:{ rpc:async (...input) => {
        state.calls.push(input); return { data:state.failure ? null : { events:state.events },error:state.failure }
      } } } }) }
      if (name === '@/components/orientation/StaffCollection' && state.mockStaff) return { StaffCollection:props => { state.props=props;return React.createElement('div',null,'Collection form') } }
      return load.call(this,name,...args)
    }
    await run(state)
  } finally {
    Module._load=load
    if (extension) Module._extensions['.tsx']=extension;else delete Module._extensions['.tsx']
    for (const name of Object.keys(require.cache)) if (!cache.has(name)) delete require.cache[name]
  }
}

test('winner phone presents awarded position, full name, prize and then a large code; collection keeps the name and prize',async () => fixture(async () => {
  const { Claim } = require('./parts.tsx')
  const me={ name:'Amara Okafor',score:8,position:1,prizePosition:1,prize:'Book voucher',claimCode:'0123456789ABCDEF',collected:false }
  const html=renderToStaticMarkup(React.createElement(Claim,{ me }))
  assert.match(html,/Position 1/);assert.match(html,/Amara Okafor/);assert.match(html,/Book voucher/)
  assert.ok(html.indexOf('Book voucher')<html.indexOf('0123 4567 89AB CDEF'))
  assert.match(html,/orientation-ticket-code/)
  const collected=renderToStaticMarkup(React.createElement(Claim,{ me:{ ...me,collected:true } }))
  for (const text of ['Position 1','Amara Okafor','Book voucher','Collected']) assert.ok(collected.includes(text))
  assert.ok(!collected.includes('0123 4567'))
}))
test('single-event staff form shows only its assigned event and code task',async () => fixture(async () => {
  const { StaffCollection } = require('./StaffCollection.tsx')
  const html=renderToStaticMarkup(React.createElement(StaffCollection,{ event:{ id:event,title:'Orientation quiz' },token:'rendered-session' }))
  // The field names the code the way the winner's phone does.
  for (const text of ['Prize code','Check code']) assert.ok(html.includes(text),text)
  assert.doesNotMatch(html,/Claim code/)
  assert.doesNotMatch(html,/<select|Start quiz|Question preview|Staff account email|Book voucher/)
}))
test('the retired collection page redirects to the Dashboard without reading events or codes',async () => fixture(async state => {
  const page=require('../../app/orientation/collect/page.tsx').default
  assert.throws(() => page(),/redirect:\/dashboard/)
  assert.deepEqual(state.calls,[])
}))

test('prize names can be edited before End; ended and off events show the frozen names without edit controls',async () => fixture(async () => {
  const { HostPrizes } = require('./HostPrizes.tsx')
  for (const phase of ['draft','lobby','live','ended','off']) {
    const html=renderToStaticMarkup(React.createElement(HostPrizes,{ state:{ phase,prizes:['Book voucher','Notebook'] },pending:false,onDirty() {},save:async()=>true }))
    for (const text of ['Book voucher','Notebook','2 winners']) assert.ok(html.includes(text),phase)
    if (phase==='ended'||phase==='off') assert.doesNotMatch(html,/<input|Save prizes|Add prize/)
    else { assert.match(html,/<input/);assert.match(html,/Save prizes/);assert.match(html,/Add prize/) }
  }
}))


test('host shows each prize-affecting tie with optional prize details and one recorded draw action',async () => fixture(async () => {
  const { HostResults }=require('./HostResults.tsx')
  const groups=[{ position:1,candidates:[event,other],places:2,prizes:['Backpack','Notebook'] },
    { position:3,candidates:[crypto.randomUUID(),crypto.randomUUID()],places:1,prizes:['Voucher',null] }]
  const render=state=>renderToStaticMarkup(React.createElement(HostResults,{ state,pending:false,command(){} }))
  const html=render({ phase:'ended',ties:{ needed:true,groups },players:[],winners:[] })
  for(const text of ['positions 1–2','positions 3–4','Backpack','Notebook','Voucher','No prize'])assert.ok(html.includes(text),text)
  assert.equal((html.match(/>Start draw<\/button>/g)||[]).length,1)
  assert.equal((html.match(/<details class="group">/g)||[]).length,2,'secondary prize lists stay collapsed')
  assert.ok(!render({ phase:'ended',ties:null,players:[],winners:[] }).includes('Start draw'))
  const complete=render({ phase:'ended',ties:null,draw:{ startedAt:'2026-12-07T12:00:00Z',groups:[] },players:[],winners:[] })
  assert.ok(complete.includes('Draw completed once at 13:00:00 Lagos time.'));assert.ok(!complete.includes('Start draw'))
  assert.ok(!complete.includes('UTC'))
}))

test('a phone waiting for the draw refreshes on its own and offers no Check prizes button',async () => fixture(async () => {
  const { OrientationPhone }=require('./OrientationPhone.tsx')
  const me={ name:'Amara Okafor',score:0,position:2,prize:null,prizePosition:null,claimCode:null,collected:null }
  const initial={ status:'ok',eventId:event,title:'Orientation quiz',kind:'official',phase:'ended',serverNow:'2026-12-07T12:00:00Z',
    startsAt:'2026-12-07T11:50:00Z',joined:3,question:null,me,top:[{ name:'Amara Okafor',position:2,score:0 }],drawPending:true }
  const html=renderToStaticMarkup(React.createElement(OrientationPhone,{ initial,eventId:event,token:'rendered-session' }))
  assert.ok(html.includes('The host is drawing for the prizes.'))
  assert.doesNotMatch(html,/Check prizes/)
}))

test('the dialog names one quiz and exposes only the confirmed controls allowed in its phase',async () => fixture(async () => {
  const { HostPlayTools }=require('./HostPlayTools.tsx')
  const base={ status:'ok',events:[{ id:other,title:'Older quiz must stay hidden',kind:'official',phase:'off' }],eventId:event,title:'Orientation quiz',
    pin:null,prizes:['Book voucher'],winnerCount:1,startsAt:null,staff:[],serverNow:'2026-12-07T12:00:00Z',questionId:null,number:null,
    opensAt:null,closesAt:null,answered:0,questions:[],players:[],ties:{needed:true,groups:[]},draw:null,winners:[] }
  const phases={draft:'Ready to open',lobby:'Lobby open',live:'In progress',ended:'Ended',off:'Switched off'}
  for (const kind of ['practice','official']) for (const resetAllowed of [true,false,undefined]) for (const [phase,label] of Object.entries(phases)) {
    const calls=[],props={ data:{...base,kind,phase,resetAllowed},origin:'',pending:false,prizesDirty:false,onDirty(){},onDraft(){},command:async action=>{calls.push(action);return true} }
    const tree=HostPlayTools(props),nodes=elementNodes(tree),html=renderToStaticMarkup(tree)
    assert.ok(html.includes(`Orientation quiz · ${kind==='practice'?'Practice':'Official'} · ${label}</p>`),`${kind} ${phase}`)
    assert.doesNotMatch(html,/<select|<option|Imported quiz|Older quiz must stay hidden|Other controls/)
    const details=nodes.filter(n=>n.type==='details'),confirms=nodes.filter(n=>n.type?.name==='ConfirmAction')
    assert.equal(details.length,1);assert.match(renderToStaticMarkup(details[0]),/Players and results/)
    assert.ok(confirms.every(n=>!elementNodes(details[0]).includes(n)),'controls are outside the closed results section')
    // A switched-off quiz is finished for good: no Reset, even where the site allows reset.
    const expected=[...(phase==='live'?['skip']:[]),...(phase!=='off'?['off']:[]),...(resetAllowed===true&&!['draft','off'].includes(phase)?['reset']:[])]
    assert.deepEqual(confirms.map(n=>n.props.action),expected,`${kind} ${phase}`)
    for (const [action,text] of [['skip','Skip to a spare'],['off','Switch off'],['reset','Reset quiz']]) {
      assert.equal(html.includes(`>${text}</button>`),expected.includes(action),`${kind} ${phase}: ${text}`)
    }
    assert.deepEqual(calls,[],'rendering never dispatches a command')
    for (const confirm of confirms) {
      assert.equal(confirm.props.children.type,'button');assert.equal(confirm.props.children.props.onClick,undefined)
      if(confirm.props.action==='off')assert.equal(confirm.props.drawPending,true)
      confirm.props.onConfirm()
    }
    assert.deepEqual(calls,expected,'each control dispatches its existing command after confirmation')
    const blocked=elementNodes(HostPlayTools({...props,pending:true})).filter(n=>n.type?.name==='ConfirmAction')
    assert.ok(blocked.every(n=>n.props.disabled&&n.props.children.props.disabled))
  }
}))
test('launch batch 4, item 5: beside Join quiz the Dashboard card\'s Game PIN box is sized for its 6 digits, not the card\'s width',async () => fixture(async state => {
  const { QuizCardClient } = require('./QuizCardClient.tsx')
  state.notice = { status:'open',eventId:event,title:'Orientation quiz',recheckAfter:20,staff:null }
  const html = renderToStaticMarkup(React.createElement(QuizCardClient))
  const form = html.match(/<form class="([^"]*)"/)[1].split(' '), input = html.match(/<input[^>]* class="([^"]*)"/)[1].split(' ')
  // Phones: the box and the button each take the card's width. From tablet up they sit side by side at their own widths.
  assert.ok(form.includes('grid') && !form.some(name => /^grid-cols/.test(name)), 'stacked on a phone')
  assert.ok(form.includes('tablet:grid-cols-[auto_auto]') && form.includes('tablet:justify-start'), form.join(' '))
  assert.ok(input.includes('w-full') && input.includes('tablet:w-[calc(6ch+4rem)]') && input.includes('tabular-nums'), input.join(' '))
  assert.match(html,/maxLength="6"/)
}))

test('owner, 6 Dec 2026: the Dashboard quiz card follows the approved card design; from tablet up nothing stretches',async () => fixture(async state => {
  const { QuizCardClient } = require('./QuizCardClient.tsx')
  const classes = (html, pattern) => (html.match(pattern)?.[1] ?? '').split(' ')
  const has = (list, names, what) => { for (const name of names) assert.ok(list.includes(name), `${what}: ${name} in ${list.join(' ')}`) }
  state.notice = { status:'open',eventId:event,title:'Orientation quiz',recheckAfter:20,staff:null }
  const html = renderToStaticMarkup(React.createElement(QuizCardClient))
  // The design (orientation-design/Main.dc.html): a white card with a 20px inset, 16px corners and 12px between its lines.
  has(classes(html, /<section[^>]* class="([^"]*)"/), ['grid','gap-3','rounded-2xl','border','border-student-border','bg-student-surface','p-5'], 'card')
  assert.match(html, /<div class="grid min-w-0 gap-3"><p class="text-sm font-bold text-student-primary">Open now<\/p><h2 id="orientation-card-title" class="([^"]*)">Orientation quiz<\/h2><p class="text-\[15px\] leading-\[1\.45\] text-student-text-secondary">10 questions\. Get the PIN from the MC\.<\/p><\/div>/)
  has(classes(html, /<h2[^>]* class="([^"]*)"/), ['text-[22px]','font-extrabold','leading-[1.2]','tracking-[-0.02em]','text-student-primary'], 'title')
  has(classes(html, /<label class="([^"]*)"/), ['mt-1','grid','gap-1.5','text-sm','font-bold'], 'Game PIN label')
  has(classes(html, /<input[^>]* class="([^"]*)"/), ['!min-h-[52px]','!px-3.5','!text-[22px]','font-extrabold','tracking-[.16em]','rounded-ci-btn'], 'PIN box')
  has(classes(html, /<button class="([^"]*)"/), ['w-full','!min-h-[52px]','!rounded-xl','!text-[17px]','!font-extrabold'], 'Join quiz')
  // From tablet up the PIN box and Join quiz sit side by side at their own widths, their 52px bottoms on one line.
  has(classes(html, /<form class="([^"]*)"/), ['tablet:grid-cols-[auto_auto]','tablet:justify-start','tablet:items-end'], 'form')
  for (const [phase, label] of [['live','Open quiz'],['ended','See your result']]) {
    state.notice = { status:'joined',eventId:event,title:'Orientation quiz',phase,recheckAfter:20,staff:null }
    const joined = renderToStaticMarkup(React.createElement(QuizCardClient))
    const link = joined.match(/<a class="([^"]*)" href="\/orientation\/[^"]+">([^<]*)<\/a>/)
    assert.equal(link?.[2], label, phase)
    // The card's one action keeps the design's button: Open quiz looks as Join quiz did.
    has(link[1].split(' '), ['w-full','!min-h-[52px]','!rounded-xl','!text-[17px]','!font-extrabold','tablet:w-auto',
      'tablet:justify-self-start'], `${label}: the card's button, full width on a phone only`)
  }
}))

test('event host preview is present only before the lobby opens',async () => fixture(async () => {
  const { HostQuestions }=require('./HostQuestions.tsx')
  const state={ questions:[{ id:event,ordinal:1,category:'general',spare:false,prompt:'Which option?',options:['First','Second'],correct:0,current:false,used:false }] }
  assert.match(renderToStaticMarkup(React.createElement(HostQuestions,{ state:{ ...state,phase:'draft' } })),/First.*Correct/)
  for(const phase of ['lobby','live','ended','off']) assert.equal(renderToStaticMarkup(React.createElement(HostQuestions,{ state:{ ...state,phase } })),'')
}))
test('an ineligible player sees the fresher restriction and the dashboard card stays hidden',async () => fixture(async () => {
  const { OrientationPhone }=require('./OrientationPhone.tsx')
  const { QuizCardClient }=require('./QuizCardClient.tsx')
  const initial={ status:'ineligible' }
  const html=renderToStaticMarkup(React.createElement(OrientationPhone,{ initial,eventId:event,token:'rendered-session' }))
  assert.match(html,/This quiz is for 100 and 200 level students\./)
  assert.match(html,/Continue to CampusIntell/); assert.doesNotMatch(html,/<form/)
  assert.equal(renderToStaticMarkup(React.createElement(QuizCardClient)),'')
}))
test('a quiz for one department names it to a student from another department',async () => fixture(async () => {
  const { OrientationPhone }=require('./OrientationPhone.tsx')
  const initial={ status:'ineligible',department:'Accounting' }
  const html=renderToStaticMarkup(React.createElement(OrientationPhone,{ initial,eventId:event,token:'rendered-session' }))
  assert.match(html,/This quiz is for Accounting students\./)
  assert.match(html,/Continue to CampusIntell/); assert.doesNotMatch(html,/<form|100 and 200 level/)
}))
test('a refused join stays on screen: a later poll cannot bring the PIN form back',async () => fixture(async () => {
  const outer=Module._load,join={ status:'join',eventId:event,title:'Accounting quiz',phase:'lobby',firstName:'Ada' }
  let slots=[],index=0,interval=null,reply=null
  const poll={ data:join,sentAt:null,receivedAt:null,error:'',signedOut:false,refresh(){},adopt(data){ poll.data=data } }
  // The phone runs on stand-in hooks so the test can press Join and then deliver the next poll.
  const hooks={ useState(initial){ const i=index++; slots[i]??={ value:initial }; return [slots[i].value,value => { slots[i].value=typeof value==='function'?value(slots[i].value):value }] },
    useRef(value){ const i=index++; return slots[i]??={ current:value } },useMemo(make){ const i=index++; return (slots[i]??={ value:make() }).value },
    useEffect(){},useCallback:fn => fn }
  Module._load=function(name,parent,...rest) {
    if (name==='react' && parent?.filename?.endsWith('OrientationPhone.tsx')) return { ...React,...hooks }
    if (name==='./useQuizPoll') return { useQuizPoll:(initial,schema,path,every) => { interval=every; return poll } }
    if (name==='./useKeepAwake') return { useKeepAwake(){} }
    if (name==='./usePhoneSound') return { usePhoneSound:() => ({ unlock(){},toggle(){},test(){},muted:false,available:false }) }
    if (name==='@/lib/orientation/client') return { quizRequest:async () => reply,QuizRequestError:class extends Error {} }
    return outer.call(this,name,parent,...rest)
  }
  try {
    const { OrientationPhone }=require('./OrientationPhone.tsx'),{ JoinQuiz }=require('./JoinQuiz.tsx')
    const { LOBBY_POLL_MS }=require('../../lib/orientation/contract.ts')
    const render=() => { index=0; return OrientationPhone({ initial:join,eventId:null,token:'rendered-session' }) }
    const attempt=async answer => {
      slots=[]; poll.data=join; reply=answer
      const form=render()
      assert.equal(form.type,JoinQuiz); assert.equal(interval(join),LOBBY_POLL_MS,'the PIN form polls as before')
      form.props.onJoin('718201','Ada','Obi'); await new Promise(resolve => setImmediate(resolve))
      poll.data=join // The next poll still offers the PIN form: the poll does not check the department.
      return render()
    }
    const html=renderToStaticMarkup(await attempt({ status:'ineligible',department:'Accounting' }))
    assert.match(html,/This quiz is for Accounting students\./); assert.match(html,/Continue to CampusIntell/)
    assert.doesNotMatch(html,/<form|Game PIN|100 and 200 level/)
    assert.equal(interval(join),null,'no more polls after a refused join')
    assert.equal((await attempt({ status:'inactive' })).type,JoinQuiz,'a quiz that is not open still hands back to the poll, as before')
  } finally { Module._load=outer }
}))
test('six-character prize codes group in threes and legacy codes retain groups of four',async () => fixture(async () => {
  const { formatClaimCode }=require('../../lib/orientation/clock.ts')
  assert.equal(formatClaimCode('K7P3XM'),'K7P 3XM')
  assert.equal(formatClaimCode('0123456789ABCDEF'),'0123 4567 89AB CDEF')
}))
