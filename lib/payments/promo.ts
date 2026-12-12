// lib/payments/promo.ts — Promo codes on the confirm screen (20261212120000_promo_codes.sql). The address carries the
// code the student applied; the database decides whether it takes money off this plan for this student now, and the
// order checks it again when they pay.
import 'server-only'
import { z } from 'zod'
import type { PlanKey } from '@/lib/entitlements/contract'
import type { createClient } from '@/lib/supabase/server'

type StudentClient = Awaited<ReturnType<typeof createClient>>

/** A code as the database keeps it: capitals and digits. */
export const PROMO_CODE = /^[A-Z0-9]{3,32}$/

/** What the student typed, trimmed and in capitals; null when there is nothing. A long address value is cut short (it
 *  is not a code either way). */
export function typedPromoCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  return code === '' ? null : code.slice(0, 64)
}

export type PromoProblem = 'invalid' | 'ended' | 'used' | 'not-for-plan' | 'unavailable'
export type PromoQuote =
  | { state: 'valid'; code: string; discountKobo: number; listPriceKobo: number; amountKobo: number }
  // A code for one department, and the student's profile is in another: the department it is for, by its name.
  | { state: 'not-for-department'; code: string; department: string }
  | { state: PromoProblem; code: string }

const kobo = z.number().int().positive()
const quoteAnswer = z.union([
  z.object({ state: z.literal('valid'), code: z.string().regex(PROMO_CODE), discount_kobo: kobo, list_price_kobo: kobo,
    amount_kobo: kobo }),
  z.object({ state: z.literal('not-for-department'), department: z.string().trim().min(1).max(120) }),
  z.object({ state: z.enum(['invalid', 'ended', 'used', 'not-for-plan']) }),
])

/** Whether the typed code takes money off this plan now. A read that fails is 'unavailable', never a refusal. */
export async function readPromoQuote(client: StudentClient, plan: PlanKey, code: string): Promise<PromoQuote> {
  if (!PROMO_CODE.test(code)) return { state: 'invalid', code }
  try {
    const { data, error } = await client.rpc('promo_code_quote', { p_plan: plan, p_code: code })
    const parsed = quoteAnswer.safeParse(data)
    if (error || !parsed.success) return { state: 'unavailable', code }
    const quote = parsed.data
    if (quote.state === 'valid') {
      return { state: 'valid', code: quote.code, discountKobo: quote.discount_kobo, listPriceKobo: quote.list_price_kobo,
        amountKobo: quote.amount_kobo }
    }
    return quote.state === 'not-for-department' ? { state: quote.state, code, department: quote.department }
      : { state: quote.state, code }
  } catch {
    return { state: 'unavailable', code }
  }
}
