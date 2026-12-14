// app/campus-bot/[slug]/[chatId]/page.tsx — One saved Campus Bot chat: its turns, readable for as long as it is kept,
// and the message box while its course is current. A chat that is gone (deleted here or in another tab) says so. A
// chat opened under another course's address moves to its own.
import { notFound, redirect } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { readCampusBotPageOpen } from '@/lib/campus-bot/page-switch'
import { chatClosed, chatPath } from '@/lib/campus-bot/page-view'
import { ChatThread } from '../../ChatThread'
import { ClosedNotice } from '../../ClosedNotice'
import { DeleteChat } from '../../DeleteChat'
import { openCampusBot, readCampusBotList, readGuideTopics, readSavedChat } from '../../load'
import { CAMPUS_BOT_METADATA, CampusBotUnavailable, ChatShell, signInHref, UUID } from '../../shell'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = CAMPUS_BOT_METADATA

type Params = { params: Promise<{ slug: string; chatId: string }> }

export default async function SavedChatPage({ params }: Params): Promise<ReactElement> {
  const { slug, chatId } = await params
  if (!await readCampusBotPageOpen()) notFound()
  return <StudentAccessGate returnPath={chatPath(slug, chatId)}>
    {continuityToken => <SavedChat slug={slug} chatId={chatId} continuityToken={continuityToken} />}
  </StudentAccessGate>
}

async function SavedChat({ slug, chatId, continuityToken }: { slug: string; chatId: string; continuityToken: string }):
  Promise<ReactElement> {
  if (!UUID.test(chatId)) return notFound()
  const path = chatPath(slug, chatId)
  const session = await openCampusBot(path)
  const [list, saved, guide] = await Promise.all([readCampusBotList(session), readSavedChat(session, chatId),
    readGuideTopics(session, slug)])
  if (list === null || saved === 'unavailable') return <CampusBotUnavailable path={path} chat={list !== null} />
  const folders = [...list.current, ...list.earlier]
  if (saved === null) {
    // Gone: deleted here or in another tab, or never this student's. Its course's folder stays the way on.
    const folder = folders.find(course => course.slug === slug)
    if (folder === undefined) return notFound()
    return <ChatShell slug={slug} list={list} title={CAMPUS_BOT_COPY.page.askAbout(folder.code)}>
      <div className="campus-bot-chat"><div className="campus-bot-log" />
        <div className="campus-bot-closed"><ClosedNotice closed={{ kind: 'chat-deleted' }} code={folder.code} slug={slug}
          canStart={folder.current} /></div>
      </div>
    </ChatShell>
  }
  const folder = folders.find(course => course.courseId === saved.courseId)
  if (folder === undefined) return notFound()
  if (folder.slug !== slug) redirect(chatPath(folder.slug, chatId))
  return <ChatShell slug={slug} list={list} currentChat={chatId} title={saved.title}
    context={<p>{folder.code} · {folder.title}</p>}
    titleAction={<DeleteChat chatId={chatId} continuityToken={continuityToken} signInHref={signInHref(path)}
      reloadHref={path} />}>
    <ChatThread key={chatId} courseSlug={slug} code={folder.code} chatId={chatId} revision={saved.revision}
      saved={saved.turns} topics={guide?.topics ?? null} quizOn={guide?.quiz ?? false}
      closed={chatClosed(list, folder, saved.revision)} continuityToken={continuityToken}
      signInHref={signInHref(path)} reloadHref={path} />
  </ChatShell>
}
