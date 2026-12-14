// lib/campus-bot/service.ts — What every Supabase-backed Campus Bot flow shares (Explain, Ask Campus Bot and the Campus
// Bot page): the server-only client for the service-role functions, the line a student without Campus Bot reads, the
// private provider signal, and the shapes the admission functions share.
import 'server-only'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { AI_ADMISSION_TIMEOUT_MS, AI_SETTLEMENT_TIMEOUT_MS } from '@/lib/ai-practice/lifetime'
import { formatProviderDiagnostic } from '@/lib/ai-practice/provider'
import { getAuthSecretKey, getSupabaseConfig } from '@/lib/auth/config'
import { trialWording } from '@/lib/entitlements/presentation'
import { readEntitlementForVerifiedStudent, readPlansOnSale } from '@/lib/entitlements/server'
import type { UsageReport } from '@/lib/ai-practice/contract'
import type { ProviderDiagnostic, ProviderErrorCode, QuestionGenerationProvider } from '@/lib/ai-practice/provider'
import type { createClient } from '@/lib/supabase/server'
import type { CampusBotNoticeKind } from './contract'

export type StudentClient = Awaited<ReturnType<typeof createClient>>
export type ServiceClient = SupabaseClient

export const uuid = z.string().uuid()
const providerModel = z.string().regex(/^claude-[a-z0-9-]{1,60}$/)
export const limits = z.object({ model: providerModel, max_input_tokens: z.number().int().min(1).max(1_000_000),
  max_output_tokens: z.number().int().min(1).max(1_000_000) })
export const courseLabel = z.object({ code: z.string().nullable(), title: z.string().nullable() })
export const limitRow = z.object({ state: z.enum(['session-limit', 'week-limit']),
  resets_at: z.string().min(1).nullable() })

export function usageJson(usage: UsageReport | null): Record<string, unknown> | null {
  return usage === null ? null : { ...usage }
}

export function createCampusBotServiceClient(): ServiceClient {
  // Server-only client for the Campus Bot RPCs; mirrors lib/practice/server.ts.
  return createServiceClient(getSupabaseConfig().url, getAuthSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export type SharedEnv = {
  provider: QuestionGenerationProvider | null
  notice(): Promise<CampusBotNoticeKind>
  plansOnSale(): Promise<boolean>
  reportProviderProblem(code: ProviderErrorCode, diagnostic: ProviderDiagnostic): void
}

export function sharedEnv(client: StudentClient, provider: QuestionGenerationProvider | null): SharedEnv {
  return {
    provider,
    async notice(): Promise<CampusBotNoticeKind> {
      // Plans on sale: subscribe. A free pass this student can still start: the pass. Otherwise, or unread: a plan.
      const read = await readEntitlementForVerifiedStudent(client).catch(() => null)
      if (read === null || read.status !== 'ok') return 'plan'
      if (read.entitlement.plans_on_sale) return 'subscribe'
      return trialWording(read.entitlement).passAvailable ? 'free-pass' : 'plan'
    },
    plansOnSale: () => readPlansOnSale(client).catch(() => false),
    reportProviderProblem(code: ProviderErrorCode, diagnostic: ProviderDiagnostic) {
      // Private operator signal: failure class, HTTP status, error type and request id. No student data or secret.
      console.error(`campus-bot: provider failure ${formatProviderDiagnostic(code, diagnostic)}`)
    },
  }
}

// A reservation must outlast everything the request can still do, or a slow request could be charged after its
// reservation was released to another.
export function outlasts(reservationSeconds: number, callsMs: number): boolean {
  return reservationSeconds * 1000 > AI_ADMISSION_TIMEOUT_MS + callsMs + AI_SETTLEMENT_TIMEOUT_MS
}
