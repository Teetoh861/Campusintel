'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useNavigationSession } from '@/components/auth/NavigationSession'
import { StaffCollection } from './StaffCollection'
import { quizSecondary } from './parts'

/** Host and event staff use the same focused collection task and the same guarded claim endpoint. */
export function PrizeCollectionDialog({ event }: { event: { id: string; title: string } }) {
  const [open,setOpen] = useState(false)
  const { signedIn, continuityToken } = useNavigationSession()
  return <Dialog open={open && signedIn && Boolean(continuityToken)} onOpenChange={setOpen}>
    <DialogTrigger asChild><button type="button" className={quizSecondary} disabled={!signedIn || !continuityToken}>Prize collection</button></DialogTrigger>
    <DialogContent className="!bottom-0 !top-auto !translate-y-0 w-full max-h-[calc(100dvh-env(safe-area-inset-top))] overflow-y-auto rounded-t-[20px] rounded-b-none border-student-border pb-[max(28px,env(safe-area-inset-bottom))] text-student-text-primary sm:!bottom-auto sm:!top-1/2 sm:!-translate-y-1/2 sm:w-[calc(100%-2rem)] sm:rounded-2xl motion-reduce:!animate-none" data-orientation-collection onKeyDown={event => event.stopPropagation()}>
      <div className="grid gap-2 pr-6"><DialogTitle className="text-2xl font-bold leading-tight text-student-primary">Prize collection</DialogTitle>
        <DialogDescription className="break-words text-sm text-student-text-secondary">{event.title}</DialogDescription></div>
      {open && continuityToken && <StaffCollection key={event.id} event={event} token={continuityToken} />}
    </DialogContent>
  </Dialog>
}
