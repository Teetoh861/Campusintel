import { notFound, redirect } from 'next/navigation'
import { z } from 'zod'
import { AuthUnavailable } from '@/components/auth/AuthShell'
import { AuthFlowSync } from '@/components/auth/AuthFlowSync'
import { OrientationScreen } from '@/components/orientation/OrientationScreen'
import { getLiveSessionContext } from '@/lib/auth/mutation-context'
import { issueAccountContinuityToken } from '@/lib/auth/account-continuity'
import { screenStateSchema } from '@/lib/orientation/contract'
export const dynamic='force-dynamic'
export const metadata={title:'Orientation quiz presentation | CampusIntell',robots:{index:false,follow:false}}
/** The read-only RPC authorizes this event's staff or an operator before any projection reaches the browser. */
export default async function ScreenPage({searchParams}: {searchParams: Promise<{event?: string}>}) {
  const {event}=await searchParams
  if(event && !z.string().uuid().safeParse(event).success) notFound()
  const access=await getLiveSessionContext()
  if(access.status==='signed-out') redirect('/login?next='+encodeURIComponent('/orientation/screen'+(event?'/'+event:'')))
  if(access.status!=='ready') return <AuthUnavailable />
  const {data,error}=await access.context.client.rpc('orientation_screen',{p_event:event??null})
  if(error?.code==='42501') notFound()
  const parsed=screenStateSchema.safeParse(data)
  if(error || !parsed.success) return <AuthUnavailable />
  const token=issueAccountContinuityToken(access.context.user.id,access.context.sessionId)
  return <><AuthFlowSync signedIn continuityToken={token} /><OrientationScreen initial={parsed.data} token={token} eventId={event??parsed.data.room?.eventId??null} /></>
}
