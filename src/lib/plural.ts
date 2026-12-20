/** Русское склонение числительных: plural(5, ['работа', 'работы', 'работ']) → 'работ'. */
export function plural(count: number, forms: [string, string, string]) {
  // дробные всегда берут родительный падеж единственного числа: «17,6 работы», «28,1 дня»
  if (!Number.isInteger(count)) return forms[1]
  const mod100 = Math.abs(count) % 100
  const mod10 = mod100 % 10
  if (mod100 >= 11 && mod100 <= 14) return forms[2]
  if (mod10 === 1) return forms[0]
  if (mod10 >= 2 && mod10 <= 4) return forms[1]
  return forms[2]
}

/** 5 → «5 работ» */
export const counted = (count: number, forms: [string, string, string]) => `${count} ${plural(count, forms)}`
