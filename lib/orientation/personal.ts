import type { PlayerState } from './contract'
/** Competition ranks use the same ordinal suffix on the phone and its shared image. */
export function ordinal(position: number): string {
  const last=position%100
  return String(position)+(last>=11 && last<=13?'th':position%10===1?'st':position%10===2?'nd':position%10===3?'rd':'th')
}
/** A nudge uses correct-answer counts only and never promises a position. */
export function nudgeLine(data: Extract<PlayerState,{status:'ok'}>): string|null {
  const tenth=data.personal?.tenthScore, number=data.question?.number
  if(data.me.position<=10 || tenth===null || tenth===undefined || number===undefined) return null
  const gap=tenth-data.me.score
  if(gap===0) return 'Level with 10th on correct answers: speed decides'
  if(gap>0 && gap<=15-number) return `${gap} more correct puts you level with 10th`
  return null
}
