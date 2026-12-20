import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { books } from './data/books'
import { projects } from './data/projects'
import { publications } from './data/publications'
import { photos, portrait, photoByFile, photoSrc } from './data/photos'
import type { Photo } from './data/photoTypes'
import { archiveMeta } from './data/publicationsMeta'
import { overview } from './data/overview'
import { contacts, filled } from './data/contacts'
import { geography } from './data/geography'
import { sources } from './data/sources'
import { timeline } from './data/timeline'
import { periodYears } from './lib/period'
import { plural } from './lib/plural'
import './styles.css'

const nav = [['overview', 'Обзор'], ['about', 'О Лилии Львовне'], ['works', 'Книги'], ['publications', 'Публикации'], ['projects', 'Проекты'], ['contacts', 'Контакты']]
const BASE = import.meta.env.BASE_URL
const archiveUrl = `${BASE}publications.html`
const photosUrl = `${BASE}photos.html`
const statsUrl = `${BASE}stats.html`
const cvUrl = `${BASE}cv.html`

// Карта городов: простая проекция «долгота → x, широта → y» по краям имеющегося списка.
const MAP_W = 1000
const MAP_H = 380
const bounds = {
  lon: [Math.min(...geography.map(c => c.lon)), Math.max(...geography.map(c => c.lon))],
  lat: [Math.min(...geography.map(c => c.lat)), Math.max(...geography.map(c => c.lat))],
}
const project = (city: { lat: number; lon: number }) => ({
  x: 40 + ((city.lon - bounds.lon[0]) / (bounds.lon[1] - bounds.lon[0] || 1)) * (MAP_W - 80),
  y: 34 + ((bounds.lat[1] - city.lat) / (bounds.lat[1] - bounds.lat[0] || 1)) * (MAP_H - 78),
})
const maxCity = Math.max(...geography.map(city => city.count))

/**
 * «Сколько лет назад»: круглые годовщины от текущего года. Ничего не нужно
 * обновлять руками — список работ по годам приходит из того же каталога.
 */
const ROUND = [10, 20, 25, 30, 15, 5, 35, 40]
function anniversaries(now: number) {
  return ROUND
    .map(ago => ({ ago, item: archiveMeta.anniversaries.find(entry => entry.year === now - ago) }))
    .filter((pair): pair is { ago: number; item: typeof archiveMeta.anniversaries[number] } => Boolean(pair.item))
}

/** Сколько работ вышло в каждом городе к указанному году включительно. */
function citiesBy(year: number) {
  const counts = new Map<string, number>()
  for (const city of geography) {
    // на последнем кадре берём итог целиком: у нескольких записей год не указан,
    // и суммы по годам были бы чуть меньше, чем в остальных разделах сайта
    const sum = year >= archiveMeta.to
      ? city.count
      : city.years.reduce((total, [when, count]) => (when <= year ? total + count : total), 0)
    if (sum > 0) counts.set(city.name, sum)
  }
  return counts
}

/**
 * Раскладка подписей на карте: города идут от крупных к мелким, каждая подпись
 * ставится в первую позицию (сверху, снизу, справа, слева), где не задевает уже
 * размещённые. Для чего не нашлось места, подпись не рисуется — остаётся точка с тултипом.
 * Масштаб кружков всегда считается от итогового максимума, чтобы при перемотке
 * по годам круги только росли.
 */
function layoutMap(counts: Map<string, number>) {
  const radiusOf = (count: number) => 4 + Math.sqrt(count / maxCity) * 20
  const shown = geography.filter(city => counts.has(city.name))
  // сами точки — тоже препятствия: подпись не должна ложиться на кружок соседнего города
  const placed = shown.map(city => {
    const { x, y } = project(city)
    const radius = radiusOf(counts.get(city.name)!)
    return { x: x - radius, y: y - radius, w: radius * 2, h: radius * 2 }
  })
  const free = (box: { x: number; y: number; w: number; h: number }) => placed.every(other =>
    box.x + box.w < other.x || other.x + other.w < box.x || box.y + box.h < other.y || other.y + other.h < box.y)

  return [...shown].sort((a, b) => counts.get(b.name)! - counts.get(a.name)!).map(city => {
    const count = counts.get(city.name)!
    const { x, y } = project(city)
    const radius = radiusOf(count)
    const major = count >= 4
    const width = city.name.length * (major ? 6.8 : 5.6) + 8
    const options: { dx: number; dy: number; anchor: 'middle' | 'start' | 'end' }[] = [
      { dx: 0, dy: -(radius + 7), anchor: 'middle' },
      { dx: 0, dy: radius + 14, anchor: 'middle' },
      { dx: radius + 6, dy: 4, anchor: 'start' },
      { dx: -(radius + 6), dy: 4, anchor: 'end' },
    ]
    for (const option of options) {
      const left = option.anchor === 'middle' ? x + option.dx - width / 2 : option.anchor === 'start' ? x + option.dx : x + option.dx - width
      const box = { x: left, y: y + option.dy - 10, w: width, h: 14 }
      if (!free(box)) continue
      placed.push(box)
      return { city, count, x, y, radius, major, label: option }
    }
    return { city, count, x, y, radius, major, label: null }
  })
}
const maxYear = Math.max(...archiveMeta.byYear.map(point => point.count))

/** Годы, о которых говорит подпись вехи: «1990-е», «2000–2010-е», «20.10.2022». */
/** Для хронологии снимки перебираем от ранних к поздним — так веха получает самый близкий к ней кадр. */
const photosByYear = [...photos].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999))

/** Снимок к вехе: заданный вручную либо первый подходящий по году. */
function pickTimelinePhoto(label: string, explicit: string | undefined, used: Set<string>): Photo | undefined {
  const chosen = photoByFile(explicit)
  if (chosen) return chosen
  const period = periodYears(label)
  if (!period) return undefined
  const match = photosByYear.find(photo => photo.year && photo.year >= period[0] && photo.year <= period[1] && !used.has(photo.file))
  if (match) used.add(match.file)
  return match
}

function App() {
  const [menu, setMenu] = useState(false)
  const [query, setQuery] = useState('')
  const [year, setYear] = useState('Все годы')
  const [type, setType] = useState('Все типы')
  const [bookType, setBookType] = useState('Все категории')
  const [top, setTop] = useState(false)
  useEffect(() => { const onScroll = () => setTop(window.scrollY > 600); window.addEventListener('scroll', onScroll); return () => window.removeEventListener('scroll', onScroll) }, [])
  const filtered = useMemo(() => publications.filter(p => (year === 'Все годы' || p.year === Number(year)) && (type === 'Все типы' || p.type === type) && `${p.title} ${p.venue} ${p.authors ?? ''}`.toLowerCase().includes(query.toLowerCase())), [query, year, type])
  const years = [...new Set(publications.map(p => p.year))].sort((a,b) => b-a)
  const bookCategories = [...new Set(books.map(book => book.category))]
  const filteredBooks = books.filter(book => bookType === 'Все категории' || book.category === bookType)
  const rounds = useMemo(() => anniversaries(new Date().getFullYear()), [])
  const [roundIndex, setRoundIndex] = useState(0)
  const round = rounds[roundIndex % (rounds.length || 1)]
  const [mapYear, setMapYear] = useState(archiveMeta.to)
  const [playing, setPlaying] = useState(false)
  const mapPoints = useMemo(() => layoutMap(citiesBy(mapYear)), [mapYear])

  // перемотка карты по годам: с последнего года начинаем сначала
  useEffect(() => {
    if (!playing) return
    if (mapYear >= archiveMeta.to) setMapYear(archiveMeta.from)
    const timer = setInterval(() => setMapYear(year => {
      if (year >= archiveMeta.to) { setPlaying(false); return year }
      return year + 1
    }), 420)
    return () => clearInterval(timer)
  }, [playing])

  const mainTopic = archiveMeta.topics.find(topic => topic.name === overview.contribution.topic)
  const directLines = filled(contacts.lines)
  const scroll = (id: string) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }) }
  return <>
    <header className="header"><a className="brand" href="#top" aria-label="На главную"><span>ЛЛТ</span><i>Академический архив</i></a><button className="menu" onClick={() => setMenu(!menu)} aria-expanded={menu}>Меню</button><nav className={menu ? 'open' : ''}>{nav.map(([id, label]) => <button key={id} onClick={() => scroll(id)}>{label}</button>)}<a className="nav-archive" href={archiveUrl}>Печатные работы</a><a className="nav-archive" href={statsUrl}>Архив в цифрах</a>{photos.length > 0 && <a className="nav-archive" href={photosUrl}>Фотоархив</a>}</nav></header>
    <main id="top">
      <section className="hero"><div className="hero-copy"><p className="eyebrow">Научный архив · Орёл — Москва</p><h1>Лилия Львовна<br/><em>Тимофеева</em></h1><p className="degree">Доктор педагогических наук</p><p className="intro">Исследователь, автор образовательных программ и учебно-методических материалов в области дошкольного и начального образования.</p><div className="actions"><button onClick={() => scroll('overview')} className="primary">Научный путь <b>↓</b></button><button onClick={() => scroll('works')} className="secondary">Публикации</button></div></div><div className={'hero-art' + (portrait ? ' has-portrait' : '')} aria-hidden={portrait ? undefined : true}><div className="sun"></div>{portrait
        ? <figure className="hero-portrait"><img src={photoSrc(portrait.file)} alt={portrait.alt || 'Лилия Львовна Тимофеева'} width={portrait.width} height={portrait.height} /></figure>
        : <><div className="book book-a"></div><div className="book book-b"></div></>}<div className="note">1990<br/><strong>→</strong><br/>2026</div><div className="line"></div></div></section>
      <section className="overview" id="overview">
        <div className="section-heading"><p className="section-kicker">01 / Обзор</p><h2>Что в центре<br/>этой работы</h2></div>
        <p className="overview-lead">{overview.lead}</p>

        <div className="contribution">
          <div>
            <p className="label">{overview.contribution.kicker} · {overview.contribution.years}</p>
            <h3>{overview.contribution.title}</h3>
            <p>{overview.contribution.text}</p>
          </div>
          {mainTopic && <aside><b>{mainTopic.count}</b><span>работ архива — {Math.round((mainTopic.count / archiveMeta.count) * 100)}% корпуса — посвящены этой теме</span></aside>}
        </div>

        <div className="ideas">
          {overview.ideas.map((idea, i) => <article key={idea.title}>
            <span className="idea-num">{String(i + 1).padStart(2, '0')}</span>
            <h3>{idea.title}</h3>
            <p>{idea.text}</p>
            {idea.evidence && <small>{idea.evidence}</small>}
          </article>)}
        </div>

        <div className="directions">
          <p className="figure-label">Направления работы — по числу публикаций в архиве</p>
          <ul>{archiveMeta.topics.map(topic => <li key={topic.name}>
            <b>{topic.name}</b>
            <span className="dir-track"><i style={{ width: `${Math.max(4, Math.round((topic.count / archiveMeta.topics[0].count) * 100))}%` }}></i></span>
            <span className="dir-count">{topic.count}</span>
          </li>)}</ul>
        </div>

        <div className="highlights">
          {overview.highlights.map(item => <article key={item.title}>
            <span>{item.year}</span><h3>{item.title}</h3><p>{item.text}</p>
          </article>)}
        </div>
      </section>
      <section className="statement" id="about"><p className="section-kicker">02 / Биография</p><div><h2>Научная жизнь —<br/>как путь и наследие.</h2><p className="lead">Исследовательская траектория Лилии Львовны объединяет дидактику, исследовательское обучение, дошкольное и начальное образование, формирование культуры безопасности и современную грамотность.</p><p>Профессиональный путь связан с Орлом и Москвой. В современных официальных материалах она представлена как профессор МПСУ и исследователь Института стратегии развития образования РАО.</p><div className="notice">Сведения на странице собраны из материалов, переданных для первого архивного этапа. Записи с пометкой «уточняется» требуют сверки с первоисточником.</div></div></section>
      <section className="timeline-section"><div className="section-heading"><p className="section-kicker">03 / Хронология</p><h2>Вехи научного пути</h2></div><ol className="timeline">{(() => { const used = new Set<string>(); return timeline.map(item => { const photo = pickTimelinePhoto(item.year, item.photo, used); return <li key={item.year} className={photo ? 'has-photo' : ''}><span className="dot"></span><div className="time">{item.year}</div><div><h3>{item.title} {item.status === 'verify' && <small>уточняется</small>}</h3><p>{item.text}</p></div>{photo && <a className="timeline-photo" href={photosUrl}><img src={photoSrc(photo.thumb)} alt={photo.alt || photo.caption || ''} width={photo.width} height={photo.height} loading="lazy" /><span>{photo.caption}</span></a>}</li> }) })()}</ol></section>
      {round && <section className="anniversary">
        <div>
          <p className="section-kicker">Ровно {round.ago} {plural(round.ago, ['год', 'года', 'лет'])} назад</p>
          <p className="anniversary-title">«{round.item.title}»</p>
          <p className="anniversary-meta">{round.item.type} · {round.item.year}</p>
        </div>
        <div className="anniversary-actions">
          <a href={`${archiveUrl}?from=${round.item.year}&to=${round.item.year}`}>Все работы {round.item.year} года →</a>
          {rounds.length > 1 && <button onClick={() => setRoundIndex(roundIndex + 1)}>другая годовщина ↻</button>}
        </div>
      </section>}
      {photos.length > 0 && <section className="photo-strip"><div className="photo-strip-head"><div><p className="section-kicker">Из личного архива</p><h2>Лица и места<br/>научной работы</h2></div><a href={photosUrl}>Весь фотоархив · {photos.length} снимков →</a></div><div className="photo-strip-row">{photos.slice(0, 5).map(photo => <a key={photo.file} href={photosUrl}><img src={photoSrc(photo.thumb)} alt={photo.alt || photo.caption || ''} width={photo.width} height={photo.height} loading="lazy" /><span><b>{photo.caption}</b>{photo.year && <i>{photo.year}</i>}</span></a>)}</div></section>}
      <section className="degrees"><div className="section-heading"><p className="section-kicker">04 / Научные степени</p><h2>Исследования,<br/>задавшие направление</h2></div><div className="degree-grid"><article><span>2000</span><h3>Кандидат педагогических наук</h3><p>«Дидактические условия формирования у учащихся умений и навыков использования научных методов познания»</p></article><article><span>2022</span><h3>Доктор педагогических наук</h3><p>«Концепция формирования культуры безопасности у детей дошкольного и младшего школьного возраста»</p></article></div></section>
      <section id="works" className="works"><div className="section-heading"><p className="section-kicker">05 / Библиотека</p><h2>Книги и<br/>методические материалы</h2><p className="caption">Отдельный каталог авторских изданий, программ и учебно-методических материалов.</p></div><div className="catalog-tabs"><a href="#works" className="active">Книги</a><a href="#publications">Публикации</a><a href={archiveUrl}>Все печатные работы</a></div><div className="book-filter"><label>Категория <select value={bookType} onChange={e => setBookType(e.target.value)}><option>Все категории</option>{bookCategories.map(category => <option key={category}>{category}</option>)}</select></label><span>{filteredBooks.length} из {books.length} изданий</span></div><div className="book-grid">{filteredBooks.map((book, i) => <a className={'book-card shade-'+i%4} key={book.title} href={book.url} target="_blank" rel="noreferrer"><div className="spine">{book.category}</div><div><p className="book-meta">{book.year ?? 'Архивное издание'} {book.publisher && ` · ${book.publisher}`}</p><h3>{book.title}</h3>{book.authors && <p>{book.authors}</p>}{book.isbn && <small>ISBN {book.isbn}</small>}{book.pages && <small> · {book.pages}</small>}{book.note && <small className="note-line">{book.note}</small>}<p className="source-link">Подробнее ↗</p></div></a>)}</div></section>
      <section id="projects" className="projects"><div className="section-heading"><p className="section-kicker">06 / Практика</p><h2>Авторские программы<br/>и проекты</h2></div><div className="project-grid">{projects.map((project, i) => <article key={project.title}><div className="project-num">0{i+1}</div><p className="label">{project.label}</p><h3>{project.title}</h3><p>{project.description}</p>{project.status === 'verify' && <small>требует документальной сверки</small>}</article>)}</div></section>
      <section id="publications" className="publications"><div className="section-heading"><p className="section-kicker">07 / Библиография</p><h2>Публикации</h2><p className="caption">Отдельный поиск по научным публикациям, диссертациям, монографиям и программам.</p></div><div className="catalog-tabs"><a href="#works">Книги</a><a href="#publications" className="active">Публикации</a><a href={archiveUrl}>Все печатные работы</a></div><div className="filters"><label><span className="sr-only">Поиск публикаций</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по названию…" /></label><select value={year} onChange={e => setYear(e.target.value)}><option>Все годы</option>{years.map(y => <option key={y}>{y}</option>)}</select><select value={type} onChange={e => setType(e.target.value)}><option>Все типы</option>{[...new Set(publications.map(p=>p.type))].map(t => <option key={t}>{t}</option>)}</select></div><div className="pub-list" aria-live="polite">{filtered.length ? filtered.map(p => <article key={p.title}><div><span>{p.year}</span><b>{p.type}</b></div><div><h3><a href={p.url} target="_blank" rel="noreferrer">{p.title} ↗</a></h3><p>{p.venue}{p.authors && ` · ${p.authors}`}</p>{p.id && <small>{p.id}</small>}</div>{p.verified && <i title="Открыть публикацию">↗</i>}</article>) : <p className="empty">По этому запросу пока нет записей.</p>}</div><a className="archive-cta" href={archiveUrl}><span><small>Полный библиографический список</small><strong>{archiveMeta.count} печатных работ, {archiveMeta.from}–{archiveMeta.to}</strong><em>{archiveMeta.publishers} издательств · {archiveMeta.coauthors} соавторов · фильтры по годам, издательству, соавторам и темам</em></span><b>→</b></a></section>
      <section className="figures"><div className="section-heading"><p className="section-kicker">08 / Архив в цифрах</p><h2>Тридцать лет<br/>в публикациях</h2></div>
        <div className="figure-row">
          <div><b>{archiveMeta.count}</b><span>печатных работ</span></div>
          <div><b>{archiveMeta.to - archiveMeta.from + 1}</b><span>лет непрерывной работы</span></div>
          <div><b>{archiveMeta.publishers}</b><span>издательств и типографий</span></div>
          <div><b>{archiveMeta.coauthors}</b><span>соавторов и редакторов</span></div>
        </div>
        <div className="figure-chart">
          <p className="figure-label">Публикации по годам <a href={statsUrl}>вся статистика архива →</a></p>
          <div className="chart-bars">{archiveMeta.byYear.map(point => <a key={point.year} className="chart-bar" href={`${archiveUrl}?from=${point.year}&to=${point.year}`} title={`${point.year}: ${point.count} — открыть список работ`}>
            <i style={{ height: `${Math.round((point.count / maxYear) * 100)}%` }}></i>
            <span>{point.year % 10 === 0 || point.year === archiveMeta.to ? point.year : ''}</span>
          </a>)}</div>
        </div>
        <div className="figure-map">
          <p className="figure-label">
            География: где выходили книги и проходили конференции
            <span className="map-state">{(mapYear >= archiveMeta.to ? `${archiveMeta.from}–${archiveMeta.to}` : `к ${mapYear} году`)
              + ` · ${mapPoints.length} ${plural(mapPoints.length, ['город', 'города', 'городов'])}`}</span>
          </p>
          <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label={`Карта городов, где выходили публикации, к ${mapYear} году`}>
            <g className="map-grid">{[0.25, 0.5, 0.75].map(k => <line key={`v${k}`} x1={40 + k * (MAP_W - 80)} y1="20" x2={40 + k * (MAP_W - 80)} y2={MAP_H - 30} />)}
              {[0.33, 0.66].map(k => <line key={`h${k}`} x1="30" y1={34 + k * (MAP_H - 78)} x2={MAP_W - 30} y2={34 + k * (MAP_H - 78)} />)}</g>
            {mapPoints.map(point => <g key={point.city.name} className={point.major ? 'map-city major' : 'map-city'}>
              <circle cx={point.x} cy={point.y} r={point.radius} />
              {point.label && <text x={point.x + point.label.dx} y={point.y + point.label.dy} textAnchor={point.label.anchor}>{point.city.name}</text>}
              <title>{`${point.city.name} — ${point.count === point.city.count ? point.count : `${point.count} из ${point.city.count}`} работ, с ${point.city.from} года`}</title>
            </g>)}
          </svg>
          <div className="map-timeline">
            <button className="map-play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Остановить' : 'Проиграть по годам'}>{playing ? '❚❚' : '▶'}</button>
            <input
              type="range" min={archiveMeta.from} max={archiveMeta.to} value={mapYear}
              onChange={event => { setPlaying(false); setMapYear(Number(event.target.value)) }}
              aria-label="Год на карте"
            />
            <b>{mapYear}</b>
            {mapYear < archiveMeta.to && <button className="map-reset" onClick={() => { setPlaying(false); setMapYear(archiveMeta.to) }}>весь архив</button>}
          </div>
          <ul className="figure-cities">{mapPoints.slice(0, 10).map(point => <li key={point.city.name}><b>{point.city.name}</b><i>{point.count}</i><span>{point.city.from === Math.min(point.city.to, mapYear) ? point.city.from : `${point.city.from}–${Math.min(point.city.to, mapYear)}`}</span></li>)}
            {mapPoints.length > 10 && <li className="rest"><b>и ещё {mapPoints.length - 10} городов</b></li>}</ul>
        </div>
      </section>
      <section id="activity" className="activity"><p className="section-kicker">09 / Экспертное сообщество</p><h2>Экспертная и редакторская<br/>деятельность</h2><div className="activity-grid"><div><h3>Образование и наука</h3><p>МПСУ · Институт стратегии развития образования РАО · федеральный эксперт Национальной родительской ассоциации</p></div><div><h3>Экспертиза</h3><p>«Воспитатели России» · экспертные советы · «Безопасная информационная среда детства»</p></div><div><h3>Редакционная работа</h3><p>Научный редактор «Высшего образования сегодня»; работа с профессиональными журналами и методическими сериями.</p></div></div></section>
      <section className="lectures"><div><p className="section-kicker">10 / Открытый диалог</p><h2>Лекции и выступления</h2></div><ul><li><span>2022</span>Проектно-исследовательская деятельность в начальной школе</li><li><span>2023</span>Реализуем ФОП ДО: предпосылки функциональной грамотности</li><li><span>2024</span>Функциональная грамотность — характеристика современной личности</li><li><span>2025</span>Серия мероприятий по социальной грамотности и естественно-научному образованию</li></ul></section>
      <section id="sources" className="sources"><p className="section-kicker">11 / Подробнее</p><h2>Источники</h2><p>Библиотеки, издательства, журналы и образовательные организации, где можно продолжить знакомство с работами Лилии Львовны.</p><div className="source-grid detailed">{sources.map(source => <a href={source.url} target="_blank" rel="noreferrer" key={source.name}><span><small>{source.level}</small>{source.name}<em>{source.description}</em></span><b>↗</b></a>)}</div></section>
      <section className="contacts" id="contacts">
        <div className="section-heading"><p className="section-kicker">12 / Контакты</p><h2>Связаться</h2></div>
        <div className="contact-grid">
          <div className="contact-main">
            <p className="contact-intro">{contacts.intro}</p>
            {directLines.length > 0
              ? <ul className="contact-lines">{directLines.map(line => <li key={line.label}>
                  <span>{line.label}</span>
                  {line.href ? <a href={line.href}>{line.value}</a> : <b>{line.value}</b>}
                </li>)}</ul>
              : <p className="contact-fallback">
                  Прямые контакты пока не опубликованы. Связаться можно через кафедру
                  или по данным научного профиля — ссылки рядом.
                </p>}
            {import.meta.env.DEV && directLines.length === 0 &&
              <p className="contact-dev">Подсказка для разработки: почта и телефон заполняются в <code>src/data/contacts.ts</code>. Пустые поля раздел не показывает.</p>}
          </div>
          <div className="contact-side">
            <p className="figure-label">Научный профиль</p>
            <ul className="contact-lines">{contacts.profiles.map(line => <li key={line.label}>
              <span>{line.label}</span>
              {line.href ? <a href={line.href} target="_blank" rel="noreferrer">{line.value} ↗</a> : <b>{line.value}</b>}
            </li>)}</ul>
            <p className="contact-places">{contacts.places}</p>
          </div>
        </div>

        <div className="contact-extras">
          <a className="contact-card" href={cvUrl}>
            <small>Резюме</small>
            <strong>Академическое CV</strong>
            <em>Степени, направления исследований, программы и публикации — собирается из каталога и открывается для печати в PDF.</em>
            <b>→</b>
          </a>
          <div className="contact-card qr-card">
            <small>QR-код на сайт</small>
            <img src={`${BASE}qr.svg`} alt="QR-код со ссылкой на сайт" width="150" height="150" />
            <em>Для визитки, слайда или стенда на конференции.</em>
            <span>
              <a href={`${BASE}qr.svg`} download>SVG</a>
              <a href={`${BASE}qr.png`} download>PNG</a>
            </span>
          </div>
        </div>
      </section>
    </main>
    <footer><span>Л. Л. Тимофеева</span><span>Академический архив · 2026</span><a href="#top">К началу ↑</a></footer>
    {top && <button className="back" onClick={() => scroll('top')} aria-label="Вернуться к началу">↑</button>}
  </>
}
createRoot(document.getElementById('root')!).render(<App />)
