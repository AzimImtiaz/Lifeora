/** null for an empty field, undefined when it cannot be used. */
export function numberIn(text: string, { max, decimals, zero = false }: { max: number; decimals: number; zero?: boolean }): number | null | undefined {
  const typed = text.trim().replace(',', '.')
  if (!typed) return null
  const value = Number(typed)
  if (!/^\d+(\.\d+)?$/.test(typed) || (typed.split('.')[1]?.length ?? 0) > decimals || value > max || (!zero && value === 0)) return undefined
  return value
}
