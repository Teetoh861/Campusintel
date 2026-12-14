import { finalizeMutationResponse } from '@/lib/auth/mutation-response'
import { withAuthDiagnostics } from '@/lib/auth/route-boundary'
// app/api/auth/session/route.ts — Live private Auth status and optional page continuity.
import { AUTH_CONTINUITY_HEADER, AUTH_LOGOUT_CONTEXT_HEADER, AUTH_MESSAGES } from '@/lib/auth/constants'
import { issueAccountContinuityToken, matchesAccountContinuityToken } from '@/lib/auth/account-continuity'
import { isStudentAuthEnabled } from '@/lib/auth/config'
import { authJson } from '@/lib/auth/response'
import { authUnavailableReason } from '@/lib/auth/unavailable'
import { readCampusBotPageOpen } from '@/lib/campus-bot/page-switch'
import { getStudentSessionContext, getStudentSessionUser } from '@/lib/auth/student-state'

/** Return live Auth status; an optional comparison never authorizes profile access. */
export async function GET(request: Request) {
  return withAuthDiagnostics('/api/auth/session', async () => {
    const token = request.headers.get(AUTH_CONTINUITY_HEADER)
    const logoutContext = token === null && request.headers.get(AUTH_LOGOUT_CONTEXT_HEADER) === 'true'
    if (!isStudentAuthEnabled()) return authJson(token === null
      ? { enabled: false, signedIn: false }
      : { enabled: false, signedIn: false, sameAccount: false })
    const response = authJson({ enabled: true, signedIn: false })
    try {
      let status: { enabled: true; signedIn: boolean; sameAccount?: boolean; continuityToken?: string; campusBot?: boolean }
      if (logoutContext) {
        // Establish chrome's rendered logout identity, never rebind a submitted action on click. The menu's Campus Bot
        // entry shows only while the Campus Bot page is open.
        const context = await getStudentSessionContext(response, undefined, { allowRestricted: true })
        status = { enabled: true, signedIn: context !== null,
          ...(context ? { continuityToken: issueAccountContinuityToken(context.user.id, context.sessionId),
            campusBot: await readCampusBotPageOpen() } : {}) }
      } else if (token === null) {
        status = { enabled: true, signedIn: (await getStudentSessionUser(response, undefined, { allowRestricted: true })) !== null }
      } else {
        const context = await getStudentSessionContext(response, undefined, { allowRestricted: true })
        status = { enabled: true, signedIn: context !== null,
          sameAccount: context !== null && matchesAccountContinuityToken(token, context.user.id, context.sessionId) }
      }
      // Preserve refresh headers/cookies while replacing only the minimal JSON body.
      return new Response(JSON.stringify(status), {
        status: response.status, headers: response.headers,
      })
    } catch (error) {
      // Preserve any refresh/clearing cookies, but never report an infrastructure failure as sign-out.
      return finalizeMutationResponse(response, { error: AUTH_MESSAGES.unavailable }, 503,
        { route: '/api/auth/session', reason: authUnavailableReason(error, 'identity') })
    }
  })
}
