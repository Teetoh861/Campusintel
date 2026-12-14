// app/campus-bot/DeleteChat.tsx — Delete a saved chat: "Delete this chat?" first. Cancel, the safe choice, takes the
// focus. Deleting waits on its button; then the list opens with "Chat deleted.". A chat already gone (another tab)
// counts as deleted. A failure keeps the dialog open with its line.
'use client'

import { Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { btnGhost, btnNavy } from '@/components/chrome/ui'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { deleteCourseChat } from '@/lib/campus-bot/client'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import { STUDENT_DESTINATIONS } from '@/lib/product/student-navigation'
import { setFlash } from './flash'
import type { ReactElement } from 'react'

const { page } = CAMPUS_BOT_COPY

export function DeleteChat({ chatId, continuityToken, signInHref, reloadHref, remove = deleteCourseChat }: {
  chatId: string; continuityToken: string; signInHref: string; reloadHref: string
  /** Injected in tests. */
  remove?: typeof deleteCourseChat
}): ReactElement {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  const confirm = async () => {
    setDeleting(true)
    setFailed(false)
    const result = await remove(chatId, continuityToken)
    if (result.status === 'deleted' || result.status === 'not-found') {
      setFlash(page.deleted)
      router.replace(STUDENT_DESTINATIONS.campusBot.href)
      return
    }
    if (result.status === 'signed-out') { window.location.assign(signInHref); return }
    if (result.status === 'session-changed') { window.location.assign(reloadHref); return }
    if (result.status === 'disabled') { router.refresh(); return }
    setDeleting(false)
    setFailed(true)
  }
  return <AlertDialog open={open} onOpenChange={next => { if (!deleting) { setOpen(next); setFailed(false) } }}>
    <AlertDialogTrigger asChild>
      <button type="button" className={studentAction(btnGhost, 'bg-student-surface', 'campus-bot-delete')}
        aria-label={page.deleteChat}>
        <Trash2 aria-hidden="true" size={18} strokeWidth={1.75} /><span className="campus-bot-delete-label">{page.deleteChat}</span>
      </button>
    </AlertDialogTrigger>
    <AlertDialogContent className="student-practice-dialog z-[70] motion-reduce:!animate-none">
      <AlertDialogHeader>
        <AlertDialogTitle className="text-left text-[20px] font-bold text-student-primary">{page.deleteTitle}</AlertDialogTitle>
        <AlertDialogDescription className="text-left text-[15px] leading-[1.5] text-student-text-secondary">
          {page.deleteLine}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {failed ? <p role="alert" className="campus-bot-delete-failed">{page.deleteFailed}</p> : null}
      <AlertDialogFooter className="student-practice-foot sm:space-x-0">
        <AlertDialogAction className={studentAction(btnGhost)} disabled={deleting}
          onClick={event => { event.preventDefault(); if (!deleting) void confirm() }}>{page.deleteChat}</AlertDialogAction>
        <AlertDialogCancel className={studentAction(btnNavy, studentFocusDark, 'mt-0 hover:text-student-primary-text')}
          disabled={deleting}>{page.cancel}</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}
