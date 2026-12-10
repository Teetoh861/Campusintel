'use client'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { studentFocusControl } from '@/components/student/ui'
import { quizButton } from './parts'

export type QuizDepartment = { id: string; name: string }

/** Before the lobby opens: the host picks a department and the quiz is drawn from the question bank. The select is
 * styled as the Student App's filters (FilterSelect), without its "All" choice. */
export function NewQuiz({ departments, creating, disabled, notice, onCreate }: {
  departments: readonly QuizDepartment[]; creating: boolean; disabled: boolean; notice: string; onCreate: (department: string) => void
}) {
  const [department, setDepartment] = useState('')
  const chosen = departments.some(row => row.id === department) ? department : ''
  return <section className="orientation-new-quiz" aria-labelledby="orientation-new-quiz-title">
    <h2 id="orientation-new-quiz-title">New quiz</h2>
    {departments.length ? <form onSubmit={event => { event.preventDefault(); if (chosen && !disabled) onCreate(chosen) }}>
      <div className="student-filter">
        <label htmlFor="orientation-new-quiz-department" className="student-filter-label">Department</label>
        <div className="student-filter-control">
          <select id="orientation-new-quiz-department" className={'student-filter-select ' + studentFocusControl} value={chosen}
            disabled={disabled} onChange={event => setDepartment(event.target.value)}>
            <option value="" disabled>Choose department</option>
            {departments.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
          <ChevronDown aria-hidden="true" size={18} strokeWidth={1.75} />
        </div>
      </div>
      <button type="submit" className={quizButton} disabled={disabled || !chosen}>{creating ? 'Creating…' : 'Create quiz'}</button>
    </form> : <p>Reload this page to choose a department.</p>}
    {notice && <p role="status">{notice}</p>}
  </section>
}
