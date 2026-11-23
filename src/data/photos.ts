import data from './photos.json'
import type { Photo } from './photoTypes'

export const photos = (data.photos ?? []) as Photo[]

/** Портрет для главной страницы: помеченный portrait, иначе первый снимок. */
export const portrait: Photo | undefined = photos.find(photo => photo.portrait) ?? photos[0]

export const photoByFile = (file?: string) => (file ? photos.find(photo => photo.file === file) : undefined)
