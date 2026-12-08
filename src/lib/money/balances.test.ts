import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { allocate } from './allocate'
import { groupBalances, pairwiseDebts, simplifyDebts } from './balances'
import { splitExpense } from './split'
import type { ExpenseRecord, Payment, SettlementRecord, SplitType } from './types'

const A = 'aaaaaaaa-0000-4000-8000-000000000000'
const B = 'bbbbbbbb-0000-4000-8000-000000000000'
const C = 'cccccccc-0000-4000-8000-000000000000'
const D = 'dddddddd-0000-4000-8000-000000000000'
const E1 = '00000001-0000-4000-8000-000000000000'
const E2 = '00000002-0000-4000-8000-000000000000'

/** Dinner ₹900 paid by A, split equally between A, B, C. */
const dinner: ExpenseRecord = {
  id: E1,
  payers: [{ userId: A, paidGroupMinor: 90000 }],
  shares: [
    { userId: A, owedGroupMinor: 30000 },
    { userId: B, owedGroupMinor: 30000 },
    { userId: C, owedGroupMinor: 30000 },
  ],
}

/** Cab ₹300 paid by B, split between B and C. */
const cab: ExpenseRecord = {
  id: E2,
  payers: [{ userId: B, paidGroupMinor: 30000 }],
  shares: [
    { userId: B, owedGroupMinor: 15000 },
    { userId: C, owedGroupMinor: 15000 },
  ],
}

describe('groupBalances', () => {
  it('nets paid minus owed plus settlements', () => {
    const settlements: SettlementRecord[] = [{ fromUser: C, toUser: A, amountGroupMinor: 10000 }]
    const net = groupBalances([dinner, cab], settlements)
    expect(Object.fromEntries(net)).toEqual({ [A]: 50000, [B]: -15000, [C]: -35000 })
  })

  it('ignores deleted expenses and settlements', () => {
    const net = groupBalances(
      [dinner, { ...cab, deletedAt: '2026-12-08T00:00:00Z' }],
      [{ fromUser: C, toUser: A, amountGroupMinor: 10000, deletedAt: '2026-12-08T00:00:00Z' }],
    )
    expect(Object.fromEntries(net)).toEqual({ [A]: 60000, [B]: -30000, [C]: -30000 })
  })

  it('defaults to no settlements', () => {
    expect(groupBalances([]).size).toBe(0)
  })
})

describe('simplifyDebts', () => {
  it('largest debtor pays largest creditor first', () => {
    const payments = simplifyDebts(
      new Map([
        [A, 50000],
        [B, -15000],
        [C, -35000],
      ]),
    )
    expect(payments).toEqual([
      { from: C, to: A, amountMinor: 35000 },
      { from: B, to: A, amountMinor: 15000 },
    ])
  })

  it('splits a debt across creditors and breaks ties by user id', () => {
    const payments = simplifyDebts(
      new Map([
        [D, -200],
        [C, 100],
        [B, 100],
        [A, 0],
      ]),
    )
    expect(payments).toEqual([
      { from: D, to: B, amountMinor: 100 },
      { from: D, to: C, amountMinor: 100 },
    ])
  })

  it('returns nothing when everyone is settled', () => {
    expect(simplifyDebts(new Map([[A, 0]]))).toEqual([])
    expect(simplifyDebts(new Map())).toEqual([])
  })

  it('rejects balances that do not sum to zero or are not integers', () => {
    expect(() => simplifyDebts(new Map([[A, 1]]))).toThrow(/sum to zero/)
    expect(() =>
      simplifyDebts(
        new Map([
          [A, 0.5],
          [B, -0.5],
        ]),
      ),
    ).toThrow(/not an integer/)
  })
})

describe('pairwiseDebts', () => {
  it('lists who owes whom without simplifying', () => {
    expect(pairwiseDebts([dinner, cab])).toEqual([
      { from: B, to: A, amountMinor: 30000 },
      { from: C, to: A, amountMinor: 30000 },
      { from: C, to: B, amountMinor: 15000 },
    ])
  })

  it('nets opposite debts and applies settlements to their pair', () => {
    const back: ExpenseRecord = {
      id: E2,
      payers: [{ userId: B, paidGroupMinor: 10000 }],
      shares: [{ userId: A, owedGroupMinor: 10000 }],
    }
    const settlements: SettlementRecord[] = [
      { fromUser: B, toUser: A, amountGroupMinor: 20000 },
      { fromUser: C, toUser: A, amountGroupMinor: 1, deletedAt: '2026-12-08T00:00:00Z' },
    ]
    expect(pairwiseDebts([dinner, back], settlements)).toEqual([
      { from: C, to: A, amountMinor: 30000 },
    ])
  })

  it('handles refunds (negative expenses) and skips deleted ones', () => {
    const refund: ExpenseRecord = {
      id: E2,
      payers: [{ userId: A, paidGroupMinor: -30000 }],
      shares: [
        { userId: B, owedGroupMinor: -15000 },
        { userId: C, owedGroupMinor: -15000 },
      ],
    }
    expect(pairwiseDebts([dinner, refund, { ...cab, deletedAt: 'x' }])).toEqual([
      { from: B, to: A, amountMinor: 15000 },
      { from: C, to: A, amountMinor: 15000 },
    ])
  })

  it('keeps multi-payer columns exact', () => {
    const e: ExpenseRecord = {
      id: E1,
      payers: [
        { userId: A, paidGroupMinor: 1 },
        { userId: B, paidGroupMinor: 1 },
        { userId: C, paidGroupMinor: 1 },
      ],
      shares: [
        { userId: A, owedGroupMinor: 1 },
        { userId: B, owedGroupMinor: 1 },
        { userId: D, owedGroupMinor: 1 },
      ],
    }
    expect(netOf(pairwiseDebts([e]))).toEqual(nonZero(groupBalances([e])))
  })

  it('rejects an expense whose two sides differ', () => {
    const bad: ExpenseRecord = { ...cab, shares: [{ userId: C, owedGroupMinor: 1 }] }
    expect(() => pairwiseDebts([bad])).toThrow(/add up/)
  })
})

describe('properties over random groups', () => {
  const group = fc
    .uniqueArray(fc.uuid(), { minLength: 2, maxLength: 10, selector: (u) => u.toLowerCase() })
    .chain((users) =>
      fc.record({
        users: fc.constant(users),
        expenses: fc.array(expenseArb(users), { maxLength: 15 }),
        settlements: fc.array(settlementArb(users), { maxLength: 5 }),
      }),
    )

  it('balances always sum to zero', () => {
    fc.assert(
      fc.property(group, ({ expenses, settlements }) => {
        const net = groupBalances(expenses, settlements)
        expect([...net.values()].reduce((a, b) => a + b, 0)).toBe(0)
      }),
      { numRuns: 1000 },
    )
  })

  it('simplified payments zero every balance in at most n − 1 payments', () => {
    fc.assert(
      fc.property(group, ({ users, expenses, settlements }) => {
        const net = groupBalances(expenses, settlements)
        const payments = simplifyDebts(net)
        expect(payments.length).toBeLessThanOrEqual(Math.max(0, users.length - 1))
        const after = new Map(net)
        for (const p of payments) {
          expect(p.amountMinor).toBeGreaterThan(0)
          after.set(p.from, after.get(p.from)! + p.amountMinor)
          after.set(p.to, after.get(p.to)! - p.amountMinor)
        }
        for (const v of after.values()) expect(v).toBe(0)
      }),
      { numRuns: 1000 },
    )
  })

  it('pairwise debts net to the same per-person balances', () => {
    fc.assert(
      fc.property(group, ({ expenses, settlements }) => {
        const pairs = pairwiseDebts(expenses, settlements)
        expect(netOf(pairs)).toEqual(nonZero(groupBalances(expenses, settlements)))
        for (const p of pairs) expect(p.amountMinor).toBeGreaterThan(0)
      }),
      { numRuns: 1000 },
    )
  })
})

/** A random expense built the way the app builds one, optionally in a foreign currency. */
function expenseArb(users: string[]) {
  return fc
    .record({
      id: fc.uuid(),
      abs: fc.integer({ min: 1, max: 1e9 }),
      refund: fc.boolean(),
      splitType: fc.constantFrom<SplitType>('equal', 'shares'),
      payerMask: fc.array(fc.boolean(), { minLength: users.length, maxLength: users.length }),
      sharerMask: fc.array(fc.boolean(), { minLength: users.length, maxLength: users.length }),
      weights: fc.array(fc.integer({ min: 1, max: 5 }), {
        minLength: users.length,
        maxLength: users.length,
      }),
      fxRate: fc.constantFrom(1, 1, 83.1234, 0.0119, 91.5),
      deleted: fc.boolean(),
    })
    .map(
      ({
        id,
        abs,
        refund,
        splitType,
        payerMask,
        sharerMask,
        weights,
        fxRate,
        deleted,
      }): ExpenseRecord => {
        const amount = refund ? -abs : abs
        const payers = users.filter((_, i) => payerMask[i]).slice(0, 3)
        if (payers.length === 0) payers.push(users[0]!)
        let sharers = users.filter((_, i) => sharerMask[i])
        if (sharers.length === 0) sharers = users
        const paid =
          payers.length === 1
            ? [amount]
            : allocate(
                amount,
                payers.map(() => (refund ? -1 : 1)),
              )
        const shares = splitExpense({
          expenseId: id,
          amountMinor: amount,
          splitType,
          participants: sharers.map((userId) => ({
            userId,
            value: weights[users.indexOf(userId)]!,
          })),
        })
        // Same conversion as save_expense: convert the total once, then allocate both sides.
        const groupTotal = Math.round(amount * fxRate) || (refund ? -1 : 1)
        const paidG = allocate(
          groupTotal,
          paid.filter((p) => p !== 0),
        )
        const owedG = allocate(
          groupTotal,
          shares.map((s) => s.owedMinor),
        )
        return {
          id,
          deletedAt: deleted && abs % 7 === 0 ? 'deleted' : null,
          payers: payers
            .filter((_, i) => paid[i] !== 0)
            .map((userId, i) => ({ userId, paidGroupMinor: paidG[i]! }))
            .filter((p) => p.paidGroupMinor !== 0),
          shares: shares
            .map((s, i) => ({ userId: s.userId, owedGroupMinor: owedG[i]! }))
            .filter((s) => s.owedGroupMinor !== 0),
        }
      },
    )
}

function settlementArb(users: string[]) {
  return fc
    .record({
      from: fc.nat({ max: users.length - 1 }),
      to: fc.nat({ max: users.length - 1 }),
      amount: fc.integer({ min: 1, max: 1e8 }),
    })
    .filter(({ from, to }) => from !== to)
    .map(({ from, to, amount }): SettlementRecord => ({
      fromUser: users[from]!,
      toUser: users[to]!,
      amountGroupMinor: amount,
    }))
}

function netOf(payments: Payment[]): Record<string, number> {
  const net: Record<string, number> = {}
  for (const p of payments) {
    net[p.to] = (net[p.to] ?? 0) + p.amountMinor
    net[p.from] = (net[p.from] ?? 0) - p.amountMinor
  }
  return nonZero(new Map(Object.entries(net)))
}

function nonZero(m: Map<string, number>): Record<string, number> {
  return Object.fromEntries([...m].filter(([, v]) => v !== 0).sort(([a], [b]) => (a < b ? -1 : 1)))
}
