// app/api/direct-entry-courses/route.ts — Private, session-bound save of a 200 Level student's Direct Entry courses.
import { NextResponse } from 'next/server'
import { AUTH_CONTINUITY_HEADER } from '@/lib/auth/constants'
import { AuthRequestError, readAuthRequest } from '@/lib/auth/request'
import { directEntryCommand, saveCurrentDirectEntryCourses } from '@/lib/courses/direct-entry'
import type { DirectEntrySaveResult } from '@/lib/courses/direct-entry'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const HTTP_STATUS: Record<DirectEntrySaveResult['status'], number> = {
  'saved': 200, 'signed-out': 401, 'session-changed': 409, 'changed': 409, 'invalid-request': 400, 'unavailable': 503,
}

function privateJson(body: DirectEntrySaveResult, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: {
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
  } })
}

/** Set the live student's Direct Entry courses to the ones ticked. */
export async function PUT(request: Request): Promise<Response> {
  let command
  try { command = await readAuthRequest(request, directEntryCommand) }
  catch (error) {
    const status = error instanceof AuthRequestError ? error.status : 503
    return privateJson({ status: status === 503 ? 'unavailable' : 'invalid-request' }, status)
  }
  const response = privateJson({ status: 'unavailable' })
  const result = await saveCurrentDirectEntryCourses(command, response, request.headers.get(AUTH_CONTINUITY_HEADER))
  return new Response(JSON.stringify(result), { status: HTTP_STATUS[result.status], headers: response.headers })
}
