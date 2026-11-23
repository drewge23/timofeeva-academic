export type Photo = {
  /** Имя сжатой копии в public/photos/ */
  file: string
  /** Имя превью в public/photos/ */
  thumb: string
  width: number
  height: number
  caption: string
  year: number | null
  album: string
  /** Текст для незрячих; если пустой, берётся подпись */
  alt: string
  /** Снимок для портрета на главной странице */
  portrait: boolean
  /** Имя исходного файла в photos/ — чтобы было понятно, откуда он взялся */
  source?: string
}
