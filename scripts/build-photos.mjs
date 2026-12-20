/**
 * Готовит фотографии для сайта.
 *
 *   npm run photos
 *
 * Берёт оригиналы из photos/ (jpg, png, heic, tiff, webp — что угодно с телефона
 * или фотоаппарата) и для каждого кладёт в public/photos/ две версии:
 * полноразмерную (до 1600 px по длинной стороне) и превью (до 640 px).
 *
 * По дороге:
 *   — разворачивает снимок по EXIF, чтобы он не лежал набок;
 *   — вырезает EXIF целиком, вместе с GPS-координатами, чтобы не публиковать
 *     геометки домашнего адреса;
 *   — дописывает новые снимки в src/data/photos.json, не трогая уже
 *     проставленные подписи, годы и альбомы.
 *
 * Подписи редактируются руками в src/data/photos.json. Оригиналы в photos/
 * в репозиторий не попадают (см. .gitignore) — в нём живут только сжатые копии.
 *
 * Работает на встроенной в macOS утилите sips, ничего ставить не нужно.
 */
import { readdir, readFile, writeFile, mkdir, stat, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, extname, basename, join } from 'node:path'

const run = promisify(execFile)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = resolve(root, 'photos')
const OUTPUT = resolve(root, 'public/photos')
const DATA = resolve(root, 'src/data/photos.json')
const FULL_MAX = 1600
const THUMB_MAX = 640
const READABLE = new Set(['.jpg', '.jpeg', '.png', '.heic', '.heif', '.tif', '.tiff', '.webp', '.gif', '.bmp'])

// ---------- имена файлов ----------
const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}
const slugify = name => basename(name, extname(name)).toLowerCase()
  .split('').map(ch => TRANSLIT[ch] ?? ch).join('')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'photo'

// ---------- EXIF ----------
/** Читает ориентацию, наличие GPS и год съёмки из APP1 (EXIF) JPEG-файла. */
function readExif(buffer) {
  let offset = 2
  while (offset < buffer.length - 1 && buffer[offset] === 0xff) {
    const marker = buffer[offset + 1]
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue }
    if (marker === 0xda || marker === 0xd9) break
    const length = buffer.readUInt16BE(offset + 2)
    if (marker === 0xe1 && buffer.slice(offset + 4, offset + 10).toString('latin1') === 'Exif\0\0') {
      const tiff = offset + 10
      const little = buffer.slice(tiff, tiff + 2).toString('latin1') === 'II'
      const u16 = at => (little ? buffer.readUInt16LE(at) : buffer.readUInt16BE(at))
      const u32 = at => (little ? buffer.readUInt32LE(at) : buffer.readUInt32BE(at))
      // ASCII-поле: до 4 байт лежит прямо в записи, длиннее — по смещению от начала TIFF
      const ascii = entry => {
        const length = u32(entry + 4)
        const at = length > 4 ? tiff + u32(entry + 8) : entry + 8
        return buffer.slice(at, at + length).toString('latin1').replace(/\0[\s\S]*$/, '')
      }
      try {
        const ifd0 = tiff + u32(tiff + 4)
        const count = u16(ifd0)
        let orientation = 1
        let gps = false
        let taken = ''
        let exifIfd = 0
        for (let i = 0; i < count; i++) {
          const entry = ifd0 + 2 + i * 12
          const tag = u16(entry)
          if (tag === 0x0112) orientation = u16(entry + 8)
          if (tag === 0x8825) gps = true
          if (tag === 0x0132) taken = ascii(entry)          // DateTime
          if (tag === 0x8769) exifIfd = tiff + u32(entry + 8)
        }
        // DateTimeOriginal точнее: это момент съёмки, а не последней правки файла
        if (exifIfd) {
          const inner = u16(exifIfd)
          for (let i = 0; i < inner; i++) {
            const entry = exifIfd + 2 + i * 12
            if (u16(entry) === 0x9003) taken = ascii(entry)
          }
        }
        const year = Number(taken.slice(0, 4))
        return { orientation, gps, year: year >= 1900 && year <= 2100 ? year : null }
      } catch { return { orientation: 1, gps: false, year: null } }
    }
    offset += 2 + length
  }
  return { orientation: 1, gps: false, year: null }
}

/** Выбрасывает APP1 (EXIF/XMP) и APP13 (Photoshop) — после физического поворота они не нужны. */
function stripMetadata(buffer) {
  const keep = [buffer.slice(0, 2)]
  let offset = 2
  while (offset < buffer.length - 1 && buffer[offset] === 0xff) {
    const marker = buffer[offset + 1]
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) { keep.push(buffer.slice(offset, offset + 2)); offset += 2; continue }
    if (marker === 0xda) { keep.push(buffer.slice(offset)); return Buffer.concat(keep) }
    if (marker === 0xd9) break
    const length = buffer.readUInt16BE(offset + 2)
    if (marker !== 0xe1 && marker !== 0xed) keep.push(buffer.slice(offset, offset + 2 + length))
    offset += 2 + length
  }
  return Buffer.concat(keep)
}

const ROTATION = { 3: 180, 6: 90, 8: 270 }

async function dimensions(file) {
  const { stdout } = await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file])
  const width = Number(stdout.match(/pixelWidth:\s*(\d+)/)?.[1])
  const height = Number(stdout.match(/pixelHeight:\s*(\d+)/)?.[1])
  return { width, height }
}

/** Конвертирует оригинал в jpeg нужного размера, выпрямляет и чистит метаданные. */
async function render(source, target, max, quality) {
  const { width, height } = await dimensions(source)
  const args = ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality)]
  if (Math.max(width, height) > max) args.push('-Z', String(max))
  await run('sips', [...args, '--out', target, source])

  const produced = await readFile(target)
  const { orientation, gps, year } = readExif(produced)
  const degrees = ROTATION[orientation]
  if (degrees) await run('sips', ['-r', String(degrees), target])
  await writeFile(target, stripMetadata(await readFile(target)))
  return { ...(await dimensions(target)), rotated: Boolean(degrees), gps, year }
}

// ---------- сборка ----------
const prune = process.argv.includes('--prune')

if (!existsSync(SOURCE)) {
  console.log('Папки photos/ нет — создаю. Положите в неё снимки и запустите команду снова.')
  await mkdir(SOURCE, { recursive: true })
  process.exit(0)
}
await mkdir(OUTPUT, { recursive: true })

const stored = existsSync(DATA) ? JSON.parse(await readFile(DATA, 'utf8')) : { photos: [] }
const known = new Map(stored.photos.map(photo => [photo.file, photo]))

const sources = (await readdir(SOURCE))
  .filter(name => !name.startsWith('.') && READABLE.has(extname(name).toLowerCase()))
  .sort((a, b) => a.localeCompare(b, 'ru'))

if (!sources.length) {
  console.log('В папке photos/ пока нет снимков. Положите файлы (jpg, png, heic…) и запустите команду снова.')
}

const photos = []
const seen = new Set()
let built = 0
let withGps = 0

for (const name of sources) {
  let slug = slugify(name)
  while (seen.has(`${slug}.jpg`)) slug += '-2'
  const file = `${slug}.jpg`
  const thumb = `${slug}-thumb.jpg`
  seen.add(file)

  const sourcePath = join(SOURCE, name)
  const fullPath = join(OUTPUT, file)
  const thumbPath = join(OUTPUT, thumb)
  const previous = known.get(file)
  const sourceTime = (await stat(sourcePath)).mtimeMs
  const fresh = existsSync(fullPath) && existsSync(thumbPath) && previous?.width
    && (await stat(fullPath)).mtimeMs > sourceTime

  let size = previous ? { width: previous.width, height: previous.height } : null
  let shotYear = null
  if (!fresh) {
    const result = await render(sourcePath, fullPath, FULL_MAX, 72)
    await render(sourcePath, thumbPath, THUMB_MAX, 65)
    size = { width: result.width, height: result.height }
    shotYear = result.year
    if (result.gps) withGps += 1
    built += 1
    const notes = [result.rotated ? 'выпрямлено по EXIF' : '', shotYear ? `год съёмки ${shotYear}` : '']
      .filter(Boolean).join(', ')
    console.log(`  ✓ ${name} → ${file} (${size.width}×${size.height})${notes ? ', ' + notes : ''}`)
  }

  photos.push({
    file,
    thumb,
    width: size.width,
    height: size.height,
    caption: previous?.caption ?? '',
    year: previous?.year ?? shotYear,   // год из EXIF — только если его не проставили руками
    album: previous?.album ?? '',
    alt: previous?.alt ?? '',
    portrait: previous?.portrait ?? false,
    source: name,
  })
}

// снимки, чей оригинал пропал из photos/
const orphans = stored.photos.filter(photo => !seen.has(photo.file))
for (const photo of orphans) {
  if (prune) {
    for (const name of [photo.file, photo.thumb]) {
      if (existsSync(join(OUTPUT, name))) await unlink(join(OUTPUT, name))
    }
    console.log(`  − ${photo.file}: оригинал пропал из photos/, файлы удалены`)
  } else {
    photos.push(photo)
    console.log(`  ! ${photo.file}: оригинала нет в photos/, запись оставлена (удалить: npm run photos -- --prune)`)
  }
}

await writeFile(DATA, JSON.stringify({
  note: 'Собирается командой npm run photos. Подписи, годы и альбомы можно править руками — скрипт их сохраняет. Порядок записей = порядок показа внутри одного года.',
  photos,
}, null, 2) + '\n')

console.log(`\nГотово: ${photos.length} снимков (пересобрано ${built}).`)
if (withGps) console.log(`GPS-координаты вырезаны у ${withGps} снимков.`)
if (photos.some(photo => !photo.caption)) {
  console.log('Подписи к новым снимкам — в src/data/photos.json (поля caption, year, album).')
}
