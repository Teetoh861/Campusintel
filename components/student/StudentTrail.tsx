// components/student/StudentTrail.tsx — A signed-in student's short way back from a page band.
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useNavigationSession } from '@/components/auth/NavigationSession'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import type { ReactElement } from 'react'

/** Use verified course presentation when available; never guess a code from the address. */
export function StudentTrail({ code, courseHref }: { code?: string; courseHref?: string }): ReactElement | null {
  const { signedIn } = useNavigationSession()
  return signedIn ? <TrailLinks code={code} courseHref={courseHref} /> : null
}

function TrailLinks({ code, courseHref }: { code?: string; courseHref?: string }): ReactElement | null {
  const pathname = usePathname()
  if (!pathname || pathname === STUDENT_DESTINATIONS.dashboard.href ||
      /^\/admin(?:\/|$)/.test(pathname)) return null
  const insideCourse = /^\/courses\/([^/]+)\//.exec(pathname)
  const href = insideCourse && code ? courseHref ?? (insideCourse[1] !== 'ai-practice'
    ? `/courses/${insideCourse[1]}` : undefined) : undefined
  return <nav aria-label="Back to" className="student-page-trail">
    <Link href={STUDENT_DESTINATIONS.dashboard.href} prefetch={false} className="student-focus-control">
      {STUDENT_DESTINATIONS.dashboard.label}</Link>
    {href && <><span aria-hidden="true">/</span>
      <Link href={href} prefetch={false} className="student-focus-control" title={code}>{code}</Link></>}
  </nav>
}
