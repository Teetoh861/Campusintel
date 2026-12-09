const {test}=require('node:test'),assert=require('node:assert/strict')
const {PhoneAudio,PhoneCueLedger,phoneCues,phoneMuted,phoneSoundDelay}=require('./phone-sound.ts')
const {questionSample,updateQuestionClock}=require('./question-clock.ts')
const start=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(start+ms).toISOString()
// The phone's own clock for the question from one reply sent at `sentAt` and received at `receivedAt` (performance.now()).
const clockOf=(data,sentAt=1000,receivedAt=1000)=>{
  const sample=data?.status==='ok'?questionSample(data.room,sentAt,receivedAt):null
  return sample?updateQuestionClock(null,sample,receivedAt):null
}
// Every reply is a new object carrying one server time for the player state and its room. Question 1 opens as the countdown ends.
const EVENT=crypto.randomUUID()
function game({id=crypto.randomUUID(),serverNow=at(0),number=1,closesAt=at(15000),correct=null,phase='live',sound=true,facts=[]}={}){
  const q={id,number,opensAt:at(0),closesAt,selected:null,correct}
  return {status:'ok',eventId:EVENT,serverNow,question:q,
    room:{phase,serverNow,startsAt:number===1?at(0):at(-600000),finalizedAt:null,question:{...q},facts,sound}}
}
// A reply stamped at server time `start` arrived at local 1000, so server time start + ms is local 1000 + ms.
const cues=(data,ms,selected=null,choosing=false,clock=clockOf(data))=>phoneCues(data,start+ms,selected,choosing,clock,1000+ms)
test('phone ticks only the current open second, with a slightly higher last five seconds and no backlog',()=>{
  const data=game(),ledger=new PhoneCueLedger(),played=[]
  for(const ms of [0,1,99,999,1000,1001,4000,4001,9999,10000,10001,14000,14999,15000]) {
    for(const cue of cues(data,ms))if(ledger.take(cue.key))played.push(cue)
  }
  assert.deepEqual(played.map(c=>c.kind),['tick','tick','tick','tick','urgent','urgent'])
  assert.equal(cues(data,-1).length,0,'the start countdown has no ticks')
  assert.equal(cues(data,15000).length,0)
  assert.equal(cues(data,14950,null,false,clockOf(data,900)).length,0,'the phone\'s own close comes a round trip early')
  assert.equal(cues(data,4000,null,false,null).length,0,'no ticks without the phone\'s own clock for the question')
  assert.equal(cues(data,4000,0).length,0,'an answer stops ticks')
  assert.equal(cues(data,4000,null,true).length,0,'the answer tap stops ticks before its receipt')
  assert.equal(cues(null,0).length,0)
  assert.equal(cues({status:'join'},0).length,0)
})
test('a 12 s question ticks each of its seconds once: 7 ticks, then 5 slightly higher',()=>{
  const data=game({closesAt:at(12000)}),ledger=new PhoneCueLedger(),played=[]
  for(let ms=0;ms<=12000;ms+=250) for(const cue of cues(data,ms)) if(ledger.take(cue.key)) played.push(cue)
  assert.deepEqual(played.map(c=>c.kind),[...Array(7).fill('tick'),...Array(5).fill('urgent')])
  assert.deepEqual(played.map(c=>Number(c.key.split(':').pop())),[12,11,10,9,8,7,6,5,4,3,2,1])
})
test('marked right, wrong and missing answers sound once while the answer shows; late polls, early close and the next round stay distinct',()=>{
  const ledger=new PhoneCueLedger(),id=crypto.randomUUID()
  assert.deepEqual(cues(game({id,closesAt:at(6000),correct:1,serverNow:at(5900)}),6000,1),[],'a local clock cannot reveal an answer')
  const marked=game({id,closesAt:at(6000),correct:1,serverNow:at(6000)})
  for(const [selected,kind]of [[1,'right'],[0,'not-right'],[null,'not-right']])assert.equal(cues(marked,6000,selected)[0].kind,kind)
  assert.equal(cues(marked,8999,1).length,1,'the mark can sound for the 3 s the answer shows')
  assert.deepEqual(cues(game({id,number:2,closesAt:at(6000),correct:1,serverNow:at(6000)}),9000,1),[],'no stale result on As it stands')
  // Question 1 has no page after it: the answer stays, under the same key, so the ledger never plays its result twice.
  assert.deepEqual(cues(marked,9000,1),cues(marked,6000,1),'the answer that stays keeps its one result key')
  let cue=cues(marked,6000,1)[0]
  assert.equal(ledger.take(cue.key),true);assert.equal(ledger.take(cue.key),false)
  cue=cues(game({closesAt:at(6000),correct:1,serverNow:at(6000)}),6000,1)[0];assert.equal(ledger.take(cue.key),true)
  const facts=[{kind:null,text:'A fact'}]
  assert.deepEqual(cues(game({number:2,closesAt:at(6000),correct:1,serverNow:at(6000),facts}),12000,1),[],'no stale result on a page with a fact')
  for(const phase of ['ended','off','lobby'])assert.deepEqual(cues(game({phase,closesAt:at(6000),correct:1,serverNow:at(6000)}),6000,1),[])
})
test('phone mute storage only accepts a boolean and tolerates malformed or blocked storage',()=>{
  for(const raw of ['true','false','null','"true"','1','{}','broken'])assert.equal(phoneMuted({getItem:()=>raw}),raw==='true',raw)
  assert.equal(phoneMuted(null),false)
  assert.equal(phoneMuted({getItem(){throw Error('blocked')}}),false)
})
test('muted and locked cues are discarded, ledger stays bounded and reopening a question uses a new key',()=>{
  const ledger=new PhoneCueLedger(),data=game()
  const cue=cues(data,0)[0]
  assert.equal(ledger.take(cue.key),true);assert.equal(ledger.take(cue.key),false)
  for(let i=0;i<300;i++)assert.equal(ledger.take('cue-'+i),true)
  assert.equal(ledger.take(cue.key),true,'old entries are bounded')
})
function audio(){
  const notes=[]
  const context={state:'running',currentTime:12,destination:{},
    createOscillator(){const note={frequencies:[],stops:[]};notes.push(note);return Object.assign(note,{frequency:{setValueAtTime(...v){note.frequencies.push(v)},exponentialRampToValueAtTime(...v){note.frequencies.push(v)}},connect(){},disconnect(){note.disconnected=true},start(at){note.start=at},stop(at){note.stops.push(at)}})},
    createGain(){const envelope={values:[],connect(){},disconnect(){}};envelope.gain={setValueAtTime(...v){envelope.values.push(v)},exponentialRampToValueAtTime(...v){envelope.values.push(v)}};notes.at(-1).envelope=envelope;return envelope}}
  return {context,notes,engine:new PhoneAudio(context)}
}
test('four cues schedule the approved sine notes, peaks, 5 ms attack and exponential release',()=>{
  const {context,notes,engine}=audio()
  const shapes={tick:[[740],0.04,0.08],urgent:[[880],0.05,0.11],right:[[660,880],0.09,0.22],'not-right':[[392,330],0.11,0.18]}
  for(const [kind,[frequencies,duration,peak]] of Object.entries(shapes)) {
    const from=notes.length;engine.play(kind);const cue=notes.slice(from)
    assert.deepEqual(cue.map(n=>n.frequencies[0][0]),frequencies,kind)
    cue.forEach((note,index)=>{
      assert.equal(note.type,'sine');assert.equal(note.start,12+index*duration)
      assert.ok(Math.abs(note.stops[0]-note.start-duration)<1e-9)
      assert.deepEqual(note.frequencies,[[frequencies[index],note.start]],'fixed frequency, no glide')
      assert.deepEqual(note.envelope.values,[[0.0001,note.start],[peak,note.start+0.005],[0.0001,note.stops[0]]])
      assert.ok(Math.max(...note.envelope.values.map(v=>v[0]))<=0.25)
    })
  }
  assert.equal(notes.length,6)
  engine.mute(true);assert.ok(notes.every(n=>n.stops.at(-1)===undefined))
  engine.play('tick');assert.equal(notes.length,6)
  engine.mute(false);context.state='suspended';engine.play('right');assert.equal(notes.length,6)
  context.state='running';engine.play('right');assert.equal(notes.length,8)
  notes.at(-1).onended();assert.equal(notes.at(-1).disconnected,true)
})
const {audibleCues,phoneSoundOn,PHONE_UNLOCK_EVENTS}=require('./phone-sound.ts')
function input(data,{sentAt=1000,...extra}={}){
  return {data,receivedAt:1000,clock:clockOf(data,sentAt,extra.receivedAt??1000),selected:null,choosing:false,muted:false,hidden:false,...extra}
}
// The phone checks once, then sleeps for phoneSoundDelay, exactly as usePhoneSound chains its timeouts.
function chain(value,from,until,ledger){
  const heard=[],wakes=[]
  for(let ms=from;ms<until;) {
    wakes.push(ms)
    for(const cue of audibleCues(value,1000+ms,ledger)) heard.push({ms,kind:cue.kind})
    const delay=phoneSoundDelay(value,1000+ms)
    if(delay===null) break
    ms+=delay
  }
  return {heard,wakes}
}
test('a whole question on the phone clock: fifteen ticks, each as its second begins, the last five higher, then one mark',()=>{
  for(const latency of [0,120]) {
    const id=crypto.randomUUID(),ledger=new PhoneCueLedger(),value=input(game({id}),{sentAt:1000-latency})
    // The first check runs at an awkward offset, as on a real phone; every later wake lands just after the next second begins.
    const {heard,wakes}=chain(value,17,30000,ledger)
    assert.deepEqual(heard.map(c=>c.kind),[...Array(10).fill('tick'),...Array(5).fill('urgent')],`latency ${latency}`)
    assert.equal(heard[0].ms,17,'the first second sounds at the first check')
    // Each later second starts one second on, early by the round trip, exactly as the phone's own timer counts it.
    assert.equal(value.clock.close,16000-latency)
    heard.slice(1).forEach(({ms},index)=>assert.equal(ms,(index+1)*1000-latency+1,`latency ${latency}`))
    assert.ok(wakes.length<=18,`${wakes.length} wakes for one question`)
    assert.ok(wakes.at(-1)<=15001,'with no mark yet, the phone sleeps until the next reply')
    // The reply at the close carries the mark; it sounds once, then the phone sleeps until the next reply. The question's
    // clock stays as it was from the open.
    const marked=game({id,serverNow:at(15180),correct:2})
    const reply={...value,data:marked,receivedAt:16180,clock:updateQuestionClock(value.clock,questionSample(marked.room,16080,16180),16180)}
    assert.equal(reply.clock,value.clock)
    const after=chain(reply,15180,30000,ledger)
    assert.deepEqual(after.heard.map(c=>c.kind),['not-right'])
    assert.deepEqual(after.wakes,[15180,18001],'one wake when the answer gives way to the next page')
    assert.deepEqual(audibleCues({...reply,selected:2},16300,new PhoneCueLedger()).map(c=>c.kind),['right'])
  }
})
test('the sound check sleeps until the next shown second or stage change, and not at all outside a live question',()=>{
  const value=input(game())
  assert.equal(phoneSoundDelay(value,1000),1001)
  assert.equal(phoneSoundDelay(value,1500),501)
  assert.equal(phoneSoundDelay(input(game({serverNow:at(-5000)})),1000),1001,'the start countdown re-checks each second')
  assert.equal(phoneSoundDelay(input(game({serverNow:at(15000),correct:1})),1000),3001)
  assert.equal(phoneSoundDelay(input(game({serverNow:at(15000),correct:1})),4001),null)
  for(const phase of ['lobby','ended','off']) assert.equal(phoneSoundDelay(input(game({phase})),1000),null,phase)
  assert.equal(phoneSoundDelay({...value,receivedAt:null},1000),null)
  for(const reply of [null,{status:'join'}]) assert.equal(phoneSoundDelay(input(reply),1000),null)
})
test('an answer stops the ticks at once; mute, a hidden page and the operator switch consume cues so none replay',()=>{
  const data=game(),ledger=new PhoneCueLedger(),value=input(data)
  const heard=ms=>audibleCues(value,1000+ms,ledger).map(c=>c.kind)
  assert.deepEqual(heard(0),['tick'])
  value.muted=true;assert.deepEqual(heard(1000),[]);value.muted=false;assert.deepEqual(heard(1050),[],'unmuting never replays a silenced second')
  assert.deepEqual(heard(2000),['tick'])
  value.hidden=true;assert.deepEqual(heard(3000),[]);value.hidden=false;assert.deepEqual(heard(3050),[])
  data.room.sound=false;assert.deepEqual(heard(4000),[]);data.room.sound=true;assert.deepEqual(heard(4050),[])
  assert.deepEqual(heard(5000),['tick'])
  value.choosing=true;assert.deepEqual(heard(6000),[],'the answer tap stops ticks before its receipt')
  value.choosing=false;value.selected=1
  for(const ms of [7000,10000,14000,14999]) assert.deepEqual(heard(ms),[],'the receipt keeps them stopped')
})
test('a long gap between checks sounds only the present second; a reply with no receipt time sounds nothing',()=>{
  const data=game(),ledger=new PhoneCueLedger(),value=input(data)
  const seconds=ms=>audibleCues(value,1000+ms,ledger).map(c=>`${c.kind}:${c.key.split(':').at(-1)}`)
  assert.deepEqual(seconds(0),['tick:15'])
  assert.deepEqual(seconds(9300),['tick:6'],'a frozen page catches up with one tick, not a burst')
  assert.deepEqual(seconds(12500),['urgent:3'])
  assert.deepEqual(audibleCues({...value,receivedAt:null},13000,ledger),[])
  for(const reply of [null,{status:'join'}]) assert.deepEqual(audibleCues(input(reply),1000,new PhoneCueLedger()),[])
})
test('phone sound follows the operator switch, the device mute and page visibility',()=>{
  const data=game()
  assert.equal(phoneSoundOn(input(data)),true)
  for(const extra of [{muted:true},{hidden:true},{data:null},{data:{status:'join'}}]) assert.equal(phoneSoundOn(input(data,extra)),false,JSON.stringify(extra))
  data.room.sound=false;assert.equal(phoneSoundOn(input(data)),false)
})
test('a tap unlocks with one silent frame and resume; a running context is left alone; only real taps and keys count',async()=>{
  const calls=[]
  const context={state:'suspended',sampleRate:48000,destination:{},
    createBuffer(...args){calls.push(['buffer',...args]);return {silent:true}},
    createBufferSource(){const source={connect(target){calls.push(['connect',target===context.destination])},disconnect(){},start(...args){calls.push(['start',...args,source.buffer?.silent])}};return source},
    resume(){calls.push(['resume']);context.state='running';return Promise.resolve()}}
  const engine=new PhoneAudio(context)
  await engine.unlock()
  assert.deepEqual(calls,[['buffer',1,1,48000],['connect',true],['start',true],['resume']])
  calls.length=0;await engine.unlock();assert.deepEqual(calls,[])
  assert.deepEqual([...PHONE_UNLOCK_EVENTS],['touchend','pointerup','click','keydown'])
  // A touch pointerdown or touchstart is not a user activation, so it can never unlock audio on a phone.
  for(const name of ['pointerdown','touchstart']) assert.equal(PHONE_UNLOCK_EVENTS.includes(name),false,name)
})
