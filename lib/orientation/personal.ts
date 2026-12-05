import type { PlayerState } from './contract'
import { QUESTION_COUNT } from './contract'
/** Competition ranks use the same ordinal suffix on the phone and its shared image. */
export function ordinal(position: number): string {
  const last=position%100
  return String(position)+(last>=11 && last<=13?'th':position%10===1?'st':position%10===2?'nd':position%10===3?'rd':'th')
}
/** A nudge uses correct-answer counts only, never promises a position, and stops when no question is left to play. */
export function nudgeLine(data: Extract<PlayerState,{status:'ok'}>): string|null {
  const tenth=data.personal?.tenthScore, number=data.question?.number
  if(data.me.position<=10 || number===undefined || number>=QUESTION_COUNT) return null
  if(tenth===null || tenth===undefined) return 'You still got this'
  const gap=tenth-data.me.score
  if(gap===0) return 'Level with 10th. Be quick!'
  if(gap>0 && gap<=QUESTION_COUNT-number) return `${gap} more right could put you in the top 10`
  return 'You still got this'
}
