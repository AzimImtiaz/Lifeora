/** Quotes every cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (value: string | number) => {
    const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value)
    return `"${text.replaceAll('"', '""')}"`
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n')
}

export function downloadFile(name: string, content: string | Blob, type: string) {
  const link = document.createElement('a')
  // The byte order mark makes Excel read names in Bangla and other scripts correctly.
  link.href = URL.createObjectURL(new Blob([type === 'text/csv' ? `\uFEFF${content}` : content], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
