import { z } from 'zod'
import { orientationPoll } from '@/lib/orientation/poll-server'
import { quizJson } from '@/lib/orientation/response'
export const dynamic='force-dynamic'
export const runtime='nodejs'
/** A dedicated public-room projection; this route never calls the host projection. */
export async function GET(request: Request) {
  const event=new URL(request.url).searchParams.get('event')
  if(event!==null && !z.string().uuid().safeParse(event).success) return quizJson({message:'The presentation could not be opened.'},400)
  const result=await orientationPoll('screen',event)
  return quizJson(result.value,result.status)
}

import { NextResponse } from 'next/server'
import { AUTH_CONTINUITY_HEADER } from '@/lib/auth/constants'
import { readAuthRequest, AuthRequestError } from '@/lib/auth/request'
import { getAuthenticatedMutationContext } from '@/lib/auth/mutation-context'
import { screenCommandSchema } from '@/lib/orientation/contract'

/** Operator actions return only a status. The room and its viewers never receive a host-state response. */
export async function POST(request: Request) {
  const carrier=NextResponse.json({})
  try {
    const input=await readAuthRequest(request,screenCommandSchema)
    const access=await getAuthenticatedMutationContext(carrier,request.headers.get(AUTH_CONTINUITY_HEADER))
    if(access.status!=='ready') return quizJson({message:'Sign in again or reload this page.'},access.status==='signed-out'?401:409,carrier.headers)
    const result=await access.context.client.rpc('orientation_screen_command',{p_event:input.eventId,p_action:input.action,p_question:input.questionId})
    if(result.error) return quizJson({message:'The command could not be completed.'},result.error.code==='42501'?403:503,carrier.headers)
    const parsed=z.object({status:z.enum(['ok','missing','stale','invalid','still-open','answer-shown','no-spare','prizes-required','too-few-players','not-finished','official','finish'])}).safeParse(result.data)
    return parsed.success?quizJson(parsed.data,200,carrier.headers):quizJson({message:'The command could not be completed.'},503,carrier.headers)
  } catch(error) { return quizJson({message:'The command could not be completed.'},error instanceof AuthRequestError?error.status:503,carrier.headers) }
}
