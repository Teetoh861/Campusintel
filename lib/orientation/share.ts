import { ordinal } from './personal'
const RESULT_SIZE=1200
export type ShareResult={ position: number; total: number; correct: number }
/** The share image contains only this player's aggregate result and the approved brand artwork. */
export function resultLines(result: ShareResult): string[] {
  return ['Orientation quiz',`I finished ${ordinal(result.position)} of ${result.total}`,`${result.correct} of 15 correct`,'campusintell.com']
}
export async function resultImage(result: ShareResult): Promise<Blob> {
  await document.fonts.ready
  const logo=new Image(); logo.src='/brand/campusintell-mark.png'; await logo.decode()
  const canvas=document.createElement('canvas'); canvas.width=RESULT_SIZE; canvas.height=RESULT_SIZE
  const context=canvas.getContext('2d')
  if(!context) throw new Error('Image unavailable')
  context.fillStyle='#071e46'; context.fillRect(0,0,RESULT_SIZE,RESULT_SIZE)
  context.fillStyle='#ffffff'; context.fillRect(80,80,144,144); context.drawImage(logo,96,96,112,112)
  context.fillStyle='#ffffff'
  const family=getComputedStyle(document.body).fontFamily
  context.font=`700 48px ${family}`; context.fillText('CampusIntell',256,170)
  const lines=resultLines(result)
  const draw=(text: string,y: number,size: number,colour: string)=>{
    let fitted=size
    do { context.font=`700 ${fitted}px ${family}`; if(context.measureText(text).width<=1040) break; fitted-=2 } while(fitted>32)
    context.fillStyle=colour; context.fillText(text,80,y)
  }
  draw(lines[0],395,54,'#b8caff')
  draw(lines[1],565,88,'#ffffff')
  draw(lines[2],690,64,'#ffffff')
  context.fillStyle='#f3c355'; context.fillRect(80,790,1040,8)
  draw(lines[3],1030,46,'#ffffff')
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image unavailable')),'image/png'))
}
export async function shareResult(result: ShareResult): Promise<void> {
  const blob=await resultImage(result)
  const file=new File([blob],'campusintell-orientation.png',{ type:'image/png' })
  if(navigator.canShare?.({ files:[file] }) && navigator.share) {
    try { await navigator.share({ files:[file],title:'Orientation quiz' }); return }
    catch(error) { if(error instanceof DOMException && error.name==='AbortError') return }
  }
  const url=URL.createObjectURL(blob), link=document.createElement('a')
  link.href=url; link.download=file.name; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000)
}
