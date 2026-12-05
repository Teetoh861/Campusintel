import { orientationNotice } from '@/lib/orientation/notice-server'
import { quizJson } from '@/lib/orientation/response'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Return only this signed-in student's official quiz and collection entry, never the game projection. */
export async function GET(request: Request) {
  const result = await orientationNotice(request.headers.get('cookie'))
  const response = quizJson(result.value,result.status)
  if (result.status === 429) response.headers.set('Retry-After','300')
  return response
}
