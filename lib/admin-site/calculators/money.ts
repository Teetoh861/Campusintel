import { containsDay, rangeDays } from './dates'
import type { DateRange } from './dates'
import { compare, decimal, divide, exact, formatExact, nonNegativeUnits, subtract, ZERO } from './exact'
import type { Exact } from './exact'

const KOBO_PER_NAIRA = BigInt(100)
export type CashEvent = Readonly<{
  kind: 'receipt' | 'refund' | 'expense'
  paidOn: string
  amountKobo: bigint
}>
export type CashTotals = Readonly<{ moneyInKobo: bigint; moneyOutKobo: bigint; profitKobo: bigint }>

/** Parse a non-negative naira amount with at most two decimal places into integer kobo. */
export function parseNaira(value: string): bigint {
  const amount = decimal(value, 2)
  return amount.numerator * KOBO_PER_NAIRA / amount.denominator
}

/** Format signed cash kobo exactly, including negative net movement. */
export function formatKobo(kobo: bigint): string {
  return formatExact(exact(kobo, KOBO_PER_NAIRA), 2)
}

/** Sum canonical verified NGN cash facts; refund paidOn is its settlement date. No verification or deduplication I/O. */
export function cashTotals(events: readonly CashEvent[], period: DateRange): CashTotals {
  rangeDays(period)
  let moneyInKobo = ZERO
  let moneyOutKobo = ZERO
  for (const event of events) {
    const amount = nonNegativeUnits(event.amountKobo)
    if (!['receipt', 'refund', 'expense'].includes(event.kind)) throw new RangeError('Unknown cash event')
    if (!containsDay(period, event.paidOn)) continue
    if (event.kind === 'receipt') moneyInKobo += amount
    else if (event.kind === 'refund') moneyInKobo -= amount
    else moneyOutKobo += amount
  }
  return Object.freeze({ moneyInKobo, moneyOutKobo, profitKobo: moneyInKobo - moneyOutKobo })
}

/** Plan margin is a fraction of earned revenue, with both inputs in exact kobo; zero revenue is unavailable. */
export function planMargin(earnedKobo: Exact, botCostKobo: Exact): Exact | null {
  const revenue = exact(earnedKobo.numerator, earnedKobo.denominator)
  const cost = exact(botCostKobo.numerator, botCostKobo.denominator)
  if (revenue.numerator < ZERO || cost.numerator < ZERO) throw new RangeError('Revenue and cost must be non-negative')
  return revenue.numerator === ZERO ? null : divide(subtract(revenue, cost), revenue)
}

/** The inclusive 40-60% plan-margin target, without treating above-range margin as an error. */
export function marginBand(margin: Exact | null): 'below' | 'within' | 'above' | null {
  if (margin === null) return null
  return compare(margin, exact(BigInt(2), BigInt(5))) < 0 ? 'below'
    : compare(margin, exact(BigInt(3), BigInt(5))) > 0 ? 'above' : 'within'
}
