import { assertMinor } from './money'

const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

/** Rotation seed for tie-breaking: the first 8 hex digits of a uuid. Same as private.uuid_seed in SQL. */
export function uuidSeed(id: string): number {
  if (!UUID_RE.test(id)) throw new Error(`Invalid uuid: "${id}"`)
  return parseInt(id.replace(/-/g, '').slice(0, 8), 16)
}

/**
 * Split `total` across `weights` in proportion, by the largest-remainder method.
 *
 * Must stay identical to private.allocate in supabase/migrations:
 * - every weight is non-zero with the same sign as total; split absolute values, reapply the sign
 * - floor each share, then give the leftover units to the largest remainders
 * - ties go in rotated order: index i (0-based) ranks by ((i - seed % n) + n) % n
 */
export function allocate(total: number, weights: readonly number[], seed = 0): number[] {
  assertMinor(total, 'total')
  if (weights.length === 0) throw new Error('allocate needs at least one weight')
  if (total === 0) throw new Error('allocate total must be non-zero')
  if (!Number.isSafeInteger(seed) || seed < 0)
    throw new Error(`seed must be a non-negative integer, got ${seed}`)

  const sign = Math.sign(total)
  for (const w of weights) {
    assertMinor(w, 'weight')
    if (w === 0 || Math.sign(w) !== sign) {
      throw new Error(`weight ${w} must be non-zero with the same sign as the total ${total}`)
    }
  }

  const n = weights.length
  const tot = BigInt(Math.abs(total))
  const abs = weights.map((w) => BigInt(Math.abs(w)))
  const wsum = abs.reduce((a, b) => a + b, 0n)

  const floors = abs.map((w) => (tot * w) / wsum)
  const remainders = abs.map((w) => (tot * w) % wsum)
  let leftover = tot - floors.reduce((a, b) => a + b, 0n)

  const offset = seed % n
  const rank = (i: number) => (i - offset + n) % n
  const order = [...floors.keys()].sort((a, b) => {
    const ra = remainders[a]!
    const rb = remainders[b]!
    if (ra !== rb) return ra > rb ? -1 : 1
    return rank(a) - rank(b)
  })

  for (const i of order) {
    if (leftover === 0n) break
    floors[i]! += 1n
    leftover -= 1n
  }

  return floors.map((f) => (sign < 0 ? 0 - Number(f) : Number(f)))
}
