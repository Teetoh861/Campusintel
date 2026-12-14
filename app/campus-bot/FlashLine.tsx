// app/campus-bot/FlashLine.tsx — The line a deleted chat leaves on the list ("Chat deleted."): announced once, gone
// after the student's next tap or key. The status region is on the page before its line, so it is read out.
'use client'

import { useEffect, useState } from 'react'
import { clearFlash, peekFlash } from './flash'
import type { ReactElement } from 'react'

export function FlashLine(): ReactElement {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    const carried = peekFlash()
    clearFlash()
    if (carried !== null) setText(carried)
  }, [])
  useEffect(() => {
    if (text === null) return
    const hide = () => setText(null)
    window.addEventListener('pointerdown', hide)
    window.addEventListener('keydown', hide)
    return () => { window.removeEventListener('pointerdown', hide); window.removeEventListener('keydown', hide) }
  }, [text])
  return <p role="status" className="campus-bot-flash">{text}</p>
}
