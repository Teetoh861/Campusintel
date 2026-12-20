// app/courses/[slug]/progress/report.tsx — The report: the headline, Revise next, each started topic, and exam scores.
// Only this student's own figures; a band is always its word beside its colour.
import Link from 'next/link'
import { btnNavy } from '@/components/chrome/ui'
import { studentAction, studentFocusDark } from '@/components/student/ui'
import { EXAM_CHART_MIN, PROGRESS_COPY, examRows, headerLine, notStartedTopics, reviseNext, startedTopics, topicBand,
  topicFigures } from '@/lib/practice/course-progress'
import type { CourseProgress, ExamScore, ProgressBand, ProgressTopic } from '@/lib/practice/course-progress'
import type { ReactElement, ReactNode } from 'react'

/** A square of the band's colour beside its word: never colour alone, never a pill. */
function BandMark({ band }: { band: ProgressBand }): ReactElement {
  return <span className="student-progress-band" data-band={band.toLowerCase()}>
    <span className="student-progress-swatch" aria-hidden="true" /><b>{band}</b>
  </span>
}

function TopicText({ topic }: { topic: ProgressTopic }): ReactElement {
  const band = topicBand(topic)
  return <span className="student-topic-text">
    <b>{topic.topic}</b>
    <span>{band !== null && <><BandMark band={band} />{' · '}</>}{topicFigures(topic)}</span>
  </span>
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }): ReactElement {
  return <section aria-labelledby={id} className="student-progress-section">
    <h2 id={id} className="student-section-title">{title}</h2>
    {children}
  </section>
}

/** The lowest banded topics, each with its practice, then the topics not started yet on one line. */
function ReviseNext({ topics, practiceHref }: { topics: ReadonlyArray<ProgressTopic>; practiceHref: string }): ReactElement | null {
  const revise = reviseNext(topics)
  const notStarted = notStartedTopics(topics)
  if (revise.length === 0 && notStarted.length === 0) return null
  return <Section id="progress-revise-title" title={PROGRESS_COPY.reviseNext}>
    {revise.length > 0 && <ol className="student-progress-list">
      {revise.map(topic => <li key={topic.topic}>
        <TopicText topic={topic} />
        <Link href={`${practiceHref}?topic=${encodeURIComponent(topic.topic)}`} prefetch={false}
          aria-label={`${PROGRESS_COPY.practise} ${topic.topic}`} className={studentAction(btnNavy, studentFocusDark)}>
          {PROGRESS_COPY.practise}
        </Link>
      </li>)}
    </ol>}
    {notStarted.length > 0 && <p className="student-meta">{`${PROGRESS_COPY.notStarted}: ${notStarted.join(', ')}`}</p>}
  </Section>
}

/** Every topic with an answer, in the course's order. */
function Topics({ topics }: { topics: ReadonlyArray<ProgressTopic> }): ReactElement | null {
  const started = startedTopics(topics)
  if (started.length === 0) return null
  return <Section id="progress-topics-title" title={PROGRESS_COPY.topics}>
    <ol className="student-progress-list">
      {started.map(topic => <li key={topic.topic}><TopicText topic={topic} /></li>)}
    </ol>
  </Section>
}

/** The last exams oldest first as bars with their dates; a single exam is its score and date. */
function ExamScores({ exams }: { exams: ReadonlyArray<ExamScore> }): ReactElement | null {
  const rows = examRows(exams)
  if (rows.length === 0) return null
  return <Section id="progress-exams-title" title={PROGRESS_COPY.examScores}>
    {rows.length < EXAM_CHART_MIN ? <p className="student-progress-single">{`${rows[0].percent}% · ${rows[0].date}`}</p>
      : <ol className="student-progress-exams">
        {rows.map(row => <li key={row.key}>
          <span className="student-progress-exam-date">{row.date}</span>
          <span className="student-progress-exam-bar" aria-hidden="true"><span style={{ width: `${row.percent}%` }} /></span>
          <span className="student-progress-exam-score">{`${row.percent}%`}</span>
        </li>)}
      </ol>}
  </Section>
}

/** The whole report. `practiceHref` is the course's practice page; a topic's practice adds ?topic=. */
export function ProgressReport({ progress, practiceHref }: { progress: CourseProgress; practiceHref: string }): ReactElement {
  return <div className="student-progress">
    <div className="student-progress-summary">
      <p className="student-progress-headline">{headerLine(progress)}</p>
      {progress.excluded && <p className="student-meta">{PROGRESS_COPY.currentBank}</p>}
    </div>
    <ReviseNext topics={progress.topics} practiceHref={practiceHref} />
    <Topics topics={progress.topics} />
    <ExamScores exams={progress.exams} />
  </div>
}
