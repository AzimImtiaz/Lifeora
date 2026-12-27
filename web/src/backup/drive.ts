import { UserError } from '../lib/useRemote'

/**
 * Google Drive as a place for backup files. This is only a permission to store files: it does not sign anyone in to LIFEORA,
 * and signing in to LIFEORA never gives this permission.
 */
const SCRIPT = 'https://accounts.google.com/gsi/client'
/** Lets LIFEORA see only the files it made itself, nothing else in the Drive. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

interface Token {
  access_token?: string
  expires_in?: number | string
  error?: string
}
interface Google {
  accounts: {
    oauth2: {
      initTokenClient: (options: { client_id: string; scope: string; callback: (token: Token) => void; error_callback: (error: { type: string }) => void }) => { requestAccessToken: () => void }
      hasGrantedAllScopes: (token: Token, scope: string) => boolean
      revoke: (token: string, done: () => void) => void
    }
  }
}
export interface DriveFile {
  id: string
  name: string
  size: number
  created: string
  account?: string
}

const google = () => (window as { google?: Google }).google
let loading: Promise<Google> | undefined
function loadGoogle(): Promise<Google> {
  const ready = google()
  if (ready) return Promise.resolve(ready)
  loading ??= new Promise<Google>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    const fail = () => {
      loading = undefined
      script.remove()
      reject(new UserError('Google could not be reached. Check your connection, or a blocker in this browser.'))
    }
    script.onload = () => {
      const loaded = google()
      if (loaded) resolve(loaded)
      else fail()
    }
    script.onerror = fail
    document.head.append(script)
  })
  return loading
}

/** Kept only in the memory of this tab, never stored, and only for the person who gave it. */
let access: { userId: string; token: string; until: number } | undefined
const listeners = new Set<() => void>()
function setAccess(next: typeof access) {
  access = next
  listeners.forEach((listener) => listener())
}
export const forgetDrive = () => setAccess(undefined)
export function watchDrive(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const FOLDER = 'application/vnd.google-apps.folder'

export function createDrive(clientId: string, userId: string) {
  const connected = () => access?.userId === userId && access.until > Date.now()

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = access
    if (!token || !connected()) {
      setAccess(undefined)
      throw new UserError('The connection to Google Drive has ended. Connect again.')
    }
    let answer: Response
    try {
      answer = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token.token}` } })
    } catch {
      throw new UserError('Google Drive could not be reached. Check your connection and try again.')
    }
    if (answer.ok) return answer
    if (answer.status === 401) {
      setAccess(undefined)
      throw new UserError('The connection to Google Drive has ended. Connect again.')
    }
    if (answer.status === 404) throw new UserError('This backup is no longer in Google Drive.')
    if (answer.status === 403 && (await answer.text()).includes('storageQuotaExceeded')) throw new UserError('Your Google Drive is full. Make some space and try again.')
    throw new UserError('Google Drive did not accept this. Try again in a moment.')
  }

  /** All backups go into one folder named LIFEORA. It is found again by its mark, so it may be renamed or moved. */
  async function folder(): Promise<string> {
    const query = new URLSearchParams({ q: `mimeType = '${FOLDER}' and appProperties has { key='kind' and value='lifeora-folder' } and trashed = false`, orderBy: 'createdTime', pageSize: '1', fields: 'files(id)' })
    const found = (await (await call(`${FILES}?${query}`)).json()) as { files?: { id: string }[] }
    if (found.files?.[0]) return found.files[0].id
    const made = await call(`${FILES}?fields=id`, { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ name: 'LIFEORA', mimeType: FOLDER, appProperties: { kind: 'lifeora-folder' } }) })
    return ((await made.json()) as { id: string }).id
  }

  return {
    connected,
    async connect() {
      const { oauth2 } = (await loadGoogle()).accounts
      await new Promise<void>((resolve, reject) => {
        oauth2
          .initTokenClient({
            client_id: clientId,
            scope: SCOPE,
            callback: (token) => {
              if (!token.access_token) return reject(new UserError('Google Drive was not connected.'))
              if (!oauth2.hasGrantedAllScopes(token, SCOPE)) return reject(new UserError('LIFEORA needs the permission for its own files in Google Drive. Connect again and allow it.'))
              setAccess({ userId, token: token.access_token, until: Date.now() + (Number(token.expires_in) - 60) * 1000 })
              resolve()
            },
            error_callback: ({ type }) => reject(new UserError(type === 'popup_failed_to_open' ? 'The browser blocked the Google window. Allow it for this page, then press Connect again.' : 'Google Drive was not connected.')),
          })
          .requestAccessToken()
      })
    },
    /** Takes the permission back at Google too. The backups stay in the Drive. */
    async disconnect() {
      const token = access?.token
      setAccess(undefined)
      const loaded = google()
      if (token && loaded) await Promise.race([new Promise<void>((resolve) => loaded.accounts.oauth2.revoke(token, resolve)), new Promise((resolve) => setTimeout(resolve, 5000))])
    },
    async list(): Promise<DriveFile[]> {
      const found: DriveFile[] = []
      let next = ''
      do {
        const query = new URLSearchParams({
          q: "appProperties has { key='kind' and value='lifeora-backup' } and trashed = false",
          orderBy: 'createdTime desc',
          pageSize: '100',
          fields: 'nextPageToken, files(id, name, size, createdTime, appProperties)',
          ...(next && { pageToken: next }),
        })
        const page = (await (await call(`${FILES}?${query}`)).json()) as { nextPageToken?: string; files?: { id: string; name: string; size?: string; createdTime: string; appProperties?: Record<string, string> }[] }
        for (const { id, name, size, createdTime, appProperties } of page.files ?? []) found.push({ id, name, size: Number(size ?? 0), created: createdTime, account: appProperties?.account })
        next = page.nextPageToken ?? ''
      } while (next)
      return found
    },
    /** Always makes a new file. An upload that is interrupted never shows up in the Drive. */
    async upload(name: string, blob: Blob) {
      const parent = await folder()
      const begun = await call(`${UPLOAD}?${new URLSearchParams({ uploadType: 'resumable', fields: 'id, size' })}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': blob.type, 'x-upload-content-length': String(blob.size) },
        body: JSON.stringify({ name, parents: [parent], mimeType: blob.type, appProperties: { kind: 'lifeora-backup', account: userId } }),
      })
      const address = begun.headers.get('location')
      if (!address || new URL(address).origin !== new URL(UPLOAD).origin) throw new UserError('Google Drive did not accept this. Try again in a moment.')
      const { size } = (await (await call(address, { method: 'PUT', body: blob })).json()) as { size?: string }
      if (Number(size) !== blob.size) throw new UserError('Google Drive did not store the whole backup. Try again.')
    },
    download: async (id: string) => (await call(`${FILES}/${encodeURIComponent(id)}?alt=media`)).blob(),
    /** The trash keeps it for 30 days, so a mistake can be undone there. */
    trash: async (id: string) => void (await call(`${FILES}/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"trashed":true}' })),
  }
}
export type Drive = ReturnType<typeof createDrive>
