import { readChoice, saveChoice } from './choice'
import { inStore } from './keyStore'

/**
 * A person's own keys for AI services. They stay on this device: encrypted with a key that the browser
 * or phone lets LIFEORA use but not read out. They are in no backup and never in LIFEORA's database.
 */
interface Kept {
  lock: CryptoKey
  iv: Uint8Array<ArrayBuffer>
  hidden: ArrayBuffer
}
const place = (userId: string, service: string) => `${userId}:${service}`

export async function keepOwnKey(userId: string, service: string, key: string) {
  const lock = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const hidden = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, new TextEncoder().encode(key))
  await inStore('readwrite', (store) => store.put({ lock, iv, hidden } satisfies Kept, place(userId, service)))
  saveChoice(userId, { own: [...readChoice(userId).own.filter((one) => one !== service), service] })
}

export async function readOwnKey(userId: string, service: string): Promise<string | undefined> {
  const kept = await inStore<Kept | undefined>('readonly', (store) => store.get(place(userId, service)) as IDBRequest<Kept | undefined>)
  return kept && new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: kept.iv }, kept.lock, kept.hidden))
}

export async function forgetOwnKey(userId: string, service: string) {
  await inStore('readwrite', (store) => store.delete(place(userId, service)))
  saveChoice(userId, { own: readChoice(userId).own.filter((one) => one !== service) })
}

/** For deleting the account or all data. */
export async function forgetOwnKeys(userId: string) {
  for (const service of readChoice(userId).own) await forgetOwnKey(userId, service)
}
