// components/admin/OverviewFields.tsx — Structured course overview controls over the existing payload contract.
import { RepeatableFields } from './RepeatableFields'
import type { ReactElement } from 'react'
import type { OverviewDraft } from '@/lib/operator/structured-form'

type Props = { value: OverviewDraft; onChange: (value: OverviewDraft) => void }
type FormulaEntry = NonNullable<OverviewDraft['formulaSheet']>[number]
const inputClass = 'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900'

/** The formula with one optional field set, or left out when blank: the contract never stores an empty one. */
function withOptional<K extends 'topic' | 'explanation' | 'example'>(entry: FormulaEntry, key: K,
  next: FormulaEntry[K] | undefined): FormulaEntry {
  const rest = { ...entry }
  delete rest[key]
  return next === undefined ? rest : { ...rest, [key]: next }
}

/** Edit every supported overview collection while preserving untouched values. */
export function OverviewFields({ value, onChange }: Props): ReactElement {
  return <div className="space-y-4" aria-label="Structured course overview">
    <RepeatableFields label="Topics" singular="Topic" hint="Syllabus chapters and their descriptions, in study order."
      items={value.topics ?? []} empty={() => ({ chapter: '', description: '' })}
      onChange={topics => onChange({ ...value, topics })}
      renderFields={(topic, index, update) => <>
        <div>
          <label htmlFor={`overview-topic-${index}-chapter`} className="block text-sm font-medium text-slate-800">Topic {index + 1} chapter</label>
          <input id={`overview-topic-${index}-chapter`} value={topic.chapter} required maxLength={10000}
            onChange={event => update({ ...topic, chapter: event.target.value })} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`overview-topic-${index}-description`} className="block text-sm font-medium text-slate-800">Topic {index + 1} description</label>
          <textarea id={`overview-topic-${index}-description`} value={topic.description} required maxLength={10000} rows={3}
            onChange={event => update({ ...topic, description: event.target.value })} className={inputClass} />
        </div>
      </>} />
    <RepeatableFields label="Course outcomes" singular="Outcome" hint="What a student can do by the end of the course."
      items={value.outcomes ?? []} empty={() => ''}
      onChange={outcomes => onChange({ ...value, outcomes })}
      renderFields={(entry, index, update) => <div>
        <label htmlFor={`overview-outcome-${index}`} className="block text-sm font-medium text-slate-800">Outcome {index + 1}</label>
        <textarea id={`overview-outcome-${index}`} value={entry} required maxLength={10000} rows={2}
          onChange={event => update(event.target.value)} className={inputClass} />
      </div>} />
    <RepeatableFields label="How you're assessed" singular="Assessment line" hint="How the course is examined, one point per line."
      items={value.assessment ?? []} empty={() => ''}
      onChange={assessment => onChange({ ...value, assessment })}
      renderFields={(entry, index, update) => <div>
        <label htmlFor={`overview-assessment-${index}`} className="block text-sm font-medium text-slate-800">Assessment line {index + 1}</label>
        <textarea id={`overview-assessment-${index}`} value={entry} required maxLength={10000} rows={2}
          onChange={event => update(event.target.value)} className={inputClass} />
      </div>} />
    <RepeatableFields label="Exam focus" singular="Exam focus" hint="Areas students should prioritize for the exam."
      items={value.examFocus ?? []} empty={() => ''}
      onChange={examFocus => onChange({ ...value, examFocus })}
      renderFields={(entry, index, update) => <div>
        <label htmlFor={`overview-exam-${index}`} className="block text-sm font-medium text-slate-800">Exam focus {index + 1}</label>
        <textarea id={`overview-exam-${index}`} value={entry} required maxLength={10000} rows={2}
          onChange={event => update(event.target.value)} className={inputClass} />
      </div>} />
    <RepeatableFields label="Key takeaways" singular="Key takeaway" hint="A short principle and its explanation."
      items={value.keyTakeaways ?? []} empty={() => ({ title: '', description: '' })}
      onChange={keyTakeaways => onChange({ ...value, keyTakeaways })}
      renderFields={(entry, index, update) => <>
        <div>
          <label htmlFor={`overview-takeaway-${index}-title`} className="block text-sm font-medium text-slate-800">Key takeaway {index + 1} title</label>
          <input id={`overview-takeaway-${index}-title`} value={entry.title} required maxLength={10000}
            onChange={event => update({ ...entry, title: event.target.value })} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`overview-takeaway-${index}-description`} className="block text-sm font-medium text-slate-800">Key takeaway {index + 1} description</label>
          <textarea id={`overview-takeaway-${index}-description`} value={entry.description} required maxLength={10000} rows={3}
            onChange={event => update({ ...entry, description: event.target.value })} className={inputClass} />
        </div>
      </>} />
    <RepeatableFields label="Law note" singular="Law point" hint="The law the study guide follows, one point per line."
      items={value.lawNote?.items ?? []} empty={() => ''}
      onChange={items => onChange({ ...value, lawNote: items.length === 0 ? undefined
        : { title: value.lawNote?.title ?? 'The law in this guide', items } })}
      renderFields={(entry, index, update) => <div>
        <label htmlFor={`overview-law-${index}`} className="block text-sm font-medium text-slate-800">Law point {index + 1}</label>
        <textarea id={`overview-law-${index}`} value={entry} required maxLength={10000} rows={2}
          onChange={event => update(event.target.value)} className={inputClass} />
      </div>} />
    {value.lawNote !== undefined && <div>
      <label htmlFor="overview-law-title" className="block text-sm font-medium text-slate-800">Law note title</label>
      <input id="overview-law-title" value={value.lawNote.title} required maxLength={240}
        onChange={event => onChange({ ...value, lawNote: { ...value.lawNote!, title: event.target.value } })} className={inputClass} />
    </div>}
    <RepeatableFields<FormulaEntry> label="Formula sheet" singular="Formula"
      hint="Plain-text formulas, each under its study guide topic's number; explanation and example are optional."
      items={value.formulaSheet ?? []} empty={() => ({ name: '', formula: '' })}
      onChange={formulaSheet => onChange({ ...value, formulaSheet })}
      renderFields={(entry, index, update) => <>
        <div>
          <label htmlFor={`overview-formula-${index}-name`} className="block text-sm font-medium text-slate-800">Formula {index + 1} name</label>
          <input id={`overview-formula-${index}-name`} value={entry.name} required maxLength={10000}
            onChange={event => update({ ...entry, name: event.target.value })} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`overview-formula-${index}-formula`} className="block text-sm font-medium text-slate-800">Formula {index + 1} expression</label>
          <input id={`overview-formula-${index}-formula`} value={entry.formula} required maxLength={10000}
            onChange={event => update({ ...entry, formula: event.target.value })} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`overview-formula-${index}-topic`} className="block text-sm font-medium text-slate-800">Formula {index + 1} topic number (optional)</label>
          <input id={`overview-formula-${index}-topic`} type="number" min={1} max={200} step={1} value={entry.topic ?? ''}
            onChange={event => update(withOptional(entry, 'topic', event.target.value === '' ? undefined : Number(event.target.value)))}
            className={inputClass} />
        </div>
        <div>
          <label htmlFor={`overview-formula-${index}-explanation`} className="block text-sm font-medium text-slate-800">Formula {index + 1} explanation (optional)</label>
          <textarea id={`overview-formula-${index}-explanation`} value={entry.explanation ?? ''} maxLength={10000} rows={3}
            onChange={event => update(withOptional(entry, 'explanation', event.target.value === '' ? undefined : event.target.value))}
            className={inputClass} />
        </div>
        <div>
          <label htmlFor={`overview-formula-${index}-example`} className="block text-sm font-medium text-slate-800">Formula {index + 1} example (optional)</label>
          <textarea id={`overview-formula-${index}-example`} value={entry.example ?? ''} maxLength={10000} rows={2}
            onChange={event => update(withOptional(entry, 'example', event.target.value === '' ? undefined : event.target.value))}
            className={inputClass} />
        </div>
      </>} />
  </div>
}
