import { useCallback, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { photos, photoSrc as src } from './data/photos'
import type { Photo } from './data/photoTypes'
import { counted } from './lib/plural'
import './styles.css'
import './photos.css'

const BASE = import.meta.env.BASE_URL
const ALL = 'Все'

function Lightbox({ list, index, onClose, onMove }: {
  list: Photo[]; index: number; onClose: () => void; onMove: (step: number) => void
}) {
  const photo = list[index]
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowRight') onMove(1)
      if (event.key === 'ArrowLeft') onMove(-1)
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose, onMove])

  // подгружаем соседние снимки заранее, чтобы перелистывание не моргало
  useEffect(() => {
    for (const step of [1, -1]) {
      const next = list[index + step]
      if (next) { const img = new Image(); img.src = src(next.file) }
    }
  }, [list, index])

  if (!photo) return null
  return <div className="ph-lightbox" role="dialog" aria-modal="true" aria-label={photo.caption || 'Фотография'} onClick={onClose}>
    <button className="ph-close" onClick={onClose} aria-label="Закрыть">✕</button>
    {index > 0 && <button className="ph-nav ph-prev" aria-label="Предыдущая"
      onClick={event => { event.stopPropagation(); onMove(-1) }}>‹</button>}
    {index < list.length - 1 && <button className="ph-nav ph-next" aria-label="Следующая"
      onClick={event => { event.stopPropagation(); onMove(1) }}>›</button>}
    <figure onClick={event => event.stopPropagation()}>
      <img src={src(photo.file)} alt={photo.alt || photo.caption || 'Фотография из архива'} width={photo.width} height={photo.height} />
      <figcaption>
        <span>{photo.caption || 'Без подписи'}</span>
        <small>
          {[photo.year, photo.album].filter(Boolean).join(' · ')}
          <i>{index + 1} / {list.length}</i>
        </small>
      </figcaption>
    </figure>
  </div>
}

function App() {
  const [album, setAlbum] = useState(ALL)
  const [decade, setDecade] = useState(ALL)
  const [open, setOpen] = useState<number | null>(null)

  const sorted = useMemo(() => [...photos].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)), [])
  const decadeOf = (year: number | null) => (year ? `${Math.floor(year / 10) * 10}-е` : 'Без даты')

  const albums = useMemo(() => {
    const counts = new Map<string, number>()
    for (const photo of sorted) {
      if (decade !== ALL && decadeOf(photo.year) !== decade) continue
      const name = photo.album || 'Без альбома'
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
  }, [sorted, decade])

  const decades = useMemo(() => {
    const counts = new Map<string, number>()
    for (const photo of sorted) {
      if (album !== ALL && (photo.album || 'Без альбома') !== album) continue
      const name = decadeOf(photo.year)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[0].localeCompare(a[0], 'ru'))
  }, [sorted, album])

  const found = useMemo(() => sorted.filter(photo =>
    (album === ALL || (photo.album || 'Без альбома') === album) &&
    (decade === ALL || decadeOf(photo.year) === decade)), [sorted, album, decade])

  const move = useCallback((step: number) => {
    setOpen(current => {
      if (current === null) return current
      const next = current + step
      return next >= 0 && next < found.length ? next : current
    })
  }, [found.length])

  const years = sorted.map(photo => photo.year).filter((year): year is number => !!year)

  // «2026» вместо «2026–2026», когда все снимки одного года
  const span = years.length
    ? ', ' + (Math.min(...years) === Math.max(...years)
      ? String(Math.min(...years))
      : `${Math.min(...years)}–${Math.max(...years)}`)
    : ''

  return <>
    <header className="header">
      <a className="brand" href={BASE} aria-label="На главную"><span>ЛЛТ</span><i>Академический архив</i></a>
      <nav><a href={BASE}>Главная</a><a href={`${BASE}publications.html`}>Печатные работы</a><a href={`${BASE}stats.html`}>Архив в цифрах</a><a href={`${BASE}lectures.html`}>Лекции</a><a href={`${BASE}cv.html`}>Резюме</a><a href={`${BASE}#sources`}>Источники</a></nav>
    </header>
    <main className="photopage">
      <section className="ph-hero">
        <p className="section-kicker">Личный архив · фотографии</p>
        <h1>Фото<em>архив</em></h1>
        <p className="ph-lead">
          {photos.length
            ? <>{counted(photos.length, ['снимок', 'снимка', 'снимков'])}{span}: жизнь рядом с наукой —
                поездки, дом, минуты между работой. Нажмите на любой, чтобы открыть крупно.</>
            : <>Здесь будут снимки из личного и профессионального архива — конференции, лекции,
                защиты, работа с педагогами.</>}
        </p>
      </section>

      {photos.length === 0 && (import.meta.env.DEV
        ? <section className="ph-empty">
            <h2>Как добавить фотографии</h2>
            <ol>
              <li>Положите снимки в папку <code>photos/</code> в проекте — подойдут jpg, png и heic прямо с телефона.</li>
              <li>Выполните <code>npm run photos</code>: снимки уменьшатся, развернутся как надо, а геометки будут вырезаны.</li>
              <li>Впишите подписи, годы и альбомы в <code>src/data/photos.json</code> и закоммитьте изменения.</li>
            </ol>
            <p className="ph-dev-note">Эта подсказка видна только при локальной разработке. На опубликованном сайте
              вместо неё — нейтральное сообщение, а ссылка на фотоархив в шапке скрыта, пока снимков нет.</p>
          </section>
        : <section className="ph-empty"><h2>Раздел готовится</h2>
            <p>Фотографии из архива появятся здесь в ближайшее время.</p></section>)}

      {photos.length > 0 && <>
        <section className="ph-filters">
          <div>
            <p className="ph-filter-label">Альбом</p>
            <div className="ph-chips">
              <button className={album === ALL ? 'on' : ''} onClick={() => setAlbum(ALL)}>Все ({photos.length})</button>
              {albums.map(([name, count]) =>
                <button key={name} className={album === name ? 'on' : ''} onClick={() => setAlbum(name)}>{name} ({count})</button>)}
            </div>
          </div>
          {decades.length > 1 && <div>
            <p className="ph-filter-label">Годы</p>
            <div className="ph-chips">
              <button className={decade === ALL ? 'on' : ''} onClick={() => setDecade(ALL)}>Все</button>
              {decades.map(([name, count]) =>
                <button key={name} className={decade === name ? 'on' : ''} onClick={() => setDecade(name)}>{name} ({count})</button>)}
            </div>
          </div>}
        </section>

        <div className="ph-grid">
          {found.map((photo, i) =>
            <button key={photo.file} className="ph-card" onClick={() => setOpen(i)}>
              <div style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
                <img src={src(photo.thumb)} alt={photo.alt || photo.caption || 'Фотография из архива'}
                  width={photo.width} height={photo.height} loading="lazy" decoding="async" />
              </div>
              <span>
                <b>{photo.caption || 'Без подписи'}</b>
                {(photo.year || photo.album) && <i>{[photo.year, photo.album].filter(Boolean).join(' · ')}</i>}
              </span>
            </button>)}
        </div>
        {!found.length && <p className="ph-none">В этом разделе снимков пока нет.</p>}
      </>}
    </main>
    <footer><span>Л. Л. Тимофеева</span><span>Академический архив · 2026</span><a href={BASE}>На главную ↑</a></footer>
    {open !== null && <Lightbox list={found} index={open} onClose={() => setOpen(null)} onMove={move} />}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
