'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { X } from 'lucide-react'
import { QUIZ_CARD_HREF } from '@/lib/orientation/contract'
import { studentFocusControl } from '@/components/student/ui'
import { isQuizNoticePage, useQuizNotice } from './QuizNoticeProvider'

const dismissalKey = (eventId: string) => 'orientation-notice-dismissed:' + eventId

/** Storage is untrusted and optional; only this exact marker dismisses this quiz. */
export function quizNoticeDismissed(storage: Pick<Storage,'getItem'> | null,eventId: string): boolean {
  try { return storage?.getItem(dismissalKey(eventId)) === 'dismissed' } catch { return false }
}

/** A dismissal survives navigation in this tab without retaining any player or account data. */
export function dismissQuizNotice(storage: Pick<Storage,'setItem'> | null,eventId: string): void {
  try { storage?.setItem(dismissalKey(eventId),'dismissed') } catch { /* The mounted notice still closes. */ }
}

function sessionStorage(): Storage | null { try { return window.sessionStorage } catch { return null } }

function OpenNotice({ eventId }: { eventId: string }) {
  const [dismissed,setDismissed] = useState(() => quizNoticeDismissed(sessionStorage(),eventId))
  if (dismissed) return null
  // The exact attempt markers used by the student back links also hide this in-flow banner.
  return <aside aria-label="Orientation quiz" role="status" className="col-span-full mb-5 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1 rounded-xl border border-student-border bg-student-brand-surface py-1 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] text-student-primary [.student-page-root:has([data-exam-open])_&]:hidden [.student-page-root:has(.ai-practice-run):not(:has(.ai-practice-summary))_&]:hidden [.student-page-root:has(.student-page-workspace>div>div:not([hidden])_textarea)_&]:hidden" data-orientation-notice>
    <p className="min-w-0 text-sm font-semibold leading-snug">The orientation quiz is open</p>
    <Link href={QUIZ_CARD_HREF} prefetch={false} className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 font-bold no-underline ${studentFocusControl}`}>Join</Link>
    <button type="button" aria-label="Dismiss orientation quiz notice" className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${studentFocusControl}`} onClick={() => {
      dismissQuizNotice(sessionStorage(),eventId); setDismissed(true)
    }}><X size={18} aria-hidden="true" /></button>
  </aside>
}

/** The Dashboard has its card; game and admin pages never show the student notice. */
export function QuizNotice() {
  const data = useQuizNotice()
  return data?.status === 'open' ? <NoticeForPage eventId={data.eventId} /> : null
}

function NoticeForPage({ eventId }: { eventId: string }) {
  const pathname = usePathname()
  if (pathname === '/dashboard' || !isQuizNoticePage(pathname)) return null
  return <OpenNotice key={eventId} eventId={eventId} />
}
