// app/campus-bot/shell.tsx — What the Campus Bot chat pages share: the band (the way back, the course and the chat's
// title), the list of chats beside the chat from 834 px, and the line for a page that could not be read.
import { btnGhost } from '@/components/chrome/ui'
import { CampusBotTrail } from '@/components/student/campus-bot/CampusBotTrail'
import { CourseList } from '@/components/student/campus-bot/CourseList'
import { Notice } from '@/components/student/Notice'
import { PageBand } from '@/components/student/PageBand'
import { ResultNotice } from '@/components/student/ResultNotice'
import { StudentPage } from '@/components/student/StudentPage'
import { studentAction } from '@/components/student/ui'
import { AUTH_PATHS } from '@/lib/auth/constants'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import type { CampusBotList } from '@/lib/campus-bot/page-view'
import type { ReactElement, ReactNode } from 'react'

export const CAMPUS_BOT_METADATA = { title: 'Campus Bot | CampusIntell', robots: { index: false, follow: false } }
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const signInHref = (path: string): string => `${AUTH_PATHS.login}?next=${encodeURIComponent(path)}`
export const courseHref = (slug: string): string => `/courses/${encodeURIComponent(slug)}`

/** A chat page: its band, then the chat, with the student's chats beside it from 834 px. */
export function ChatShell({ slug, list, currentChat, title, lede, context, titleAction, children }: {
  slug: string; list: CampusBotList; currentChat?: string; title: string; lede?: string; context?: ReactNode
  titleAction?: ReactNode; children: ReactNode
}): ReactElement {
  return <StudentPage band={<PageBand title={title} lede={lede} context={context} titleAction={titleAction}
    trailContent={<CampusBotTrail courseHref={courseHref(slug)} />} />}>
    <section className="campus-bot-shell">
      <aside className="campus-bot-side" aria-label={CAMPUS_BOT_COPY.page.yourCourses}>
        <CourseList list={list} currentSlug={slug} currentChat={currentChat} />
      </aside>
      <div className="campus-bot-main">{children}</div>
    </section>
  </StudentPage>
}

/** The student's chats or this chat could not be read: one line and Try again. */
export function CampusBotUnavailable({ path, chat }: { path: string; chat?: boolean }): ReactElement {
  return <StudentPage band={<PageBand title={CAMPUS_BOT_COPY.page.title} />}>
    {chat ? <Notice title={CAMPUS_BOT_COPY.page.chatUnavailable} action={<a href={path}
      className={studentAction(btnGhost, 'bg-student-surface')}>{CAMPUS_BOT_COPY.tryAgain}</a>} />
      : <ResultNotice state="courses-unavailable" retryHref={path} />}
  </StudentPage>
}
