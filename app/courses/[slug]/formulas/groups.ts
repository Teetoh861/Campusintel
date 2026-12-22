// app/courses/[slug]/formulas/groups.ts — A course's formulas as the Formulas page shows them: under the guide topic each
// belongs to, in topic order, or as one list when the course's formulas name no topic.
import type { ManagedNote, ManagedOverview } from '@/lib/managed-content/student-projection'

export type FormulaEntry = NonNullable<ManagedOverview['formulaSheet']>[number]
export type FormulaGroup = { number: number; title: string; formulas: FormulaEntry[] }

/** The formulas that name a guide topic, grouped by it in topic order, each group titled by its topic in the guide; and
 *  those that name none, in their own order. A topic the guide does not publish keeps its number as its title. */
export function formulaGroups(sheet: ReadonlyArray<FormulaEntry>, notes: ReadonlyArray<ManagedNote>):
  { groups: FormulaGroup[]; loose: FormulaEntry[] } {
  const titles = new Map<number, string>()
  for (const note of notes) if ('noteType' in note && note.noteType === 'guide_topic') titles.set(note.number, note.title)
  const byTopic = new Map<number, FormulaEntry[]>()
  const loose: FormulaEntry[] = []
  for (const entry of sheet) {
    if (entry.topic === undefined) loose.push(entry)
    else byTopic.set(entry.topic, [...(byTopic.get(entry.topic) ?? []), entry])
  }
  const groups = [...byTopic].sort(([a], [b]) => a - b)
    .map(([number, formulas]) => ({ number, title: titles.get(number) ?? `Topic ${number}`, formulas }))
  return { groups, loose }
}
