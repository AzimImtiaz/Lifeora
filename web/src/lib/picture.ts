import { UserError } from './useRemote'

/** Makes a smaller JPEG copy. Redrawing also leaves out hidden details such as where the photo was taken. */
export async function preparePhoto(file: File, longestSide = 1600): Promise<Blob> {
  let picture: ImageBitmap
  try {
    picture = await createImageBitmap(file)
  } catch {
    throw new UserError(`${file.name} could not be opened as a photo. Use a JPEG, PNG or WebP file.`)
  }
  const scale = Math.min(1, longestSide / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(picture.width * scale))
  canvas.height = Math.max(1, Math.round(picture.height * scale))
  canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!copy) throw new UserError('This photo could not be prepared. Try another one.')
  return copy
}

/** A private picture as text that an image element can show. There is no public address for it. */
export const asDataUrl = (picture: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new UserError('This photo could not be opened.'))
    reader.readAsDataURL(new Blob([picture], { type: 'image/jpeg' }))
  })
