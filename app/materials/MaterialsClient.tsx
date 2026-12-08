// app/materials/MaterialsClient.tsx — General material request form; page.tsx owns the account boundary.
'use client'

import { useState } from 'react'
import { TaskHeader } from '@/components/chrome/TaskHeader'
import { courses } from '@/lib/data/courses'
import { buildMaterialShareEmailUrl } from '@/lib/material-email'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { btnBase, btnNavy, cx } from '@/components/chrome/ui'
import { MaterialRequestForm } from './MaterialRequestForm'
import type { MaterialCourse } from './MaterialRequestForm'
import type { ReactElement } from 'react'

const WRAP = 'app-container'
const MAX_COURSE_LENGTH = 120

/** The course list as the picker offers it: each course's code, and its code and title as one value. */
const COURSE_OPTIONS = courses.map(course => ({ id: course.id, code: course.code, value: `${course.code} — ${course.title}` }))

/** Course picker that builds private material request/share email handoffs. */
export function MaterialsClient(): ReactElement {
  const [selectedCourse, setSelectedCourse] = useState('')
  const [typedCourse, setTypedCourse] = useState('')
  const typed = typedCourse.trim()
  const resolvedCourse = typed || selectedCourse
  const hasCourse = resolvedCourse.length > 0
  const shareHref = hasCourse
    ? buildMaterialShareEmailUrl(resolvedCourse)
    : undefined
  // A typed course is named as typed; a picked one by its code in the subject, and its code and title in the body.
  const picked = COURSE_OPTIONS.find(option => option.value === selectedCourse)
  const course: MaterialCourse | null = typed ? { name: typed, context: typed }
    : picked ? { name: picked.code, context: picked.value } : null

  return (
    <>
      <TaskHeader label="Materials" title={STUDENT_DESTINATIONS.materials.label} />

      <section className="student-page" data-screen-label="Choose a course">
        <div className={WRAP}>
          <div className="student-surface student-reading">
            <MaterialRequestForm course={course} share={
              <a
                href={shareHref}
                aria-disabled={!hasCourse}
                className={cx(btnBase, btnNavy, 'w-full', !hasCourse && 'pointer-events-none opacity-45')}
              >
                Send materials
              </a>
            }>
              <div className="mt-7">
                <label htmlFor="materials-course" className="text-[14px] font-bold text-ci-navy-900">
                  Select a course
                </label>
                <select
                  id="materials-course"
                  value={selectedCourse}
                  onChange={(event) => setSelectedCourse(event.target.value)}
                  className="mt-2 min-h-[52px] w-full rounded-[11px] border border-ci-border-2 bg-ci-white px-4 text-[16px] text-ci-navy-900 outline-none transition-[border-color,box-shadow] focus:border-ci-navy focus:ring-2 focus:ring-ci-blue-100"
                >
                  <option value="">Select a course</option>
                  {COURSE_OPTIONS.map((option) => (
                    <option key={option.id} value={option.value}>
                      {option.value}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-7">
                <label htmlFor="typed-course" className="text-[14px] font-bold text-ci-navy-900">
                  Or type your course
                </label>
                <input
                  id="typed-course"
                  type="text"
                  maxLength={MAX_COURSE_LENGTH}
                  value={typedCourse}
                  onChange={(event) => setTypedCourse(event.target.value)}
                  placeholder="e.g. BUA204 or your course name"
                  className="mt-2 min-h-[52px] w-full rounded-[11px] border border-ci-border-2 bg-ci-white px-4 text-[16px] text-ci-navy-900 outline-none transition-[border-color,box-shadow] placeholder:text-ci-gray-400 focus:border-ci-navy focus:ring-2 focus:ring-ci-blue-100"
                />
              </div>
            </MaterialRequestForm>
          </div>
        </div>
      </section>
    </>
  )
}
