import 'server-only'
import { getSupabaseConfig, isStudentAuthEnabled } from '@/lib/auth/config'
import { orientationAccessToken } from './poll-session'
import { QUIZ_NOTICE_NONE, quizNoticeSchema } from './contract'

/** One cookie-token RPC: PostgREST verifies the token; SQL checks the live account, eligibility and request limit. */
export async function orientationNotice(cookie: string | null): Promise<{ status: number; value: unknown }> {
  if (!isStudentAuthEnabled()) return { status: 200, value: QUIZ_NOTICE_NONE }
  try {
    const { url, key } = getSupabaseConfig()
    const token = orientationAccessToken(cookie,url)
    if (token === null) return { status: 401, value: { message: 'Sign in to continue.' } }
    const response = await fetch(new URL('/rest/v1/rpc/orientation_notice',url),{
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5_000),
      headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
    })
    if (response.ok) {
      // Validate the entire narrow projection before anything crosses into a student response.
      const parsed = quizNoticeSchema.safeParse(await response.json())
      if (parsed.success) return { status: 200, value: parsed.data }
    } else if (response.status === 404) {
      // The app can be released before the migration: no fallback to the full game projection.
      return { status: 200, value: QUIZ_NOTICE_NONE }
    } else if ([401,403].includes(response.status)) {
      return { status: 401, value: { message: 'Sign in to continue.' } }
    } else if (response.status === 429) {
      return { status: 429, value: QUIZ_NOTICE_NONE }
    }
  } catch { /* Neither transport errors nor database details belong in student responses. */ }
  return { status: 503, value: QUIZ_NOTICE_NONE }
}
