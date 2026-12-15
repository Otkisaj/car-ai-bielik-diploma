/**
 * Шаг 2 проверки: сверяем параметры от модели с фактами из текста и с прошлым поиском.
 *
 * Модель хорошо понимает смысл вопроса, но иногда:
 *  - добавляет то, чего пользователь не говорил (марку, город, сортировку);
 *  - путает поля (пробег «до 100 тыс. км» кладёт в цену);
 *  - выбирает невозможный кузов («семья из семи» → кабриолет);
 *  - в уточнении забывает фильтры, которые уже действуют.
 * Для каждого поля порядок один: сказано сейчас → снято сейчас → действовало раньше → пусто.
 * Функция чистая (без БД и сети), поэтому её легко проверить тестами.
 */
import { BODY_TYPES, BRAND_VALUES, COLOR_VALUES, FUEL_TYPES } from '../catalog'
import type { CarSearchParams } from '../search'
import { phraseKeys, sameName, soundKey } from './text-match'
import { FAMILY_BODIES, MAX_SEATS } from './dictionaries'
import { readTextFacts } from './read-text'
import { DATA_LIMITS, type DataLimit } from './data-limits'
import { AGREEMENT, FILTER_GROUPS, isNewSearch, isPriceQuestion, lastQuestion, removedFilters } from './dialog'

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
  /** фильтры, применённые в прошлом поиске этого разговора */
  previous?: CarSearchParams
  /** прошлые реплики, по одной на строку; применяются к previous по порядку */
  earlier?: string
  /** вопрос ассистента, на который пользователь мог ответить «давай» */
  offer?: string
  /** статистика цен: прошлый бюджет не должен обрезать выборку */
  forStats?: boolean
  /** выключить нормализацию (сленг, опечатки) — для сравнения в отчёте */
  fuzzy?: boolean
}

const isEmpty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)
const same = (a: unknown, b: unknown) => (isEmpty(a) && isEmpty(b)) || JSON.stringify(a) === JSON.stringify(b)

/** «добавь Audi», «ещё и седан» — расширить список, а не заменить. */
const ADDS = /(?<!\p{L})(добав\p{L}*|также|тоже|ещ[её]\s+и|dodaj\p{L}*|dodać|również|też|także|add|also|as\s+well)(?!\p{L})/iu
/** «убери дизель» снимает фильтр, «без дизеля» — исключает дизель. */
const DROPS = /(?<!\p{L})(убери|убрать|сними|снять|удали|usuń|usunąć|remove|drop)(?!\p{L})/iu

export function applyQueryRules(input: CarSearchParams, text: string, opts: RuleOptions = {}): CheckedSearch {
  const fuzzy = opts.fuzzy ?? true
  // прошлые реплики проходят те же правила по очереди — так «убери цену» остаётся в силе и через три сообщения
  let state: CarSearchParams = opts.previous ?? {}
  const earlier = (opts.earlier ?? '').split('\n').filter((line) => line.trim())
  for (const line of earlier) state = resolve({}, line, state, { fuzzy }).params

  const offer = AGREEMENT.test(text) ? opts.offer ?? lastQuestion(earlier.at(-1) ?? '') : undefined
  const { params, rules, facts } = resolve(input, offer ?? text, state, { fuzzy, forStats: opts.forStats })

  const changes: RuleChange[] = []
  for (const field of Object.keys({ ...input, ...params }) as (keyof CarSearchParams)[]) {
    if (same(input[field], params[field])) continue
    const fallback = isEmpty(params[field]) ? 'никто не называл' : 'из прошлого поиска'
    changes.push({ field, from: input[field] ?? null, to: params[field] ?? null, rule: rules[field] ?? `${field}: ${fallback}` })
  }
  const limits = (Object.keys(DATA_LIMITS) as DataLimit[]).filter((key) =>
    key === 'seats' ? facts.seats != null || DATA_LIMITS.seats.words.test(text) : DATA_LIMITS[key].words.test(text),
  )
  return { params, changes, limits, missingBrands: facts.missingBrands }
}

/** Новое состояние поиска = прошлое состояние + одна реплика. */
function resolve(input: CarSearchParams, text: string, before: CarSearchParams, opts: { fuzzy: boolean; forStats?: boolean }) {
  const facts = readTextFacts(text, opts.fuzzy)
  const prev: CarSearchParams = isNewSearch(text) ? {} : { ...before }
  const rules: Partial<Record<keyof CarSearchParams, string>> = {}
  const adds = ADDS.test(text)
  const drops = DROPS.test(text)

  for (const group of removedFilters(text)) {
    for (const field of FILTER_GROUPS[group]) {
      delete prev[field]
      rules[field] = 'пользователь снял фильтр'
    }
  }

  // списки: названо → заменить или добавить; исключено → убрать; иначе как раньше
  const list = <T extends string>(
    field: 'brands' | 'colors' | 'bodyTypes' | 'fuelTypes', named: T[], excluded: T[], all: readonly T[], what: string,
  ): T[] | null => {
    const old = (prev[field] ?? []) as T[]
    if (named.length) {
      rules[field] = `${what} из текста`
      return adds ? [...new Set([...old, ...named])] : named
    }
    if (excluded.length) {
      rules[field] = `${what}: пользователь исключил значение`
      const rest = old.filter((v) => !excluded.includes(v))
      if (rest.length) return rest
      return drops ? null : [...new Set(all)].filter((v) => !excluded.includes(v))
    }
    return old.length ? old : null
  }

  type Brand = NonNullable<CarSearchParams['brands']>[number]
  type Color = NonNullable<CarSearchParams['colors']>[number]
  const p: CarSearchParams = {}

  // 1. Марка и модель
  p.brands = list<Brand>('brands', facts.brands as Brand[], facts.excluded.brands as Brand[], BRAND_VALUES, 'марка')
  if (facts.missingBrands.length && !facts.brands.length) {
    p.brands = null
    rules.brands = 'названной марки нет в базе'
  }
  const named = facts.models.map((id) => id.split('/')[1])
  const brandChanged = !same([...(prev.brands ?? [])].sort(), [...(p.brands ?? [])].sort())
  const modelExcluded = facts.excluded.models.some((id) => id.split('/')[1] === prev.model)
  if (named.length) {
    // схема вмещает одну модель: если названо несколько, остаются их марки
    p.model = named.length === 1 && !(adds && prev.brands?.length) ? named[0] : null
    rules.model = 'модель из текста'
  } else if (input.model && saidModel(input.model, text) && !facts.brands.some((b) => soundKey(b) === soundKey(input.model!))) {
    p.model = input.model
  } else {
    p.model = brandChanged || modelExcluded ? null : prev.model ?? null
  }

  // 2. Цвет, топливо, коробка
  p.colors = list<Color>('colors', facts.colors as Color[], facts.excluded.colors as Color[], COLOR_VALUES, 'цвет')
  p.fuelTypes = list('fuelTypes', facts.fuelTypes, facts.excluded.fuelTypes, FUEL_TYPES, 'топливо')
  if (facts.transmission) {
    p.transmission = facts.transmission
    rules.transmission = 'коробка из текста'
  } else if (facts.excluded.transmission) {
    p.transmission = drops ? null : facts.excluded.transmission === 'Automatic' ? 'Manual' : 'Automatic'
    rules.transmission = 'коробка: пользователь исключил значение'
  } else p.transmission = prev.transmission ?? null

  // 3. Кузов. Порядок важен: явное слово → число людей → «для семьи» → сказанное раньше
  if (facts.bodyTypes.length) {
    p.bodyTypes = list('bodyTypes', facts.bodyTypes, [], BODY_TYPES, 'кузов')
  } else if (facts.seats && facts.seats > 5) {
    // убираем кузова, где столько мест не бывает
    const seats = facts.seats
    const fits = (input.bodyTypes ?? []).filter((b) => MAX_SEATS[b] >= seats && b !== 'dostawczy')
    p.bodyTypes = fits.length ? fits : ['minivan']
    rules.bodyTypes = `${seats} человек: кузов должен вмещать столько мест`
  } else if (facts.family) {
    // «BMW для семьи» — это не обязательно минивэн: подходят универсал, кроссовер и минивэн
    const fits = (prev.bodyTypes ?? []).filter((b) => FAMILY_BODIES.includes(b))
    p.bodyTypes = fits.length ? fits : [...FAMILY_BODIES]
    rules.bodyTypes = 'для семьи подходят kombi, suv и minivan'
  } else p.bodyTypes = list('bodyTypes', [], facts.excluded.bodyTypes, BODY_TYPES, 'кузов')

  // 4. Числа: названная граница заменяет старую; старая, которая ей противоречит, снимается
  const bounds = {
    price: ['priceMin', 'priceMax'],
    year: ['yearMin', 'yearMax'],
    horsepower: ['horsepowerMin', 'horsepowerMax'],
  } as const
  for (const field of ['price', 'year', 'horsepower'] as const) {
    const [minKey, maxKey] = bounds[field]
    let min: number | null = null
    let max: number | null = null
    for (const n of facts.numbers.filter((n) => n.field === field)) {
      if (n.bound === 'min') min = n.value
      else if (n.bound === 'max') max = n.value
      else if (field === 'year') min = max = n.value
      else if (field === 'horsepower') min = n.value
      // «BMW 40 000 zł» — бюджет; «45 000 zł за Golf — нормально?» — не фильтр
      else if (!isPriceQuestion(text)) max = n.value
    }
    if (min != null && max != null && min > max) [min, max] = [max, min]
    if (min != null || max != null) rules[minKey] = rules[maxKey] = `${field} из текста`
    const inherit = !(field === 'price' && opts.forStats)
    let oldMin = inherit ? prev[minKey] ?? null : null
    let oldMax = inherit ? prev[maxKey] ?? null : null
    if (max != null && oldMin != null && oldMin > max) oldMin = null
    if (min != null && oldMax != null && oldMax < min) oldMax = null
    p[minKey] = min ?? oldMin
    p[maxKey] = max ?? oldMax
  }
  const mileage = facts.numbers.filter((n) => n.field === 'mileage' && n.bound !== 'min').at(-1)
  p.mileageMax = mileage?.value ?? prev.mileageMax ?? null
  if (mileage) rules.mileageMax = 'mileage из текста'
  // «а до 30?» после разговора о бюджете — это 30 тысяч
  if (facts.bareLimit && before.priceMax != null && !facts.numbers.length) {
    p.priceMax = facts.bareLimit * 1000
    if (p.priceMin != null && p.priceMin > p.priceMax) p.priceMin = null
    rules.priceMax = 'новый бюджет в тысячах'
  }

  // 5. Город: из списка; город вне списка принимаем от модели, только если он есть в тексте
  if (facts.city) {
    p.city = facts.city
    rules.city = 'город из текста'
  } else if (input.city && !facts.excluded.city && saidCity(input.city, text)) p.city = input.city
  else p.city = facts.excluded.city && facts.excluded.city === prev.city ? null : prev.city ?? null

  // 6. Сортировка: только если просили
  const sorts = facts.sorts
  p.sort = sorts.length ? (input.sort && sorts.includes(input.sort) ? input.sort : sorts[0]) : prev.sort ?? null
  if (sorts.length) rules.sort = 'сортировка из текста'

  return { params: p, rules, facts }
}

const saidModel = (model: string, text: string) => {
  const key = soundKey(model)
  return phraseKeys(text).some((ph) => sameName(ph.key, key))
}
const saidCity = (city: string, text: string) => {
  const stem = soundKey(city).slice(0, -1)
  return stem.length >= 3 && phraseKeys(text).some((ph) => ph.size === 1 && ph.key.startsWith(stem))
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
