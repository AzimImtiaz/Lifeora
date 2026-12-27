interface Stored {
  id: string
  name: string
  blob: Blob
  parents?: string[]
  createdTime: string
  appProperties: Record<string, string>
  trashed: boolean
}

/** Imitates the parts of Google's sign-off window and Drive that LIFEORA uses. It says nothing about the real service. */
export function fakeGoogle() {
  const files: Stored[] = []
  const folders: { id: string; name: string }[] = []
  const asked: { client_id: string; scope: string }[] = []
  const revoked: string[] = []
  const calls: string[] = []
  const state: { answer: 'ok' | 'closed' | 'blocked' | 'denied' | 'partial'; fail?: 'full' | 'offline' | 'short' | 'expired' | 'redirect'; pageSize: number } = { answer: 'ok', pageSize: 100 }
  const waiting = new Map<string, Pick<Stored, 'name' | 'appProperties' | 'parents'>>()
  const json = (value: unknown, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers })

  const sdk = {
    accounts: {
      oauth2: {
        initTokenClient: ({ client_id, scope, callback, error_callback }: { client_id: string; scope: string; callback: (token: object) => void; error_callback: (error: { type: string }) => void }) => ({
          requestAccessToken: () => {
            asked.push({ client_id, scope })
            if (state.answer === 'closed') error_callback({ type: 'popup_closed' })
            else if (state.answer === 'blocked') error_callback({ type: 'popup_failed_to_open' })
            else callback(state.answer === 'denied' ? { error: 'access_denied' } : { access_token: 'drive-token', expires_in: 3599 })
          },
        }),
        hasGrantedAllScopes: () => state.answer !== 'partial',
        revoke: (token: string, done: () => void) => {
          revoked.push(token)
          done()
        },
      },
    },
  }

  async function fetch(address: string | URL | Request, init: RequestInit = {}): Promise<Response> {
    const url = new URL(address instanceof Request ? address.url : address)
    calls.push(url.href)
    if (state.fail === 'offline') throw new TypeError('Failed to fetch')
    if ((init.headers as Record<string, string>).authorization !== 'Bearer drive-token' || state.fail === 'expired') return json({}, 401)
    if (state.fail === 'full') return json({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 403)
    const method = init.method ?? 'GET'
    if (url.pathname === '/upload/drive/v3/files') {
      if (method === 'POST') {
        const id = crypto.randomUUID()
        waiting.set(id, JSON.parse(init.body as string) as Stored)
        return json({}, 200, { location: state.fail === 'redirect' ? 'https://elsewhere.test/upload' : `${url.origin}${url.pathname}?upload_id=${id}` })
      }
      const about = waiting.get(url.searchParams.get('upload_id') ?? '')
      if (!about) return json({}, 404)
      const blob = init.body as Blob
      if (state.fail === 'short') return json({ size: '1' })
      const { name, appProperties, parents } = about
      files.unshift({ id: crypto.randomUUID(), name, appProperties, parents, blob, createdTime: new Date().toISOString(), trashed: false })
      return json({ size: String(blob.size) })
    }
    const id = url.pathname.split('/')[4]
    if (!id && method === 'POST') {
      const made = { id: crypto.randomUUID(), name: (JSON.parse(init.body as string) as Stored).name }
      folders.push(made)
      return json({ id: made.id })
    }
    if (!id && url.searchParams.get('q')?.includes('lifeora-folder')) return json({ files: folders })
    if (!id) {
      const from = Number(url.searchParams.get('pageToken') ?? 0)
      const shown = files.filter((file) => !file.trashed && file.appProperties.kind === 'lifeora-backup')
      const next = from + state.pageSize
      return json({ files: shown.slice(from, next).map(({ blob, ...file }) => ({ ...file, size: String(blob.size) })), nextPageToken: next < shown.length ? String(next) : undefined })
    }
    const file = files.find((one) => one.id === id)
    if (!file) return json({}, 404)
    if (method === 'PATCH') {
      Object.assign(file, JSON.parse(init.body as string))
      return json({})
    }
    const answer = json({})
    // Keeps the file's own bytes in every test environment.
    answer.blob = () => Promise.resolve(file.blob)
    return answer
  }
  return { sdk, fetch, files, folders, asked, revoked, calls, state }
}
export type FakeGoogle = ReturnType<typeof fakeGoogle>
