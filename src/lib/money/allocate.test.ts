import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { allocate, uuidSeed } from './allocate'
import sqlVectors from './fixtures/sql-allocate-vectors.json'

describe('uuidSeed', () => {
  it('reads the first 8 hex digits', () => {
    expect(uuidSeed('0000000a-0000-4000-8000-000000000000')).toBe(10)
    expect(uuidSeed('FFFFFFFF-0000-4000-8000-000000000000')).toBe(0xffffffff)
  })

  it('rejects non-uuids', () => {
    expect(() => uuidSeed('not-a-uuid')).toThrow(/Invalid uuid/)
  })
})

describe('allocate', () => {
  // Vectors produced by running private.allocate in Postgres.
  it.each([
    [100, [1, 1, 1], 0, [34, 33, 33]],
    [100, [1, 1, 1], 1, [33, 34, 33]],
    [100, [1, 1, 1], 2, [33, 33, 34]],
    [-100, [-1, -1, -1], 0, [-34, -33, -33]],
    [1001, [3333, 3333, 3334], 0, [334, 333, 334]],
  ])('allocate(%i, %j, %i) = %j', (total, weights, seed, expected) => {
    expect(allocate(total, weights, seed)).toEqual(expected)
  })

  it(`matches private.allocate in Postgres on ${sqlVectors.length} random vectors`, () => {
    for (const v of sqlVectors) {
      expect(allocate(v.total, v.weights, v.seed)).toEqual(v.result)
    }
  })

  it('wraps seeds larger than n', () => {
    expect(allocate(100, [1, 1, 1], 4)).toEqual(allocate(100, [1, 1, 1], 1))
  })

  it('handles products beyond 2^53 exactly', () => {
    const big = Number.MAX_SAFE_INTEGER
    expect(allocate(big, [big, 1, 7])).toEqual([big - 8, 1, 7])
  })

  it('never returns negative zero', () => {
    const result = allocate(-1, [-1, -1])
    expect(result.some((x) => Object.is(x, -0))).toBe(false)
    expect(result).toEqual([-1, 0])
  })

  it.each([
    [100, [], 0, /at least one weight/],
    [0, [1], 0, /non-zero/],
    [1.5, [1], 0, /integer/],
    [100, [1, 0], 0, /same sign/],
    [100, [1, -1], 0, /same sign/],
    [-100, [1], 0, /same sign/],
    [100, [1.5], 0, /integer/],
    [100, [1], -1, /seed/],
    [100, [1], 0.5, /seed/],
  ])('rejects allocate(%j, %j, %j)', (total, weights, seed, error) => {
    expect(() => allocate(total, weights, seed)).toThrow(error)
  })

  const weights = fc.array(fc.integer({ min: 1, max: 10_000_000 }), { minLength: 1, maxLength: 20 })

  it('always sums to the total, keeps the sign, and stays within 1 of the exact share', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1e12 }),
        weights,
        fc.boolean(),
        fc.nat(),
        (abs, ws, negative, seed) => {
          const total = negative ? -abs : abs
          const signed = ws.map((w) => (negative ? -w : w))
          const parts = allocate(total, signed, seed)
          const wsum = ws.reduce((a, b) => a + b, 0)

          expect(parts.reduce((a, b) => a + b, 0)).toBe(total)
          parts.forEach((p, i) => {
            expect(negative ? p <= 0 : p >= 0).toBe(true)
            const exact = (abs * ws[i]!) / wsum
            expect(Math.abs(Math.abs(p) - exact)).toBeLessThan(1 + 1e-6)
          })
        },
      ),
      { numRuns: 2000 },
    )
  })

  it('spreads the extra unit of an equal split across people as the seed changes', () => {
    const winners = new Set<number>()
    for (let seed = 0; seed < 3; seed++) {
      winners.add(allocate(100, [1, 1, 1], seed).indexOf(34))
    }
    expect(winners.size).toBe(3)
  })
})
