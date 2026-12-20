/**
 * QR-код со ссылкой на сайт — для визитки, слайда или стенда.
 *
 *   npm run qr                      # адрес из scripts/site.json
 *   node scripts/build-qr.mjs URL   # любой другой адрес
 *
 * Делает public/qr.svg (для печати в любом размере) и public/qr.png (для слайдов).
 */
import { readFile, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import QRCode from 'qrcode'

const run = promisify(execFile)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const site = JSON.parse(await readFile(resolve(root, 'scripts/site.json'), 'utf8'))
const url = process.argv[2] ?? site.url

const svg = await QRCode.toString(url, {
  type: 'svg',
  errorCorrectionLevel: 'M',
  margin: 2,
  color: { dark: '#132b42', light: '#ffffff' },
})

// qrcode отдаёт svg без размеров — добавляем их, чтобы картинка не растягивалась
const sized = svg.replace('<svg ', '<svg width="512" height="512" ')
await writeFile(resolve(root, 'public/qr.svg'), sized)

await run('sips', ['-s', 'format', 'png', '-Z', '1024',
  '--out', resolve(root, 'public/qr.png'), resolve(root, 'public/qr.svg')])

console.log(`QR-код на ${url}`)
console.log('Готово: public/qr.svg, public/qr.png')
