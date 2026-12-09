// Calendar-only ranges; clock inputs are explicit and instants always name their offset.
export type DateRange = Readonly<{ start: string; end: string }>
export const DEFAULT_REPORT_DAYS = 28
export const MAX_REPORT_DAYS = 366
export const EARLY_ACCESS_LOOKAHEAD_DAYS = 14
export const LAGOS_TIME_ZONE = 'Africa/Lagos'
const DAY_MS = 86_400_000
const lagosFormatter = new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', {
  timeZone: LAGOS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', era: 'short',
})

/** Validate a real, canonical YYYY-MM-DD and return its UTC calendar-day ordinal. */
export function dayOrdinal(day: string): number {
  const match = typeof day === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null
  if (!match || match[0] !== day || Number(match[1]) < 1) throw new RangeError('Expected a real YYYY-MM-DD date')
  const date = new Date(0)
  date.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  date.setUTCHours(0, 0, 0, 0)
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() + 1 !== Number(match[2]) ||
      date.getUTCDate() !== Number(match[3])) throw new RangeError('Invalid calendar date')
  return date.getTime() / DAY_MS
}

/** Add whole calendar days without consulting the host time zone. */
export function addDays(day: string, days: number): string {
  if (!Number.isSafeInteger(days)) throw new RangeError('Expected whole days')
  const date = new Date((dayOrdinal(day) + days) * DAY_MS)
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
    throw new RangeError('Calendar date is out of range')
  }
  return date.toISOString().slice(0, 10)
}

/** Number of days in a nonempty half-open calendar range; service spans are not report-limited. */
export function rangeDays(range: DateRange): number {
  const days = dayOrdinal(range.end) - dayOrdinal(range.start)
  if (days <= 0) throw new RangeError('Date range must be nonempty and increasing')
  return days
}

/** Convert a strict offset-bearing instant to a Lagos date; no locale-dependent parsing. */
export function lagosDateAt(instant: string): string {
  const match = typeof instant === 'string'
    ? /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(Z|[+-](\d{2}):(\d{2}))$/.exec(instant)
    : null
  if (!match || match[0] !== instant || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59 ||
      Number(match[6] ?? 0) > 23 || Number(match[7] ?? 0) > 59) throw new RangeError('Expected a valid offset-bearing instant')
  dayOrdinal(match[1])
  const milliseconds = Date.parse(instant)
  if (!Number.isFinite(milliseconds)) throw new RangeError('Invalid instant')
  const parts = lagosFormatter.formatToParts(new Date(milliseconds))
  const part = (name: string): string => parts.find(value => value.type === name)?.value ?? ''
  if (part('era') !== 'AD') throw new RangeError('Calendar date is out of range')
  const day = `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`
  dayOrdinal(day)
  return day
}

/** Validate a bounded reporting range, excluding the current Lagos day and future days. */
export function reportingPeriod(range: DateRange, asOf: string): DateRange {
  if (rangeDays(range) > MAX_REPORT_DAYS || range.end > lagosDateAt(asOf)) {
    throw new RangeError('Reports require at most 366 completed Lagos days')
  }
  return Object.freeze({ start: range.start, end: range.end })
}

/** Last N full Lagos days; the default is 28, with today excluded. */
export function lastFullLagosDays(asOf: string, days = DEFAULT_REPORT_DAYS): DateRange {
  if (!Number.isInteger(days) || days < 1 || days > MAX_REPORT_DAYS) throw new RangeError('Invalid report length')
  const end = lagosDateAt(asOf)
  return Object.freeze({ start: addDays(end, -days), end })
}

/** The immediately preceding period with exactly the same calendar-day length. */
export function previousPeriod(range: DateRange): DateRange {
  return Object.freeze({ start: addDays(range.start, -rangeDays(range)), end: range.start })
}

/** Test a canonical day against half-open bounds. */
export function containsDay(range: DateRange, day: string): boolean {
  rangeDays(range)
  dayOrdinal(day)
  return day >= range.start && day < range.end
}

/** Count the days shared by two nonempty ranges. */
export function overlapDays(a: DateRange, b: DateRange): number {
  rangeDays(a); rangeDays(b)
  return Math.max(0, dayOrdinal(a.end < b.end ? a.end : b.end) - dayOrdinal(a.start > b.start ? a.start : b.start))
}

/** Clip Monday-week or calendar-month buckets to the selected range, without adding outside days. */
export function calendarBuckets(range: DateRange, unit: 'week' | 'month'): readonly DateRange[] {
  rangeDays(range)
  if (unit !== 'week' && unit !== 'month') throw new RangeError('Unknown calendar unit')
  const buckets: DateRange[] = []
  let start = range.start
  while (start < range.end) {
    let boundary: string
    if (unit === 'week') {
      const mondayOffset = ((dayOrdinal(start) + 3) % 7 + 7) % 7
      const remaining = rangeDays({ start, end: range.end })
      boundary = remaining <= 7 - mondayOffset ? range.end : addDays(start, 7 - mondayOffset)
    } else {
      const date = new Date(dayOrdinal(start) * DAY_MS)
      const nextYear = date.getUTCFullYear() + (date.getUTCMonth() === 11 ? 1 : 0)
      boundary = nextYear > 9999 ? range.end
        : `${String(nextYear).padStart(4, '0')}-${String(date.getUTCMonth() === 11 ? 1 : date.getUTCMonth() + 2).padStart(2, '0')}-01`
      dayOrdinal(boundary)
    }
    const end = boundary < range.end ? boundary : range.end
    buckets.push(Object.freeze({ start, end }))
    start = end
  }
  return Object.freeze(buckets)
}
