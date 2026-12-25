// lib/payments/paths.ts — Where the plan and payment screens live (client-safe).
import type { PlanKey } from '@/lib/entitlements/contract'

export const PAYMENT_TERMS_PATH = '/payment-terms'
export const CHECKOUT_PATH = '/access/checkout'
export const CHECKOUT_RETURN_PATH = '/access/checkout/return'
export const RECEIPTS_PATH = '/access/receipts'
/** On the return page's address when the student left the payment page without paying (the cancel address in bachs.ts).
 *  It only chooses the words while an order is unpaid; our order alone says whether it is paid. */
export const CANCELLED_PARAM = 'cancelled'
export const CANCELLED_VALUE = '1'
/** The confirm screen's address parameter for the promo code the student applied. */
export const PROMO_PARAM = 'code'
/** The promo code field on the confirm screen, where Apply and a refusal for the student's department land. */
export const PROMO_ANCHOR = 'promo'

/** The return page for one order, as our payment partner and sign-in come back to it. */
export function orderReturnHref(orderId: string): string {
  return `${CHECKOUT_RETURN_PATH}?order=${orderId}`
}

/** Confirm courses for one plan: every Pay goes here first. An applied promo code stays with it. */
export function checkoutHref(plan: PlanKey, promoCode?: string | null): string {
  return `${CHECKOUT_PATH}?plan=${plan}${promoCode ? `&${PROMO_PARAM}=${encodeURIComponent(promoCode)}` : ''}`
}
