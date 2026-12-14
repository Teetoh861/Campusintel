// components/student/campus-bot/CourseList.tsx — The student's courses as folders: in each, New chat first, then its
// saved chats, newest first. Courses no longer current but with saved chats sit in a closed Earlier courses group: their
// chats can be read and deleted, never continued. The kept-for line ends the list once there is a saved chat. The same
// list is the Campus Bot page and, from 834 px, the column beside a chat (the open chat marked current).
import Link from 'next/link'
import { ChevronDown, MessageSquarePlus } from 'lucide-react'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { chatPath } from '@/lib/campus-bot/page-view'
import type { CampusBotList, CourseFolder } from '@/lib/campus-bot/page-view'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' })

function Folder({ course, open, currentChat }: { course: CourseFolder; open: boolean; currentChat?: string }):
  ReactElement {
  return <details className="campus-bot-folder" open={open}>
    <summary className="campus-bot-folder-summary student-focus-control">
      <span className="campus-bot-folder-name">
        <span className="campus-bot-folder-code">{course.code}</span>
        <span className="campus-bot-folder-title">{course.title}</span>
      </span>
      <ChevronDown aria-hidden="true" size={20} strokeWidth={1.75} className="campus-bot-chevron" />
    </summary>
    <ul className="campus-bot-folder-chats">
      {course.current ? <li><Link href={chatPath(course.slug)} prefetch={false}
        className="campus-bot-chat-link campus-bot-new-chat student-focus-control">
        <MessageSquarePlus aria-hidden="true" size={18} strokeWidth={1.75} />{page.newChat}</Link></li> : null}
      {course.chats.map(chat => <li key={chat.id}>
        <Link href={chatPath(course.slug, chat.id)} prefetch={false} aria-current={chat.id === currentChat ? 'page' : undefined}
          className="campus-bot-chat-link student-focus-control">
          <span className="campus-bot-chat-title">{chat.title}</span>
          <span className="campus-bot-chat-date">{DATE.format(new Date(chat.lastMessageAt))}</span>
        </Link>
      </li>)}
    </ul>
  </details>
}

/** `currentSlug` and `currentChat`: the chat open beside the list, whose folder stays open. */
export function CourseList({ list, currentSlug, currentChat }: { list: CampusBotList; currentSlug?: string
  currentChat?: string }): ReactElement {
  // A folder is open when it holds saved chats or the open chat; a student's only course is open too.
  const opens = (course: CourseFolder) => course.slug === currentSlug || course.chats.length > 0
    || (list.current.length === 1 && course.current)
  return <div className="campus-bot-courses">
    <h2 className="campus-bot-courses-heading">{page.yourCourses}</h2>
    {list.current.map(course => <Folder key={course.slug} course={course} open={opens(course)} currentChat={currentChat} />)}
    {list.earlier.length > 0 ? <details className="campus-bot-earlier"
      open={list.earlier.some(course => course.slug === currentSlug)}>
      <summary className="campus-bot-earlier-summary student-focus-control"><span>{page.earlierCourses}</span>
        <ChevronDown aria-hidden="true" size={20} strokeWidth={1.75} className="campus-bot-chevron" /></summary>
      {list.earlier.map(course => <Folder key={course.slug} course={course} open={course.slug === currentSlug}
        currentChat={currentChat} />)}
    </details> : null}
    {list.hasChats ? <p className="campus-bot-keep">{page.keep[list.keep]}</p> : null}
  </div>
}
