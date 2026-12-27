import { isNative, shareFile } from '../native'

/** Quotes every cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (value: string | number) => {
    const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value)
    return `"${text.replaceAll('"', '""')}"`
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n')
}

export function downloadFile(name: string, content: string | Blob, type: string) {
  // The byte order mark makes Excel read names in Bangla and other scripts correctly.
  const file = new Blob([type === 'text/csv' ? `\uFEFF${content}` : content], { type })
  // The Android app has no downloads, so the phone's own window offers where to put it.
  if (isNative()) return void shareFile(name, file)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
