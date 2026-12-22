// app/courses/[slug]/formulas/page.tsx — A course's formulas, behind the same access as its study guide: one closed
// section a guide topic, which opens to that topic's formulas.
import { notFound } from 'next/navigation'
import { StudentAccessGate } from '@/components/auth/StudentAccessGate'
import { PageBand } from '@/components/student/PageBand'
import { StudentPage } from '@/components/student/StudentPage'
import { notesBlocked, resolve } from '../notes/shared'
import { FormulaSections } from './sections'
import type { ReactElement } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Formulas | CampusIntell', robots: { index: false, follow: false } }

export default async function FormulasPage({ params }: { params: Promise<{ slug: string }> }): Promise<ReactElement> {
  const { slug } = await params
  return <StudentAccessGate returnPath={`/courses/${slug}/formulas`} withoutSelection={{ freeCourse: slug }}>
    {() => <Formulas slug={slug} />}
  </StudentAccessGate>
}

async function Formulas({ slug }: { slug: string }): Promise<ReactElement> {
  const result = await resolve(slug)
  const blocked = await notesBlocked(result, slug, `/courses/${slug}/formulas`, 'Formulas')
  if (blocked) return blocked
  if (result.status !== 'ready' || result.formulas.length === 0) return notFound()
  const { course, notes, formulas } = result
  return <StudentPage band={<PageBand title="Formulas" course={course} context={<p>{course.code} · {course.title}</p>} />}>
    <FormulaSections sheet={formulas} notes={notes} />
  </StudentPage>
}
