// components/auth/StudentAccessGate.tsx — Server authorization for student learning surfaces.
import { redirect } from 'next/navigation'
import { AuthUnavailable } from '@/components/auth/AuthShell'
import { Feedback } from '@/components/chrome/Feedback'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { issueAccountContinuityToken } from '@/lib/auth/account-continuity'
import { AUTH_PATHS } from '@/lib/auth/constants'
import { getSafeReturnPath } from '@/lib/auth/redirect'
import { getStudentSessionContext } from '@/lib/auth/student-state'
import { isFreeCourseSlug } from '@/lib/courses/read-model'
import { getCurrentStudentProfile } from '@/lib/profile/student-profile'
import { PROFILE_SELECTION_PATH } from '@/lib/profile/paths'
import { createClient } from '@/lib/supabase/server'
import { AuthFlowSync } from './AuthFlowSync'
import type { ReactElement, ReactNode } from 'react'
import { authUnavailableMessage, createAuthDiagnostic } from '@/lib/auth/unavailable'

/**
 * What a student who has not saved a department yet may open (owner decision, 28 November 2026: other faculties get the
 * free courses): the free courses list, or the pages of one course, by its route slug, when the catalogue marks that
 * course free. The database opens free courses to every signed-in student; every other page sends them to set up.
 */
export type WithoutSelection = 'free-courses' | { freeCourse: string }

/** Whether this page opens without a saved department. A course that cannot be confirmed free does not. */
async function opensWithoutSelection(rule: WithoutSelection | undefined): Promise<boolean> {
  if (rule === undefined) return false
  if (rule === 'free-courses') return true
  try {
    return await isFreeCourseSlug(await createClient(), rule.freeCourse)
  } catch {
    return false
  }
}

/** Render children only for a live student with a completed selection (or, where `withoutSelection` allows it, a
 *  student still setting up); every failure is closed. */
export async function StudentAccessGate({ returnPath, withoutSelection, children }: {
  returnPath: string
  withoutSelection?: WithoutSelection
  children: ReactNode | ((continuityToken: string) => ReactNode)
}): Promise<ReactElement> {
  const diagnostic = createAuthDiagnostic(returnPath)
  if (!isStudentAuthEnabled()) return <AuthUnavailable />
  const login = AUTH_PATHS.login + '?next=' + encodeURIComponent(getSafeReturnPath(returnPath))
  let continuityToken: string | undefined
  try {
    const context = await getStudentSessionContext()
    if (context !== null) continuityToken = issueAccountContinuityToken(context.user.id, context.sessionId)
  } catch (error) { return <Feedback message={authUnavailableMessage(returnPath, error, diagnostic)} tone="error" /> }
  if (!continuityToken) redirect(login)
  const profile = await getCurrentStudentProfile()
  if (profile.status === 'signed-out') redirect(login)
  if (profile.status === 'incomplete' && !await opensWithoutSelection(withoutSelection)) redirect(PROFILE_SELECTION_PATH)
  if (profile.status !== 'complete' && profile.status !== 'incomplete') {
    return <Feedback message={authUnavailableMessage(returnPath, null, diagnostic)} tone="error" />
  }
  return <><AuthFlowSync signedIn continuityToken={continuityToken} />
    {typeof children === 'function' ? children(continuityToken) : children}
  </>
}
