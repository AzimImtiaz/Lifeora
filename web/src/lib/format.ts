/** Local calendar date as YYYY-MM-DD, the format the saved data uses. */
export function dateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Noon avoids daylight-saving shifts moving the date. */
export const fromKey = (key: string) => new Date(`${key}T12:00:00`)

export function addDays(key: string, days: number): string {
  const date = fromKey(key)
  date.setDate(date.getDate() + days)
  return dateKey(date)
}

export const isDateKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value

export const formatDate = (key: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat('en-GB', options).format(fromKey(key))

export function formatMoney(amount: number, currency = 'BDT'): string {
  if (currency !== 'BDT') return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(amount)
  const digits = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 2 }).format(Math.abs(amount))
  return `${amount < 0 ? '-' : ''}৳${digits}`
}

export const formatNumber = (value: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(value)

/** 95 becomes "1 h 35 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  return [hours && `${hours} h`, (rest || !hours) && `${rest} min`].filter(Boolean).join(' ')
}

/** Date and time of a saved moment, on this device's clock. */
export const localDay = (moment: string) => dateKey(new Date(moment))
export const localTime = (moment: string) => {
  const date = new Date(moment)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
