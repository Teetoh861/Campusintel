const {test}=require('node:test'), assert=require('node:assert/strict')
const {CueLedger,stageCues}=require('./sound.ts')
const {roomSchema}=require('./contract.ts')
const start=Date.parse('2026-12-07T10:00:00Z'), at=ms=>new Date(start+ms).toISOString()
// Every poll brings a new room object, so each case builds its own. Question 1 opens as the start countdown ends.
function room(extra={}) {
  const {question,...rest}=extra, number=question?.number??1
  return roomSchema.parse({eventId:crypto.randomUUID(),title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:3,joiners:[],
    serverNow:at(0),startsAt:number===1?at(0):at(-600000),finalizedAt:null,bigScreen:false,sound:true,drawPending:false,
    question:question===null?null:{id:crypto.randomUUID(),number,prompt:'Which?',options:['First','Second'],opensAt:at(0),closesAt:at(15000),answered:0,players:3,
      correct:null,counts:null,right:null,fastest:null,closedEarly:false,...question},
    top:[],facts:[],moments:[],podium:[],departments:[],winners:[],...rest})
}
const tail=cue=>cue.key.split(':').slice(-2).join(':')
test('each sound cue is consumed once across polls, reconnects and a new ledger on reload',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}
  const ledger=new CueLedger(storage), value=room(), cues=stageCues(value,start)
  assert.deepEqual(cues.map(cue=>cue.kind),['open','tick'])
  for(const cue of cues) { assert.equal(ledger.take(cue.key),true);assert.equal(ledger.take(cue.key),false) }
  const reloaded=new CueLedger(storage)
  for(const cue of stageCues(value,start+10)) assert.equal(reloaded.take(cue.key),false)
  assert.deepEqual(stageCues(value,start+10000).map(cue=>cue.kind),['open','urgent'])
  const late=stageCues(value,start+12000)
  assert.equal(late.filter(cue=>reloaded.take(cue.key)).length,1,'only the current tick, never a burst of missed ticks')
})
test('question 1 has no Get ready cue: the start countdown runs 10 to 1 and the question opens; from question 2 Get ready counts 5 to 1',()=>{
  for(const first of [room(),room({question:null})]) {
    const keys=[]
    for(let ms=-10000;ms<0;ms+=250) for(const cue of stageCues(first,start+ms)) { assert.equal(cue.kind,'countdown');keys.push(tail(cue)) }
    assert.deepEqual([...new Set(keys)],Array.from({length:10},(_,i)=>'start:'+(10-i)))
  }
  assert.deepEqual(stageCues(room(),start).map(cue=>cue.kind),['open','tick'])
  const second=room({question:{number:2,opensAt:at(5000),closesAt:at(20000)}}), keys=[]
  for(let ms=0;ms<5000;ms+=250) for(const cue of stageCues(second,start+ms)) { assert.equal(cue.kind,'countdown');keys.push(tail(cue)) }
  assert.deepEqual([...new Set(keys)],['ready:5','ready:4','ready:3','ready:2','ready:1'])
  assert.deepEqual(stageCues(second,start+5000).map(cue=>cue.kind),['open','tick'])
})
test('sound stage keys cover early finish, the answer, the page after it and the three podium places',()=>{
  const early=room({question:{correct:0,closedEarly:true,closesAt:at(6000)}})
  for(const ms of [6000,8999]) assert.deepEqual(stageCues(early,start+ms).map(cue=>cue.kind),['everyone','reveal'])
  assert.deepEqual(stageCues(room({question:{correct:1}}),start+15000).map(cue=>cue.kind),['time-up','reveal'])
  for(let number=1;number<=15;number++) {
    const value=room({question:{number,correct:0,closedEarly:true,closesAt:at(6000)},facts:[{kind:null,text:'A fact'}]})
    // With no page after the question the answer stays, with the same keys, so the ledger plays nothing more.
    const page=[2,5,8,10,12,15].includes(number)
    assert.deepEqual(stageCues(value,start+9000).map(cue=>cue.kind),page?['swoosh']:['everyone','reveal'],`question ${number}`)
    if(!page) assert.deepEqual(stageCues(value,start+9000),stageCues(value,start+6000),`question ${number} keys`)
  }
  const finale=room({question:{number:15,correct:0},phase:'ended',finalizedAt:at(0)})
  for(const [ms,cue]of [[0,'podium-3'],[4000,'podium-2'],[8000,'podium-1']]) assert.deepEqual(stageCues(finale,start+ms).map(c=>c.kind),[cue])
  for(const ms of [12000,25000]) assert.deepEqual(stageCues(finale,start+ms),[],'departments and prize winners have no cue')
})
test('resetting a practice event starts a new countdown without replaying cues on reconnect',()=>{
  const ledger=new CueLedger(null), eventId=crypto.randomUUID()
  const value=room({eventId,kind:'practice',question:null,startsAt:at(10000)})
  const first=stageCues(value,start)[0]
  assert.equal(first.kind,'countdown');assert.equal(ledger.take(first.key),true)
  assert.equal(ledger.take(stageCues(value,start+10)[0].key),false)
  const reset=room({eventId,kind:'practice',question:null,startsAt:at(70000)})
  const restarted=stageCues(reset,start+60000)[0]
  assert.equal(restarted.kind,'countdown');assert.notEqual(restarted.key,first.key)
  assert.equal(ledger.take(restarted.key),true)
  assert.equal(ledger.take(stageCues(reset,start+60010)[0].key),false)
})
test('malformed or unavailable sound-key storage falls back to bounded memory',()=>{
  for(const raw of ['not-json','{}','[12]','[]']) {
    const ledger=new CueLedger({getItem:()=>raw,setItem(){throw Error('unavailable')}})
    assert.equal(ledger.take('new-stage'),true);assert.equal(ledger.take('new-stage'),false)
  }
  const ledger=new CueLedger(null); for(let i=0;i<600;i++) assert.equal(ledger.take('stage-'+i),true)
})
