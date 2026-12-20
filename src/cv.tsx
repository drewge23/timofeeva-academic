import { useMemo, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { publicationsArchive } from './data/publicationsArchive'
import type { ArchivePublication } from './data/publicationTypes'
import { parseCsv, rowsToPublications } from './lib/csv'
import { PUBLICATIONS_SHEET_CSV } from './config'
import { overview } from './data/overview'
import { contacts, filled } from './data/contacts'
import { projects } from './data/projects'
import { timeline } from './data/timeline'
import { counted, plural } from './lib/plural'
import { findCities } from './lib/cities'
import './cv.css'

const BASE = import.meta.env.BASE_URL
const SITE = 'drewge23.github.io/timofeeva-academic'
const WORKS: [string, string, string] = ['работа', 'работы', 'работ']
const split = (value: string) => value.split(';').map(part => part.trim()).filter(Boolean)
const BOOKISH = /Книга|Монографи|пособие|Программа|тетрад/i
const BOOK_LIMIT = 30

function App() {
  const [data, setData] = useState<ArchivePublication[]>(publicationsArchive)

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

  const facts = useMemo(() => {
    const years = data.map(work => work.year).filter((year): year is number => Boolean(year))
    const topics = new Map<string, number>()
    const publishers = new Set<string>()
    const people = new Set<string>()
    const cities = new Set<string>()
    for (const work of data) {
      for (const topic of split(work.topics)) topics.set(topic, (topics.get(topic) ?? 0) + 1)
      if (work.publisher) publishers.add(work.publisher)
      for (const name of split(work.coauthors)) people.add(name)
      for (const city of findCities(work.citation)) cities.add(city)
    }
    const books = data
      .filter(work => BOOKISH.test(work.type))
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
    return {
      count: data.length,
      from: years.length ? Math.min(...years) : 0,
      to: years.length ? Math.max(...years) : 0,
      topics: [...topics.entries()].sort((a, b) => b[1] - a[1]),
      publishers: publishers.size,
      people: people.size,
      cities: cities.size,
      books,
      recent: data.filter(work => work.year && work.year >= (years.length ? Math.max(...years) : 0) - 2)
        .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
        .slice(0, 12),
    }
  }, [data])

  const lines = filled(contacts.lines)

  return <main className="cv">
    <div className="cv-toolbar">
      <a href={BASE}>← На сайт</a>
      <button onClick={() => window.print()}>Сохранить в PDF</button>
      <span>В окне печати выберите «Сохранить как PDF»</span>
    </div>

    <article className="cv-sheet">
      <header className="cv-head">
        <div>
          <h1>Тимофеева<br />Лилия Львовна</h1>
          <p className="cv-degree">Доктор педагогических наук</p>
        </div>
        <ul className="cv-contacts">
          {lines.map(line => <li key={line.label}><span>{line.label}</span>{line.value}</li>)}
          {contacts.profiles.map(line => <li key={line.label}><span>{line.label}</span>{line.value}</li>)}
          <li><span>Сайт</span>{SITE}</li>
          <li><span>Города</span>{contacts.places}</li>
        </ul>
      </header>

      <section>
        <h2>О себе</h2>
        <p className="cv-lead">{overview.lead}</p>
      </section>

      <section>
        <h2>Научные степени</h2>
        <ul className="cv-list">
          <li><span>2022</span><div><b>Доктор педагогических наук</b><i>«Концепция формирования культуры безопасности у детей дошкольного и младшего школьного возраста». Институт стратегии развития образования РАО.</i></div></li>
          <li><span>2000</span><div><b>Кандидат педагогических наук</b><i>«Дидактические условия формирования у учащихся умений и навыков использования научных методов познания». Орёл.</i></div></li>
        </ul>
      </section>

      <section>
        <h2>Направления исследований</h2>
        <ul className="cv-topics">
          {facts.topics.map(([name, count]) => <li key={name}>{name}<i>{count}</i></li>)}
        </ul>
      </section>

      <section>
        <h2>Авторские программы и проекты</h2>
        <ul className="cv-list">
          {projects.map(project => <li key={project.title}>
            <span>{project.label}</span>
            <div><b>{project.title}</b><i>{project.description}</i></div>
          </li>)}
        </ul>
      </section>

      <section className="cv-figures">
        <h2>Публикации в цифрах</h2>
        <div>
          <p><b>{facts.count}</b><span>печатных {plural(facts.count, WORKS)}</span></p>
          <p><b>{facts.from}–{facts.to}</b><span>годы публикаций</span></p>
          <p><b>{facts.books.length}</b><span>книг, пособий и программ</span></p>
          <p><b>{facts.publishers}</b><span>издательств</span></p>
          <p><b>{facts.people}</b><span>соавторов</span></p>
          <p><b>{facts.cities}</b><span>городов</span></p>
        </div>
      </section>

      <section className="cv-break">
        <h2>Книги, пособия и программы <em>{facts.books.length > BOOK_LIMIT && `— ${BOOK_LIMIT} последних из ${facts.books.length}`}</em></h2>
        <ol className="cv-works">
          {facts.books.slice(0, BOOK_LIMIT).map(work => <li key={work.citation}>
            <span>{work.year ?? '—'}</span>
            <div><b>{work.title}</b>{work.publisher && <i>{work.publisher}</i>}</div>
          </li>)}
        </ol>
        {facts.books.length > BOOK_LIMIT && <p className="cv-rest">
          И ещё {counted(facts.books.length - BOOK_LIMIT, ['издание', 'издания', 'изданий'])} —
          полный список на {SITE}/publications.html
        </p>}
      </section>

      <section>
        <h2>Публикации последних лет</h2>
        <ol className="cv-works">
          {facts.recent.map(work => <li key={work.citation}>
            <span>{work.year}</span>
            <div><b>{work.title}</b><i>{work.type}{work.coauthors && ` · в соавторстве`}</i></div>
          </li>)}
        </ol>
      </section>

      <section>
        <h2>Профессиональный путь</h2>
        <ul className="cv-list">
          {timeline.map(item => <li key={item.year}>
            <span>{item.year}</span><div><b>{item.title}</b><i>{item.text}</i></div>
          </li>)}
        </ul>
      </section>

      <footer className="cv-foot">
        <span>Резюме собрано автоматически из каталога печатных работ · {new Date().toLocaleDateString('ru-RU')}</span>
        <span>{SITE}</span>
      </footer>
    </article>
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
