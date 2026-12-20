/**
 * Годы, которые покрывает подпись вехи хронологии:
 * «2000» → [2000, 2000], «2010-е» → [2010, 2019], «2023–2026» → [2023, 2026].
 */
export function periodYears(label: string): [number, number] | null {
  const found = label.match(/\d{4}/g)?.map(Number)
  if (!found?.length) return null
  const decade = /-е\s*$/.test(label)
  if (found.length === 1) return decade ? [found[0], found[0] + 9] : [found[0], found[0]]
  return [found[0], decade ? found[found.length - 1] + 9 : found[found.length - 1]]
}
