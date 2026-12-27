import { downloadFile } from '../lib/csv'
import { UserError } from '../lib/useRemote'

type SavePicker = (options: { suggestedName: string }) => Promise<{ createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void>; abort?: () => Promise<void> }> }>

/**
 * Lets the person choose a place where the browser can do that, and uses an ordinary download everywhere else.
 * 'started' means the browser took over, and the app cannot see whether the file was saved.
 */
export async function saveToDevice(name: string, blob: Blob): Promise<'saved' | 'started' | 'cancelled'> {
  const pick = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker
  if (!pick) {
    downloadFile(name, blob, blob.type)
    return 'started'
  }
  let file: Awaited<ReturnType<SavePicker>>
  try {
    file = await pick.call(window, { suggestedName: name })
  } catch (error) {
    if ((error as DOMException).name === 'AbortError') return 'cancelled'
    downloadFile(name, blob, blob.type)
    return 'started'
  }
  try {
    const target = await file.createWritable()
    try {
      await target.write(blob)
      // Until this the chosen file keeps its old content.
      await target.close()
    } catch (error) {
      await target.abort?.().catch(() => undefined)
      throw error
    }
  } catch {
    throw new UserError('The file could not be saved there. Check the free space, or choose another place.')
  }
  return 'saved'
}
