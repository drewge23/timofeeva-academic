import data from './lectures.json'

export type Lecture = {
  id: string
  title: string
  channel: string
  /** ISO-дата публикации ролика на YouTube */
  date: string
  seconds: number
  views: number
  topic: string
  /** lecturer — ведёт весь разговор сама, speaker — одна из нескольких выступающих */
  role: 'lecturer' | 'speaker'
  /** чем подтверждено авторство: имя в названии ролика, в описании, или не подтверждено */
  confirmed: 'title+description' | 'title' | 'description' | 'unverified'
}

const all = data as Lecture[]

/**
 * На странице — только записи, где Лилия Львовна ведёт разговор сама.
 * Четыре многочасовые конференции из JSON не удалены, но и не показаны:
 * её выступление там — фрагмент, и ссылка без тайм-кода отправляет человека
 * искать нужное место в четырёх часах записи. Появятся тайм-коды — снимите фильтр.
 */
export const lectures = all.filter(lecture => lecture.topic !== 'Конференции')
export const conferences = all.filter(lecture => lecture.topic === 'Конференции')

export const lectureYear = (lecture: Lecture) => Number(lecture.date.slice(0, 4))

/** 5009 → «1 ч 23 мин», 2544 → «42 мин» */
export const duration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)
  return hours ? `${hours} ч ${minutes} мин` : `${minutes} мин`
}

/**
 * Обложка с CDN самого YouTube. hqdefault есть у любого ролика (в отличие от
 * maxresdefault), но приходит в формате 4:3 с чёрными полями — поэтому в вёрстке
 * кадр обрезается до 16:9 через object-fit.
 */
export const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`

/**
 * youtube-nocookie.com, а не youtube.com: домен без рекламных cookie.
 * Плеер подключается только после клика, поэтому простой просмотр списка
 * вообще не обращается к YouTube.
 */
export const embedUrl = (id: string) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`
