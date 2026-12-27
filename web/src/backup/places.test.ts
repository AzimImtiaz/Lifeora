import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeGoogle, type FakeGoogle } from '../test/fakeGoogle'
import { saveToDevice } from './device'
import { createDrive, forgetDrive } from './drive'

const blob = new Blob(['backup'], { type: 'application/octet-stream' })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('saving to the device', () => {
  const file = () => ({ write: vi.fn(() => Promise.resolve()), close: vi.fn(() => Promise.resolve()), abort: vi.fn(() => Promise.resolve()) })
  const download = () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    URL.createObjectURL = () => 'blob:backup'
    URL.revokeObjectURL = () => undefined
    return click
  }

  it('uses an ordinary download where the browser has no file dialog, and claims no more than it knows', async () => {
    const click = download()
    expect(await saveToDevice('a.lifeora', blob)).toBe('started')
    expect(click).toHaveBeenCalledOnce()
  })

  it('writes to the chosen file', async () => {
    const target = file()
    vi.stubGlobal('showSaveFilePicker', () => Promise.resolve({ createWritable: () => Promise.resolve(target) }))
    expect(await saveToDevice('a.lifeora', blob)).toBe('saved')
    expect(target.write).toHaveBeenCalledWith(blob)
    expect(target.close).toHaveBeenCalledOnce()
  })

  it('does nothing when the dialog is cancelled, and downloads when it is not allowed', async () => {
    const click = download()
    vi.stubGlobal('showSaveFilePicker', () => Promise.reject(new DOMException('', 'AbortError')))
    expect(await saveToDevice('a.lifeora', blob)).toBe('cancelled')
    expect(click).not.toHaveBeenCalled()
    vi.stubGlobal('showSaveFilePicker', () => Promise.reject(new DOMException('', 'SecurityError')))
    expect(await saveToDevice('a.lifeora', blob)).toBe('started')
  })

  it('says so when the disk is full, and leaves no half file', async () => {
    const target = { ...file(), write: () => Promise.reject(new Error('quota')) }
    vi.stubGlobal('showSaveFilePicker', () => Promise.resolve({ createWritable: () => Promise.resolve(target) }))
    await expect(saveToDevice('a.lifeora', blob)).rejects.toThrow(/could not be saved there/)
    expect(target.close).not.toHaveBeenCalled()
    expect(target.abort).toHaveBeenCalledOnce()
  })
})

describe('Google Drive', () => {
  let google: FakeGoogle
  const drive = createDrive('client-id', 'user-a')
  beforeEach(() => {
    forgetDrive()
    google = fakeGoogle()
    vi.stubGlobal('google', google.sdk)
    vi.stubGlobal('fetch', google.fetch)
  })

  it('asks only for its own files, and stores, lists, reads and trashes backups', async () => {
    await drive.connect()
    expect(google.asked).toEqual([{ client_id: 'client-id', scope: 'https://www.googleapis.com/auth/drive.file' }])
    await drive.upload('one.lifeora', blob)
    await drive.upload('one.lifeora', blob)
    const found = await drive.list()
    expect(found).toHaveLength(2)
    expect(found[0]).toMatchObject({ name: 'one.lifeora', size: 6, account: 'user-a' })
    expect((await drive.download(found[0]?.id ?? '')).size).toBe(6)
    await drive.trash(found[0]?.id ?? '')
    expect(await drive.list()).toHaveLength(1)
    expect(google.files.filter((file) => file.trashed)).toHaveLength(1)
  })

  it('keeps the permission in memory only, for one person, and gives it back', async () => {
    await drive.connect()
    expect(drive.connected()).toBe(true)
    expect(createDrive('client-id', 'user-b').connected()).toBe(false)
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('drive-token')
    await drive.disconnect()
    expect(drive.connected()).toBe(false)
    expect(google.revoked).toEqual(['drive-token'])
    await expect(drive.list()).rejects.toThrow(/Connect again/)
  })

  it('reads long lists page by page', async () => {
    await drive.connect()
    for (let index = 0; index < 5; index++) await drive.upload(`${index}.lifeora`, blob)
    google.state.pageSize = 2
    expect(await drive.list()).toHaveLength(5)
  })

  it.each([
    ['closed', /was not connected/],
    ['blocked', /blocked the Google window/],
    ['denied', /was not connected/],
    ['partial', /needs the permission/],
  ] as const)('explains a connection that was %s', async (answer, message) => {
    google.state.answer = answer
    await expect(drive.connect()).rejects.toThrow(message)
    expect(drive.connected()).toBe(false)
  })

  it('explains an ended connection, a full Drive, a lost connection and an incomplete upload', async () => {
    await drive.connect()
    google.state.fail = 'full'
    await expect(drive.upload('a', blob)).rejects.toThrow(/is full/)
    google.state.fail = 'offline'
    await expect(drive.list()).rejects.toThrow(/could not be reached/)
    google.state.fail = 'short'
    await expect(drive.upload('a', blob)).rejects.toThrow(/did not store the whole backup/)
    google.state.fail = 'expired'
    await expect(drive.list()).rejects.toThrow(/has ended/)
    expect(drive.connected()).toBe(false)
  })

  it('never sends the permission to another address', async () => {
    await drive.connect()
    google.state.fail = 'redirect'
    await expect(drive.upload('a', blob)).rejects.toThrow(/did not accept/)
    expect(google.calls.every((url) => new URL(url).origin === 'https://www.googleapis.com')).toBe(true)
  })
})
