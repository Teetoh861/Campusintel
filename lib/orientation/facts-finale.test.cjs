const {test}=require('node:test'),assert=require('node:assert/strict')
const {roomSchema,hostStateSchema,screenStateSchema,gameStatSchema,DEPARTMENTS_ENABLED}=require('./contract.ts')
const {statsFact,eventStage}=require('./event-flow.ts')
const {FACT_HEADINGS,factHeading}=require('./facts.ts')
const {mcLine}=require('./mc-line.ts')
const t=Date.parse('2026-12-07T10:00:00Z'),at=ms=>new Date(t+ms).toISOString()
function room(extra={}) {
  return {eventId:crypto.randomUUID(),title:'Orientation quiz',kind:'official',phase:'live',pin:'123456',joined:287,joiners:[],
    serverNow:at(18000),startsAt:at(0),finalizedAt:null,bigScreen:false,sound:true,drawPending:false,
    question:{id:crypto.randomUUID(),number:1,prompt:'Which option?',options:['First','Second'],opensAt:at(0),closesAt:at(15000),
      answered:287,players:287,correct:0,counts:[180,107],right:180,fastest:null,closedEarly:false},
    top:[],facts:[],moments:[],podium:[],departments:[],winners:[],...extra}
}

test('new and unknown fact kinds survive room, host and screen parsing verbatim; unknown kinds have no heading',()=>{
  for(const kind of ['new_leader','only_one','clean_sweep','popular_wrong','future_fact','__proto__','constructor','toString']) {
    const fact={kind,text:'The database supplies this wording.'},value=room({facts:[fact]})
    for(const parsed of [roomSchema.parse(value),hostStateSchema.parse({status:'ok',events:[],room:value}).room,
      screenStateSchema.parse({status:'ok',operator:false,room:value}).room]) {
      assert.deepEqual(parsed.facts,[fact],kind)
      assert.deepEqual(statsFact(parsed),fact,kind)
      assert.equal(eventStage(parsed,t+18000),'stats',kind)
    }
    if(!Object.hasOwn(FACT_HEADINGS,kind)) {
      assert.equal(factHeading(fact,1),null,kind)
      assert.equal(mcLine(value,t+18000,''),fact.text,kind)
    }
  }
  const legacy=roomSchema.parse(room({facts:['Legacy wording']}))
  assert.deepEqual(legacy.facts,[{kind:null,text:'Legacy wording'}])
  assert.equal(factHeading(legacy.facts[0],1),null)
})

test('one department switch suppresses old department facts, including one ahead of an eligible fact',()=>{
  assert.equal(DEPARTMENTS_ENABLED,false)
  const department={kind:'department',text:'This department must stay hidden.'}
  assert.equal(statsFact(roomSchema.parse(room({facts:[department]}))),null)
  assert.equal(mcLine(room({facts:[department]}),t+18000,''),'62% got it right.')
  const next={kind:'perfect',text:'Two players have every answer right.'}
  assert.deepEqual(statsFact(room({facts:[department,next]})),next)
})

test('every known fact has two or three distinct short headings, picked only by question number',()=>{
  assert.deepEqual(Object.keys(FACT_HEADINGS).sort(),[
    'department','toughest','perfect','close','climber','streak','fastest','trend_up','trend_down','stakes',
    'new_leader','only_one','clean_sweep','popular_wrong',
  ].sort())
  for(const [kind,headings]of Object.entries(FACT_HEADINGS)) {
    assert.ok(headings.length>=2&&headings.length<=3,kind)
    assert.equal(new Set(headings).size,headings.length,kind)
    for(const heading of headings) {
      assert.ok(heading.length<=30,`${kind}: ${heading}`)
      assert.doesNotMatch(heading,/\p{Extended_Pictographic}/u)
    }
    const selected=new Set()
    for(let number=1;number<=15;number++) {
      const first=factHeading({kind,text:'First reply'},number)
      assert.ok(headings.includes(first),kind)
      assert.equal(factHeading({kind,text:'A later reply'},number),first,`${kind}, question ${number}`)
      selected.add(first)
    }
    assert.equal(selected.size,headings.length,kind)
  }
})

test('all nine finale stat shapes accept their agreed public fields and bounds',()=>{
  const good=[
    {kind:'toughest',number:1,percentage:0},{kind:'toughest',number:15,percentage:100},
    {kind:'fastest',name:'Ada Okafor',number:1,seconds:0},{kind:'fastest',name:'Ada Okafor',number:15,seconds:1.2},
    {kind:'streak',name:'Tobi A.',streak:1},{kind:'perfect',count:1},
    {kind:'easiest',number:1,percentage:0},{kind:'easiest',number:15,percentage:100},
    {kind:'climb',name:'Amara Okafor',places:1},{kind:'close_finish',gap:0},{kind:'close_finish',gap:1},
    {kind:'quickest',name:'Bola A.',seconds:0},{kind:'quickest',name:'Bola A.',seconds:14.1},
    {kind:'quickest',name:'Bola A.',seconds:23},{kind:'answers',count:1},{kind:'answers',count:4305},
  ]
  for(const stat of good) {
    assert.deepEqual(gameStatSchema.parse(stat),stat)
    assert.deepEqual(roomSchema.parse(room({gameStats:[stat]})).gameStats,[stat])
    assert.equal(gameStatSchema.safeParse({...stat,playerId:crypto.randomUUID()}).success,false,'extra fields are private')
    for(const key of Object.keys(stat)) {
      const missing={...stat};delete missing[key]
      assert.equal(gameStatSchema.safeParse(missing).success,false,`${stat.kind} needs ${key}`)
    }
  }
})

test('misshapen finale stats are dropped without losing the room or the valid stats after them',()=>{
  const good={kind:'answers',count:4305}
  const bad=[
    null,'broken',{kind:'future_stat'},{kind:'easiest',number:1,percentage:99,accountId:'private'},
    ...[0,16,1.5,'1'].map(number=>({kind:'easiest',number,percentage:100})),
    ...[-1,101,99.5,'100'].map(percentage=>({kind:'easiest',number:1,percentage})),
    ...[0,-1,1.5,'2'].flatMap(count=>[{kind:'answers',count},{kind:'perfect',count},
      {kind:'climb',name:'Amara',places:count},{kind:'streak',name:'Amara',streak:count}]),
    ...[-1,0.5,'0'].map(gap=>({kind:'close_finish',gap})),
    ...[-0.1,1.23,Infinity,NaN,'1.2'].flatMap(seconds=>[
      {kind:'quickest',name:'Bola',seconds},{kind:'fastest',name:'Bola',number:1,seconds},
    ]),
  ]
  for(const stat of bad) {
    assert.equal(gameStatSchema.safeParse(stat).success,false,JSON.stringify(stat))
    const parsed=roomSchema.parse(room({gameStats:[stat,good]}))
    assert.deepEqual(parsed.gameStats,[good],JSON.stringify(stat))
  }
})
