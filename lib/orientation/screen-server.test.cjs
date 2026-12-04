const {test}=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module')
const {AUTH_CONTINUITY_HEADER}=require('../auth/constants.ts')
test('presentation commands return only status, preserve continuity and reject player actions',async()=>{
  const load=Module._load,cache=new Set(Object.keys(require.cache)),calls=[]
  const state={error:null,value:{status:'ok',claimCode:'must-not-reach-presentation',staff:[{email:'private@example.test'}]}}
  Module._load=function(name,...args){
    if(name==='@/lib/auth/config'||(name==='./config'&&args[0]?.filename===require.resolve('../auth/request.ts')))return {isStudentAuthEnabled:()=>true,isTrustedAuthOrigin:value=>value==='http://127.0.0.1:3187',getAuthOrigin:()=> 'http://127.0.0.1:3187'}
    if(name==='@/lib/auth/mutation-context')return {getAuthenticatedMutationContext:async(carrier,token)=>{
      assert.equal(token,'rendered-session')
      return {status:'ready',context:{client:{rpc:async(...input)=>{calls.push(input);return {data:state.value,error:state.error}}}}}
    }}
    return load.call(this,name,...args)
  }
  try{
    const {POST}=require('../../app/api/orientation/screen/route.ts')
    const eventId=crypto.randomUUID(),questionId=crypto.randomUUID()
    const request=body=>new Request('http://127.0.0.1:3187/api/orientation/screen',{method:'POST',headers:{origin:'http://127.0.0.1:3187','content-type':'application/json',[AUTH_CONTINUITY_HEADER]:'rendered-session'},body:JSON.stringify(body)})
    const response=await POST(request({action:'next',eventId,questionId}))
    assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'ok'})
    assert.deepEqual(calls,[['orientation_screen_command',{p_event:eventId,p_action:'next',p_question:questionId}]])
    assert.match(response.headers.get('cache-control'),/private, no-store/)
    for(const action of ['join','answer','collect','staff-add','rate']){
      const before=calls.length,result=await POST(request({action,eventId,questionId}))
      assert.equal(result.status,400);assert.equal(calls.length,before)
    }
    state.error={code:'42501'};assert.equal((await POST(request({action:'end',eventId,questionId}))).status,403)
  }finally{Module._load=load;for(const name of Object.keys(require.cache))if(!cache.has(name))delete require.cache[name]}
})
