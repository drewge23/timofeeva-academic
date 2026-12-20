/**
 * Контур суши для карты географии.
 *
 * Источник: Natural Earth, ne_110m_admin_0_countries (public domain).
 * Скачивать его при каждой сборке незачем — скрипт запускают руками,
 * а результат (src/data/mapOutline.ts) лежит в репозитории:
 *
 *   curl -sSLO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson
 *   node scripts/build-map.mjs ne_110m_admin_0_countries.geojson
 *
 * Полигоны остаются в градусах (долгота, широта): проекцию применяет сама
 * страница — той же функцией, что ставит точки городов, иначе контур и точки
 * разъехались бы.
 */
import { readFileSync, writeFileSync } from 'node:fs'

// Окно чуть шире списка городов (27.6–104.3° в.д., 45.0–61.3° с.ш.),
// чтобы по краям карты земля продолжалась, а не обрывалась у крайней точки.
const WINDOW = { lon: [18, 118], lat: [36, 72] }
const TOLERANCE = 0.22   // градусы, упрощение Дугласа — Пойкера

const source = process.argv[2]
if (!source) {
  console.error('Укажите путь к ne_110m_admin_0_countries.geojson (см. комментарий в начале файла)')
  process.exit(1)
}

/** Отсечение многоугольника прямоугольником, алгоритм Сазерленда — Ходжмана. */
function clip(ring) {
  const edges = [
    { keep: p => p[0] >= WINDOW.lon[0], cut: (a, b) => cutX(a, b, WINDOW.lon[0]) },
    { keep: p => p[0] <= WINDOW.lon[1], cut: (a, b) => cutX(a, b, WINDOW.lon[1]) },
    { keep: p => p[1] >= WINDOW.lat[0], cut: (a, b) => cutY(a, b, WINDOW.lat[0]) },
    { keep: p => p[1] <= WINDOW.lat[1], cut: (a, b) => cutY(a, b, WINDOW.lat[1]) },
  ]
  let out = ring
  for (const edge of edges) {
    const input = out
    out = []
    for (let i = 0; i < input.length; i++) {
      const current = input[i]
      const previous = input[(i + input.length - 1) % input.length]
      const inCurrent = edge.keep(current)
      const inPrevious = edge.keep(previous)
      if (inCurrent) {
        if (!inPrevious) out.push(edge.cut(previous, current))
        out.push(current)
      } else if (inPrevious) {
        out.push(edge.cut(previous, current))
      }
    }
    if (!out.length) return []
  }
  return out
}
const cutX = (a, b, x) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])]
const cutY = (a, b, y) => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y]

/** Упрощение Дугласа — Пойкера. */
function simplify(points, tolerance) {
  if (points.length < 3) return points
  const distance = (p, a, b) => {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    if (!dx && !dy) return Math.hypot(p[0] - a[0], p[1] - a[1])
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
  }
  const walk = (from, to) => {
    let worst = 0
    let at = from
    for (let i = from + 1; i < to; i++) {
      const d = distance(points[i], points[from], points[to])
      if (d > worst) { worst = d; at = i }
    }
    return worst > tolerance
      ? [...walk(from, at), ...walk(at, to).slice(1)]
      : [points[from], points[to]]
  }
  return walk(0, points.length - 1)
}

const geo = JSON.parse(readFileSync(source, 'utf8'))
const rings = []
for (const feature of geo.features) {
  const geometry = feature.geometry
  if (!geometry) continue
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  for (const polygon of parts) {
    // только внешнее кольцо: озёра и дыры на фоновой карте не нужны
    const clipped = clip(polygon[0].map(([lon, lat]) => [lon, lat]))
    if (clipped.length < 4) continue
    const simplified = simplify(clipped, TOLERANCE)
    if (simplified.length < 4) continue
    rings.push(simplified.map(([lon, lat]) => [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]))
  }
}

rings.sort((a, b) => b.length - a.length)
const body = rings.map(ring => '  [' + ring.map(([lon, lat]) => `[${lon},${lat}]`).join(',') + '],').join('\n')
writeFileSync('src/data/mapOutline.ts', `// Сгенерировано scripts/build-map.mjs из Natural Earth ne_110m_admin_0_countries
// (public domain). Контуры суши в градусах: [долгота, широта].
// Проекцию применяет страница — та же, что для точек городов.
export const landRings: [number, number][][] = [
${body}
]
`)
console.log(`Контуров: ${rings.length}, точек: ${rings.reduce((n, r) => n + r.length, 0)}`)
