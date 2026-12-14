// components/student/PageBand.tsx — Full-width Student App context with a bounded workspace.
import { StudentTrail } from './StudentTrail'
import type { TrailBack } from './StudentTrail'
import type { ReactElement, ReactNode, Ref } from 'react'

/** Present a page's verified context, identity and optional supporting action. */
export function PageBand({ title, lede, context, aside, titleRef, course, trail = true, back, trailContent, titleAction,
  titleIcon }: {
  title: string
  /** A small image before the title's words (the Campus Bot page's mark). */
  titleIcon?: ReactNode
  course?: { code: string; href: string }
  trail?: boolean
  /** The page's own way back, in place of the course or the Dashboard. */
  back?: TrailBack
  /** A page that composes its own trail (the Campus Bot chats) passes it whole. */
  trailContent?: ReactNode
  /** A small control kept on the title's line (a chat's Delete). */
  titleAction?: ReactNode
  lede?: string
  context?: ReactNode
  aside?: ReactNode
  // A screen that enters by transition can own its heading as the programmatic focus destination.
  titleRef?: Ref<HTMLHeadingElement>
}): ReactElement {
  const heading = <h1 className="student-page-band-title" data-icon={titleIcon ? '' : undefined} ref={titleRef}
    tabIndex={titleRef ? -1 : undefined}>{titleIcon ? <>{titleIcon}{title}</> : title}</h1>
  return <header className="student-page-band">
    <div className="student-workspace student-page-band-inner">
      <div className="student-page-band-body">
        {trail && (trailContent ?? <StudentTrail code={course?.code} courseHref={course?.href} back={back} />)}
        {context && <div className="student-page-band-context">{context}</div>}
        {titleAction ? <div className="student-page-band-title-row">{heading}{titleAction}</div> : heading}
        {lede && <p className="student-page-band-lede">{lede}</p>}
      </div>
      {aside && <div className="student-page-band-aside">{aside}</div>}
    </div>
  </header>
}
