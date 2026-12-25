// lib/payments/fee.ts — What a student pays in all: the price after any promo, and Bachs' processing fee on top. Bachs
// adds the fee itself (its account setting: the customer pays); we send it the price only, so this decides what the
// checkout page shows and what a confirmed payment is compared with, never what is charged.
import 'server-only'

// 1.5% for bank transfer and OPay, never more than NGN 2,000 a payment (docs.bachs.io/for-you/fees, 25 December 2026).
const FEE_CAP_KOBO = 200_000
// price x 15 / 1000 is 3 kobo for each NGN 2, so it is exact only for a price in whole NGN 2 steps.
const STEP_KOBO = 200
const FEE_PER_STEP_KOBO = 3

export type CheckoutTotal = { priceKobo: number; feeKobo: number; totalKobo: number }

/** The price, the fee and the total to pay, in whole kobo. Null, with a log line, for a price whose fee would not be
 *  exact: a student is never shown a total Bachs might not ask for. */
export function checkoutTotal(priceKobo: number): CheckoutTotal | null {
  if (!Number.isSafeInteger(priceKobo) || priceKobo <= 0 || priceKobo % STEP_KOBO !== 0) {
    console.error('payments: price refused, not a whole multiple of NGN 2', `price_kobo=${priceKobo}`)
    return null
  }
  const feeKobo = Math.min((priceKobo / STEP_KOBO) * FEE_PER_STEP_KOBO, FEE_CAP_KOBO)
  return { priceKobo, feeKobo, totalKobo: priceKobo + feeKobo }
}
