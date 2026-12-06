const { test } = require('node:test')
const assert = require('node:assert/strict')
const { startQuizNoticePoll } = require('./notice-poll.ts')
const { QuizRequestError } = require('./client.ts')
const { QUIZ_NOTICE_NONE, quizNoticeSchema } = require('./contract.ts')
const open = { status:'open',eventId:crypto.randomUUID(),title:'Orientation quiz',recheckAfter:20,staff:null }
const flush = () => new Promise(resolve => setImmediate(resolve))

function fixture(initialHidden = false) {
  const f = { hidden:initialHidden,calls:[],values:[],timers:new Map(),next:0,resume:null }
  f.stop = startQuizNoticePoll(value => f.values.push(value),{
    hidden:() => f.hidden,
    schedule:(run,delay) => { const id=++f.next;f.timers.set(id,{ run,delay });return id },
    cancel:id => f.timers.delete(id),
    listen:resume => { f.resume=resume;return () => { f.resume=null } },
    request:signal => new Promise((resolve,reject) => f.calls.push({ signal,resolve,reject })),
  })
  f.nextTick = () => { const [id,timer]=[...f.timers.entries()][0];f.timers.delete(id);timer.run() }
  return f
}

test('one immediate request and one recheck at the server hint; focus and online cannot overlap it',async () => {
  const f=fixture()
  assert.equal(f.calls.length,1)
  f.resume();f.resume();assert.equal(f.calls.length,1)
  f.calls[0].resolve(open);await flush()
  assert.deepEqual(f.values,[open]);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].delay,20_000)
  f.nextTick();assert.equal(f.calls.length,2)
  f.calls[1].resolve(QUIZ_NOTICE_NONE);await flush()
  assert.equal([...f.timers.values()][0].delay,300_000)
  f.stop();assert.equal(f.timers.size,0);assert.equal(f.resume,null)
})

test('a hidden page does not request; hiding aborts a request and resuming starts only one fresh check',async () => {
  const f=fixture(true)
  assert.equal(f.calls.length,0)
  f.hidden=false;f.resume();assert.equal(f.calls.length,1)
  f.hidden=true;f.resume();assert.equal(f.calls[0].signal.aborted,true)
  f.hidden=false;f.resume();assert.equal(f.calls.length,2)
  // An aborted response cannot replace the fresh response or create another timer.
  f.calls[0].resolve(open);await flush();assert.equal(f.values.length,0);assert.equal(f.timers.size,0)
  f.calls[1].resolve(open);await flush();assert.equal(f.timers.size,1)
  f.hidden=true;f.resume();assert.equal(f.timers.size,0)
  f.stop()
})

test('signed-out responses stop quietly; failures and rate limits clear the entry and back off',async () => {
  for (const status of [401,429,503]) {
    const f=fixture();f.calls[0].reject(new QuizRequestError(status===401,'Refused',status));await flush()
    assert.deepEqual(f.values,[null])
    assert.equal(f.timers.size,status===401?0:1)
    if(status!==401) assert.equal([...f.timers.values()][0].delay,300_000)
    f.stop()
  }
})

test('the discovery contract rejects game data, practice markers, PINs, codes and arbitrary hints',() => {
  assert.ok(quizNoticeSchema.safeParse(open).success)
  for(const extra of [{ pin:'123456' },{ claimCode:'K7P3XM' },{ players:[] },{ kind:'practice' },{ recheckAfter:1 },{ phase:'draft' }]) {
    assert.equal(quizNoticeSchema.safeParse({...open,...extra}).success,false)
  }
})
