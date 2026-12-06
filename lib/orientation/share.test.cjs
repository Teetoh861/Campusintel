const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {resultLines,resultImage,shareResult,SHARE_SIZES}=require('./share.ts')
const result={position:34,total:300,correct:9,winner:false}
async function canvasWorld(run) {
  const keys=['document','getComputedStyle','Image','Path2D','navigator','setTimeout'],saved=keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])
  const w={fonts:[],images:[],drawn:[],text:[],paths:[],downloads:[],shared:[],timers:[],canShare:false,error:null}
  const context={save(){},restore(){},translate(){},scale(){},fillRect(){},drawImage(image,...args){w.drawn.push([image.src,this.globalAlpha,...args])},fillText(text,...args){w.text.push([text,this.font,...args])},stroke(p){w.paths.push(p.d)}}
  const canvas={getContext:()=>context,toBlob(fn){fn(new Blob(['image'],{type:'image/png'}))}}
  const values={document:{body:{},fonts:{ready:Promise.resolve(),async load(font){w.fonts.push(font)}},createElement(tag){if(tag==='canvas')return canvas;const link={click(){w.downloads.push(link.download)}};return link}},
    getComputedStyle:()=>({fontFamily:'"Hanken Grotesk", sans-serif'}),Image:class{naturalWidth=100;naturalHeight=100;async decode(){w.images.push(this.src)}},Path2D:class{constructor(d){this.d=d}},
    navigator:{canShare:()=>w.canShare,async share(data){w.shared.push(data);if(w.error)throw w.error}},setTimeout(fn,ms){w.timers.push({fn,ms})}}
  for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})
  try {await run(w,canvas)} finally {for(const [key,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}
}
test('share input has only four aggregate fields and no personal text is ever read',async()=>{
  const source=fs.readFileSync(__dirname+'/share.ts','utf8')
  const fields=source.match(/export type ShareResult = \{([^}]+)\}/)[1].split(';').map(s=>s.trim().split(':')[0])
  assert.deepEqual(fields,['position','total','correct','winner'])
  const input={...result}
  for(const key of ['name','department','claimCode','code'])Object.defineProperty(input,key,{get(){throw Error('private field '+key)}})
  assert.deepEqual(resultLines(input),['I just competed in the','CampusIntell','Orientation Quiz','34th','out of 300 players','9 of 15 correct','campusintell.com'])
  await canvasWorld(async w=>{await resultImage(input);assert.doesNotMatch(w.text.map(t=>t[0]).join(' '),/K7M|Femi|Finance/)})
})
test('both exact sizes await all font weights, use the two assets and draw trophy paths only for winners',async()=>{
  assert.deepEqual(SHARE_SIZES,{story:{width:1080,height:1920},square:{width:1080,height:1080}})
  for(const format of ['story','square'])for(const winner of [false,true])await canvasWorld(async(w,canvas)=>{
    assert.equal(w.text.length,0,'nothing draws before a tap requests the image')
    const blob=await resultImage({...result,winner},format)
    assert.equal(blob.type,'image/png');assert.equal(canvas.width,1080);assert.equal(canvas.height,format==='story'?1920:1080)
    assert.deepEqual(w.fonts.map(f=>Number(f.split(' ')[0])),[600,700,800])
    assert.deepEqual(w.images,['/brand/c-pattern-white.png','/brand/campusintell-wordmark-white.png'])
    assert.equal(w.drawn[0][1],0.1);assert.equal(w.paths.length,winner?6:0)
    assert.deepEqual(w.text.map(t=>t[0]),resultLines({...result,winner}))
  })
})
test('native sharing, download fallback and AbortError retain their behavior for both formats',async()=>{
  for(const format of ['story','square'])await canvasWorld(async w=>{
    w.canShare=true;await shareResult(result,format);assert.equal(w.shared.length,1);assert.equal(w.downloads.length,0)
    assert.equal(w.shared[0].files[0].name,`campusintell-orientation-${format}.png`)
    w.error=new DOMException('Cancelled','AbortError');await shareResult(result,format);assert.equal(w.downloads.length,0)
    w.error=Error('Unavailable');await shareResult(result,format);assert.equal(w.downloads.length,1)
    w.canShare=false;await shareResult(result,format);assert.equal(w.downloads.length,2)
    for(const timer of w.timers)timer.fn()
  })
})
