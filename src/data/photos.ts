import data from './photos.json'
import type { Photo } from './photoTypes'

export const photos = (data.photos ?? []) as Photo[]

/**
 * Портрет для главной страницы — только снимок с меткой "portrait": true.
 * Подставлять первый попавшийся нельзя: на главную так попадает случайный кадр.
 * Если метки нет ни у кого, в первом экране остаётся композиция с книгами.
 */
export const portrait: Photo | undefined = photos.find(photo => photo.portrait)

/** Адрес сжатой копии в public/photos/ с учётом базового пути сайта. */
export const photoSrc = (name: string) => `${import.meta.env.BASE_URL}photos/${name}`

export const photoByFile = (file?: string) => (file ? photos.find(photo => photo.file === file) : undefined)
