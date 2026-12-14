// components/student/campus-bot/CampusBotTrail.tsx — The way back from a Campus Bot chat (EST's standing rule): the
// course's page, and the Dashboard one tap away. On a phone, where the chats list is not beside the chat, the first link
// goes back to it; one row of three at 375 px. From 834 px the list is beside the chat.
'use client'

import Link from 'next/link'
import { useNavigationSession } from '@/components/auth/NavigationSession'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY
const { campusBot, dashboard } = STUDENT_DESTINATIONS

export function CampusBotTrail({ courseHref }: { courseHref: string }): ReactElement | null {
  const { signedIn } = useNavigationSession()
  if (!signedIn) return null
  return <nav aria-label="Back to" className="student-page-trail campus-bot-trail">
    <Link href={campusBot.href} prefetch={false} className="student-focus-control campus-bot-trail-phone">
      <span aria-hidden="true">‹</span> {page.backToCampusBot}</Link>
    <Link href={courseHref} prefetch={false} className="student-focus-control">
      <span aria-hidden="true">‹</span> {page.backToCourse}</Link>
    <Link href={dashboard.href} prefetch={false} className="student-focus-control student-page-trail-jump">
      <span className="campus-bot-trail-wide">Go to </span>{dashboard.label}</Link>
  </nav>
}
