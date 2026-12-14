// components/student/StudentTrail.tsx — A signed-in student's short way back from a page band.
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useNavigationSession } from '@/components/auth/NavigationSession'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import type { ReactElement } from 'react'

/** A page's own way back, in place of the course or the Dashboard (a topic set opened from a chat goes back to it). It
 *  stays in view while a practice run hides other trails (styles/campus-bot-page.css). */
export type TrailBack = { href: string; label: string }

/** Use only the course identity and destination supplied by the page, never the address. */
export function StudentTrail({ code, courseHref, back }: { code?: string; courseHref?: string; back?: TrailBack }):
  ReactElement | null {
  const { signedIn } = useNavigationSession()
  return signedIn ? <TrailLinks code={code} courseHref={courseHref} back={back} /> : null
}

function TrailLinks({ code, courseHref, back }: { code?: string; courseHref?: string; back?: TrailBack }):
  ReactElement | null {
  const pathname = usePathname()
  if (!pathname || pathname === STUDENT_DESTINATIONS.dashboard.href ||
      /^\/admin(?:\/|$)/.test(pathname)) return null
  if (back) return <nav aria-label="Back to" className="student-page-trail" data-trail-back="">
    <Link href={back.href} prefetch={false} className="student-focus-control">
      <span aria-hidden="true">‹</span> {back.label}</Link>
    <Link href={STUDENT_DESTINATIONS.dashboard.href} prefetch={false}
      className="student-focus-control student-page-trail-jump">Go to {STUDENT_DESTINATIONS.dashboard.label}</Link>
  </nav>
  const insideCourse = /^\/courses\/[^/]+\/.+/.test(pathname)
  const href = insideCourse && code ? courseHref : undefined
  return <nav aria-label="Back to" className="student-page-trail">
    <Link href={href ?? STUDENT_DESTINATIONS.dashboard.href} prefetch={false} className="student-focus-control">
      <span aria-hidden="true">‹</span> {href ? 'Back to course' : `Back to ${STUDENT_DESTINATIONS.dashboard.label}`}</Link>
    {href && <Link href={STUDENT_DESTINATIONS.dashboard.href} prefetch={false}
      className="student-focus-control student-page-trail-jump">Go to {STUDENT_DESTINATIONS.dashboard.label}</Link>}
  </nav>
}
