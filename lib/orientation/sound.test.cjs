const {test}=require('node:test'), assert=require('node:assert/strict')
const {CueLedger,stageCues}=require('./sound.ts')
const {roomSchema}=require('./contract.ts')
const start=Date.parse('2026-12-07T10:00:00Z'), at=ms=>new Date(start+ms).toISOString()
function room() { return roomSchema.parse({eventId:crypto.randomUUID(),title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:3,joiners:[],
  serverNow:at(0),startsAt:at(-4000),finalizedAt:null,bigScreen:false,sound:true,drawPending:false,
  question:{id:crypto.randomUUID(),number:1,prompt:'Which?',options:['First','Second'],opensAt:at(0),closesAt:at(15000),answered:0,players:3,correct:null,counts:null,right:null,fastest:null,closedEarly:false},
  top:[],facts:[],moments:[],podium:[],departments:[],winners:[]}) }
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
test('sound stage keys cover early finish, answer, cards and the three podium places',()=>{
  const value=room();value.question.correct=0;value.question.closedEarly=true;value.question.closesAt=at(6000)
  assert.deepEqual(stageCues(value,start+6000).map(cue=>cue.kind),['everyone','reveal'])
  value.question.number=2;value.facts=[{kind:null,text:'A fact'}];assert.deepEqual(stageCues(value,start+12000).map(cue=>cue.kind),['swoosh'])
  value.question.number=5;assert.deepEqual(stageCues(value,start+12000).map(cue=>cue.kind),['swoosh'])
  value.phase='ended';value.finalizedAt=at(0)
  for(const [ms,cue]of [[0,'podium-3'],[5000,'podium-2'],[10000,'podium-1']]) assert.deepEqual(stageCues(value,start+ms).map(c=>c.kind),[cue])
})
test('resetting a practice event starts a new countdown without replaying cues on reconnect',()=>{
  const value=room(),ledger=new CueLedger(null)
  value.kind='practice';value.question=null;value.startsAt=at(10000)
  const first=stageCues(value,start)[0]
  assert.equal(first.kind,'countdown');assert.equal(ledger.take(first.key),true)
  assert.equal(ledger.take(stageCues(value,start+10)[0].key),false)
  value.startsAt=at(70000)
  const restarted=stageCues(value,start+60000)[0]
  assert.equal(restarted.kind,'countdown');assert.notEqual(restarted.key,first.key)
  assert.equal(ledger.take(restarted.key),true)
  assert.equal(ledger.take(stageCues(value,start+60010)[0].key),false)
})
test('malformed or unavailable sound-key storage falls back to bounded memory',()=>{
  for(const raw of ['not-json','{}','[12]','[]']) {
    const ledger=new CueLedger({getItem:()=>raw,setItem(){throw Error('unavailable')}})
    assert.equal(ledger.take('new-stage'),true);assert.equal(ledger.take('new-stage'),false)
  }
  const ledger=new CueLedger(null); for(let i=0;i<600;i++) assert.equal(ledger.take('stage-'+i),true)
})
