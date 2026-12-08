export type UserId = string

export type SplitType = 'equal' | 'exact' | 'percent' | 'shares'

/**
 * One person in a split. `value` means:
 * - equal:   ignored
 * - exact:   their amount in minor units (same sign as the expense)
 * - percent: basis points (33.33% → 3333); all participants sum to 10000
 * - shares:  a positive whole number of shares
 */
export interface Participant {
  userId: UserId
  value?: number
}

export interface SplitInput {
  expenseId: string
  amountMinor: number
  splitType: SplitType
  participants: readonly Participant[]
}

/** Matches the shape save_expense expects in p_shares. */
export interface Share {
  userId: UserId
  owedMinor: number
  shareValue: number
}

/** An expense as read back from the database, in group-currency minor units. */
export interface ExpenseRecord {
  id: string
  deletedAt?: string | null
  payers: readonly { userId: UserId; paidGroupMinor: number }[]
  shares: readonly { userId: UserId; owedGroupMinor: number }[]
}

export interface SettlementRecord {
  fromUser: UserId
  toUser: UserId
  amountGroupMinor: number
  deletedAt?: string | null
}

/** `from` pays `to` this amount. */
export interface Payment {
  from: UserId
  to: UserId
  amountMinor: number
}
