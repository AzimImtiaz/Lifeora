/** The place of the offline copy, in the storage that only this app can open. */
export type Place = 'meta' | 'rows' | 'steps' | 'files'
const PLACES: Place[] = ['meta', 'rows', 'steps', 'files']

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lifeora-offline', 1)
    request.onupgradeneeded = () => PLACES.forEach((place) => request.result.createObjectStore(place))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('storage'))
  })
}
async function within<T>(mode: IDBTransactionMode, work: (store: (place: Place) => IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> {
  const database = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(PLACES, mode, { durability: 'strict' })
      const request = work((place) => transaction.objectStore(place))
      transaction.oncomplete = () => resolve(request?.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('storage'))
    })
  } finally {
    database.close()
  }
}
/** All names that start this way. */
const range = (start: string) => IDBKeyRange.bound(start, `${start}\uffff`)

export const store = {
  get: <T>(place: Place, key: string) => within<T>('readonly', (of) => of(place).get(key) as IDBRequest<T>),
  /** In the order of their names. */
  all: async <T>(place: Place, start: string) => (await within<T[]>('readonly', (of) => of(place).getAll(range(start)) as IDBRequest<T[]>)) ?? [],
  keys: async (place: Place, start: string) => ((await within('readonly', (of) => of(place).getAllKeys(range(start)))) ?? []) as string[],
  /** Everything or nothing. Undefined removes. */
  put: (entries: [place: Place, key: string, value: unknown][]) =>
    within('readwrite', (of) => {
      for (const [place, key, value] of entries)
        if (value === undefined) of(place).delete(key)
        else of(place).put(value, key)
      return undefined
    }),
  clear: (place: Place, start: string) => within('readwrite', (of) => void of(place).delete(range(start)) as undefined),
}
