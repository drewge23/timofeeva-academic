// Единственная реализация поиска городов в выходных данных публикации.
// Используется и генератором (scripts/sync-publications.mjs, читает cities.json через fs),
// и страницей «Итоги года» (src/lib/cities.ts, импортирует cities.json через Vite).

/** @param {Record<string, [string, number, number]>} cities форма слова → [каноническое имя, lat, lon] */
export function makeCityFinder(cities) {
  const tokens = Object.keys(cities)
    .sort((a, b) => b.length - a.length)
    .map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp(`(?:^|[\\s–—\\-.(«])(${tokens.join('|')})(?=[\\s.,:;)»]|$)`, 'g')

  return function findCities(text) {
    const found = new Set()
    for (const match of text.matchAll(pattern)) {
      const token = match[1]
      const at = match.index + match[0].length - token.length
      // одиночное «М» — только в виде «М.:» или «М.,», иначе это инициал или предлог
      if (token === 'М' && !/^М\s*[.:,]/.test(text.slice(at, at + 4))) continue
      found.add(cities[token][0])
    }
    return found
  }
}
