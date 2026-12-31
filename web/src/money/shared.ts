import { sum } from '../lib/amounts'
import { addDays, formatDate } from '../lib/format'
import type { Debt, DebtPayment, Month, Total } from './api'

export type OpenDebt = Debt & { payments: DebtPayment[]; left: number }
export const withPayments = (debts: Debt[], payments: DebtPayment[]): OpenDebt[] => {
  const byDebt = Map.groupBy(payments, (payment) => payment.debt_id)
  return debts.map((debt) => {
    const own = byDebt.get(debt.id) ?? []
    return { ...debt, payments: own, left: sum([debt.amount, ...own.map((payment) => -payment.amount)]) }
  })
}

/** What a month changed by itself, without what a count found. */
export const netOf = (month: Month) => sum([month.income, -month.expense, loansOf(month)])
export const loansOf = (month: Month) => sum([month.borrowed, -month.paid_back, -month.lent, month.returned])

export function dueLabel(day: string, today: string) {
  if (day === today) return 'Due today'
  if (day < today) return `Due since ${formatDate(day)}`
  return day === addDays(today, 1) ? 'Due tomorrow' : `Next on ${formatDate(day)}`
}

/** Adds up rows that share a name, largest first. */
export function groupTotals(rows: Total[], nameOf: (row: Total) => string) {
  const total = sum(rows.map((row) => row.total))
  return [...Map.groupBy(rows, nameOf)]
    .map(([name, items]) => {
      const amount = sum(items.map((row) => row.total))
      return { name, amount, entries: items.reduce((count, row) => count + row.entries, 0), share: total ? Math.round((amount / total) * 100) : 0 }
    })
    .sort((a, b) => b.amount - a.amount)
}
