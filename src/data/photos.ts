import data from './photos.json'
import type { Photo } from './photoTypes'

export const photos = (data.photos ?? []) as Photo[]

/** Портрет для главной страницы: помеченный portrait, иначе первый снимок. */
export const portrait: Photo | undefined = photos.find(photo => photo.portrait) ?? photos[0]

/** Адрес сжатой копии в public/photos/ с учётом базового пути сайта. */
export const photoSrc = (name: string) => `${import.meta.env.BASE_URL}photos/${name}`

export const photoByFile = (file?: string) => (file ? photos.find(photo => photo.file === file) : undefined)
