// app/my-courses/direct-entry/loading.tsx — The picker's own placeholder, so opening it never shows My Courses' register.
import { CourseRegisterSkeleton } from '@/components/student/CourseRegisterSkeleton'
import { PageBand } from '@/components/student/PageBand'
import { StudentLoadingState } from '@/components/student/StudentLoadingState'
import { StudentPage } from '@/components/student/StudentPage'
import type { ReactElement } from 'react'

export default function Loading(): ReactElement {
  return <StudentPage band={<PageBand title="First-year GST courses" trail={false} />}>
    <StudentLoadingState message="Loading your first-year GST courses.">
      <CourseRegisterSkeleton rows={2} columns="single" />
    </StudentLoadingState>
  </StudentPage>
}
