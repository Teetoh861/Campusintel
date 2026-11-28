import 'server-only'
import { z } from 'zod'
import { getSupabaseConfig } from '@/lib/auth/config'
import { matchesAccountContinuityToken } from '@/lib/auth/account-continuity'
import { orientationAccessToken } from './poll-session'

/** The SSR client renews a session in its last 90 seconds (auth-js EXPIRY_MARGIN_MS); inside that margin an answer
 * takes the normal guarded path, which renews it. */
export const ANSWER_RENEW_MARGIN_MS = 90_000
const claimsSchema = z.object({ sub: z.string().uuid(), session_id: z.string().uuid(), exp: z.number().int().positive() })
export type CookieAnswer = { kind: 'answered'; status: number; value: unknown } | { kind: 'renew' }

function tokenClaims(token: string) {
  try { return claimsSchema.parse(JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'))) }
  catch { return null }
}

/** Answer as polls read: the cookie's access token and one PostgREST call, with no Supabase Auth request.
 * The rendered page token must belong to that token's own account and session; PostgREST then verifies the same
 * token, and the database checks the live session, account and setup before it accepts the answer. A session that is
 * missing, unreadable, inside the renewal margin, or refused as expired goes back to the normal guarded path. */
export async function answerWithCookieSession(cookieHeader: string | null, renderedToken: string | null,
  answer: { eventId: string; questionId: string; option: number }, now = Date.now()): Promise<CookieAnswer> {
  const { url, key } = getSupabaseConfig()
  const token = orientationAccessToken(cookieHeader, url)
  const claims = token === null ? null : tokenClaims(token)
  if (token === null || claims === null || claims.exp * 1000 - now <= ANSWER_RENEW_MARGIN_MS) return { kind: 'renew' }
  if (!renderedToken || !matchesAccountContinuityToken(renderedToken, claims.sub, claims.session_id)) {
    return { kind: 'answered', status: 409, value: { message: 'Reload this page to continue.' } }
  }
  try {
    const response = await fetch(new URL('/rest/v1/rpc/orientation_answer', url), {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5_000),
      headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_event: answer.eventId, p_question: answer.questionId, p_option: answer.option }),
    })
    if (response.ok) return { kind: 'answered', status: 200, value: await response.json() }
    // An expired token (or one this server's clock thought valid) renews through the normal path.
    if (response.status === 401) return { kind: 'renew' }
    // The database refused the account: an ended session or an incomplete profile.
    if (response.status === 403) return { kind: 'answered', status: 401, value: { message: 'Sign in to continue.' } }
  } catch { /* Transport and provider details never enter player responses. */ }
  return { kind: 'answered', status: 503, value: { message: 'The quiz could not be updated. Try again.' } }
}
