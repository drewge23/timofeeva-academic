/**
 * Картинки для превью ссылок (Open Graph): то, что видно, когда сайт
 * отправляют в телеграм, вотсап или вставляют в пост.
 *
 *   npm run og
 *
 * Собирает public/og/*.png (1200×630) из данных каталога. Шрифты берутся
 * системные: sips не умеет подгружать веб-шрифты, поэтому Georgia вместо
 * Playfair Display и Helvetica вместо Manrope — рисунок остаётся тем же.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const run = promisify(execFile)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'public/og')

const W = 1200
const H = 630
const INK = '#132b42'
const GOLD = '#e4bd78'
const CREAM = '#fffdfa'
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif"

const esc = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;')

const meta = await readFile(resolve(root, 'src/data/publicationsMeta.ts'), 'utf8')
const num = (key) => Number(meta.match(new RegExp(`${key}: (\\d+)`))[1])
const site = JSON.parse(await readFile(resolve(root, 'scripts/site.json'), 'utf8'))
const host = site.url.replace(/^https?:\/\//, '').replace(/\/$/, '')

const facts = {
  count: num('count'),
  from: num('from'),
  to: num('to'),
  publishers: num('publishers'),
  coauthors: num('coauthors'),
}

// Видеолекции: берём те же записи, что показывает страница, — без конференций.
const allLectures = JSON.parse(await readFile(resolve(root, 'src/data/lectures.json'), 'utf8'))
const shown = allLectures.filter((lecture) => lecture.topic !== 'Конференции')
const lectureYears = shown.map((lecture) => Number(lecture.date.slice(0, 4)))
const lectureFacts = {
  count: shown.length,
  from: Math.min(...lectureYears),
  to: Math.max(...lectureYears),
}

/** Одна карточка: заголовок в две строки, подзаголовок и строка цифр. */
function card({ kicker, title, subtitle, stats }) {
  const lines = title.split('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${INK}"/>
  <circle cx="1078" cy="138" r="196" fill="#e6c77d" opacity="0.93"/>
  <circle cx="1078" cy="138" r="238" fill="none" stroke="#e6c77d" stroke-opacity="0.3" stroke-width="1.5"/>
  <line x1="640" y1="640" x2="1200" y2="430" stroke="#ffffff" stroke-opacity="0.13" stroke-width="1.5"/>
  <rect x="0" y="0" width="14" height="${H}" fill="${GOLD}"/>
  <text x="78" y="104" fill="${GOLD}" font-family="${SANS}" font-size="21" letter-spacing="4">${esc(kicker.toUpperCase())}</text>
  ${lines.map((line, index) =>
    `<text x="74" y="${232 + index * 86}" fill="${CREAM}" font-family="${SERIF}" font-size="80">${esc(line)}</text>`).join('\n  ')}
  <text x="78" y="${232 + lines.length * 86 + 18}" fill="#c2cdd6" font-family="${SANS}" font-size="27">${esc(subtitle)}</text>
  <line x1="78" y1="516" x2="1122" y2="516" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1"/>
  <text x="78" y="562" fill="${GOLD}" font-family="${SANS}" font-size="23" letter-spacing="1">${esc(stats)}</text>
  <text x="1122" y="562" fill="#8fa2b2" font-family="${SANS}" font-size="20" text-anchor="end">${esc(host)}</text>
</svg>`
}

const pages = {
  index: {
    kicker: 'Академический архив',
    title: 'Лилия Львовна\nТимофеева',
    subtitle: 'Доктор педагогических наук',
    stats: `${facts.count} печатных работ · ${facts.from}–${facts.to}`,
  },
  publications: {
    kicker: 'Библиография',
    title: 'Печатные\nработы',
    subtitle: 'Фильтры по годам, издательству, соавторам и темам',
    stats: `${facts.count} записей · ${facts.publishers} издательств · ${facts.coauthors} соавторов`,
  },
  stats: {
    kicker: 'Архив в цифрах',
    title: 'Тридцать лет\nв публикациях',
    subtitle: 'Темы, соавторы, издательства и география',
    stats: `${facts.count} работ · ${facts.from}–${facts.to}`,
  },
  photos: {
    kicker: 'Фотоархив',
    title: 'Лица и места\nнаучной работы',
    subtitle: 'Снимки из личного и профессионального архива',
    stats: 'Л. Л. Тимофеева',
  },
  lectures: {
    kicker: 'Открытый диалог',
    title: 'Лекции\nи вебинары',
    subtitle: 'Записи выступлений для педагогов в открытом доступе',
    stats: `${lectureFacts.count} записей · ${lectureFacts.from}–${lectureFacts.to}`,
  },
  cv: {
    kicker: 'Резюме',
    title: 'Тимофеева\nЛилия Львовна',
    subtitle: 'Доктор педагогических наук · академическое резюме',
    stats: `${facts.count} работ · ${facts.from}–${facts.to}`,
  },
}

await mkdir(out, { recursive: true })
for (const [name, page] of Object.entries(pages)) {
  const svg = resolve(out, `${name}.svg`)
  await writeFile(svg, card(page))
  await run('sips', ['-s', 'format', 'png', '--out', resolve(out, `${name}.png`), svg])
  await run('rm', [svg])
  console.log(`  public/og/${name}.png`)
}
console.log(`Готово: ${Object.keys(pages).length} картинок 1200×630`)
