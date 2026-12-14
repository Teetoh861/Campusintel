// app/campus-bot/Composer.tsx — The message box at the foot of a chat: it grows with the message up to five lines, then
// scrolls. Enter sends; Shift+Enter starts a new line. While a check question waits, it asks for the answer.
'use client'

import { Send } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { studentFocusDark } from '@/components/student/ui'
import { CHAT_LIMITS } from '@/lib/campus-bot/contract'
import { CAMPUS_BOT_COPY } from '@/lib/campus-bot/copy'
import type { FormEvent, ReactElement, RefObject } from 'react'

const MAX_HEIGHT_PX = 136 // five 22.4px lines, the padding and the border

/** `busy`: a message is on its way (typing goes on, sending waits). `closed`: nothing can be sent until the notice
 *  above is dealt with. */
export function Composer({ placeholder, draft, busy, closed, fieldRef, onDraft, onSend }: {
  placeholder: string; draft: string; busy: boolean; closed: boolean; fieldRef: RefObject<HTMLTextAreaElement | null>
  onDraft: (value: string) => void; onSend: () => void
}): ReactElement {
  const own = useRef<HTMLTextAreaElement | null>(null)
  useLayoutEffect(() => {
    const field = own.current
    if (field === null) return
    field.style.height = 'auto'
    field.style.height = `${Math.min(field.scrollHeight + 2, MAX_HEIGHT_PX)}px`
  }, [draft])
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); onSend() }
  return <form className="campus-bot-composer" onSubmit={submit}>
    <label htmlFor="campus-bot-message" className="sr-only">{placeholder}</label>
    <textarea id="campus-bot-message" rows={1} className="campus-bot-field student-focus-control"
      ref={field => { own.current = field; fieldRef.current = field }}
      value={draft} maxLength={CHAT_LIMITS.messageChars} placeholder={placeholder} autoComplete="off" enterKeyHint="send"
      disabled={closed}
      onChange={event => onDraft(event.target.value)}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
        event.preventDefault()
        onSend()
      }} />
    <button type="submit" className={`campus-bot-send ${studentFocusDark}`} aria-label={CAMPUS_BOT_COPY.send}
      disabled={busy || closed || draft.trim() === ''}><Send aria-hidden="true" size={20} strokeWidth={1.75} /></button>
  </form>
}
