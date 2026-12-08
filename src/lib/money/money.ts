/**
 * Money is always an integer number of minor units (paise, cents).
 * These helpers assume two-decimal currencies (INR, USD, EUR, ...).
 */

const AMOUNT_RE = /^(-)?(\d+)(?:\.(\d{1,2}))?$/

/** Throws unless `value` is a safe integer. */
export function assertMinor(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be an integer number of minor units, got ${value}`)
  }
}

/**
 * Parse user input such as "100.50" or "1,00,000" into minor units (10050, 10000000).
 * Uses string arithmetic only: never parseFloat × 100.
 */
export function parseMoney(input: string): number {
  const cleaned = input.trim().replace(/,/g, '')
  const match = AMOUNT_RE.exec(cleaned)
  if (!match) throw new Error(`Invalid amount: "${input}"`)

  const [, minus, whole = '0', fraction = ''] = match
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`Amount too large: "${input}"`)

  const value = Number(minor)
  return minus && value !== 0 ? -value : value
}

/** Display minor units, e.g. formatMoney(10050) → "₹100.50". */
export function formatMoney(minor: number, currency = 'INR', locale?: string): string {
  assertMinor(minor)
  return new Intl.NumberFormat(locale ?? (currency === 'INR' ? 'en-IN' : 'en-US'), {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100)
}
