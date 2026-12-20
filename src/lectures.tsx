import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { duration, embedUrl, lectureYear, lectures, thumb, watchUrl } from './data/lectures'
import type { Lecture } from './data/lectures'
import { photos } from './data/photos'
import { counted } from './lib/plural'
import './styles.css'
import './lectures.css'

const BASE = import.meta.env.BASE_URL
const ALL = 'Все'

/**
 * Обложка, а плеер — только после клика. Так страница не тянет 37 плееров
 * YouTube при открытии и не передаёт туда читателя, который просто листает список.
 */
function Player({ lecture }: { lecture: Lecture }) {
  const [playing, setPlaying] = useState(false)

  if (playing) return <div className="lec-frame">
    <iframe src={embedUrl(lecture.id)} title={lecture.title} loading="lazy"
      allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
  </div>

  return <button className="lec-frame lec-play" onClick={() => setPlaying(true)}
    aria-label={`Смотреть: ${lecture.title}`}>
    <img src={thumb(lecture.id)} alt="" width={480} height={360} loading="lazy" decoding="async" />
    <span className="lec-play-icon" aria-hidden="true">▶</span>
    <span className="lec-length">{duration(lecture.seconds)}</span>
  </button>
}

function App() {
  const [topic, setTopic] = useState(ALL)
  const [decade, setDecade] = useState(ALL)

  // новые записи сверху: человек чаще ищет свежее выступление, а не первое
  const sorted = useMemo(() => [...lectures].sort((a, b) => b.date.localeCompare(a.date)), [])

  const counts = (list: Lecture[], key: (lecture: Lecture) => string) => {
    const map = new Map<string, number>()
    for (const lecture of list) map.set(key(lecture), (map.get(key(lecture)) ?? 0) + 1)
    return map
  }

  const topics = useMemo(() => [...counts(
    decade === ALL ? sorted : sorted.filter(l => String(lectureYear(l)) === decade),
    l => l.topic,
  ).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru')), [sorted, decade])

  const years = useMemo(() => [...counts(
    topic === ALL ? sorted : sorted.filter(l => l.topic === topic),
    l => String(lectureYear(l)),
  ).entries()].sort((a, b) => b[0].localeCompare(a[0])), [sorted, topic])

  const found = useMemo(() => sorted.filter(lecture =>
    (topic === ALL || lecture.topic === topic) &&
    (decade === ALL || String(lectureYear(lecture)) === decade)), [sorted, topic, decade])

  const allYears = sorted.map(lectureYear)
  const hours = Math.round(sorted.reduce((sum, lecture) => sum + lecture.seconds, 0) / 3600)

  return <>
    <header className="header">
      <a className="brand" href={BASE} aria-label="На главную"><span>ЛЛТ</span><i>Академический архив</i></a>
      <nav>
        <a href={BASE}>Главная</a>
        <a href={`${BASE}publications.html`}>Печатные работы</a>
        <a href={`${BASE}stats.html`}>Архив в цифрах</a>
        {photos.length > 0 && <a href={`${BASE}photos.html`}>Фотоархив</a>}
        <a href={`${BASE}cv.html`}>Резюме</a>
      </nav>
    </header>

    <main className="lecpage">
      <section className="lec-hero">
        <p className="section-kicker">Открытый диалог · видеозаписи</p>
        <h1>Лекции и <em>вебинары</em></h1>
        <p className="lec-lead">
          {counted(sorted.length, ['запись', 'записи', 'записей']) } в открытом доступе,
          около {counted(hours, ['часа', 'часов', 'часов'])}, {Math.min(...allYears)}–{Math.max(...allYears)}.
          Вебинары для педагогов, записанные издательствами «Просвещение», «Просвещение-Союз»
          и «Русское слово». Нажмите на обложку — запись откроется прямо здесь.
        </p>
        <p className="lec-privacy">
          Плеер подключается только после нажатия и через домен без рекламных cookie,
          поэтому простой просмотр списка ничего о вас YouTube не сообщает.
        </p>
      </section>

      <section className="lec-filters">
        <div>
          <p className="lec-filter-label">Тема</p>
          <div className="lec-chips">
            <button className={topic === ALL ? 'on' : ''} onClick={() => setTopic(ALL)}>Все ({sorted.length})</button>
            {topics.map(([name, count]) =>
              <button key={name} className={topic === name ? 'on' : ''} onClick={() => setTopic(name)}>{name} ({count})</button>)}
          </div>
        </div>
        <div>
          <p className="lec-filter-label">Год</p>
          <div className="lec-chips">
            <button className={decade === ALL ? 'on' : ''} onClick={() => setDecade(ALL)}>Все</button>
            {years.map(([name, count]) =>
              <button key={name} className={decade === name ? 'on' : ''} onClick={() => setDecade(name)}>{name} ({count})</button>)}
          </div>
        </div>
      </section>

      <div className="lec-grid">
        {found.map(lecture => <article key={lecture.id} className="lec-card">
          <Player lecture={lecture} />
          <div className="lec-body">
            <p className="lec-meta">{lectureYear(lecture)} · {lecture.topic}</p>
            <h2>{lecture.title}</h2>
            <p className="lec-channel">{lecture.channel}</p>
            {lecture.confirmed === 'unverified' &&
              <small className="lec-verify">авторство требует сверки</small>}
            <a className="lec-link" href={watchUrl(lecture.id)} target="_blank" rel="noreferrer">
              Открыть на YouTube ↗
            </a>
          </div>
        </article>)}
      </div>
      {!found.length && <p className="lec-none">С такими фильтрами записей нет.</p>}
    </main>

    <footer><span>Л. Л. Тимофеева</span><span>Академический архив · 2026</span><a href={BASE}>На главную ↑</a></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
