import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { publicationsArchive } from './data/publicationsArchive'
import type { ArchivePublication } from './data/publicationTypes'
import { parseCsv, rowsToPublications } from './lib/csv'
import { PUBLICATIONS_SHEET_CSV } from './config'
import { photos } from './data/photos'
import { timeline } from './data/timeline'
import { findCities } from './lib/cities'
import { counted, plural } from './lib/plural'
import './styles.css'
import './stats.css'

const BASE = import.meta.env.BASE_URL
const WORKS: [string, string, string] = ['работа', 'работы', 'работ']
const split = (value: string) => value.split(';').map(part => part.trim()).filter(Boolean)
const ru = (value: number) => String(value).replace('.', ',')

type Entry = { name: string; count: number }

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

/** Точка в конце — только если её ещё нет (фамилии вроде «Майер А.А.» уже с точкой). */
const period = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

type Digest = {
  count: number
  from: number
  to: number
  span: number
  average: number
  pace: number
  byYear: { year: number; count: number }[]
  bestYears: Entry[]
  topics: Entry[]
  coauthors: Entry[]
  publishers: Entry[]
  types: Entry[]
  cities: Entry[]
  people: number
  publisherCount: number
  cityCount: number
  solo: number
  books: number
}

function buildDigest(all: ArchivePublication[]): Digest {
  const years = new Map<number, number>()
  for (const p of all) if (p.year) years.set(p.year, (years.get(p.year) ?? 0) + 1)
  const dated = [...years.keys()]
  const from = dated.length ? Math.min(...dated) : 0
  const to = dated.length ? Math.max(...dated) : 0
  const span = dated.length ? to - from + 1 : 0
  const datedCount = [...years.values()].reduce((sum, value) => sum + value, 0)
  const average = span ? Math.round((datedCount / span) * 10) / 10 : 0

  const byYear: { year: number; count: number }[] = []
  for (let year = from; year <= to; year++) byYear.push({ year, count: years.get(year) ?? 0 })

  const people = tally(all, p => split(p.coauthors))
  const publishers = tally(all, p => (p.publisher ? [p.publisher] : []))
  const cities = tally(all, p => findCities(p.citation))

  return {
    count: all.length,
    from, to, span, average,
    pace: average ? Math.round((365 / average) * 10) / 10 : 0,
    byYear,
    bestYears: [...years.entries()]
      .sort((a, b) => b[1] - a[1] || b[0] - a[0])
      .slice(0, 3)
      .map(([year, count]) => ({ name: String(year), count })),
    topics: top(tally(all, p => split(p.topics)), 8),
    coauthors: top(people, 8),
    publishers: top(publishers, 8),
    types: top(tally(all, p => (p.type ? [p.type] : [])), 8),
    cities: top(cities, 10),
    people: people.size,
    publisherCount: publishers.size,
    cityCount: cities.size,
    solo: all.filter(p => !p.coauthors.trim()).length,
    books: all.filter(p => /книга|монографи|пособие|программа|тетрад/i.test(p.type)).length,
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

type Person = {
  name: string
  count: number
  from: number
  to: number
  works: ArchivePublication[]
}

function buildPeople(all: ArchivePublication[]): Person[] {
  const map = new Map<string, Person>()
  for (const work of all) {
    for (const name of split(work.coauthors)) {
      const person = map.get(name) ?? { name, count: 0, from: Infinity, to: -Infinity, works: [] }
      person.count += 1
      person.works.push(work)
      if (work.year) {
        person.from = Math.min(person.from, work.year)
        person.to = Math.max(person.to, work.year)
      }
      map.set(name, person)
    }
  }
  for (const person of map.values()) {
    person.works.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title, 'ru'))
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'))
}

const SKY_W = 880
const SKY_H = 560
const RINGS = [{ take: 7, radius: 112 }, { take: 14, radius: 190 }, { take: 24, radius: 252 }, { take: 999, radius: 312 }]

/** Раскладка созвездия: чем больше совместных работ, тем ближе человек к центру. */
function constellation(people: Person[]) {
  const max = Math.max(...people.map(person => person.count), 1)
  const centre = { x: SKY_W / 2, y: SKY_H / 2 }
  const points: { person: Person; x: number; y: number; r: number; ring: number }[] = []
  let index = 0
  RINGS.forEach((ring, depth) => {
    const slice = people.slice(index, index + ring.take)
    index += slice.length
    slice.forEach((person, position) => {
      // каждое кольцо чуть повёрнуто, чтобы точки не вставали в один луч
      const angle = (position / slice.length) * Math.PI * 2 - Math.PI / 2 + depth * 0.37
      points.push({
        person,
        x: centre.x + Math.cos(angle) * ring.radius * 1.34,
        y: centre.y + Math.sin(angle) * ring.radius * 0.82,
        r: 3.5 + Math.sqrt(person.count / max) * 13,
        ring: depth,
      })
    })
  })
  return { centre, points }
}

function Constellation({ people }: { people: Person[] }) {
  const { centre, points } = useMemo(() => constellation(people), [people])
  const [activeName, setActiveName] = useState<string | null>(null)
  const active = people.find(person => person.name === activeName) ?? people[0]

  return <section className="sky">
    <div className="section-heading">
      <p className="section-kicker">Созвездие соавторов</p>
      <h2>{counted(people.length, ['соавтор', 'соавтора', 'соавторов'])}<br />за тридцать лет</h2>
      <p className="sky-hint">
        Чем больше совместных работ, тем ближе человек к центру. Наведите на точку или имя —
        покажем годы сотрудничества и сами работы.
      </p>
    </div>

    <div className="sky-body">
      <svg viewBox={`0 0 ${SKY_W} ${SKY_H}`} className="sky-map" role="img" aria-label="Схема соавторства">
        {points.map(point => <line
          key={`l-${point.person.name}`}
          className={point.person.name === active?.name ? 'sky-link on' : 'sky-link'}
          x1={centre.x} y1={centre.y} x2={point.x} y2={point.y}
        />)}
        {points.map(point => <g
          key={point.person.name}
          className={point.person.name === active?.name ? 'sky-node on' : 'sky-node'}
          onMouseEnter={() => setActiveName(point.person.name)}
          onFocus={() => setActiveName(point.person.name)}
          tabIndex={0}
          role="button"
          aria-label={`${point.person.name}, ${counted(point.person.count, WORKS)}`}
        >
          <circle cx={point.x} cy={point.y} r={point.r} />
          {point.ring === 0 && <text x={point.x} y={point.y - point.r - 7} textAnchor="middle">{point.person.name}</text>}
          <title>{`${point.person.name} — ${counted(point.person.count, WORKS)}`}</title>
        </g>)}
        <circle className="sky-centre" cx={centre.x} cy={centre.y} r="34" />
        <text className="sky-centre-label" x={centre.x} y={centre.y + 5} textAnchor="middle">Л. Л. Т.</text>
      </svg>

      <aside className="sky-panel">
        {active && <>
          <p className="figure-label">Выбран соавтор</p>
          <h3>{active.name}</h3>
          <p className="sky-numbers">
            {counted(active.count, WORKS)}
            {Number.isFinite(active.from) && <> · {active.from === active.to ? active.from : `${active.from}–${active.to}`}</>}
          </p>
          <ol className="sky-works">
            {active.works.slice(0, 5).map(work => <li key={work.title + work.year}>
              <span>{work.year ?? '—'}</span>
              <b>{work.title}</b>
            </li>)}
          </ol>
          {active.works.length > 5 && <a className="sky-more" href={`${BASE}publications.html?coauthor=${encodeURIComponent(active.name)}`}>
            Все {active.works.length} совместных работ →
          </a>}
        </>}
      </aside>
    </div>

    <ul className="sky-list">
      {people.map(person => <li key={person.name}>
        <button
          className={person.name === active?.name ? 'on' : ''}
          onMouseEnter={() => setActiveName(person.name)}
          onFocus={() => setActiveName(person.name)}
          onClick={() => setActiveName(person.name)}
        >{person.name}<i>{person.count}</i></button>
      </li>)}
    </ul>
  </section>
}

type Slide = { key: string; tone: string; label: string; body: ReactNode }

function buildSlides(d: Digest, pubUrl: (params: Record<string, string>) => string): Slide[] {
  const maxYear = Math.max(...d.byYear.map(point => point.count), 1)
  const slides: Slide[] = []

  slides.push({
    key: 'volume', tone: 'ink', label: 'Объём',
    body: <>
      <p className="yr-kicker">Архив целиком</p>
      <strong className="yr-big">{d.count}</strong>
      <p className="yr-head">печатных {plural(d.count, WORKS)}</p>
      <p className="yr-note">
        С {d.from} по {d.to} год — {counted(d.span, ['год', 'года', 'лет'])} непрерывной работы.
        Из них {counted(d.books, ['книга', 'книги', 'книг'])}, монографий, пособий и программ.
      </p>
    </>,
  })

  slides.push({
    key: 'pace', tone: 'gold', label: 'Ритм',
    body: <>
      <p className="yr-kicker">Ритм работы</p>
      <strong className="yr-big">{ru(d.average)}</strong>
      <p className="yr-head">{plural(d.average, WORKS)} в год, в среднем</p>
      <p className="yr-note">
        Это одна публикация каждые {ru(d.pace)} {plural(d.pace, ['день', 'дня', 'дней'])} —
        и так три десятилетия подряд.
      </p>
    </>,
  })

  slides.push({
    key: 'years', tone: 'sand', label: 'Годы',
    body: <>
      <p className="yr-kicker">Тридцать лет по годам</p>
      <p className="yr-head yr-head-lead">
        {d.bestYears[0]?.name}
        <small>самый плодотворный год — {counted(d.bestYears[0]?.count ?? 0, WORKS)}</small>
      </p>
      <div className="yr-chart" role="img" aria-label="Число публикаций по годам">
        {d.byYear.map(point => <a
          key={point.year}
          href={pubUrl({ from: String(point.year), to: String(point.year) })}
          title={`${point.year}: ${counted(point.count, WORKS)} — открыть список`}
        >
          <i style={{ height: `${Math.round((point.count / maxYear) * 100)}%` }} />
          <span>{point.year % 5 === 0 ? point.year : ''}</span>
        </a>)}
      </div>
      <p className="yr-note">
        Следом идут {d.bestYears.slice(1).map(year => `${year.name} (${year.count})`).join(' и ')}.
        Любой столбик открывает список работ этого года.
      </p>
    </>,
  })

  slides.push({
    key: 'topics', tone: 'sage', label: 'Темы',
    body: <>
      <p className="yr-kicker">О чём эти работы</p>
      <Top items={d.topics} unit={WORKS} />
      <p className="yr-note">
        У работы бывает несколько тем, поэтому сумма больше общего числа публикаций.
      </p>
    </>,
  })

  slides.push({
    key: 'people', tone: 'mist', label: 'Соавторы',
    body: <>
      <p className="yr-kicker">С кем написано</p>
      <Top items={d.coauthors} unit={WORKS} />
      <p className="yr-note">
        Всего {counted(d.people, ['соавтор', 'соавтора', 'соавторов'])} за тридцать лет;
        {' '}{counted(d.solo, WORKS)} написаны в одиночку.
      </p>
    </>,
  })

  slides.push({
    key: 'publishers', tone: 'cream', label: 'Издательства',
    body: <>
      <p className="yr-kicker">Где выходило</p>
      <Top items={d.publishers} unit={WORKS} />
      <p className="yr-note">
        {counted(d.publisherCount, ['издательство', 'издательства', 'издательств'])} и типографий —
        от федеральных до вузовских и областных.
      </p>
    </>,
  })

  slides.push({
    key: 'shape', tone: 'gold', label: 'Жанры',
    body: <>
      <p className="yr-kicker">Что это за работы</p>
      <Top items={d.types} unit={WORKS} transform={name => name.toLowerCase()} />
    </>,
  })

  slides.push({
    key: 'places', tone: 'ink', label: 'География',
    body: <>
      <p className="yr-kicker">На карте</p>
      <strong className="yr-big">{d.cityCount}</strong>
      <p className="yr-head">{plural(d.cityCount, ['город', 'города', 'городов'])}</p>
      <ul className="yr-tags">
        {d.cities.map(city => <li key={city.name}>{city.name}<small>{city.count}</small></li>)}
      </ul>
      <p className="yr-note">Города из выходных данных: где печатались книги и проходили конференции.</p>
    </>,
  })

  slides.push({
    key: 'path', tone: 'sand', label: 'Путь',
    body: <>
      <p className="yr-kicker">Как это складывалось</p>
      <p className="yr-head yr-head-lead">От дидактики познания<br />к культуре безопасности</p>
      <ol className="yr-path">
        {timeline.map(item => <li key={item.year}>
          <span>{item.year}</span>
          <b>{item.title}</b>
        </li>)}
      </ol>
    </>,
  })

  slides.push({
    key: 'outro', tone: 'ink', label: 'Итог',
    body: <>
      <p className="yr-kicker">Итог</p>
      <strong className="yr-big">{d.count}</strong>
      <p className="yr-head">работ, {d.span} {plural(d.span, ['год', 'года', 'лет'])}, {d.cityCount} {plural(d.cityCount, ['город', 'города', 'городов'])}</p>
      <p className="yr-note">
        {period(`Полный список можно отфильтровать по годам, издательству, соавторам, темам и типу работы`)}
      </p>
      <a className="yr-cta" href={pubUrl({})}>Открыть полный список <b>→</b></a>
    </>,
  })

  return slides
}

function App() {
  const [data, setData] = useState<ArchivePublication[]>(publicationsArchive)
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

  const digest = useMemo(() => buildDigest(data), [data])
  const people = useMemo(() => buildPeople(data), [data])
  const pubUrl = useCallback((params: Record<string, string>) => {
    const query = new URLSearchParams(params).toString()
    return `${BASE}publications.html${query ? `?${query}` : ''}`
  }, [])
  const slides = useMemo(() => buildSlides(digest, pubUrl), [digest, pubUrl])
  const active = Math.min(step, slides.length - 1)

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

  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2600)
    } catch { setCopied(false) }
  }

  const slide = slides[active]

  return <>
    <header className="header">
      <a className="brand" href={BASE} aria-label="На главную"><span>ЛЛТ</span><i>Академический архив</i></a>
      <nav>
        <a href={BASE}>Главная</a>
        <a href={`${BASE}publications.html`}>Печатные работы</a>
        {photos.length > 0 && <a href={`${BASE}photos.html`}>Фотоархив</a>}
        <a href={`${BASE}lectures.html`}>Лекции</a>
        <a href={`${BASE}cv.html`}>Резюме</a><a href={`${BASE}#contacts`}>Контакты</a>
      </nav>
    </header>

    <main className="yearpage">
      <section className="yr-hero">
        <p className="section-kicker">Архив в цифрах</p>
        <h1>Тридцать лет<br /><em>в публикациях</em></h1>
        <p className="yr-lead">
          {counted(digest.count, WORKS)} с {digest.from} по {digest.to} год — что в них, о чём они,
          с кем написаны и где напечатаны. Листайте карточки стрелками ← → или кнопками внизу.
        </p>
      </section>

      {slide && <section className={`yr-deck tone-${slide.tone}`} aria-live="polite">
        <div className="yr-progress" role="tablist" aria-label="Карточки статистики">
          {slides.map((item, index) => <button
            key={item.key}
            role="tab"
            aria-selected={index === active}
            aria-label={item.label}
            className={index <= active ? 'on' : ''}
            onClick={() => setStep(index)}
          />)}
        </div>

        <div className="yr-card" key={slide.key}>{slide.body}</div>

        <div className="yr-controls">
          <button onClick={() => go(-1)} disabled={active === 0} aria-label="Предыдущая карточка">←</button>
          <span>{active + 1} / {slides.length} · {slide.label}</span>
          <button onClick={() => go(1)} disabled={active === slides.length - 1} aria-label="Следующая карточка">→</button>
        </div>
      </section>}

      <Constellation people={people} />

      <section className="yr-after">
        <div className="yr-jump">
          <button onClick={share}>{copied ? 'Ссылка скопирована' : 'Поделиться страницей'}</button>
          <a className="yr-jump-link" href={`${BASE}publications.html`}>Полный список работ →</a>
        </div>
        <p className="yr-disclaimer">
          Цифры считаются из каталога печатных работ — той же таблицы,
          что и <a href={`${BASE}publications.html`}>полный список</a>.
          Добавится публикация — обновятся и эти карточки.
        </p>
      </section>
    </main>

    <footer><span>Л. Л. Тимофеева</span><span>Академический архив · 2026</span><a href={BASE}>На главную ↑</a></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
