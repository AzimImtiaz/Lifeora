import { UserError } from './useRemote'

export interface Answer<T> {
  data: T | null
  error: { code?: string; message: string } | null
}

/** Returns the data, or throws an error whose message suits the person using the app. */
export function check<T>({ data, error }: Answer<T>, duplicate = 'This already exists.'): T {
  if (!error) return data as T
  if (error.code === '23505') throw new UserError(duplicate)
  // Rules the database explains in plain words are raised with this code and end in a full stop.
  if (error.code === '23514') throw new UserError(error.message.endsWith('.') ? error.message : 'One of the values is not allowed. Check the form and try again.')
  if (/fetch/i.test(error.message)) throw new UserError('LIFEORA could not reach the server. Check your connection and try again.')
  throw new UserError('That did not work. Try again in a moment.')
}

const PAGE = 1000
/** The server returns at most 1,000 rows at a time, so longer lists are read in parts. */
export async function all<T>(page: (from: number, to: number) => PromiseLike<Answer<unknown>>, limit = Infinity): Promise<T[]> {
  const rows: T[] = []
  while (rows.length < limit) {
    const size = Math.min(PAGE, limit - rows.length)
    const part = check(await page(rows.length, rows.length + size - 1)) as T[]
    rows.push(...part)
    if (part.length < size) break
  }
  return rows
}
