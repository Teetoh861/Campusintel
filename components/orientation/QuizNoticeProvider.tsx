'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useNavigationSession } from '@/components/auth/NavigationSession'
import { pollQuizNotice } from '@/lib/orientation/notice-poll'
import type { QuizNotice } from '@/lib/orientation/contract'
import type { ReactNode } from 'react'

const NoticeContext = createContext<QuizNotice | null>(null)

/** These routes own their own entry, account guard or quiz poll. */
export function isQuizNoticePage(pathname: string | null): boolean {
  return Boolean(pathname && !/^\/(?:admin|orientation|login|register|confirm-email|resend-confirmation|forgot-password|reset-password)(?:\/|$)/.test(pathname))
}

/** StudentPage owns exactly one discovery poll; consumers never start a second request. */
export function QuizNoticeProvider({ children }: { children: ReactNode }) {
  const { signedIn, version } = useNavigationSession()
  return signedIn ? <SignedInQuizNotice version={version}>{children}</SignedInQuizNotice>
    : <NoticeContext.Provider value={null}>{children}</NoticeContext.Provider>
}

function SignedInQuizNotice({ children,version }: { children: ReactNode; version: number }) {
  const pathname = usePathname()
  const enabled = isQuizNoticePage(pathname)
  const [reading,setReading] = useState<{ version: number; pathname: string | null; data: QuizNotice | null } | null>(null)
  useEffect(() => {
    if (!enabled) return
    return pollQuizNotice(data => setReading({ version,pathname,data }))
  },[enabled,version,pathname])
  const data = enabled && reading !== null && reading.version === version && reading.pathname === pathname ? reading.data : null
  return <NoticeContext.Provider value={data}>{children}</NoticeContext.Provider>
}

/** The only discovery data available to the Dashboard card and the in-app notice. */
export function useQuizNotice(): QuizNotice | null { return useContext(NoticeContext) }
