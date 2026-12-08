import { allocate, uuidSeed } from './allocate'
import { compareUserIds } from './split'
import type { ExpenseRecord, Payment, SettlementRecord, UserId } from './types'

/**
 * Net balance per user in one group, in group-currency minor units. Same formula as the
 * group_balances view: paid − owed + settlements sent − settlements received.
 * Positive means others owe this person. Only for optimistic UI and tests; the DB is the truth.
 */
export function groupBalances(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[] = [],
): Map<UserId, number> {
  const net = new Map<UserId, number>()
  const add = (user: UserId, delta: number) => net.set(user, (net.get(user) ?? 0) + delta)

  for (const e of expenses) {
    if (e.deletedAt) continue
    for (const p of e.payers) add(p.userId, p.paidGroupMinor)
    for (const s of e.shares) add(s.userId, -s.owedGroupMinor)
  }
  for (const s of settlements) {
    if (s.deletedAt) continue
    add(s.fromUser, s.amountGroupMinor)
    add(s.toUser, -s.amountGroupMinor)
  }
  return net
}

/**
 * Fewest-payments settle-up (greedy): repeatedly the largest debtor pays the largest creditor
 * the smaller of the two amounts. At most n − 1 payments. Ties break by user id so the
 * result is stable across devices.
 */
export function simplifyDebts(balances: ReadonlyMap<UserId, number>): Payment[] {
  let total = 0
  const creditors = new MaxHeap()
  const debtors = new MaxHeap()
  for (const [user, amount] of balances) {
    if (!Number.isSafeInteger(amount)) throw new Error(`Balance for ${user} is not an integer`)
    total += amount
    if (amount > 0) creditors.push({ user, amount })
    else if (amount < 0) debtors.push({ user, amount: -amount })
  }
  if (total !== 0) throw new Error(`Balances must sum to zero (got ${total})`)

  const payments: Payment[] = []
  for (;;) {
    const debtor = debtors.pop()
    const creditor = creditors.pop()
    if (!debtor || !creditor) break
    const amount = Math.min(debtor.amount, creditor.amount)
    payments.push({ from: debtor.user, to: creditor.user, amountMinor: amount })
    if (debtor.amount > amount) debtors.push({ user: debtor.user, amount: debtor.amount - amount })
    if (creditor.amount > amount)
      creditors.push({ user: creditor.user, amount: creditor.amount - amount })
  }
  return payments
}

/**
 * Who owes whom without simplification (for groups with simplify_debts off).
 * In each expense, each sharer owes each payer in proportion to what that payer paid.
 * Rows (what a sharer owes) and columns (what a payer is owed) both add up exactly, so the
 * per-person totals always equal groupBalances. Settlements then reduce the pair they belong to.
 */
export function pairwiseDebts(
  expenses: readonly ExpenseRecord[],
  settlements: readonly SettlementRecord[] = [],
): Payment[] {
  const owes = new Map<string, number>() // key "a|b" with a < b: positive means a owes b
  const record = (from: UserId, to: UserId, amount: number) => {
    if (from === to || amount === 0) return
    const [a, b, signed] = compareUserIds(from, to) < 0 ? [from, to, amount] : [to, from, -amount]
    const key = `${a}|${b}`
    owes.set(key, (owes.get(key) ?? 0) + signed)
  }

  for (const e of expenses) {
    if (e.deletedAt) continue
    for (const { sharer, payer, amount } of expenseMatrix(e)) record(sharer, payer, amount)
  }
  for (const s of settlements) {
    if (s.deletedAt) continue
    record(s.fromUser, s.toUser, -s.amountGroupMinor)
  }

  const result: Payment[] = []
  for (const [key, amount] of owes) {
    if (amount === 0) continue
    const [a, b] = key.split('|') as [UserId, UserId]
    result.push(
      amount > 0
        ? { from: a, to: b, amountMinor: amount }
        : { from: b, to: a, amountMinor: -amount },
    )
  }
  return result.sort((x, y) => compareUserIds(x.from, y.from) || compareUserIds(x.to, y.to))
}

/** Split one expense into sharer → payer amounts whose rows and columns both sum exactly. */
function expenseMatrix(e: ExpenseRecord): { sharer: UserId; payer: UserId; amount: number }[] {
  const payers = [...e.payers].sort((a, b) => compareUserIds(a.userId, b.userId))
  const sharers = [...e.shares].sort((a, b) => compareUserIds(a.userId, b.userId))
  const total = payers.reduce((s, p) => s + p.paidGroupMinor, 0)
  if (total !== sharers.reduce((s, x) => s + x.owedGroupMinor, 0)) {
    throw new Error(`Expense ${e.id}: payers and shares don't add up to the same total`)
  }
  const sign = Math.sign(total)
  const paid = payers.map((p) => Math.abs(p.paidGroupMinor))
  const seed = uuidSeed(e.id)

  // Each row: that sharer's amount split across payers in proportion to what they paid.
  const cells = sharers.map((s) => allocate(Math.abs(s.owedGroupMinor), paid, seed))

  // Rounding can leave a column a few units off; move single units within a row to fix it.
  const deficit = paid.map((p, j) => p - cells.reduce((sum, row) => sum + row[j]!, 0))
  for (;;) {
    const under = deficit.findIndex((d) => d > 0)
    if (under === -1) break
    const over = deficit.findIndex((d) => d < 0)
    let best = 0
    for (let i = 1; i < cells.length; i++) if (cells[i]![over]! > cells[best]![over]!) best = i
    cells[best]![over]! -= 1
    cells[best]![under]! += 1
    deficit[over]! += 1
    deficit[under]! -= 1
  }

  return sharers.flatMap((s, i) =>
    payers.map((p, j) => ({ sharer: s.userId, payer: p.userId, amount: sign * cells[i]![j]! })),
  )
}

interface Entry {
  user: UserId
  amount: number
}

/** Max-heap by amount, ties by user id (smaller id first). */
class MaxHeap {
  private items: Entry[] = []

  push(entry: Entry): void {
    const items = this.items
    items.push(entry)
    let i = items.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!this.before(items[i]!, items[parent]!)) break
      ;[items[i], items[parent]] = [items[parent]!, items[i]!]
      i = parent
    }
  }

  pop(): Entry | undefined {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (items.length === 0 || !last) return top
    items[0] = last
    let i = 0
    for (;;) {
      const l = 2 * i + 1
      const r = l + 1
      let best = i
      if (l < items.length && this.before(items[l]!, items[best]!)) best = l
      if (r < items.length && this.before(items[r]!, items[best]!)) best = r
      if (best === i) break
      ;[items[i], items[best]] = [items[best]!, items[i]!]
      i = best
    }
    return top
  }

  private before(a: Entry, b: Entry): boolean {
    return a.amount !== b.amount ? a.amount > b.amount : compareUserIds(a.user, b.user) < 0
  }
}
