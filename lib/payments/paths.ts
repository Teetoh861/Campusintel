// lib/payments/paths.ts — Where the plan and payment screens live (client-safe).
import type { PlanKey } from '@/lib/entitlements/contract'

export const PAYMENT_TERMS_PATH = '/payment-terms'
export const CHECKOUT_PATH = '/access/checkout'
export const RECEIPTS_PATH = '/access/receipts'
/** The confirm screen's address parameter for the promo code the student applied. */
export const PROMO_PARAM = 'code'
/** The promo code field on the confirm screen, where Apply and a refusal for the student's department land. */
export const PROMO_ANCHOR = 'promo'

/** Confirm courses for one plan: every Pay goes here first. An applied promo code stays with it. */
export function checkoutHref(plan: PlanKey, promoCode?: string | null): string {
  return `${CHECKOUT_PATH}?plan=${plan}${promoCode ? `&${PROMO_PARAM}=${encodeURIComponent(promoCode)}` : ''}`
}
