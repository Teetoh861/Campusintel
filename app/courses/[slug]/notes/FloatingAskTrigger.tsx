import { MessageCircle } from 'lucide-react'
import { studentFocusDark } from '@/components/student/ui'
import { SheetTrigger } from '@/components/ui/sheet'
import type { ReactElement, Ref } from 'react'

/** Open the enclosing Ask sheet from the floating button. */
export function FloatingAskTrigger({ buttonRef }: { buttonRef: Ref<HTMLButtonElement> }): ReactElement {
  return <SheetTrigger asChild>
    <button ref={buttonRef} type="button" className={`student-ask-floating ${studentFocusDark}`}
      aria-label="Ask Campus Bot">
      <MessageCircle aria-hidden="true" size={24} strokeWidth={1.75} />
    </button>
  </SheetTrigger>
}

/** Return focus to the available trigger without scrolling the topic. */
export function focusAskTrigger(event: Event, target: HTMLButtonElement | null): void {
  event.preventDefault()
  target?.focus({ preventScroll: true })
}
