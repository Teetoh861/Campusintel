// app/materials/MaterialRequestForm.tsx — Ask for specific material: the kind and what exactly, then the student's own
// email app opens with the request. Shared by /materials and a course's materials page; nothing is sent from the site.
'use client'

import { useRef, useState } from 'react'
import { btnAccent, btnBase, cx } from '@/components/chrome/ui'
import {
  buildSpecificMaterialRequestEmailUrl,
  MATERIAL_DETAILS_MAX,
  MATERIAL_KINDS,
  materialRequestProblem,
} from '@/lib/material-email'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import type { MaterialKind } from '@/lib/material-email'
import type { FormEvent, ReactElement, ReactNode } from 'react'

/** The course a request names: `name` in the subject (its code, or its title when it has none), `context` in the body. */
export type MaterialCourse = { name: string; context: string }

const LABEL = 'text-[14px] font-bold text-ci-navy-900'
const ERROR = 'mt-2 text-[14px] font-semibold leading-5 text-student-error'
const OPTION = 'flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[11px] border bg-ci-white px-4 py-3 text-[16px] leading-5 text-ci-navy-900 transition-[border-color,background-color] has-[:checked]:border-ci-navy has-[:checked]:bg-ci-blue-50'
const FIELD = 'mt-2 min-h-[104px] w-full resize-y rounded-[11px] border bg-ci-white px-4 py-3 text-[16px] leading-[1.5] text-ci-navy-900 outline-none transition-[border-color,box-shadow] focus:ring-2 focus:ring-ci-blue-100'
// One border color at a time: an error keeps its color while the field has focus.
const BORDER = 'border-ci-border-2', FIELD_BORDER = 'border-ci-border-2 focus:border-ci-navy'
const ERROR_BORDER = 'border-student-error', FIELD_ERROR_BORDER = 'border-student-error focus:border-student-error'

/** One specific request. The page's own fields, if any, sit between the opening line and the kind of material, and
 * Send materials sits beside the request, as the page draws it. */
export function MaterialRequestForm({ course, share, children }: {
  /** Null while the student has not chosen a course: the request waits for one. */
  course: MaterialCourse | null
  share: ReactNode
  children?: ReactNode
}): ReactElement {
  const [kind, setKind] = useState<MaterialKind | null>(null)
  const [details, setDetails] = useState('')
  const [problem, setProblem] = useState<'kind' | 'details' | null>(null)
  const firstKind = useRef<HTMLInputElement>(null)
  const detailsField = useRef<HTMLTextAreaElement>(null)

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (course === null) return
    const found = materialRequestProblem(kind, details)
    setProblem(found)
    if (found === 'kind') firstKind.current?.focus()
    else if (found === 'details') detailsField.current?.focus()
    else if (kind !== null) window.location.assign(buildSpecificMaterialRequestEmailUrl({ course, kind, details }))
  }

  return <form noValidate onSubmit={ask}>
    <p className="text-[16px] leading-[1.5] text-student-text-secondary">
      Tell us exactly what you need, and we’ll try to find it.
    </p>
    {children}
    <fieldset className="mt-7 min-w-0" aria-describedby={problem === 'kind' ? 'material-kind-error' : undefined}>
      <legend className={LABEL}>Kind of material</legend>
      <div className="mt-2 grid grid-cols-1 gap-2 min-[600px]:grid-cols-2">
        {MATERIAL_KINDS.map(({ id, label }, index) => <label key={id}
          className={cx(OPTION, problem === 'kind' ? ERROR_BORDER : BORDER)}>
          <input ref={index === 0 ? firstKind : undefined} type="radio" name="material-kind" value={id} required
            checked={kind === id} onChange={() => { setKind(id); setProblem(null) }}
            className="h-5 w-5 shrink-0 cursor-pointer accent-ci-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-student-focus" />
          {label}
        </label>)}
      </div>
      {problem === 'kind' && <p id="material-kind-error" className={ERROR}>Pick a kind of material.</p>}
    </fieldset>
    <div className="mt-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor="material-details" className={LABEL}>
          Details{kind !== 'something-else' && <span className="font-normal text-student-text-secondary"> (optional)</span>}
        </label>
        <span id="material-details-count" className="text-[13px] text-student-text-secondary [font-variant-numeric:tabular-nums]">
          {details.length} / {MATERIAL_DETAILS_MAX} characters
        </span>
      </div>
      <textarea id="material-details" ref={detailsField} rows={3} maxLength={MATERIAL_DETAILS_MAX} value={details}
        required={kind === 'something-else'} aria-invalid={problem === 'details' || undefined}
        aria-describedby={problem === 'details' ? 'material-details-error material-details-count' : 'material-details-count'}
        onChange={event => { setDetails(event.target.value); if (problem === 'details') setProblem(null) }}
        className={cx(FIELD, problem === 'details' ? FIELD_ERROR_BORDER : FIELD_BORDER)} />
      {problem === 'details' && <p id="material-details-error" className={ERROR}>Add details for Something else.</p>}
    </div>
    <div className="mt-8 grid grid-cols-1 gap-3 min-[600px]:grid-cols-2">
      <button type="submit" disabled={course === null}
        aria-label={course === null ? undefined : `${STUDENT_DESTINATIONS.materials.label} for ${course.name} by email`}
        className={cx(btnBase, btnAccent, 'w-full', course === null && 'pointer-events-none opacity-45')}>
        {STUDENT_DESTINATIONS.materials.label}
      </button>
      {share}
    </div>
  </form>
}
