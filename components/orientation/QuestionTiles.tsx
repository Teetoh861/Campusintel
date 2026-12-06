import { CircleCheck, Lock, X } from 'lucide-react'
import { optionLetter } from '@/lib/orientation/clock'
/** Practice-style letter boxes keep every option neutral; words and icons mark the result. */
export function QuestionTiles({ options,correct=null,selected=null,confirmed=true,disabled=true,onAnswer,counts,compact=false,relevantOnly=false }: {
  options: string[]; correct?: number|null; selected?: number|null; disabled?: boolean
  onAnswer?: (index: number)=>void; counts?: number[]|null; compact?: boolean; confirmed?: boolean; relevantOnly?: boolean
}) {
  const tile=(text: string,index: number)=>{
    const mark=correct===index?'correct':correct!==null && selected===index?'incorrect':undefined
    return <button key={index} type="button" disabled={disabled || correct!==null} aria-pressed={selected===index} onClick={()=>onAnswer?.(index)}
      className="orientation-tile" data-mark={mark} data-picked={selected===index||undefined}>
      <span className="orientation-tile-id">{optionLetter(index)}</span>
      <span className="orientation-tile-text">{text}
        {mark && <span className="orientation-tile-tag">{mark==='correct'?<CircleCheck aria-hidden="true" />:<X aria-hidden="true" />}{mark==='correct'?'Correct answer':'Your answer'}</span>}
        {correct===null && selected===index && <span className="orientation-tile-locked"><Lock aria-hidden="true" />{confirmed?'Locked in':'Your choice'}</span>}
        {counts && correct!==null && <span className="orientation-option-count"><span className="orientation-option-track"><span style={{width:`${Math.min(100,(counts[index]??0)/Math.max(1,counts.reduce((sum,count)=>sum+count,0))*100)}%`}} /></span><strong>{counts[index]??0}</strong></span>}
      </span>
    </button>
  }
  if(relevantOnly && correct!==null) return <div className="orientation-tiles">{options.map((text,index)=>index===correct||index===selected?tile(text,index):null)}</div>
  if(compact && correct!==null) return <div className="grid gap-3">
    <div className="orientation-tiles">{options.map((text,index)=>index===correct||index===selected?tile(text,index):null)}</div>
    <details><summary className="min-h-11 cursor-pointer font-semibold">All answers</summary><div className="orientation-tiles mt-3">{options.map(tile)}</div></details>
  </div>
  return <div className="orientation-tiles" data-has-choice={selected!==null||undefined}>{options.map(tile)}</div>
}
