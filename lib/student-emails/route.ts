// lib/student-emails/route.ts — The cron answer for the student payment emails: Vercel Cron's bearer secret (the same
// rule as the payment reconcile), one bounded run, and a private answer with counts only. A failure answers 503 and
// leaves every queued email for the next run.
import 'server-only'
import { isAuthorizedCronRequest } from '@/lib/payments/routes'
import { runStudentEmails } from './run'
import type { StudentEmailDeps, StudentEmailRun } from './run'

// Inside the function's 60 seconds: the last send starts with room to finish and be recorded.
export const STUDENT_EMAIL_RUN_BUDGET_MS = 50_000

export type StudentEmailRouteDeps = { cronSecret: string | undefined; now?: () => number;
  /** Read only after the request is authorised: it reads the service key and the site address. */
  runDeps: () => StudentEmailDeps; run?: (deps: StudentEmailDeps, deadline: number) => Promise<StudentEmailRun> }

function privateJson(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json',
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
}

export async function handleStudentEmails(request: Request, deps: StudentEmailRouteDeps): Promise<Response> {
  if (!isAuthorizedCronRequest(request.headers.get('authorization'), deps.cronSecret)) {
    return privateJson({ status: 'unauthorized' }, 401)
  }
  const now = deps.now ?? Date.now
  const deadline = now() + STUDENT_EMAIL_RUN_BUDGET_MS
  try {
    const result = await (deps.run ?? runStudentEmails)({ now, ...deps.runDeps() }, deadline)
    return privateJson({ status: 'ok', ...result }, 200)
  } catch (error) {
    // The error's name only: never a message, which could carry an address or a database detail.
    console.error('student emails: run failed', error instanceof Error ? error.name : 'unknown')
    return privateJson({ status: 'unavailable' }, 503)
  }
}
