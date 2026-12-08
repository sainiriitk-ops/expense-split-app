import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { splitExpense } from './split'
import type { SplitType } from './types'

const E = '00000000-0000-4000-8000-000000000000' // seed 0
const A = 'aaaaaaaa-0000-4000-8000-000000000000'
const B = 'bbbbbbbb-0000-4000-8000-000000000000'
const C = 'cccccccc-0000-4000-8000-000000000000'

describe('splitExpense', () => {
  it('splits equally, sorted by user id, extra paisa by seed', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: 100,
      splitType: 'equal',
      participants: [{ userId: C }, { userId: A }, { userId: B }],
    })
    expect(shares).toEqual([
      { userId: A, owedMinor: 34, shareValue: 1 },
      { userId: B, owedMinor: 33, shareValue: 1 },
      { userId: C, owedMinor: 33, shareValue: 1 },
    ])
  })

  it('sorts upper-case ids the same way Postgres sorts uuids', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: 100,
      splitType: 'equal',
      participants: [{ userId: B.toUpperCase() }, { userId: A }],
    })
    expect(shares.map((s) => s.userId)).toEqual([A, B.toUpperCase()])
  })

  it('splits by exact amounts', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: 1000,
      splitType: 'exact',
      participants: [
        { userId: A, value: 700 },
        { userId: B, value: 300 },
        { userId: C, value: 0 },
      ],
    })
    expect(shares).toEqual([
      { userId: A, owedMinor: 700, shareValue: 700 },
      { userId: B, owedMinor: 300, shareValue: 300 },
    ])
  })

  it('splits by percentages in basis points', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: 1001,
      splitType: 'percent',
      participants: [
        { userId: A, value: 3333 },
        { userId: B, value: 3333 },
        { userId: C, value: 3334 },
      ],
    })
    expect(shares.map((s) => s.owedMinor)).toEqual([334, 333, 334])
    expect(shares.map((s) => s.shareValue)).toEqual([3333, 3333, 3334])
  })

  it('splits by shares', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: 900,
      splitType: 'shares',
      participants: [
        { userId: A, value: 2 },
        { userId: B, value: 1 },
      ],
    })
    expect(shares.map((s) => s.owedMinor)).toEqual([600, 300])
  })

  it('splits refunds with the sign flipped', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: -100,
      splitType: 'equal',
      participants: [{ userId: A }, { userId: B }, { userId: C }],
    })
    expect(shares.map((s) => s.owedMinor)).toEqual([-34, -33, -33])
  })

  it('drops people whose share rounds to zero', () => {
    const shares = splitExpense({
      expenseId: E,
      amountMinor: 1,
      splitType: 'equal',
      participants: [{ userId: A }, { userId: B }],
    })
    expect(shares).toEqual([{ userId: A, owedMinor: 1, shareValue: 1 }])
  })

  const base = { expenseId: E, amountMinor: 100 }
  it.each([
    [{ ...base, splitType: 'equal', participants: [] }, /at least one participant/],
    [{ ...base, amountMinor: 0, splitType: 'equal', participants: [{ userId: A }] }, /non-zero/],
    [{ ...base, amountMinor: 1.5, splitType: 'equal', participants: [{ userId: A }] }, /integer/],
    [
      { ...base, splitType: 'equal', participants: [{ userId: A }, { userId: A.toUpperCase() }] },
      /more than once/,
    ],
    [
      {
        ...base,
        splitType: 'exact',
        participants: [
          { userId: A, value: 60 },
          { userId: B, value: 30 },
        ],
      },
      /not 100/,
    ],
    [
      {
        ...base,
        splitType: 'exact',
        participants: [
          { userId: A, value: 110 },
          { userId: B, value: -10 },
        ],
      },
      /same sign/,
    ],
    [{ ...base, splitType: 'exact', participants: [{ userId: A }] }, /needs a value/],
    [
      {
        ...base,
        splitType: 'percent',
        participants: [
          { userId: A, value: 5000 },
          { userId: B, value: 4000 },
        ],
      },
      /add up to 100%/,
    ],
    [
      {
        ...base,
        splitType: 'percent',
        participants: [
          { userId: A, value: 12000 },
          { userId: B, value: -2000 },
        ],
      },
      /between 0 and 10000/,
    ],
    [{ ...base, splitType: 'percent', participants: [{ userId: A, value: 50.5 }] }, /integer/],
    [{ ...base, splitType: 'shares', participants: [{ userId: A, value: -1 }] }, /non-negative/],
    [
      { ...base, splitType: 'shares', participants: [{ userId: A, value: 0 }] },
      /at least one non-zero/,
    ],
    [{ ...base, splitType: 'bogus', participants: [{ userId: A }] }, /Unknown split type/],
  ] as const)('rejects invalid input %#', (input, error) => {
    expect(() => splitExpense(input as never)).toThrow(error)
  })

  it('always owes exactly the amount, for every split type and sign', () => {
    const users = fc.uniqueArray(fc.uuid(), {
      minLength: 1,
      maxLength: 12,
      selector: (u) => u.toLowerCase(),
    })
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.integer({ min: 1, max: 1e11 }),
        fc.boolean(),
        users,
        fc.constantFrom<SplitType>('equal', 'exact', 'percent', 'shares'),
        fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 12, maxLength: 12 }),
        (expenseId, abs, negative, ids, splitType, raw) => {
          const amountMinor = negative ? -abs : abs
          const weights = ids.map((_, i) => raw[i]!)
          let values: number[] = weights
          if (splitType === 'exact') {
            values = allocateForTest(abs, weights).map((v) => (negative ? -v : v))
          } else if (splitType === 'percent') {
            values = allocateForTest(10000, weights)
          }
          const shares = splitExpense({
            expenseId,
            amountMinor,
            splitType,
            participants: ids.map((userId, i) => ({ userId, value: values[i]! })),
          })
          expect(shares.reduce((s, x) => s + x.owedMinor, 0)).toBe(amountMinor)
          for (const s of shares) {
            expect(s.owedMinor !== 0 && Math.sign(s.owedMinor) === Math.sign(amountMinor)).toBe(
              true,
            )
          }
        },
      ),
      { numRuns: 1500 },
    )
  })
})

/** Simple proportional integers summing to `total`, for building valid exact/percent inputs. */
function allocateForTest(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  const out = weights.map((w) => Math.floor((total * w) / sum))
  out[0]! += total - out.reduce((a, b) => a + b, 0)
  return out
}
