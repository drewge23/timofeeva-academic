// Города из выходных данных публикации. Реализация общая с генератором данных —
// она живёт в scripts/cities.mjs, чтобы карта на главной и «Итоги года» считали одинаково.
import { makeCityFinder } from '../../scripts/cities.mjs'
import citiesData from '../../scripts/cities.json'

type CityEntry = [string, number, number]

export const findCities = makeCityFinder(citiesData.cities as unknown as Record<string, CityEntry>)
