// components/student/PageBand.tsx — Full-width Student App context with a bounded workspace.
import { StudentTrail } from './StudentTrail'
import type { ReactElement, ReactNode, Ref } from 'react'

/** Present a page's verified context, identity and optional supporting action. */
export function PageBand({ title, lede, context, aside, titleRef, course, trail = true }: {
  title: string
  course?: { code: string; href?: string }
  trail?: boolean
  lede?: string
  context?: ReactNode
  aside?: ReactNode
  // A screen that enters by transition can own its heading as the programmatic focus destination.
  titleRef?: Ref<HTMLHeadingElement>
}): ReactElement {
  return <header className="student-page-band">
    <div className="student-workspace student-page-band-inner">
      <div className="student-page-band-body">
        {trail && <StudentTrail code={course?.code} courseHref={course?.href} />}
        {context && <div className="student-page-band-context">{context}</div>}
        <h1 className="student-page-band-title" ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h1>
        {lede && <p className="student-page-band-lede">{lede}</p>}
      </div>
      {aside && <div className="student-page-band-aside">{aside}</div>}
    </div>
  </header>
}
