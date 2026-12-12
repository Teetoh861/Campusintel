// app/my-courses/direct-entry/DirectEntryForm.tsx — Tick the first-year GST courses taken this semester and save them
// to My Courses through the continuity-bound server API.
'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { Feedback } from '@/components/chrome/Feedback'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { CourseRegister } from '@/components/student/CourseRow'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { fetchAuthReply } from '@/lib/auth/client-request'
import { AUTH_CONTINUITY_HEADER, AUTH_PATHS } from '@/lib/auth/constants'
import type { FormEvent, ReactElement } from 'react'

export const DIRECT_ENTRY_SAVE_FAILED = 'Couldn’t save. Try again.'

export type DirectEntryOption = { id: string; code: string; title: string; added: boolean }

const statusOf = (value: unknown): unknown =>
  value !== null && typeof value === 'object' && 'status' in value ? value.status : undefined

export function DirectEntryForm({ courses, continuityToken, api, path, returnPath }: {
  courses: ReadonlyArray<DirectEntryOption>
  continuityToken: string
  api: string
  /** This page, for signing in again. */
  path: string
  /** My Courses: where a save and Back go. */
  returnPath: string
}): ReactElement {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(courses.filter(course => course.added)
    .map(course => course.id)))
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const lock = useRef(false)
  const pageToken = useRef(continuityToken).current

  const tick = (id: string, on: boolean) => {
    setFailed(false)
    setTicked(current => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    lock.current = true
    setPending(true)
    setFailed(false)
    let navigating = false
    try {
      const { response, value } = await fetchAuthReply(api, {
        method: 'PUT', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', [AUTH_CONTINUITY_HEADER]: pageToken },
        body: JSON.stringify({ courseIds: courses.filter(course => ticked.has(course.id)).map(course => course.id) }),
      })
      const status = statusOf(value)
      if (response.status === 401 && status === 'signed-out') {
        navigating = true
        window.location.replace(AUTH_PATHS.login + '?next=' + encodeURIComponent(path))
        return
      }
      // Another account, or the offer moved (a semester or level change): read the page again.
      if (response.status === 409 && (status === 'session-changed' || status === 'changed')) {
        navigating = true
        window.location.reload()
        return
      }
      if (response.ok && status === 'saved') {
        navigating = true
        window.location.replace(returnPath)
        return
      }
      setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      if (!navigating) { lock.current = false; setPending(false) }
    }
  }

  return <form onSubmit={save} className="student-stack">
    <CourseRegister label="First-year GST courses" columns="single">
      {courses.map(course => <label key={course.id} className="student-course-row student-course-row-link cursor-pointer">
        <input type="checkbox" name="course" value={course.id} checked={ticked.has(course.id)} disabled={pending}
          onChange={event => tick(course.id, event.currentTarget.checked)}
          className="student-focus-control h-5 w-5 shrink-0 self-center accent-ci-navy" />
        <span className="student-course-row-body">
          <span className="student-course-row-code block">{course.code}</span>
          <span className="student-course-row-title block">{course.title}</span>
        </span>
      </label>)}
    </CourseRegister>
    {failed && <Feedback tone="error" message={DIRECT_ENTRY_SAVE_FAILED} />}
    <div className="flex flex-col gap-2 tablet:flex-row tablet:items-center">
      <button type="submit" disabled={pending} aria-busy={pending}
        className={studentAction(btnNavy, studentFocusDark, 'w-full disabled:cursor-wait disabled:opacity-60 tablet:w-auto')}>
        {pending ? 'Saving…' : 'Save'}
      </button>
      <Link href={returnPath} prefetch={false} className={studentAction(btnGhost, 'w-full tablet:w-auto')}>
        Back to My Courses
      </Link>
    </div>
  </form>
}
