// app/courses/[slug]/formulas/sections.tsx — The Formulas page's body: a course's formulas under their guide topics.
import { ChevronDown } from 'lucide-react'
import { Aside, FormulaRail } from '../sections'
import { formulaGroups } from './groups'
import type { FormulaEntry } from './groups'
import type { ManagedNote } from '@/lib/managed-content/student-projection'
import type { ReactElement } from 'react'

const countOf = (count: number) => `${count} ${count === 1 ? 'formula' : 'formulas'}`

/** One formula: its name and its box; an explanation and a worked example only where the guide gives them. */
export function FormulaItem({ entry }: { entry: FormulaEntry }): ReactElement {
  return <li>
    <b>{entry.name}</b>
    <FormulaRail formula={entry.formula} />
    {entry.explanation !== undefined && <p className="student-detail-prose">{entry.explanation}</p>}
    {entry.example !== undefined && <Aside kicker="Example">{entry.example}</Aside>}
  </li>
}

/** The formulas, grouped by guide topic. With one topic, it is open; otherwise each opens on its own. */
export function FormulaSections({ sheet, notes }: {
  sheet: ReadonlyArray<FormulaEntry>; notes: ReadonlyArray<ManagedNote>
}): ReactElement {
  const { groups, loose } = formulaGroups(sheet, notes)
  return <div className="student-formula-page">
    {loose.length > 0 && <ul className="student-formula-list student-formula-loose" aria-label="Formulas">
      {loose.map((entry, index) => <FormulaItem key={index} entry={entry} />)}
    </ul>}
    {groups.length > 0 && <ol className="student-topic-list" aria-label="Formulas by topic">
      {groups.map(group => <li key={group.number}>
        <details className="student-formula-topic" open={groups.length === 1 && loose.length === 0}>
          <summary className="student-topic-row student-focus-control">
            <span className="student-topic-number" aria-hidden="true">{group.number}</span>
            <span className="student-topic-text"><b>{group.title}</b><span>{countOf(group.formulas.length)}</span></span>
            <ChevronDown aria-hidden="true" size={20} strokeWidth={2} className="student-topic-go student-formula-topic-go" />
          </summary>
          <ul className="student-formula-list">
            {group.formulas.map((entry, index) => <FormulaItem key={index} entry={entry} />)}
          </ul>
        </details>
      </li>)}
    </ol>}
  </div>
}
