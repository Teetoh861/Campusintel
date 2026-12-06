const {test}=require('node:test'),assert=require('node:assert/strict')
const {PhoneAudio,PhoneCueLedger,phoneCues,phoneMuted}=require('./phone-sound.ts')
const start=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(start+ms).toISOString()
function game(){
  const q={id:crypto.randomUUID(),number:1,opensAt:at(0),closesAt:at(15000),selected:null,correct:null}
  return {status:'ok',eventId:crypto.randomUUID(),serverNow:at(0),question:q,room:{phase:'live',question:q,startsAt:at(-4000),facts:[],sound:true}}
}
test('phone ticks only the current open second, with a slightly higher last five seconds and no backlog',()=>{
  const data=game(),ledger=new PhoneCueLedger(),played=[]
  for(const ms of [0,1,99,999,1000,1001,4000,4001,9999,10000,10001,14000,14999,15000]) {
    for(const cue of phoneCues(data,start+ms,null,false))if(ledger.take(cue.key))played.push(cue)
  }
  assert.deepEqual(played.map(c=>c.kind),['tick','tick','tick','tick','urgent','urgent'])
  assert.equal(phoneCues(data,start-1,null,false).length,0)
  assert.equal(phoneCues(data,start+15000,null,false).length,0)
  assert.equal(phoneCues(data,start+14950,null,false,100).length,0,'the conservative phone deadline includes round-trip time')
  assert.equal(phoneCues(data,start+4000,0,false).length,0,'an answer stops ticks')
  assert.equal(phoneCues(data,start+4000,null,true).length,0,'the answer tap stops ticks before its receipt')
  assert.equal(phoneCues(null,start,null,false).length,0)
  assert.equal(phoneCues({status:'join'},start,null,false).length,0)
})
test('marked right, wrong and missing answers sound once; late polls, early close and the next round stay distinct',()=>{
  const data=game(),ledger=new PhoneCueLedger()
  data.question.correct=1;data.question.closesAt=at(6000)
  assert.deepEqual(phoneCues(data,start+6000,1,false),[],'a local clock cannot reveal an answer')
  data.serverNow=at(6000)
  for(const [selected,kind]of [[1,'right'],[0,'not-right'],[null,'not-right']])assert.equal(phoneCues(data,start+6000,selected,false)[0].kind,kind)
  let cue=phoneCues(data,start+6000,1,false)[0]
  assert.equal(ledger.take(cue.key),true);assert.equal(ledger.take(cue.key),false)
  data.question.id=crypto.randomUUID();cue=phoneCues(data,start+6000,1,false)[0];assert.equal(ledger.take(cue.key),true)
  data.question.number=2;data.room.facts=[{kind:null,text:'A fact'}]
  assert.deepEqual(phoneCues(data,start+12000,1,false),[],'no stale result on a facts screen')
  for(const phase of ['ended','off','lobby']){data.room.phase=phase;assert.deepEqual(phoneCues(data,start+6000,1,false),[])}
})
test('phone mute storage only accepts a boolean and tolerates malformed or blocked storage',()=>{
  for(const raw of ['true','false','null','"true"','1','{}','broken'])assert.equal(phoneMuted({getItem:()=>raw}),raw==='true',raw)
  assert.equal(phoneMuted(null),false)
  assert.equal(phoneMuted({getItem(){throw Error('blocked')}}),false)
})
test('muted and locked cues are discarded, ledger stays bounded and reopening a question uses a new key',()=>{
  const ledger=new PhoneCueLedger(),data=game()
  const cue=phoneCues(data,start,null,false)[0]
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
const CHECK=50
function input(data,extra={}){return {data,sentAt:1000,receivedAt:1000,selected:null,choosing:false,muted:false,hidden:false,...extra}}
test('a whole question on the phone clock: fifteen ticks within one check of each second, the last five higher, then one mark',()=>{
  for(const latency of [0,120]) {
    const data=game(),ledger=new PhoneCueLedger(),heard=[],value=input(data,{sentAt:1000-latency})
    // Checks start at an awkward offset, as on a real phone, so each tick lands up to one check after its second begins.
    for(let ms=17;ms<16000;ms+=CHECK) for(const cue of audibleCues(value,1000+ms,ledger)) heard.push({ms,kind:cue.kind})
    assert.deepEqual(heard.map(c=>c.kind),[...Array(10).fill('tick'),...Array(5).fill('urgent')],`latency ${latency}`)
    assert.equal(heard[0].ms,17,'the first second sounds at the first check')
    // Each later second starts one second on, early by the round trip, exactly as the phone's own timer counts it.
    heard.slice(1).forEach(({ms},index)=>{const due=(index+1)*1000-latency;assert.ok(ms>=due&&ms<due+CHECK,`latency ${latency}: ${ms} for ${due}`)})
    // The reply at the close carries the mark; it sounds once, however many checks follow.
    const marked=structuredClone(data);marked.serverNow=at(15180);marked.question.correct=2;marked.room.question=marked.question
    const reply={...value,data:marked,sentAt:16100,receivedAt:16200},marks=[]
    for(let ms=16200;ms<22000;ms+=CHECK) marks.push(...audibleCues(reply,ms,ledger).map(c=>c.kind))
    assert.deepEqual(marks,['not-right'])
    assert.deepEqual(audibleCues({...reply,selected:2},16300,new PhoneCueLedger()).map(c=>c.kind),['right'])
  }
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
