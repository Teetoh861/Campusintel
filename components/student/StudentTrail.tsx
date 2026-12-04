// components/student/StudentTrail.tsx — A signed-in student's short way back from a page band.
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useNavigationSession } from '@/components/auth/NavigationSession'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import type { ReactElement } from 'react'

/** Use only the course identity and destination supplied by the page, never the address. */
export function StudentTrail({ code, courseHref }: { code?: string; courseHref?: string }): ReactElement | null {
  const { signedIn } = useNavigationSession()
  return signedIn ? <TrailLinks code={code} courseHref={courseHref} /> : null
}

function TrailLinks({ code, courseHref }: { code?: string; courseHref?: string }): ReactElement | null {
  const pathname = usePathname()
  if (!pathname || pathname === STUDENT_DESTINATIONS.dashboard.href ||
      /^\/admin(?:\/|$)/.test(pathname)) return null
  const insideCourse = /^\/courses\/[^/]+\/.+/.test(pathname)
  const href = insideCourse && code ? courseHref : undefined
  return <nav aria-label="Back to" className="student-page-trail">
    <Link href={href ?? STUDENT_DESTINATIONS.dashboard.href} prefetch={false} className="student-focus-control">
      <span aria-hidden="true">‹</span> {href ? 'Back to course' : `Back to ${STUDENT_DESTINATIONS.dashboard.label}`}</Link>
    {href && <Link href={STUDENT_DESTINATIONS.dashboard.href} prefetch={false}
      className="student-focus-control student-page-trail-jump">Go to {STUDENT_DESTINATIONS.dashboard.label}</Link>}
  </nav>
}
