/**
 * Keeps the key for automatic backups. The browser stores it so that it can be used but never read out,
 * not even by LIFEORA; the password itself is stored nowhere.
 */
const STORE = 'keys'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lifeora-backup', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('storage'))
  })
}
async function inStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('storage'))
    })
  } finally {
    database.close()
  }
}
export const keepKey = (userId: string, key: CryptoKey) => inStore('readwrite', (store) => store.put(key, userId)).then(() => undefined)
export const readKey = (userId: string) => inStore<CryptoKey | undefined>('readonly', (store) => store.get(userId) as IDBRequest<CryptoKey | undefined>)
export const forgetKey = (userId: string) => inStore('readwrite', (store) => store.delete(userId)).then(() => undefined)
