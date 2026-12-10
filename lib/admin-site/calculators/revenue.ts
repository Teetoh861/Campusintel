import { dayOrdinal, overlapDays, rangeDays } from './dates'
import type { DateRange } from './dates'
import { exact, nonNegativeUnits, ZERO } from './exact'
import type { Exact } from './exact'

export type RevenueScheduleInput = Readonly<{
  versionId: string
  planKey: string
  netBasisKobo: bigint
  spans: readonly DateRange[]
}>
export type RevenueSchedule = RevenueScheduleInput & Readonly<{ serviceDays: number }>

/** Plan-price revenue only: excess receipts/refunds stay outside this basis; settled plan refunds reduce it. */
export function netPlanBasis(receivedKobo: bigint, planPriceKobo: bigint, settledPlanRefundKobo: bigint): bigint {
  nonNegativeUnits(receivedKobo); nonNegativeUnits(planPriceKobo); nonNegativeUnits(settledPlanRefundKobo)
  if (settledPlanRefundKobo > receivedKobo) throw new RangeError('Plan refunds cannot exceed the receipt')
  const basis = receivedKobo < planPriceKobo ? receivedKobo : planPriceKobo
  return settledPlanRefundKobo >= basis ? ZERO : basis - settledPlanRefundKobo
}

function requireIdentity(value: string): void {
  if (typeof value !== 'string' || value.length === 0 || value.length > 120 || value.trim() !== value) {
    throw new RangeError('Schedule identity is required')
  }
}

/** Freeze a versioned schedule with unioned covered days. Missing/empty calendars are refused, never guessed. */
export function buildRevenueSchedule(input: RevenueScheduleInput): RevenueSchedule {
  requireIdentity(input.versionId); requireIdentity(input.planKey)
  nonNegativeUnits(input.netBasisKobo)
  if (!Array.isArray(input.spans) || input.spans.length === 0) throw new RangeError('Service coverage is required')
  const ordered = input.spans.map(span => {
    rangeDays(span)
    return { start: span.start, end: span.end }
  }).sort((a, b) => dayOrdinal(a.start) - dayOrdinal(b.start))
  const spans: DateRange[] = []
  for (const span of ordered) {
    const previous = spans[spans.length - 1]
    if (previous && span.start <= previous.end) {
      spans[spans.length - 1] = Object.freeze({ start: previous.start, end: span.end > previous.end ? span.end : previous.end })
    } else spans.push(Object.freeze(span))
  }
  return Object.freeze({ versionId: input.versionId, planKey: input.planKey, netBasisKobo: input.netBasisKobo,
    spans: Object.freeze(spans), serviceDays: spans.reduce((days, span) => days + rangeDays(span), 0) })
}

/** Earned kobo in a period; exact fractions conserve the full basis across disjoint periods. */
export function earnedInPeriod(schedule: RevenueScheduleInput, period: DateRange): Exact {
  rangeDays(period)
  const normalized = buildRevenueSchedule(schedule)
  const coveredDays = normalized.spans.reduce((days, span) => days + overlapDays(span, period), 0)
  return exact(normalized.netBasisKobo * BigInt(coveredDays), BigInt(normalized.serviceDays))
}
