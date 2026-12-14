// app/campus-bot/ClosedNotice.tsx — What takes the message box's place when nothing can be sent in a chat: an exam
// running, no Campus Bot, an earlier course, a full chat, course or store, or a chat deleted elsewhere. Saved turns stay
// readable above it.
import Link from 'next/link'
import { btnNavy } from '@/components/chrome/ui'
import { CampusBotNotice } from '@/components/student/CampusBotStatus'
import { Notice } from '@/components/student/Notice'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { COURSE_CHAT_CAPS } from '@/lib/campus-bot/contract'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { chatPath } from '@/lib/campus-bot/page-view'
import type { ChatClosed } from '@/lib/campus-bot/page-view'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY

/** `canStart`: the course is current, so a new chat can be started from here. */
export function ClosedNotice({ closed, code, slug, canStart = true }: { closed: ChatClosed; code: string; slug: string
  canStart?: boolean }): ReactElement {
  const newChat = canStart ? <Link href={chatPath(slug)} prefetch={false} className={studentAction(btnNavy, studentFocusDark)}>
    {page.newChat}</Link> : undefined
  switch (closed.kind) {
    case 'exam-open': return <Notice tone="info" title={CAMPUS_BOT_COPY.examOpen} />
    case 'not-entitled': return <CampusBotNotice kind={closed.notice} />
    case 'earlier': return <Notice tone="info" title={page.earlierCourse(code)} />
    case 'chat-full': return <Notice tone="info" title={page.chatFull} action={newChat} />
    case 'course-full': return <Notice tone="info" title={page.courseFull(code, COURSE_CHAT_CAPS.courseChats)}>
      {page.courseFullLine}</Notice>
    case 'saved-full': return <Notice tone="info" title={page.savedFull}>{page.savedFullLine}</Notice>
    case 'chat-deleted': return <Notice tone="info" title={page.wasDeleted} action={newChat} />
  }
}
