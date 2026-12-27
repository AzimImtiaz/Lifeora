import { sum } from '../lib/amounts'
import { addDays, formatDate } from '../lib/format'
import type { Debt, DebtPayment } from './api'

export type OpenDebt = Debt & { payments: DebtPayment[]; left: number }
export const withPayments = (debts: Debt[], payments: DebtPayment[]): OpenDebt[] => {
  const byDebt = Map.groupBy(payments, (payment) => payment.debt_id)
  return debts.map((debt) => {
    const own = byDebt.get(debt.id) ?? []
    return { ...debt, payments: own, left: sum([debt.amount, ...own.map((payment) => -payment.amount)]) }
  })
}

export function dueLabel(day: string, today: string) {
  if (day === today) return 'Due today'
  if (day < today) return `Due since ${formatDate(day)}`
  return day === addDays(today, 1) ? 'Due tomorrow' : `Next on ${formatDate(day)}`
}
