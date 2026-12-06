const {test}=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),path=require('node:path')
const start=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(start+ms).toISOString()
const HOOK=path.join(__dirname,'usePhoneSound.ts'),UNLOCKS=['touchend','pointerup','click','keydown']
// Every reply is a new object with one server time for the player state and its room. Question 1 opens as the countdown ends.
function playing(number=1,{serverNow,correct=null}={}){
  const opens=(number-1)*30000, now=serverNow??at(opens)
  const q={id:'q-'+number,number,prompt:'Which?',options:['A','B','C','D'],opensAt:at(opens),closesAt:at(opens+15000),selected:null,correct}
  return {status:'ok',eventId:'event-1',serverNow:now,question:q,room:{phase:'live',serverNow:now,question:q,startsAt:at(0),finalizedAt:null,facts:[],sound:true}}
}
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,i)=>Object.is(value,b[i]))
/** A small React stand-in: hooks keep slots in call order, effects run after each render, a changed state renders again. */
function world(stored=null){
  const w={slots:[],pending:[],cursor:0,dirty:false,setStates:0,clock:1000,hidden:false,listeners:[],timeouts:[],contexts:[],
    store:stored===null?{}:{'orientation-phone-muted':stored}}
  w.react={
    useState(initial){const i=w.cursor++;w.slots[i]??={value:initial};const slot=w.slots[i]
      return [slot.value,value=>{w.setStates++;const next=typeof value==='function'?value(slot.value):value;if(!Object.is(next,slot.value)){slot.value=next;w.dirty=true}}]},
    useRef(initial){const i=w.cursor++;w.slots[i]??={current:initial};return w.slots[i]},
    useCallback(fn,deps){const i=w.cursor++;if(!w.slots[i]||!same(w.slots[i].deps,deps))w.slots[i]={fn,deps};return w.slots[i].fn},
    useEffect(fn,deps){const i=w.cursor++,slot=w.slots[i];if(!slot||!same(slot.deps,deps)){w.pending.push({i,fn});w.slots[i]={deps,cleanup:slot?.cleanup,effect:true}}},
  }
  class Context {
    constructor(){Object.assign(this,{state:'suspended',sampleRate:48000,currentTime:0,destination:{},tones:[],silent:0,closed:false});w.contexts.push(this)}
    createBuffer(channels,length,rate){return {channels,length,rate}}
    createBufferSource(){const context=this;return {connect(){},disconnect(){},start(){context.silent++}}}
    createOscillator(){const context=this,tone={};return Object.assign(tone,{frequency:{setValueAtTime(hz){if(tone.hz===undefined){tone.hz=hz;context.tones.push(hz)}},exponentialRampToValueAtTime(){}},
      connect(){},disconnect(){},start(){},stop(){}})}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}}}
    resume(){this.state='running';return Promise.resolve()}
    close(){this.closed=true;this.state='closed';return Promise.resolve()}
  }
  w.globals={
    document:{get hidden(){return w.hidden},addEventListener(name,fn,options){w.listeners.push({name,fn,options})},
      removeEventListener(name,fn,options){const i=w.listeners.findIndex(l=>l.name===name&&l.fn===fn&&Boolean(l.options?.capture)===Boolean(options?.capture));if(i>=0)w.listeners.splice(i,1)}},
    localStorage:{getItem(key){return key in w.store?w.store[key]:null},setItem(key,value){w.store[key]=String(value)}},
    AudioContext:Context,
    setTimeout(fn,ms){const timer={fn,ms,at:w.clock+Math.max(0,ms),cleared:false,fired:false};w.timeouts.push(timer);return timer},
    clearTimeout(timer){if(timer)timer.cleared=true},
    performance:{now:()=>w.clock},
  }
  w.dispatch=name=>{for(const listener of w.listeners.filter(l=>l.name===name))listener.fn({type:name})}
  w.running=()=>w.timeouts.filter(timer=>!timer.cleared&&!timer.fired)
  // Fire each pending timeout due by `to`, in order, on the stand-in clock; a fired check may set the next one.
  w.advance=(from,to)=>{
    w.clock=Math.max(w.clock,from)
    for(;;){const next=w.running().filter(timer=>timer.at<=to).sort((a,b)=>a.at-b.at)[0];if(!next)break;w.clock=Math.max(w.clock,next.at);next.fired=true;next.fn()}
    w.clock=to
  }
  return w
}
/** Install the stand-ins only for the synchronous body of one test, then restore every global. */
function withHook(w,run){
  const saved=Object.fromEntries(Object.keys(w.globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),load=Module._load
  for(const [key,value] of Object.entries(w.globals)) Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  Module._load=function(name,...args){return name==='react'?w.react:load.call(this,name,...args)}
  delete require.cache[HOOK]
  function restore() {
    Module._load=load;delete require.cache[HOOK]
    for(const [key,descriptor] of Object.entries(saved)) if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]
  }
  try {
    const {usePhoneSound}=require(HOOK),{questionSample,updateQuestionClock}=require('../../lib/orientation/question-clock.ts')
    const flush=()=>{for(const {i,fn} of w.pending.splice(0)){w.slots[i].cleanup?.();w.slots[i].cleanup=fn()}}
    // As OrientationPhone does: one clock per question from each reply, gone when a reply has no measured exchange.
    let clock=null
    const own=(data,sentAt,receivedAt)=>{
      if(receivedAt===null) return clock=null
      const sample=data?.status==='ok'?questionSample(data.room,sentAt,receivedAt):null
      if(sample) clock=updateQuestionClock(clock,sample,w.clock)
      return clock
    }
    const render=(data,sentAt,receivedAt,selected,choosing)=>{
      const value=own(data,sentAt,receivedAt)
      let result,rounds=0;do{w.dirty=false;w.cursor=0;result=usePhoneSound(data,receivedAt,value,selected,choosing);flush()}while(w.dirty&&++rounds<5);return result
    }
    const unmount=()=>{for(const slot of w.slots) if(slot?.effect&&typeof slot.cleanup==='function'){slot.cleanup();slot.cleanup=undefined}}
    const result=run({render,unmount})
    if(result?.then)return result.finally(restore)
    restore()
  } catch(error) {restore();throw error}
}
test('before joining nothing listens; the Join tap unlocks one context with a silent frame; a joined phone hears only real taps',()=>{
  const w=world()
  withHook(w,({render})=>{
    let sound=render(null,null,null,null,false)
    assert.equal(sound.available,false);assert.equal(sound.muted,false)
    assert.equal(w.listeners.length,0);assert.equal(w.timeouts.length,0)
    sound.unlock();sound.unlock()
    assert.equal(w.contexts.length,1);assert.equal(w.contexts[0].state,'running');assert.equal(w.contexts[0].silent,1)
    const lobby=playing();lobby.phase=lobby.room.phase='lobby';lobby.question=null;lobby.room.question=null
    sound=render(lobby,1000,1000,null,false)
    assert.equal(sound.available,true)
    assert.deepEqual(w.listeners.filter(l=>l.name!=='visibilitychange').map(l=>l.name).sort(),[...UNLOCKS].sort())
    for(const listener of w.listeners.filter(l=>l.name!=='visibilitychange')) assert.deepEqual(listener.options,{capture:true,passive:true},listener.name)
    assert.equal(w.listeners.some(l=>['pointerdown','touchstart'].includes(l.name)),false,'a touch pointerdown or touchstart cannot unlock audio')
    assert.equal(w.running().length,0,'the lobby has no sound clock: nothing can sound until a question opens')
    assert.equal(w.contexts.length,1);assert.deepEqual(w.contexts[0].tones,[],'the lobby is silent')
  })
})
test('a whole question through the hook: fifteen soft ticks, the last five higher, one mark, and no re-render from the sound clock',()=>{
  const w=world()
  withHook(w,({render})=>{
    render(null,null,null,null,false).unlock()
    const data=playing(),tones=w.contexts[0].tones
    render(data,1000,1000,null,false)
    assert.deepEqual(tones,[740],'the open question ticks its first second at once')
    assert.deepEqual(w.running().map(timer=>timer.ms),[1001],'one timeout, set for the next second')
    const before=w.setStates
    // The last wake is at the close itself; with no mark yet nothing follows it.
    w.advance(1000,16100)
    assert.deepEqual(tones,[...Array(10).fill(740),...Array(5).fill(880)])
    assert.equal(w.setStates,before,'sound checks never set state, so the game is not re-rendered by them')
    assert.ok(w.timeouts.length<=18,`${w.timeouts.length} timeouts for one question`)
    assert.equal(w.running().length,0,'with no mark yet the phone sleeps until the next reply')
    const marked=playing(1,{serverNow:at(15200),correct:2})
    w.clock=16300;render(marked,16100,16300,null,false)
    assert.deepEqual(tones.slice(15),[392,330],'no answer: the not-right tone, once')
    w.advance(16300,24000);assert.equal(tones.length,17);assert.equal(w.running().length,0)
    const next=playing(2);w.clock=40000;render(next,40000,40000,null,false);assert.deepEqual(tones.slice(17),[740])
    render(next,40000,40000,null,true);w.advance(40000,42000);assert.equal(tones.length,18,'the answer tap stops the ticks')
    render(next,40000,40000,1,false);w.advance(42000,54000);assert.equal(tones.length,18,'the receipt keeps them stopped')
    const right=playing(2,{serverNow:at(45000),correct:1})
    w.clock=55100;render(right,55000,55100,1,false);assert.deepEqual(tones.slice(18),[660,880],'a right answer has its own tone')
  })
})
test('after a reload the first real tap unlocks; cues before it pass silently and never replay',()=>{
  const w=world()
  withHook(w,({render})=>{
    render(playing(),1000,1000,null,false)
    w.advance(1000,1500)
    assert.equal(w.contexts.length,0,'no audio before a tap')
    w.dispatch('touchend')
    assert.equal(w.contexts.length,1);assert.equal(w.contexts[0].state,'running');assert.equal(w.contexts[0].silent,1)
    w.advance(1550,1950);assert.deepEqual(w.contexts[0].tones,[],'the second that passed in silence is not replayed')
    w.advance(2000,2001);assert.deepEqual(w.contexts[0].tones,[740])
    w.dispatch('click');w.dispatch('pointerup');assert.equal(w.contexts.length,1,'later taps reuse the same context')
  })
})
test('the device remembers its mute; the operator switch, a hidden page and the finished game each silence the phone',()=>{
  const w=world('true')
  withHook(w,({render})=>{
    let data=playing(),sound=render(data,1000,1000,null,false)
    assert.equal(sound.muted,true,'a stored mute survives the reload');assert.equal(sound.available,true)
    w.dispatch('touchend');const tones=w.contexts[0].tones
    w.advance(1000,3500);assert.deepEqual(tones,[])
    sound.toggle();sound=render(data,1000,1000,null,false)
    assert.equal(sound.muted,false);assert.equal(w.store['orientation-phone-muted'],'false');assert.deepEqual(tones,[],'unmuting never replays')
    w.advance(4000,4001);assert.deepEqual(tones,[740])
    sound.toggle();sound=render(data,1000,1000,null,false);assert.equal(sound.muted,true);assert.equal(w.store['orientation-phone-muted'],'true')
    w.advance(5000,5001);assert.equal(tones.length,1,'muted at once')
    sound.toggle();sound=render(data,1000,1000,null,false)
    data=playing();data.room.sound=false
    sound=render(data,1000,1000,null,false);assert.equal(sound.available,false,'no button while the operator has Sound off')
    w.advance(6000,7500);assert.equal(tones.length,1)
    data=playing();sound=render(data,1000,1000,null,false);assert.equal(sound.available,true)
    w.advance(7550,7950);assert.equal(tones.length,1,'switching Sound back on never replays');w.advance(8000,8001);assert.equal(tones.length,2)
    w.hidden=true;w.dispatch('visibilitychange');w.advance(9000,9001);assert.equal(tones.length,2,'a hidden page is silent')
    // The clock started at 1000, so 10000 is second 6 and 11000 is second 5, the first of the higher last five.
    w.hidden=false;w.dispatch('visibilitychange');w.advance(9050,9950);assert.equal(tones.length,2,'showing the page never replays')
    w.advance(10000,11001);assert.deepEqual(tones.slice(2),[740,880])
    for(const phase of ['ended','off']) {
      const done=playing();done.phase=done.room.phase=phase
      sound=render(done,1000,1000,null,false);assert.equal(sound.available,false,phase)
      assert.equal(w.listeners.length,0,`${phase}: no listeners`);assert.equal(w.running().length,0,`${phase}: no sound clock`)
    }
  })
})
test('unmounting removes every listener, stops the sound clock and closes the context',()=>{
  const w=world()
  withHook(w,({render,unmount})=>{
    render(playing(),1000,1000,null,false);w.dispatch('touchend')
    assert.ok(w.listeners.length>0);assert.equal(w.running().length,1)
    unmount()
    assert.equal(w.listeners.length,0);assert.equal(w.running().length,0);assert.equal(w.contexts[0].closed,true)
  })
})

test('Test sound unlocks, stores unmute and plays exactly one right cue only in an audible lobby',async()=>{
  const w=world('true')
  await withHook(w,async({render})=>{
    const lobby=playing();lobby.phase=lobby.room.phase='lobby';lobby.question=lobby.room.question=null
    let sound=render(lobby,1000,1000,null,false)
    assert.equal(w.contexts.length,0);assert.equal(sound.muted,true)
    await sound.test();sound=render(lobby,1000,1000,null,false)
    assert.equal(sound.muted,false);assert.equal(w.store['orientation-phone-muted'],'false')
    assert.equal(w.contexts[0].silent,1);assert.deepEqual(w.contexts[0].tones,[660,880])
    w.advance(1000,3000);assert.deepEqual(w.contexts[0].tones,[660,880],'one cue, no repeats from the clock')
    const silent=structuredClone(lobby);silent.room.sound=false
    sound=render(silent,1000,1000,null,false);await sound.test();assert.deepEqual(w.contexts[0].tones,[660,880])
    sound=render(playing(),1000,1000,1,false);await sound.test();assert.deepEqual(w.contexts[0].tones,[660,880],'no test outside the lobby')
  })
})
