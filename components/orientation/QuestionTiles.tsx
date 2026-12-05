import { Check, X, Triangle, Diamond, Circle, Square } from 'lucide-react'
import { optionLetter } from '@/lib/orientation/clock'
/** The same letters, shapes and colours identify options on every device. */
export function QuestionTiles({ options,correct=null,selected=null,confirmed=true,disabled=true,onAnswer,counts,compact=false,relevantOnly=false }: {
  options: string[]; correct?: number|null; selected?: number|null; disabled?: boolean
  onAnswer?: (index: number)=>void; counts?: number[]|null; compact?: boolean; confirmed?: boolean; relevantOnly?: boolean
}) {
  const tile=(text: string,index: number)=>{
    const mark=correct===index?'correct':correct!==null && selected===index?'incorrect':undefined
    const Shape=[Triangle,Diamond,Circle,Square][index]
    return <button key={index} type="button" disabled={disabled || correct!==null} aria-pressed={selected===index} onClick={()=>onAnswer?.(index)}
      className={'orientation-tile'+(mark?' student-practice-option student-instant-option':'')} data-option={index} data-mark={mark} data-picked={selected===index||undefined}>
      <span className="orientation-tile-id"><b>{optionLetter(index)}</b>{Shape && <Shape aria-hidden="true" fill="currentColor" />}</span>
      <span className="student-practice-option-text orientation-tile-text" data-long={text.length>40||undefined}>{text}</span>
      {mark && <span className="student-instant-tag">{mark==='correct'?<Check aria-hidden="true" />:<X aria-hidden="true" />}{mark==='correct'?'Correct':'Your answer'}</span>}
      {correct===null && selected===index && <span className="orientation-tile-locked"><Check aria-hidden="true" />{confirmed?'Locked in':'Your choice'}</span>}
      {counts && correct!==null && <span className="orientation-tile-count">{counts[index]??0}</span>}
    </button>
  }
  if(relevantOnly && correct!==null) return <div className="orientation-tiles">{options.map((text,index)=>index===correct||index===selected?tile(text,index):null)}</div>
  if(compact && correct!==null) return <div className="grid gap-3">
    <div className="orientation-tiles">{options.map((text,index)=>index===correct||index===selected?tile(text,index):null)}</div>
    <details><summary className="min-h-11 cursor-pointer font-semibold">All answers</summary><div className="orientation-tiles mt-3">{options.map(tile)}</div></details>
  </div>
  return <div className="orientation-tiles" data-has-choice={selected!==null||undefined}>{options.map(tile)}</div>
}
