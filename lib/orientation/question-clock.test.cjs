const {test}=require('node:test'),assert=require('node:assert/strict')
const {QUESTION_CLOCK_STEP_MS,phoneChangeAt,phoneStage,questionClockDue,questionOpen,questionRemaining,questionSample,updateQuestionClock}=require('./question-clock.ts')
const t=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(t+ms).toISOString()
// Question 2: Next at -3000 starts Get ready, the question opens at 0 and closes at 15000 (server times from t).
// Every reply is a new room object with its own server time.
function room(serverMs,{id='q-2',number=2,opens=0,closes=15000,correct=null,starts=-60000}={}){
  return {phase:'live',serverNow:at(serverMs),startsAt:at(starts),finalizedAt:null,drawPending:false,facts:[],
    question:{id,number,opensAt:at(opens),closesAt:at(closes),correct}}
}
// One reply: sent at `sent` on the phone's monotonic clock, stamped by the server at `server`, received at `received`.
const sample=(server,sent,received,extra)=>questionSample(room(server,extra),sent,received)

test('a new question takes its first reply\'s bounds: the close from the send, the open from the receipt',()=>{
  // Stamped at server -2000, sent at local 7900 and received at local 8500 (600 ms round trip).
  const clock=updateQuestionClock(null,sample(-2000,7900,8500),8500)
  assert.deepEqual(clock,{id:'q-2',open:8500+2000,close:7900+17000})
  // The next question starts again from its own first reply, whatever the last one knew.
  const next=updateQuestionClock(clock,sample(-2500,30000,30100,{id:'q-3',number:3}),30100)
  assert.deepEqual(next,{id:'q-3',open:30100+2500,close:30000+17500})
  assert.equal(questionSample(room(0),null,1000),null,'no measured exchange, no sample')
  assert.equal(questionSample(room(0),1000,null),null)
  assert.equal(questionSample(undefined,1000,1000),null)
  assert.equal(questionSample({...room(0),question:null},1000,1000),null)
})

test('before the open a better reply moves the close later or the open earlier by 250 ms or more, never back, and never after the open',()=>{
  const first=updateQuestionClock(null,sample(-2000,7000,7900),7900)          // open 9900, close 24000
  assert.equal(QUESTION_CLOCK_STEP_MS,250)
  // 249 ms better on both sides: too small to touch the countdown.
  assert.equal(updateQuestionClock(first,sample(-1000,8249,8651),8651),first)
  // Worse on both sides: the estimate never moves back.
  assert.equal(updateQuestionClock(first,sample(-1000,7900,9200),9200),first)
  // 250 ms better close only: the close moves, the open stays.
  assert.deepEqual(updateQuestionClock(first,sample(-1000,8250,8950),8950),{id:'q-2',open:9900,close:24250})
  // 400 ms better open only: the open moves, the close stays.
  assert.deepEqual(updateQuestionClock(first,sample(-1000,7950,8500),8500),{id:'q-2',open:9500,close:24000})
  // From the open on, both are fixed: even a much better reply changes nothing.
  assert.equal(updateQuestionClock(first,sample(-100,9850,9860),9900),first)
  assert.equal(updateQuestionClock(first,sample(500,10450,10460),10460),first)
})

test('a sample 300 ms better, arriving during Get ready, applies once',()=>{
  // Local time is server time + 10000: Next at local 7000, the true open at 10000 and the true close at 25000.
  // The first reply took 450 ms each way; the second, during Get ready, 150 ms each way: 300 ms better on each bound.
  const first=updateQuestionClock(null,sample(-2950,6600,7500),7500)
  assert.deepEqual(first,{id:'q-2',open:10450,close:24550})
  const better=sample(-1050,8800,9100)
  const once=updateQuestionClock(first,better,9100)
  assert.deepEqual(once,{id:'q-2',open:10150,close:24850})
  // The same reply seen again (a re-render), or another one as good, leaves the clock as it is.
  assert.equal(updateQuestionClock(once,better,9150),once)
  assert.equal(updateQuestionClock(once,sample(-850,9000,9300),9300),once)
  // A reply only 100 ms better again stays below the step.
  assert.equal(updateQuestionClock(once,sample(-550,9400,9500),9500),once)
  // After the open the clock is fixed for the question.
  assert.equal(updateQuestionClock(once,sample(310,10300,10320),10320),once)
})

test('in a simulation the close estimate never passes the true close and taps never open before the true open',()=>{
  // A small seeded generator keeps every run repeatable.
  const random=seed=>()=>{seed=(seed+0x6D2B79F5)|0;let x=Math.imul(seed^(seed>>>15),1|seed);x=(x+Math.imul(x^(x>>>7),61|x))^x;return ((x^(x>>>14))>>>0)/4294967296}
  for(let run=0;run<3000;run++) {
    const r=random(run+1),offset=Math.floor(r()*1e7)           // local = server + offset
    const trueOpen=offset,trueClose=offset+15000
    let clock=null,sent=offset-3000-Math.floor(r()*2000),replies=0
    const times=[]
    while(sent<trueClose+2000) {
      const latency=80+Math.floor(r()*821),up=Math.floor(latency*(0.05+0.9*r())),stamp=sent+up,received=sent+latency
      // Replies stamped before Next still carry the last question; only this question's replies are samples.
      if(stamp>=offset-3000) {
        clock=updateQuestionClock(clock,sample(stamp-offset,sent,received),received)
        replies++
        if(clock.close>trueClose) assert.fail(`run ${run}: close ${clock.close-offset} after the true close`)
        if(clock.open<trueOpen) assert.fail(`run ${run}: open ${clock.open-offset} before the true open`)
        times.push([received,clock])
      }
      sent=received+Math.floor(2000*(0.9+0.2*r()))
    }
    assert.ok(replies>=6,`run ${run}: ${replies} replies`)
    // Taps, checked every 10 ms against the clock the phone held at that moment.
    let opened=0
    for(let local=offset-3000,i=-1;local<trueClose+2000;local+=10) {
      while(i+1<times.length && times[i+1][0]<=local) i++
      const held=i<0?null:times[i][1],open=questionOpen(held,'q-2',local),left=questionRemaining(held,'q-2',local)
      if(open) opened++
      if(open && (local<trueOpen || local>=trueClose)) assert.fail(`run ${run}: taps open at ${local-offset}`)
      if(left>0 && local+left>trueClose) assert.fail(`run ${run}: the count outlasts the true close`)
    }
    assert.ok(opened>=1100,`run ${run}: taps open for only ${opened*10} ms`)
  }
})

test('the phone keeps an opened question on screen when a late reply still says Get ready, and counts on its own clock',()=>{
  // A reply stamped 100 ms before the open arrived at local 10750; the phone had opened at 10040.
  const clock={id:'q-2',open:10040,close:24900},late=room(-100)
  // The late reply alone would show Get ready until its own open (local 10850).
  assert.equal(phoneStage(late,t-100,null,10750),'ready')
  assert.equal(phoneStage(late,t-100,clock,10750),'answering')
  assert.equal(phoneStage(late,t-100,clock,null),'ready','with no measured exchange the reply decides')
  assert.equal(phoneStage(late,t-100,{...clock,id:'q-1'},10750),'ready','another question\'s clock changes nothing')
  assert.equal(phoneStage(room(-2000),t-2000,clock,8000),'ready','before this phone\'s open the Get ready stays')
  assert.equal(phoneStage(room(16000),t+16000,clock,26000),'answer','the close and everything after follow the reply')
  // Question 1 comes straight from the start count, which an opened question never goes back to either.
  assert.equal(phoneStage(room(-100,{number:1,starts:0}),t-100,null,10750),'start')
  assert.equal(phoneStage(room(-100,{number:1,starts:0}),t-100,clock,10750),'answering')
  // The count: nothing before this phone's open, then the clock's own seconds, never the reply's.
  assert.equal(questionRemaining(clock,'q-2',10039),null)
  assert.equal(questionRemaining(clock,'q-2',10040),14860)
  assert.equal(questionRemaining(clock,'q-2',30000),0)
  assert.equal(questionRemaining(clock,'q-3',12000),null)
  assert.equal(questionOpen(clock,'q-2',10039),false);assert.equal(questionOpen(clock,'q-2',10040),true)
  assert.equal(questionOpen(clock,'q-2',24899),true);assert.equal(questionOpen(clock,'q-2',24900),false)
  assert.equal(questionOpen(null,'q-2',12000),false);assert.equal(questionOpen(clock,'q-3',12000),false)
  assert.equal(questionClockDue(clock,9000),10040)
  assert.equal(questionClockDue(clock,10040),10900,'the next shown second')
  assert.equal(questionClockDue(clock,24900),null)
  assert.equal(questionClockDue(null,9000),null)
})

test('the phone wakes for its own open from Get ready, for each second of its own count, and for the reply\'s stage changes',()=>{
  // A reply stamped at server -2000 that arrived at local 8000; its clock opens at local 10000 and closes at 24700.
  const value=room(-2000),clock={id:'q-2',open:10000,close:24700},received=8000
  const server=local=>t+local-10000
  assert.equal(phoneChangeAt(value,server(8000),clock,received),server(9000),'the Get ready count still wakes each second')
  assert.equal(phoneChangeAt(value,server(9500),clock,received),server(10000))
  // The phone opened earlier than this reply says: it wakes at its own open, then at its own seconds.
  const early={...clock,open:9800}
  assert.equal(phoneChangeAt(value,server(9000),early,received),server(9800))
  assert.equal(phoneChangeAt(value,server(9800),early,received),server(10000),'the reply\'s own open is next; the count shows 15 s until 10700')
  assert.equal(phoneChangeAt(value,server(10000),early,received),server(10700))
  assert.equal(phoneChangeAt(value,server(10000),clock,received),server(10700))
  assert.equal(phoneChangeAt(value,server(24000),clock,received),server(24700))
  assert.equal(phoneChangeAt(value,server(24700),clock,received),server(25000),'after its own zero only the reply\'s close')
  assert.equal(phoneChangeAt(value,server(12000),null,received),server(25000),'without its clock the phone wakes only at the close')
  assert.equal(phoneChangeAt(value,server(12000),{...clock,id:'q-1'},received),server(25000))
})
