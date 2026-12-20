/** Типы для scripts/cities.mjs — модуль используется и Node-скриптом, и страницей «Итоги года». */
export function makeCityFinder(
  cities: Record<string, [string, number, number]>,
): (text: string) => Set<string>
