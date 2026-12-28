/** What is different in the Android app. The plugins are loaded only there, so the website does not carry them. */
interface Bridge {
  isNativePlatform?: () => boolean
}
export const isNative = () => (window as { Capacitor?: Bridge }).Capacitor?.isNativePlatform?.() === true

/** Opens the app from the links in LIFEORA's emails. */
export const APP_LINK = 'com.lifeora.app://open/'

const FOLLOWED = 'lifeora-followed-link'
const PART = 3 * 256 * 1024
const base64 = (part: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(part)
  })

/** Written in parts, because the phone hands files over as text and a large one would not fit in memory. */
async function write(place: 'Documents' | 'Cache', path: string, blob: Blob): Promise<string> {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  const directory = Directory[place]
  const { uri } = await Filesystem.writeFile({ path, directory, recursive: true, data: await base64(blob.slice(0, PART)) })
  for (let at = PART; at < blob.size; at += PART) await Filesystem.appendFile({ path, directory, data: await base64(blob.slice(at, at + PART)) })
  const { size } = await Filesystem.stat({ path, directory })
  if (size !== blob.size) throw new Error('The file is incomplete')
  return uri
}

/** Into the phone's own Documents folder, where it stays when the app is removed. */
export const saveInDocuments = (name: string, blob: Blob) => write('Documents', `LIFEORA/${name}`, blob)

/** Reads a backup again that LIFEORA saved there. */
export async function readFromDocuments(name: string): Promise<Blob> {
  const [{ Directory, Filesystem }, { Capacitor }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/core')])
  const { uri } = await Filesystem.getUri({ path: `LIFEORA/${name}`, directory: Directory.Documents })
  // Checks that it is still there; the phone answers with an error otherwise.
  const { size } = await Filesystem.stat({ path: `LIFEORA/${name}`, directory: Directory.Documents })
  const blob = await (await fetch(Capacitor.convertFileSrc(uri))).blob()
  if (blob.size !== size) throw new Error('The file could not be read')
  return blob
}
export async function removeFromDocuments(name: string) {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  await Filesystem.deleteFile({ path: `LIFEORA/${name}`, directory: Directory.Documents })
}

/** The phone's own window for sending a file to another app or saving it. */
export async function shareFile(name: string, blob: Blob) {
  const { Share } = await import('@capacitor/share')
  const url = await write('Cache', name, blob)
  try {
    await Share.share({ title: name, files: [url] })
  } catch (error) {
    // Closing the window is not a failure.
    if (!/cancel/i.test(String((error as Error).message))) throw error
  }
}

/** The back button and links from emails. `open` shows an address inside the app. */
export async function connectPhone(open: (address: string) => void, back: () => boolean) {
  const [{ App }, { SystemBars, SystemBarsStyle }] = await Promise.all([import('@capacitor/app'), import('@capacitor/core')])
  // The clock and battery of the phone stay readable on light and dark looks.
  const page = document.documentElement
  const bars = () => void SystemBars.setStyle({ style: page.dataset.theme === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark })
  bars()
  new MutationObserver(bars).observe(page, { attributeFilter: ['data-theme'] })
  const follow = (link: string | undefined) => {
    if (!link?.startsWith(APP_LINK)) return
    const { pathname, search, hash } = new URL(link.slice(APP_LINK.length - 1), window.location.origin)
    // One slash only: two would mean another website.
    open(pathname.replace(/^\/+/, '/') + search + hash)
  }
  await App.addListener('backButton', () => {
    if (!back()) void App.minimizeApp()
  })
  await App.addListener('appUrlOpen', ({ url }) => follow(url))
  // The phone keeps naming the link that started the app, also after a reload. It is followed once.
  const first = (await App.getLaunchUrl())?.url
  if (!first || sessionStorage.getItem(FOLLOWED) === first) return
  sessionStorage.setItem(FOLLOWED, first)
  follow(first)
}
