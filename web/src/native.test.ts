import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { saveToDevice } from './backup/device'
import { connectPhone, isNative } from './native'

const phone = vi.hoisted(() => ({
  files: new Map<string, Uint8Array[]>(),
  shared: [] as string[][],
  events: {} as Record<string, (event: { url: string }) => void>,
  launch: undefined as string | undefined,
  minimized: 0,
  refuse: false,
  bars: [] as string[],
}))
const bytes = (data: string) => Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Documents: 'DOCUMENTS', Cache: 'CACHE' },
  Filesystem: {
    writeFile: async ({ path, directory, data }: Record<string, string>) => {
      if (phone.refuse && directory === 'DOCUMENTS') throw new Error('denied')
      phone.files.set(`${directory}/${path}`, [bytes(data ?? '')])
      return { uri: `file:///${directory}/${path}` }
    },
    appendFile: async ({ path, directory, data }: Record<string, string>) => void phone.files.get(`${directory}/${path}`)?.push(bytes(data ?? '')),
    stat: async ({ path, directory }: Record<string, string>) => ({ size: phone.files.get(`${directory}/${path}`)?.reduce((sum, part) => sum + part.length, 0) }),
  },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: async ({ files }: { files: string[] }) => void phone.shared.push(files) } }))
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (name: string, run: () => void) => void (phone.events[name] = run),
    getLaunchUrl: async () => (phone.launch ? { url: phone.launch } : undefined),
    minimizeApp: async () => void phone.minimized++,
  },
}))
vi.mock('@capacitor/core', () => ({ SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT' }, SystemBars: { setStyle: async ({ style }: { style: string }) => void phone.bars.push(style) } }))

beforeEach(() => {
  Object.assign(window, { Capacitor: { isNativePlatform: () => true } })
  phone.files.clear()
  phone.shared.length = 0
  phone.refuse = false
  phone.launch = undefined
})
afterEach(() => void delete (window as { Capacitor?: unknown }).Capacitor)

it('saves a large backup whole in the Documents folder of the phone', async () => {
  expect(isNative()).toBe(true)
  const content = new Uint8Array(2_000_000).map((_, index) => (index * 7) % 251)
  expect(await saveToDevice('a.lifeora', new Blob([content]))).toBe('documents')
  const parts = phone.files.get('DOCUMENTS/LIFEORA/a.lifeora') ?? []
  expect(parts.length).toBe(3)
  expect(Buffer.concat(parts).equals(Buffer.from(content))).toBe(true)
})
it('hands the file to another app when the phone refuses the folder', async () => {
  phone.refuse = true
  expect(await saveToDevice('a.lifeora', new Blob(['x']))).toBe('shared')
  expect(phone.shared).toEqual([['file:///CACHE/a.lifeora']])
})
it('opens only its own links, goes back, and leaves the app at the start', async () => {
  const opened: string[] = []
  let canGoBack = true
  phone.launch = 'com.lifeora.app://open/login?code=abc'
  await connectPhone((address) => opened.push(address), () => canGoBack)
  const link = (url: string) => phone.events.appUrlOpen?.({ url })
  link('com.lifeora.app://open/reset-password?code=1')
  link('https://elsewhere.test/login')
  link('com.lifeora.app://open//elsewhere.test/x')
  link('com.lifeora.app://open/.//elsewhere.test/y')
  expect(opened).toEqual(['/login?code=abc', '/reset-password?code=1', '/x', '/elsewhere.test/y'])
  phone.events.backButton?.({ url: '' })
  expect(phone.minimized).toBe(0)
  canGoBack = false
  phone.events.backButton?.({ url: '' })
  expect(phone.minimized).toBe(1)
  expect(phone.bars).toEqual(['DARK'])
})
it('follows the link that started the app once, not again after each reload', async () => {
  const opened: string[] = []
  phone.launch = 'com.lifeora.app://open/reset-password?code=once'
  await connectPhone((address) => opened.push(address), () => true)
  await connectPhone((address) => opened.push(address), () => true)
  expect(opened).toEqual(['/reset-password?code=once'])
})
