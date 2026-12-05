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
    <DialogContent className="w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto rounded-2xl border-student-border text-student-text-primary motion-reduce:!animate-none" data-orientation-collection onKeyDown={event => event.stopPropagation()}>
      <div className="grid gap-2 pr-6"><DialogTitle className="text-2xl font-bold leading-tight text-student-primary">Prize collection</DialogTitle>
        <DialogDescription className="break-words text-sm text-student-text-secondary">{event.title}</DialogDescription></div>
      {open && continuityToken && <StaffCollection key={event.id} event={event} token={continuityToken} />}
    </DialogContent>
  </Dialog>
}
