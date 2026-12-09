/**
 * Шаг 2 проверки: сверяем параметры от модели с фактами из текста.
 *
 * Модель хорошо понимает смысл вопроса, но иногда:
 *  - добавляет то, чего пользователь не говорил (марку, город, сортировку);
 *  - путает поля (пробег «до 100 тыс. км» кладёт в цену);
 *  - выбирает невозможный кузов («семья из семи» → кабриолет).
 * Каждое правило описывает тип ошибки, а не конкретную фразу.
 * Функция чистая (без БД и сети), поэтому её легко проверить тестами.
 */
import type { CarSearchParams } from '../search'
import { phraseKeys, sameName, soundKey } from './text-match'
import { MAX_SEATS } from './dictionaries'
import { readTextFacts } from './read-text'
import { DATA_LIMITS, type DataLimit } from './data-limits'

export interface RuleChange {
  field: keyof CarSearchParams
  from: unknown
  to: unknown
  rule: string
}

export interface CheckedSearch {
  params: CarSearchParams
  changes: RuleChange[]
  limits: DataLimit[]
  /** пользователь назвал марку, которой нет в базе */
  missingBrands: string[]
}

export interface RuleOptions {
  /** первое сообщение в чате: всё, чего нет в тексте, модель придумала сама */
  firstTurn: boolean
  /** выключить нормализацию (сленг, опечатки) — для сравнения в отчёте */
  fuzzy?: boolean
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export function applyQueryRules(input: CarSearchParams, text: string, opts: RuleOptions): CheckedSearch {
  const p: CarSearchParams = { ...input }
  const changes: RuleChange[] = []
  const set = <K extends keyof CarSearchParams>(field: K, value: CarSearchParams[K], rule: string) => {
    if (same(p[field], value)) return
    changes.push({ field, from: p[field] ?? null, to: value ?? null, rule })
    p[field] = value
  }
  const facts = readTextFacts(text, opts.fuzzy ?? true)

  // 1. Марка и модель: названные в тексте важнее догадки модели
  if (facts.brands.length) {
    set('brands', facts.brands as CarSearchParams['brands'], 'марка из текста')
  } else if (opts.firstTurn && p.brands?.length) {
    set('brands', null, 'марки нет в тексте')
  }
  const textModels = facts.models.map((id) => id.split('/')[1])
  if (textModels.length === 1) {
    if (!p.model || soundKey(p.model) !== soundKey(textModels[0])) set('model', textModels[0], 'модель из текста')
  } else if (opts.firstTurn && p.model && !textModels.some((m) => soundKey(m) === soundKey(p.model!))) {
    // модель может написать «Golf» вместо «golf» — сравниваем по ключу
    const mentioned = phraseKeys(text).some((ph) => sameName(ph.key, soundKey(p.model!)))
    if (!mentioned) set('model', null, 'модели нет в тексте')
  }

  // 2. Цвет: только если назван
  if (facts.colors.length) set('colors', facts.colors as CarSearchParams['colors'], 'цвет из текста')
  else if (opts.firstTurn && p.colors?.length) set('colors', null, 'цвета нет в тексте')

  // 3. Число людей → кузов. Убираем кузова, где столько мест не бывает
  if (facts.seats && facts.seats > 5) {
    const seats = facts.seats
    const fits = (p.bodyTypes ?? []).filter((b) => MAX_SEATS[b] >= seats && b !== 'dostawczy')
    set('bodyTypes', fits.length ? fits : ['minivan'], `${seats} человек: кузов должен вмещать столько мест`)
  }

  // 4. Числа: явное число из текста важнее; число не в том поле — убираем
  const fieldOf = { price: ['priceMin', 'priceMax'], mileage: [null, 'mileageMax'], year: ['yearMin', 'yearMax'], horsepower: ['horsepowerMin', 'horsepowerMax'] } as const
  for (const n of facts.numbers) {
    const [minKey, maxKey] = fieldOf[n.field]
    if ((n.bound === 'max' || n.bound === 'exact') && maxKey && (n.field !== 'price' || n.bound === 'max')) set(maxKey, n.value, `${n.field} из текста`)
    if ((n.bound === 'min' || (n.bound === 'exact' && n.field === 'year')) && minKey) set(minKey, n.value, `${n.field} из текста`)
  }
  const numericKeys = ['priceMin', 'priceMax', 'mileageMax', 'yearMin', 'yearMax', 'horsepowerMin', 'horsepowerMax'] as const
  for (const key of numericKeys) {
    const value = p[key]
    if (value == null) continue
    const owner = facts.numbers.find((n) => n.value === value)
    if (owner && !(fieldOf[owner.field] as readonly (string | null)[]).includes(key)) {
      set(key, null, `число ${value} в тексте относится к полю ${owner.field}`)
    }
  }

  // 5. Город
  if (facts.city) set('city', facts.city, 'город из текста')
  else if (opts.firstTurn && p.city) set('city', null, 'города нет в тексте')

  // 6. Сортировка: по умолчанию «новее по году»; другую — только если просили
  if (opts.firstTurn && p.sort && !facts.sorts.includes(p.sort)) set('sort', null, 'сортировку не просили')

  const limits = (Object.keys(DATA_LIMITS) as DataLimit[]).filter((key) =>
    key === 'seats' ? facts.seats != null || DATA_LIMITS.seats.words.test(text) : DATA_LIMITS[key].words.test(text),
  )
  return { params: p, changes, limits, missingBrands: facts.missingBrands }
}

/** Числа, которые точно не могут быть правдой (отрицательная цена, 1800 год). */
export function validateNumbers(p: CarSearchParams) {
  const thisYear = new Date().getFullYear()
  for (const value of [p.priceMin, p.priceMax, p.mileageMax, p.horsepowerMin, p.horsepowerMax]) {
    if (value != null && (value < 0 || !Number.isFinite(value))) throw new Error('Invalid numeric filter')
  }
  for (const year of [p.yearMin, p.yearMax]) {
    if (year != null && (year < 1950 || year > thisYear + 1)) throw new Error(`Year ${year} is out of range`)
  }
  if (p.yearMin != null && p.yearMax != null && p.yearMin > p.yearMax) throw new Error('yearMin cannot exceed yearMax')
  if (p.priceMin != null && p.priceMax != null && p.priceMin > p.priceMax) throw new Error('priceMin cannot exceed priceMax')
  return p
}
