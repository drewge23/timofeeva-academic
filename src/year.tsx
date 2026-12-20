import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { publicationsArchive } from './data/publicationsArchive'
import type { ArchivePublication } from './data/publicationTypes'
import { parseCsv, rowsToPublications } from './lib/csv'
import { PUBLICATIONS_SHEET_CSV } from './config'
import { photos, photoSrc } from './data/photos'
import type { Photo } from './data/photoTypes'
import { timeline } from './data/timeline'
import type { TimelineItem } from './data/timeline'
import { periodYears } from './lib/period'
import { findCities } from './lib/cities'
import { counted, plural } from './lib/plural'
import './styles.css'
import './year.css'

const BASE = import.meta.env.BASE_URL
const split = (value: string) => value.split(';').map(part => part.trim()).filter(Boolean)

type Entry = { name: string; count: number }

/** Точка в конце — только если её ещё нет (фамилии вроде «Майер А.А.» уже с точкой). */
const period = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)
/** Кавычки вокруг названия, если оно само не в кавычках. */
const quote = (text: string) => (text.startsWith('«') ? text : `«${text}»`)

const tally = (list: ArchivePublication[], pick: (p: ArchivePublication) => string[] | Set<string>) => {
  const counts = new Map<string, number>()
  for (const item of list) for (const value of pick(item)) counts.set(value, (counts.get(value) ?? 0) + 1)
  return counts
}

const top = (counts: Map<string, number>, limit: number): Entry[] =>
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }))

/** Первый год, в котором встречается каждое значение — чтобы находить дебюты. */
function debutYears(list: ArchivePublication[], pick: (p: ArchivePublication) => string[]) {
  const first = new Map<string, number>()
  for (const item of list) {
    if (!item.year) continue
    for (const value of pick(item)) {
      const known = first.get(value)
      if (known === undefined || item.year < known) first.set(value, item.year)
    }
  }
  return first
}

type Digest = {
  year: number
  count: number
  rank: number
  activeYears: number
  average: number
  pace: number
  share: number
  total: number
  span: number
  best: boolean
  first: boolean
  last: boolean
  topics: Entry[]
  coauthors: Entry[]
  publishers: Entry[]
  types: Entry[]
  cities: Entry[]
  newCoauthors: string[]
  newPublishers: string[]
  newTopics: string[]
  solo: number
  withOthers: number
  people: number
  milestones: TimelineItem[]
  photo?: Photo
  highlight?: ArchivePublication
}

function buildDigest(all: ArchivePublication[], year: number): Digest {
  const list = all.filter(p => p.year === year)
  const years = new Map<number, number>()
  for (const p of all) if (p.year) years.set(p.year, (years.get(p.year) ?? 0) + 1)
  const counts = [...years.values()].sort((a, b) => b - a)
  const count = list.length
  const dated = all.filter(p => p.year).length

  const coauthorDebut = debutYears(all, p => split(p.coauthors))
  const publisherDebut = debutYears(all, p => (p.publisher ? [p.publisher] : []))
  const topicDebut = debutYears(all, p => split(p.topics))
  const isNew = (debut: Map<string, number>) => (name: string) => debut.get(name) === year

  const people = tally(list, p => split(p.coauthors))
  const milestones = timeline.filter(item => {
    const period = periodYears(item.year)
    // только точные вехи: широкие периоды вроде «2010-е» попали бы в каждый год подряд
    return period !== null && period[1] - period[0] <= 1 && year >= period[0] && year <= period[1]
  })

  return {
    year,
    count,
    rank: counts.indexOf(count) + 1,
    activeYears: years.size,
    average: years.size ? Math.round((dated / years.size) * 10) / 10 : 0,
    pace: count ? Math.round((365 / count) * 10) / 10 : 0,
    share: dated ? Math.round((count / dated) * 1000) / 10 : 0,
    total: all.length,
    span: years.size ? Math.max(...years.keys()) - Math.min(...years.keys()) + 1 : 0,
    best: count > 0 && count === counts[0],
    first: years.size > 0 && year === Math.min(...years.keys()),
    last: years.size > 0 && year === Math.max(...years.keys()),
    topics: top(tally(list, p => split(p.topics)), 6),
    coauthors: top(people, 6),
    publishers: top(tally(list, p => (p.publisher ? [p.publisher] : [])), 5),
    types: top(tally(list, p => (p.type ? [p.type] : [])), 6),
    cities: top(tally(list, p => findCities(p.citation)), 6),
    newCoauthors: [...people.keys()].filter(isNew(coauthorDebut)).sort((a, b) => a.localeCompare(b, 'ru')),
    newPublishers: [...new Set(list.map(p => p.publisher).filter(Boolean))].filter(isNew(publisherDebut)),
    newTopics: [...new Set(list.flatMap(p => split(p.topics)))].filter(isNew(topicDebut)),
    solo: list.filter(p => !p.coauthors.trim()).length,
    withOthers: list.filter(p => p.coauthors.trim()).length,
    people: people.size,
    milestones,
    photo: photos.find(photo => photo.year === year),
    highlight: list.find(p => /книга|монографи|пособие|программа|тетрад/i.test(p.type)) ?? list[0],
  }
}

function Bars({ items, unit, start }: { items: Entry[]; unit: [string, string, string]; start: number }) {
  const max = Math.max(...items.map(item => item.count), 1)
  return <ol className="yr-bars">
    {items.map((item, index) => <li key={item.name}>
      <span className="yr-bar-rank">{start + index}</span>
      <span className="yr-bar-name">{item.name}</span>
      <span className="yr-bar-track"><i style={{ width: `${Math.max(6, (item.count / max) * 100)}%` }} /></span>
      <span className="yr-bar-count">{item.count}<small> {plural(item.count, unit)}</small></span>
    </li>)}
  </ol>
}

/** Лидер — крупно, остальные — списком, чтобы заголовок не повторял первую строку. */
function Top({ items, unit, transform }: {
  items: Entry[]; unit: [string, string, string]; transform?: (name: string) => string
}) {
  const [first, ...rest] = items
  return <>
    <p className="yr-head yr-head-lead">
      {transform ? transform(first.name) : first.name}
      <small>{counted(first.count, unit)}</small>
    </p>
    {rest.length > 0 && <Bars items={rest} unit={unit} start={2} />}
  </>
}

type Slide = { key: string; tone: string; label: string; body: ReactNode }

function buildSlides(d: Digest, pubUrl: (params: Record<string, string>) => string): Slide[] {
  const slides: Slide[] = []

  slides.push({
    key: 'intro', tone: 'ink', label: 'Год',
    body: <>
      <p className="yr-kicker">Итоги года</p>
      <strong className="yr-big">{d.year}</strong>
      <p className="yr-head">{counted(d.count, ['работа', 'работы', 'работ'])}</p>
      <p className="yr-note">
        {d.best ? 'Самый плодотворный год архива.'
          : d.first ? 'С этих работ начинается архив.'
          : d.last ? 'Самый свежий год архива.'
          : `${d.rank}-е место по числу работ среди ${d.activeYears} лет архива.`}
      </p>
    </>,
  })

  if (d.count > 1) slides.push({
    key: 'pace', tone: 'gold', label: 'Темп',
    body: <>
      <p className="yr-kicker">Ритм работы</p>
      <strong className="yr-big">{String(d.pace).replace('.', ',')}</strong>
      <p className="yr-head">{plural(d.pace, ['день', 'дня', 'дней'])} на публикацию</p>
      <p className="yr-note">
        В среднем по архиву — {String(d.average).replace('.', ',')} {plural(d.average, ['работа', 'работы', 'работ'])} в год.
        {d.count > d.average && ` В ${d.year}-м — в ${String(Math.round((d.count / d.average) * 10) / 10).replace('.', ',')} раза больше.`}
      </p>
    </>,
  })

  if (d.topics.length) slides.push({
    key: 'topics', tone: 'sand', label: 'Темы',
    body: <>
      <p className="yr-kicker">О чём был год</p>
      <Top items={d.topics} unit={['работа', 'работы', 'работ']} />
      {d.newTopics.length > 0 && <p className="yr-note">Впервые в архиве: {period(d.newTopics.join(', '))}</p>}
    </>,
  })

  if (d.coauthors.length) slides.push({
    key: 'people', tone: 'sage', label: 'Соавторы',
    body: <>
      <p className="yr-kicker">В соавторстве</p>
      <Top items={d.coauthors} unit={['работа', 'работы', 'работ']} />
      <p className="yr-note">
        {counted(d.people, ['соавтор', 'соавтора', 'соавторов'])} за год
        {d.solo > 0 && `, ещё ${counted(d.solo, ['работа', 'работы', 'работ'])} ${d.solo === 1 ? 'написана' : 'написаны'} в одиночку`}.
        {d.newCoauthors.length > 0 && ` Новые имена: ${period(d.newCoauthors.join(', '))}`}
      </p>
    </>,
  })

  if (d.publishers.length) slides.push({
    key: 'publishers', tone: 'mist', label: 'Издательства',
    body: <>
      <p className="yr-kicker">Где выходило</p>
      <Top items={d.publishers} unit={['работа', 'работы', 'работ']} />
      {d.newPublishers.length > 0 && <p className="yr-note">Первое сотрудничество: {period(d.newPublishers.join(', '))}</p>}
    </>,
  })

  if (d.types.length) slides.push({
    key: 'shape', tone: 'cream', label: 'Жанры',
    body: <>
      <p className="yr-kicker">Что это было</p>
      <Top items={d.types} unit={['работа', 'работы', 'работ']} transform={name => name.toLowerCase()} />
      {d.highlight && <p className="yr-note">Например: {quote(d.highlight.title)}.</p>}
    </>,
  })

  if (d.cities.length) slides.push({
    key: 'places', tone: 'ink', label: 'География',
    body: <>
      <p className="yr-kicker">На карте</p>
      <strong className="yr-big">{d.cities.length}</strong>
      <p className="yr-head">{plural(d.cities.length, ['город', 'города', 'городов'])}</p>
      <ul className="yr-tags">
        {d.cities.map(city => <li key={city.name}>{city.name}<small>{city.count}</small></li>)}
      </ul>
      <p className="yr-note">Города из выходных данных: где печатались книги и проходили конференции.</p>
    </>,
  })

  for (const milestone of d.milestones) slides.push({
    key: `milestone-${milestone.title}`, tone: 'gold', label: 'Веха',
    body: <>
      <p className="yr-kicker">Событие года · {milestone.year}</p>
      <p className="yr-head yr-head-lead">{milestone.title}</p>
      <p className="yr-note yr-note-wide">{milestone.text}</p>
    </>,
  })

  if (d.photo) slides.push({
    key: 'photo', tone: 'ink', label: 'Кадр',
    body: <>
      <p className="yr-kicker">Кадр из архива</p>
      <figure className="yr-photo">
        <img src={photoSrc(d.photo.file)} alt={d.photo.alt ?? d.photo.caption ?? `Фотография ${d.year} года`} loading="lazy" />
        {d.photo.caption && <figcaption>{d.photo.caption}</figcaption>}
      </figure>
    </>,
  })

  slides.push({
    key: 'outro', tone: 'ink', label: 'Итог',
    body: <>
      <p className="yr-kicker">Итог</p>
      <strong className="yr-big">{String(d.share).replace('.', ',')}%</strong>
      <p className="yr-head">архива — это {d.year} год</p>
      <p className="yr-note">
        {counted(d.count, ['работа', 'работы', 'работ'])} этого года — часть архива
        из {counted(d.total, ['работы', 'работ', 'работ'])} за {counted(d.span, ['год', 'года', 'лет'])}.
      </p>
      <a className="yr-cta" href={pubUrl({ from: String(d.year), to: String(d.year) })}>
        Открыть все работы {d.year} года <b>→</b>
      </a>
    </>,
  })

  return slides
}

function App() {
  const [data, setData] = useState<ArchivePublication[]>(publicationsArchive)
  const years = useMemo(() => {
    const counts = new Map<number, number>()
    for (const p of data) if (p.year) counts.set(p.year, (counts.get(p.year) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([year, count]) => ({ year, count }))
  }, [data])

  const initialYear = Number(new URLSearchParams(location.search).get('year'))
  const [year, setYear] = useState<number | null>(Number.isFinite(initialYear) && initialYear ? initialYear : null)
  const [step, setStep] = useState(0)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!PUBLICATIONS_SHEET_CSV) return
    let cancelled = false
    fetch(PUBLICATIONS_SHEET_CSV, { cache: 'no-store' })
      .then(response => { if (!response.ok) throw new Error(String(response.status)); return response.text() })
      .then(text => {
        const rows = rowsToPublications(parseCsv(text))
        if (!cancelled && rows.length) setData(rows)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  // год по умолчанию — последний, в котором есть работы
  const current = year ?? years[0]?.year ?? null

  useEffect(() => {
    if (!current) return
    document.title = `Итоги ${current} года — Л. Л. Тимофеева`
    const url = new URL(location.href)
    url.searchParams.set('year', String(current))
    history.replaceState(null, '', url)
  }, [current])

  useEffect(() => {
    document.querySelector('.yr-years-row button.on')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [current, years.length])

  const digest = useMemo(() => (current ? buildDigest(data, current) : null), [data, current])
  const pubUrl = useCallback(
    (params: Record<string, string>) => `${BASE}publications.html?${new URLSearchParams(params)}`,
    [],
  )
  const slides = useMemo(() => (digest ? buildSlides(digest, pubUrl) : []), [digest, pubUrl])
  const active = Math.min(step, Math.max(slides.length - 1, 0))

  const go = useCallback((delta: number) => {
    setStep(value => Math.min(Math.max(value + delta, 0), slides.length - 1))
  }, [slides.length])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') { event.preventDefault(); go(1) }
      if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  const pickYear = (next: number) => { setYear(next); setStep(0); setCopied(false) }
  const neighbour = (delta: number) => {
    const index = years.findIndex(item => item.year === current)
    return index >= 0 ? years[index + delta]?.year : undefined
  }
  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2600)
    } catch { setCopied(false) }
  }

  const maxCount = Math.max(...years.map(item => item.count), 1)
  const dated = years.reduce((sum, item) => sum + item.count, 0)
  const slide = slides[active]

  return <>
    <header className="header">
      <a className="brand" href={BASE} aria-label="На главную"><span>ЛЛТ</span><i>Академический архив</i></a>
      <nav>
        <a href={BASE}>Главная</a>
        <a href={`${BASE}publications.html`}>Печатные работы</a>
        {photos.length > 0 && <a href={`${BASE}photos.html`}>Фотоархив</a>}
      </nav>
    </header>

    <main className="yearpage">
      <section className="yr-hero">
        <p className="section-kicker">Архив по годам</p>
        <h1>Итоги<br /><em>года</em></h1>
        <p className="yr-lead">
          Выберите год — и архив расскажет, сколько работ вышло, о чём они были, с кем написаны
          и где напечатаны. Листайте карточки стрелками ← → или кнопками внизу.
        </p>
      </section>

      <section className="yr-years" aria-label="Выбор года">
        <div className="yr-years-row">
          {years.map(item => <button
            key={item.year}
            className={item.year === current ? 'on' : ''}
            onClick={() => pickYear(item.year)}
            aria-pressed={item.year === current}
            title={`${item.year}: ${counted(item.count, ['работа', 'работы', 'работ'])}`}
          >
            <i style={{ height: `${Math.max(8, (item.count / maxCount) * 100)}%` }} />
            <span>{item.year}</span>
          </button>)}
        </div>
        <p className="yr-years-hint">
          Высота столбика — число работ за год. В архиве {counted(data.length, ['работа', 'работы', 'работ'])}
          {dated < data.length && `, год известен у ${dated}`}.
        </p>
      </section>

      {slide && digest && <section className={`yr-deck tone-${slide.tone}`} aria-live="polite">
        <div className="yr-progress" role="tablist" aria-label="Карточки года">
          {slides.map((item, index) => <button
            key={item.key}
            role="tab"
            aria-selected={index === active}
            aria-label={item.label}
            className={index <= active ? 'on' : ''}
            onClick={() => setStep(index)}
          />)}
        </div>

        <div className="yr-card" key={`${digest.year}-${slide.key}`}>{slide.body}</div>

        <div className="yr-controls">
          <button onClick={() => go(-1)} disabled={active === 0} aria-label="Предыдущая карточка">←</button>
          <span>{active + 1} / {slides.length} · {slide.label}</span>
          <button onClick={() => go(1)} disabled={active === slides.length - 1} aria-label="Следующая карточка">→</button>
        </div>
      </section>}

      <section className="yr-after">
        <div className="yr-jump">
          {neighbour(1) && <button onClick={() => pickYear(neighbour(1)!)}>← {neighbour(1)}</button>}
          <button onClick={share}>{copied ? 'Ссылка скопирована' : 'Поделиться годом'}</button>
          {neighbour(-1) && <button onClick={() => pickYear(neighbour(-1)!)}>{neighbour(-1)} →</button>}
        </div>
        <p className="yr-disclaimer">
          Итоги собраны из каталога печатных работ: год, тип, соавторы, издательство и темы берутся
          из той же таблицы, что и <a href={`${BASE}publications.html`}>полный список</a>.
          Добавите публикацию — обновятся и эти карточки.
        </p>
      </section>
    </main>

    <footer><span>Л. Л. Тимофеева</span><span>Академический архив · 2026</span><a href={BASE}>На главную ↑</a></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
