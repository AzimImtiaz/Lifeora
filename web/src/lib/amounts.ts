import { formatDate, formatMoney } from './format'

export const monthOf = (day: string) => `${day.slice(0, 7)}-01`
export const formatMonth = (month: string) => formatDate(month, { month: 'long', year: 'numeric' })

/** Adds up in whole cents, because repeated decimal addition drifts. */
export const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + Math.round(amount * 100), 0) / 100

/** Amounts in different currencies are listed side by side, never added together. */
export const formatTotals = (rows: { currency: string; amount: number }[], fallback = 'BDT') => {
  const totals = [...Map.groupBy(rows, (row) => row.currency)]
    .map(([currency, items]): [string, number] => [currency, sum(items.map((item) => item.amount))])
    .filter(([, amount]) => amount !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
  return totals.length ? totals.map(([currency, amount]) => formatMoney(amount, currency)).join(' + ') : formatMoney(0, rows[0]?.currency ?? fallback)
}

/** Reads a typed amount; undefined when it is not above 0 with at most 2 decimals. */
export const money = (value: string | undefined) => (/^\d{1,12}(\.\d{1,2})?$/.test(value?.trim() ?? '') && Number(value) > 0 ? Number(value) : undefined)
export const MONEY_ERROR = 'Enter an amount above 0, with at most 2 decimals.'

export const CURRENCIES = Intl.supportedValuesOf('currency')
export type PaymentMethod = 'cash' | 'bank' | 'mobile_banking'
export const PAYMENT_METHODS: Record<PaymentMethod, string> = { cash: 'Cash', bank: 'Bank', mobile_banking: 'bKash / Nagad' }
export const PLACES = Object.keys(PAYMENT_METHODS) as PaymentMethod[]
