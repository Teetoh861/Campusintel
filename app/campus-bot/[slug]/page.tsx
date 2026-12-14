// app/campus-bot/[slug]/page.tsx — A new Campus Bot chat about one of the student's current courses: what Campus Bot
// answers from, the starters, and the message box. Its first reply gives the chat its own address.
import { notFound } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { readCampusBotPageOpen } from '@/lib/campus-bot/page-switch'
import { chatClosed, chatPath } from '@/lib/campus-bot/page-view'
import { ChatThread } from '../ChatThread'
import { openCampusBot, readCampusBotList, readGuideTopics } from '../load'
import { CAMPUS_BOT_METADATA, CampusBotUnavailable, ChatShell, signInHref } from '../shell'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = CAMPUS_BOT_METADATA

type Params = { params: Promise<{ slug: string }> }

export default async function NewChatPage({ params }: Params): Promise<ReactElement> {
  const { slug } = await params
  if (!await readCampusBotPageOpen()) notFound()
  return <StudentAccessGate returnPath={chatPath(slug)}>
    {continuityToken => <NewChat slug={slug} continuityToken={continuityToken} />}
  </StudentAccessGate>
}

async function NewChat({ slug, continuityToken }: { slug: string; continuityToken: string }): Promise<ReactElement> {
  const path = chatPath(slug)
  const session = await openCampusBot(path)
  const [list, guide] = await Promise.all([readCampusBotList(session), readGuideTopics(session, slug)])
  if (list === null) return <CampusBotUnavailable path={path} />
  const folder = list.current.find(course => course.slug === slug) ?? list.earlier.find(course => course.slug === slug)
  if (folder === undefined) return notFound()
  const { page } = CAMPUS_BOT_COPY
  return <ChatShell slug={slug} list={list} title={page.askAbout(folder.code)} lede={page.answersFrom(folder.code)}>
    <ChatThread courseSlug={slug} code={folder.code} chatId={null} revision={0} saved={[]} topics={guide?.topics ?? null}
      quizOn={guide?.quiz ?? false} closed={chatClosed(list, folder, null)} continuityToken={continuityToken}
      signInHref={signInHref(path)} reloadHref={path} />
  </ChatShell>
}
