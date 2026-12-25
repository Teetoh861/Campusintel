// lib/student-emails/server.ts — Production wiring for the student payment emails: the payments' service-role database
// calls, the payment alerts' sending key and the site address (NEXT_PUBLIC_SITE_URL) for links.
import 'server-only'
import { getAuthOrigin } from '@/lib/auth/config'
import { createServiceRpc } from '@/lib/payments/server'
import type { StudentEmailRouteDeps } from './route'
import { readStudentEmailKey } from './send'

export function defaultStudentEmailDeps(): StudentEmailRouteDeps {
  return { cronSecret: process.env.CRON_SECRET,
    runDeps: () => ({ rpc: createServiceRpc(), apiKey: readStudentEmailKey(), origin: getAuthOrigin() }) }
}
