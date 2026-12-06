/** Competition ranks use the same ordinal suffix on the phone and its shared image. */
export function ordinal(position: number): string {
  const last=position%100
  return String(position)+(last>=11 && last<=13?'th':position%10===1?'st':position%10===2?'nd':position%10===3?'rd':'th')
}
