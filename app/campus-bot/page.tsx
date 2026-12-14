// app/campus-bot/page.tsx — Campus Bot: the student's courses as folders, each with New chat and its saved chats,
// then courses no longer current that still have chats, and how long chats are kept. Not found while switched off.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { btnGhost } from '@/components/chrome/ui'
import { CampusBotMark } from '@/components/student/campus-bot/CampusBotMark'
import { CourseList } from '@/components/student/campus-bot/CourseList'
import { Notice } from '@/components/student/Notice'
import { PageBand } from '@/components/student/PageBand'
import { StudentPage } from '@/components/student/StudentPage'
import { studentAction } from '@/components/student/ui'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { readCampusBotPageOpen } from '@/lib/campus-bot/page-switch'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { FlashLine } from './FlashLine'
import { openCampusBot, readCampusBotList } from './load'
import { CAMPUS_BOT_METADATA, CampusBotUnavailable } from './shell'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = CAMPUS_BOT_METADATA

const PATH = STUDENT_DESTINATIONS.campusBot.href

export default async function CampusBotPage(): Promise<ReactElement> {
  if (!await readCampusBotPageOpen()) notFound()
  return <StudentAccessGate returnPath={PATH}>{() => <Courses />}</StudentAccessGate>
}

async function Courses(): Promise<ReactElement> {
  const list = await readCampusBotList(await openCampusBot(PATH))
  if (list === null) return <CampusBotUnavailable path={PATH} />
  const { myCourses } = STUDENT_DESTINATIONS
  return <StudentPage band={<PageBand title={CAMPUS_BOT_COPY.page.title} titleIcon={<CampusBotMark size={32} />} />}>
    <FlashLine />
    {list.current.length === 0 && list.earlier.length === 0
      ? <Notice tone="info" title={CAMPUS_BOT_COPY.page.noGuides} action={<Link href={myCourses.href} prefetch={false}
        className={studentAction(btnGhost, 'bg-student-surface')}>{myCourses.label}</Link>} />
      : <CourseList list={list} />}
  </StudentPage>
}
