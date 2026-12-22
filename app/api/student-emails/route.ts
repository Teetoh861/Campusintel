// app/api/student-emails/route.ts — Scheduled student payment emails: confirmations and plan-ending reminders. Invoke
// with `Authorization: Bearer $CRON_SECRET` (the Vercel Cron convention). See docs/student-emails-operations.md.
import { handleStudentEmails } from '@/lib/student-emails/route'
import { defaultStudentEmailDeps } from '@/lib/student-emails/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(request: Request): Promise<Response> {
  return handleStudentEmails(request, defaultStudentEmailDeps())
}
