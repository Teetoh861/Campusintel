const { test } = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const { randomBytes } = require('node:crypto')
const { QUIZ_NOTICE_NONE } = require('./contract.ts')

async function fixture(run) {
  const load=Module._load,fetch=global.fetch,cache=new Set(Object.keys(require.cache))
  const token=Array.from({length:3},()=>randomBytes(24).toString('base64url')).join('.')
  const f={ enabled:true,calls:[],reply:QUIZ_NOTICE_NONE,status:200 }
  f.cookie='sb-local-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:token})).toString('base64url')
  Module._load=function(name,...args){
    if(name==='@/lib/auth/config')return {isStudentAuthEnabled:()=>f.enabled,getSupabaseConfig:()=>({url:'http://local.invalid',key:'public-local-test'})}
    return load.call(this,name,...args)
  }
  global.fetch=async(url,init)=>{f.calls.push({url,init});return Response.json(f.reply,{status:f.status})}
  try { await run({...f,get state(){return f},token,notice:require('./notice-server.ts').orientationNotice,GET:require('../../app/api/orientation/notice/route.ts').GET}) }
  finally {Module._load=load;global.fetch=fetch;for(const key of Object.keys(require.cache))if(!cache.has(key))delete require.cache[key]}
}

test('GET uses one cookie-token RPC, no Auth request, no event from the caller and no cache',()=>fixture(async f=>{
  const response=await f.GET(new Request('http://localhost/api/orientation/notice?event='+crypto.randomUUID(),{headers:{cookie:f.cookie}}))
  assert.equal(response.status,200);assert.deepEqual(await response.json(),QUIZ_NOTICE_NONE)
  assert.equal(response.headers.get('cache-control'),'private, no-store, max-age=0')
  assert.equal(f.calls.length,1);const call=f.calls[0]
  assert.equal(new URL(call.url).pathname,'/rest/v1/rpc/orientation_notice')
  assert.equal(call.init.headers.Authorization,'Bearer '+f.token);assert.equal(call.init.cache,'no-store');assert.equal(call.init.body,'{}')
}))

test('missing migration and disabled auth return a neutral entry; missing or invalid sessions never reach the RPC',()=>fixture(async f=>{
  f.state.status=404;f.state.reply={code:'PGRST202',details:'internal'}
  assert.deepEqual(await f.notice(f.cookie),{status:200,value:QUIZ_NOTICE_NONE})
  f.calls.length=0
  assert.equal((await f.notice(null)).status,401)
  assert.equal((await f.notice('ci-student-session-generation=invalid; '+f.cookie)).status,401)
  assert.equal(f.calls.length,0)
  f.state.enabled=false;assert.deepEqual(await f.notice(f.cookie),{status:200,value:QUIZ_NOTICE_NONE});assert.equal(f.calls.length,0)
}))

test('unexpected fields cannot cross the route; rate limits and auth refusals preserve their status',()=>fixture(async f=>{
  f.state.reply={...QUIZ_NOTICE_NONE,pin:'123456',players:[{name:'Someone else'}]}
  let response=await f.GET(new Request('http://localhost/api/orientation/notice',{headers:{cookie:f.cookie}}))
  assert.equal(response.status,503);assert.deepEqual(await response.json(),QUIZ_NOTICE_NONE)
  f.state.status=429;f.state.reply={message:'internal'}
  response=await f.GET(new Request('http://localhost/api/orientation/notice',{headers:{cookie:f.cookie}}))
  assert.equal(response.status,429);assert.equal(response.headers.get('retry-after'),'300');assert.deepEqual(await response.json(),QUIZ_NOTICE_NONE)
  for(const status of [401,403]){f.state.status=status;assert.equal((await f.notice(f.cookie)).status,401)}
}))
