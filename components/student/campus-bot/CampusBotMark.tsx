// components/student/campus-bot/CampusBotMark.tsx — The landing page's Campus Bot image, small, beside the words
// "Campus Bot" in the menu and on the Campus Bot page. Decorative: the words beside it name it.
import Image from 'next/image'
import type { ReactElement } from 'react'

export function CampusBotMark({ size }: { size: 20 | 32 }): ReactElement {
  return <Image src="/landing/campus-bot.png" width={420} height={400} alt="" sizes={`${size}px`}
    className="student-campus-bot-mark" style={{ width: size, height: 'auto' }} />
}
