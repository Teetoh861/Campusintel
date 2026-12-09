// Exact intermediate amounts for PLAN.md PR 1. No binary floating-point money arithmetic.
export type Exact = Readonly<{ numerator: bigint; denominator: bigint }>

export const ZERO = BigInt(0)
export const ONE = BigInt(1)
const TEN = BigInt(10)
const MAX_DECIMAL_PLACES = 12
const MAX_INTEGER_DIGITS = 24

function gcd(a: bigint, b: bigint): bigint {
  while (b !== ZERO) { const remainder = a % b; a = b; b = remainder }
  return a
}

function powerOfTen(places: number): bigint {
  let scale = ONE
  for (let place = 0; place < places; place++) scale *= TEN
  return scale
}

/** A normalized immutable fraction; denominators must be positive. */
export function exact(numerator: bigint, denominator: bigint = ONE): Exact {
  if (typeof numerator !== 'bigint' || typeof denominator !== 'bigint' || denominator <= ZERO) {
    throw new RangeError('Exact values require bigint units and a positive denominator')
  }
  const divisor = gcd(numerator < ZERO ? -numerator : numerator, denominator)
  return Object.freeze({ numerator: numerator / divisor, denominator: denominator / divisor })
}

/** Validate count/cash units without accepting unsafe JavaScript numbers. */
export function nonNegativeUnits(value: bigint): bigint {
  if (typeof value !== 'bigint' || value < ZERO) throw new RangeError('Expected non-negative bigint units')
  return value
}

/** Parse a bounded unsigned plain decimal, with no coercion, separators or exponent. */
export function decimal(value: string, maxPlaces = MAX_DECIMAL_PLACES): Exact {
  if (!Number.isInteger(maxPlaces) || maxPlaces < 0 || maxPlaces > MAX_DECIMAL_PLACES) {
    throw new RangeError('Invalid decimal precision')
  }
  if (typeof value !== 'string' || value.length > MAX_INTEGER_DIGITS + MAX_DECIMAL_PLACES + 1) {
    throw new RangeError('Invalid decimal')
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value)
  if (!match || match[0] !== value || match[1].length > MAX_INTEGER_DIGITS || (match[2]?.length ?? 0) > maxPlaces) {
    throw new RangeError('Invalid decimal')
  }
  return exact(BigInt(match[1] + (match[2] ?? '')), powerOfTen(match[2]?.length ?? 0))
}

/** Add exact values without rounding. */
export function add(a: Exact, b: Exact): Exact {
  const left = exact(a.numerator, a.denominator)
  const right = exact(b.numerator, b.denominator)
  return exact(left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator)
}

/** Subtract exact values without rounding. */
export function subtract(a: Exact, b: Exact): Exact {
  return add(a, exact(-b.numerator, b.denominator))
}

/** Multiply exact values without rounding. */
export function multiply(a: Exact, b: Exact): Exact {
  const left = exact(a.numerator, a.denominator)
  const right = exact(b.numerator, b.denominator)
  return exact(left.numerator * right.numerator, left.denominator * right.denominator)
}

/** Divide by a strictly positive exact value. */
export function divide(a: Exact, b: Exact): Exact {
  const divisor = exact(b.numerator, b.denominator)
  if (divisor.numerator <= ZERO) throw new RangeError('Divisor must be positive')
  return multiply(a, exact(divisor.denominator, divisor.numerator))
}

/** Compare exact values, returning -1, 0 or 1. */
export function compare(a: Exact, b: Exact): number {
  const difference = subtract(a, b).numerator
  return difference < ZERO ? -1 : difference > ZERO ? 1 : 0
}

/** Format only at the display boundary: half-up, with negative ties away from zero. */
export function formatExact(value: Exact, places: number): string {
  if (!Number.isInteger(places) || places < 0 || places > MAX_DECIMAL_PLACES) {
    throw new RangeError('Invalid display precision')
  }
  const amount = exact(value.numerator, value.denominator)
  const scale = powerOfTen(places)
  const scaled = (amount.numerator < ZERO ? -amount.numerator : amount.numerator) * scale
  let rounded = scaled / amount.denominator
  if ((scaled % amount.denominator) * BigInt(2) >= amount.denominator) rounded += ONE
  const sign = amount.numerator < ZERO && rounded !== ZERO ? '-' : ''
  const digits = rounded.toString().padStart(places + 1, '0')
  return sign + (places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`)
}
