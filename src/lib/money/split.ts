import { allocate, uuidSeed } from './allocate'
import { assertMinor } from './money'
import type { Participant, Share, SplitInput } from './types'

const FULL_PERCENT_BP = 10000

/** Postgres orders uuids byte-wise, which equals comparing lower-case hex strings. */
export function compareUserIds(a: string, b: string): number {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x < y ? -1 : x > y ? 1 : 0
}

/**
 * Work out what each participant owes. The result is ready for save_expense's p_shares:
 * sorted by user id, zero shares dropped, and always summing to amountMinor exactly.
 */
export function splitExpense(input: SplitInput): Share[] {
  const { expenseId, amountMinor, splitType } = input
  assertMinor(amountMinor)
  if (amountMinor === 0) throw new Error('Amount must be non-zero')
  if (input.participants.length === 0) throw new Error('A split needs at least one participant')

  const people = [...input.participants].sort((a, b) => compareUserIds(a.userId, b.userId))
  for (let i = 1; i < people.length; i++) {
    if (compareUserIds(people[i - 1]!.userId, people[i]!.userId) === 0) {
      throw new Error(`${people[i]!.userId} appears more than once`)
    }
  }

  const sign = Math.sign(amountMinor)
  const seed = uuidSeed(expenseId)

  switch (splitType) {
    case 'equal':
      return byWeights(
        people.map((p) => ({ ...p, value: 1 })),
        amountMinor,
        sign,
        seed,
      )

    case 'exact': {
      const values = people.map((p) => requireValue(p))
      for (const v of values) {
        if (v !== 0 && Math.sign(v) !== sign) {
          throw new Error('Exact amounts must have the same sign as the expense')
        }
      }
      const sum = values.reduce((a, b) => a + b, 0)
      if (sum !== amountMinor) throw new Error(`Exact amounts add up to ${sum}, not ${amountMinor}`)
      return people
        .map((p, i) => ({ userId: p.userId, owedMinor: values[i]!, shareValue: values[i]! }))
        .filter((s) => s.owedMinor !== 0)
    }

    case 'percent': {
      const values = people.map((p) => requireValue(p))
      for (const v of values) {
        if (v < 0 || v > FULL_PERCENT_BP)
          throw new Error('Percentages must be between 0 and 10000 basis points')
      }
      const sum = values.reduce((a, b) => a + b, 0)
      if (sum !== FULL_PERCENT_BP)
        throw new Error(`Percentages must add up to 100% (got ${sum / 100}%)`)
      return byWeights(people, amountMinor, sign, seed)
    }

    case 'shares': {
      for (const p of people) {
        if (requireValue(p) < 0) throw new Error('Shares must be non-negative whole numbers')
      }
      return byWeights(people, amountMinor, sign, seed)
    }

    default:
      throw new Error(`Unknown split type: ${String(splitType)}`)
  }
}

function requireValue(p: Participant): number {
  if (p.value === undefined) throw new Error(`${p.userId} needs a value for this split type`)
  assertMinor(p.value, 'split value')
  return p.value
}

function byWeights(
  people: Participant[],
  amountMinor: number,
  sign: number,
  seed: number,
): Share[] {
  const included = people.filter((p) => p.value !== 0)
  if (included.length === 0) throw new Error('A split needs at least one non-zero participant')
  const owed = allocate(
    amountMinor,
    included.map((p) => p.value! * sign),
    seed,
  )
  return included
    .map((p, i) => ({ userId: p.userId, owedMinor: owed[i]!, shareValue: p.value! }))
    .filter((s) => s.owedMinor !== 0)
}
