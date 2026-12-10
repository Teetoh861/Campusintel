import { dayOrdinal } from './dates'
import { add, decimal, exact, multiply, nonNegativeUnits, subtract, ZERO } from './exact'
import type { Exact } from './exact'

export type TokenCounts = Readonly<{
  uncachedInput: bigint; cacheWrite: bigint; cacheRead: bigint; output: bigint
  cacheWrite1h?: bigint
}>
export type TokenRates = Readonly<{
  uncachedInput: string; cacheWrite: string; cacheRead: string; output: string
  cacheWrite1h?: string
}>
export type PriceVersion = Readonly<{
  id: string; model: string; effectiveFrom: string; effectiveTo?: string
  rates: TokenRates
  inputTokensFrom?: bigint; inputTokensToExclusive?: bigint
}>
export type FxRate = Readonly<{ id: string; rateDate: string; ngnPerUsd: string }>
type ByType = Readonly<{ uncachedInput: Exact; cacheWrite: Exact; cacheRead: Exact; output: Exact }>
type DollarCost = Readonly<{ model: string; priceVersionId: string; usageDay: string; usdByType: ByType; totalUsd: Exact }>
export type StepCost =
  | Readonly<{ state: 'unknown'; reason: 'usage-missing' | 'price-missing' | 'price-not-applicable' | 'cache-write-price-missing' }>
  | (DollarCost & Readonly<{ state: 'usd-only'; reason: 'rate-missing' }>)
  | (DollarCost & Readonly<{ state: 'valued'; fxRateId: string; fxRateDate: string; ngnPerUsd: string;
      usedPreviousRate: boolean; ngnByType: ByType; totalNgn: Exact; totalKobo: Exact }>)
export type StepCostInput = Readonly<{
  model: string; usageDay: string; usage: TokenCounts | null; price: PriceVersion | null; rates: readonly FxRate[]
}>
const PER_MILLION = BigInt(1_000_000)
const KOBO_PER_NAIRA = BigInt(100)

function requireIdentity(value: string): void {
  if (typeof value !== 'string' || value.length === 0 || value.length > 120 || value.trim() !== value) {
    throw new RangeError('Snapshot identity is required')
  }
}

function sumTypes(costs: ByType): Exact {
  return add(add(costs.uncachedInput, costs.cacheWrite), add(costs.cacheRead, costs.output))
}

/** Select an available published rate on/before the usage day, never a future day's rate. */
export function selectPublishedRate(usageDay: string, rates: readonly FxRate[]): FxRate | null {
  dayOrdinal(usageDay)
  const seenDates = new Set<string>()
  let selected: FxRate | null = null
  for (const rate of rates) {
    requireIdentity(rate.id); dayOrdinal(rate.rateDate)
    if (decimal(rate.ngnPerUsd).numerator === ZERO) throw new RangeError('Exchange rate must be positive')
    if (seenDates.has(rate.rateDate)) throw new RangeError('Supply one approved exchange-rate version per date')
    seenDates.add(rate.rateDate)
    if (rate.rateDate <= usageDay && (selected === null || rate.rateDate > selected.rateDate)) {
      selected = Object.freeze({ id: rate.id, rateDate: rate.rateDate, ngnPerUsd: rate.ngnPerUsd })
    }
  }
  return selected
}

/** Price one actual writer/checker call using supplied immutable snapshots; never quota weights or live tariffs. */
export function stepCost(input: StepCostInput): StepCost {
  requireIdentity(input.model); dayOrdinal(input.usageDay)
  if (input.usage === null) return Object.freeze({ state: 'unknown', reason: 'usage-missing' })
  const usage = input.usage
  for (const count of [usage.uncachedInput, usage.cacheWrite, usage.cacheRead, usage.output]) nonNegativeUnits(count)
  const oneHour = nonNegativeUnits(usage.cacheWrite1h ?? ZERO)
  if (oneHour > usage.cacheWrite) throw new RangeError('One-hour cache writes cannot exceed all cache writes')
  const price = input.price
  if (price === null) return Object.freeze({ state: 'unknown', reason: 'price-missing' })
  requireIdentity(price.id); requireIdentity(price.model); dayOrdinal(price.effectiveFrom)
  if (price.effectiveTo !== undefined && dayOrdinal(price.effectiveTo) <= dayOrdinal(price.effectiveFrom)) {
    throw new RangeError('Price validity range must be increasing')
  }
  const promptTokens = usage.uncachedInput + usage.cacheWrite + usage.cacheRead
  const minimum = nonNegativeUnits(price.inputTokensFrom ?? ZERO)
  const maximum = price.inputTokensToExclusive === undefined ? null : nonNegativeUnits(price.inputTokensToExclusive)
  if (maximum !== null && maximum <= minimum) throw new RangeError('Price input tier must be increasing')
  if (price.model !== input.model || input.usageDay < price.effectiveFrom ||
      (price.effectiveTo !== undefined && input.usageDay >= price.effectiveTo) || promptTokens < minimum ||
      (maximum !== null && promptTokens >= maximum)) {
    return Object.freeze({ state: 'unknown', reason: 'price-not-applicable' })
  }
  const oneHourRate = price.rates.cacheWrite1h
  if (oneHour > ZERO && oneHourRate === undefined) {
    return Object.freeze({ state: 'unknown', reason: 'cache-write-price-missing' })
  }
  const cost = (tokens: bigint, rate: string): Exact => multiply(exact(tokens, PER_MILLION), decimal(rate))
  const cacheWrite = add(cost(usage.cacheWrite - oneHour, price.rates.cacheWrite),
    oneHourRate === undefined ? exact(ZERO) : cost(oneHour, oneHourRate))
  const usdByType = Object.freeze({ uncachedInput: cost(usage.uncachedInput, price.rates.uncachedInput),
    cacheWrite, cacheRead: cost(usage.cacheRead, price.rates.cacheRead), output: cost(usage.output, price.rates.output) })
  const dollars: DollarCost = Object.freeze({ model: input.model, priceVersionId: price.id, usageDay: input.usageDay,
    usdByType, totalUsd: sumTypes(usdByType) })
  const rate = selectPublishedRate(input.usageDay, input.rates)
  if (rate === null) return Object.freeze({ ...dollars, state: 'usd-only', reason: 'rate-missing' })
  const fx = decimal(rate.ngnPerUsd)
  const ngnByType = Object.freeze({ uncachedInput: multiply(usdByType.uncachedInput, fx),
    cacheWrite: multiply(usdByType.cacheWrite, fx), cacheRead: multiply(usdByType.cacheRead, fx),
    output: multiply(usdByType.output, fx) })
  const totalNgn = sumTypes(ngnByType)
  return Object.freeze({ ...dollars, state: 'valued', fxRateId: rate.id, fxRateDate: rate.rateDate,
    ngnPerUsd: rate.ngnPerUsd, usedPreviousRate: rate.rateDate !== input.usageDay, ngnByType, totalNgn,
    totalKobo: multiply(totalNgn, exact(KOBO_PER_NAIRA)) })
}

/** Cost delta in dollars; provider credits/discounts and scope differences are interpreted by the caller. */
export function billDifference(providerUsd: Exact, measuredUsd: Exact): Exact {
  nonNegativeUnits(providerUsd.numerator); nonNegativeUnits(measuredUsd.numerator)
  return subtract(providerUsd, measuredUsd)
}
