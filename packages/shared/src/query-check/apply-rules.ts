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
import { BODY_TYPES, BRAND_VALUES, CATALOG, COLOR_VALUES, FUEL_TYPES } from '../catalog'
import type { CarSearchParams } from '../search'
import { fold, phraseKeys, sameName, soundKey, words } from './text-match'
import { CARGO_BODIES, CITY_BODIES, FAMILY_BODIES, MAX_SEATS } from './dictionaries'
import { COMMON_WORDS, readTextFacts } from './read-text'
import { DATA_LIMITS, type DataLimit } from './data-limits'
import {
  AGREEMENT,
  FILTER_GROUPS,
  activeFilters,
  isActionableOffer,
  isFreshSearchAfterEmpty,
  isJustThisSearch,
  isNewPurposeSearch,
  isNewSearch,
  isPriceQuestion,
  isRemovalConfirmation,
  lastQuestion,
  offeredFilterRemoval,
  removedFilters,
  type FilterGroup,
} from './dialog'

export interface RuleChange {
  field: keyof CarSearchParams
  from: unknown
  to: unknown
  rule: string
}

export type DialogAction =
  | 'new_search'
  | 'refine'
  | 'remove_filter'
  | 'accept_remove_offer'
  | 'accept_offer'

export interface CheckedSearch {
  params: CarSearchParams
  changes: RuleChange[]
  limits: DataLimit[]
  /** пользователь назвал марку, которой нет в базе */
  missingBrands: string[]
  /** активные фильтры до обработки текущего сообщения (для журнала) */
  previousParams: CarSearchParams
  /** распознанное действие пользователя */
  userAction: DialogAction
  /** поля, снятые на текущем шаге (например, ['priceMax']) */
  removedFields: (keyof CarSearchParams)[]
}

export interface RuleOptions {
  /** фильтры, применённые в прошлом поиске этого разговора */
  previous?: CarSearchParams
  /** сколько машин вернул последний поиск (0 — нулевая выдача) */
  lastTotalDocs?: number
  /** прошлые реплики, по одной на строку; применяются к previous по порядку */
  earlier?: string
  /** вопрос ассистента, на который пользователь мог ответить «давай» / «usuń» */
  offer?: string
  /** структурированный фильтр из последнего вопроса ассистента («Usunąć filtr ceny?») */
  offeredRemoval?: FilterGroup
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
const DROPS = /(?<!\p{L})(убери|убрать|сними|снять|удали|usuń|usun|usunąć|remove|drop)(?!\p{L})/iu

export function applyQueryRules(input: CarSearchParams, text: string, opts: RuleOptions = {}): CheckedSearch {
  const fuzzy = opts.fuzzy ?? true
  // прошлые реплики проходят те же правила по очереди — так «убери цену» остаётся в силе и через три сообщения
  let state: CarSearchParams = opts.previous ?? {}
  const earlier = (opts.earlier ?? '').split('\n').filter((line) => line.trim())
  for (const line of earlier) state = resolve({}, line, state, { fuzzy }).params

  const previousParams = activeFilters(state)
  const offerText = opts.offer ?? lastQuestion(earlier.at(-1) ?? '')
  const offeredRemoval = opts.offeredRemoval ?? offeredFilterRemoval(offerText)
  const acceptsRemoval = isRemovalConfirmation(text, offeredRemoval)
  const acceptsOtherOffer = !acceptsRemoval && isActionableOffer(offerText) && AGREEMENT.test(text)
  const explicitRemovals = acceptsRemoval ? [] : removedFilters(text)
  const freshAfterEmpty = !acceptsRemoval && !acceptsOtherOffer && isFreshSearchAfterEmpty(text, opts.lastTotalDocs)
  const newPurpose = !acceptsRemoval && !acceptsOtherOffer && isNewPurposeSearch(text, state)
  // Самостоятельный вопрос о рыночной цене конкретной другой марки/модели («сколько в среднем стоит Golf?» или
  // «what is the average price of Audi A6?» после поиска «German wagon») — чистый запрос статистики по этой модели.
  const freshPriceLookup = (() => {
    if (!opts.forStats || !isPriceQuestion(text) || !Object.keys(previousParams).length) return false
    const f = readTextFacts(text, fuzzy)
    if (!f.brands.length && !f.models.length && !f.missingBrands.length) return false
    const prevBrands = state.brands ?? []
    const namedModels = f.models.map((id) => id.split('/')[1])
    const brandDiffers = !f.brands.some((b) => prevBrands.includes(b as never))
    const modelDiffers = namedModels.length > 0 && (!state.model || !namedModels.includes(state.model))
    return brandDiffers || modelDiffers
  })()
  // «покажи просто хонды» — только марка, остальные фильтры не наследуем
  const justThis = !acceptsRemoval && !acceptsOtherOffer && isJustThisSearch(text)
  const resetsState = isNewSearch(text) || freshAfterEmpty || newPurpose || freshPriceLookup || justThis

  const userAction: DialogAction = acceptsRemoval
    ? 'accept_remove_offer'
    : acceptsOtherOffer
      ? 'accept_offer'
      : resetsState || !Object.keys(previousParams).length
        ? 'new_search'
        : explicitRemovals.length
          ? 'remove_filter'
          : 'refine'

  const effectiveText = acceptsRemoval ? '' : acceptsOtherOffer ? offerText! : text
  const { params, rules, facts, removedFields } = resolve(input, effectiveText, state, {
    fuzzy,
    forStats: opts.forStats,
    forcedRemovals: acceptsRemoval && offeredRemoval ? [offeredRemoval] : undefined,
    removalRule: acceptsRemoval && offeredRemoval ? `принято предложение снять фильтр (${offeredRemoval})` : undefined,
    resetPrevious: resetsState,
  })

  const changes: RuleChange[] = []
  for (const field of Object.keys({ ...input, ...params }) as (keyof CarSearchParams)[]) {
    if (same(input[field], params[field])) continue
    const fallback = isEmpty(params[field]) ? 'никто не называл' : 'из прошлого поиска'
    changes.push({ field, from: input[field] ?? null, to: params[field] ?? null, rule: rules[field] ?? `${field}: ${fallback}` })
  }
  // Даже если модель сама не передала снятое поле, фиксируем его удаление из прошлого состояния в журнале.
  for (const field of removedFields) {
    if (changes.some((c) => c.field === field)) continue
    changes.push({ field, from: state[field] ?? null, to: null, rule: rules[field] ?? 'пользователь снял фильтр' })
  }

  const limitSource = acceptsRemoval ? '' : text
  const limits = (Object.keys(DATA_LIMITS) as DataLimit[]).filter((key) =>
    key === 'seats' ? facts.seats != null || DATA_LIMITS.seats.words.test(limitSource) : DATA_LIMITS[key].words.test(limitSource),
  )
  return { params, changes, limits, missingBrands: facts.missingBrands, previousParams, userAction, removedFields }
}

/** Новое состояние поиска = прошлое состояние + одна реплика. */
function resolve(
  input: CarSearchParams,
  text: string,
  before: CarSearchParams,
  opts: { fuzzy: boolean; forStats?: boolean; forcedRemovals?: FilterGroup[]; removalRule?: string; resetPrevious?: boolean },
) {
  const facts = readTextFacts(text, opts.fuzzy)
  const reset = Boolean(opts.resetPrevious || isNewSearch(text))
  const prev: CarSearchParams = reset ? {} : { ...before }
  const rules: Partial<Record<keyof CarSearchParams, string>> = {}
  const removedFields: (keyof CarSearchParams)[] = []
  const adds = ADDS.test(text)
  const drops = DROPS.test(text)

  const groupsToRemove = opts.forcedRemovals ?? removedFilters(text)
  for (const group of groupsToRemove) {
    for (const field of FILTER_GROUPS[group]) {
      if (!isEmpty(prev[field]) && !removedFields.includes(field)) removedFields.push(field)
      delete prev[field]
      rules[field] = opts.removalRule ?? 'пользователь снял фильтр'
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

  // 3. Кузов. Порядок важен: явное слово → число людей → перевозка оборудования → «для семьи» → «для города» → сказанное раньше
  if (facts.bodyTypes.length) {
    p.bodyTypes = list('bodyTypes', facts.bodyTypes, [], BODY_TYPES, 'кузов')
    // Если пользователь явно назвал кузов, несовместимый с унаследованной моделью (напр. «универсал» после BMW X5),
    // снимаем старую модель, чтобы не получить гарантированно пустую выдачу.
    if (p.model && !named.length && p.brands?.length === 1) {
      const allowed = CATALOG[p.brands[0]]?.models[p.model]?.body
      if (allowed?.length && p.bodyTypes?.length && !p.bodyTypes.some((b) => allowed.includes(b))) {
        p.model = null
        if (!removedFields.includes('model')) removedFields.push('model')
        rules.model = 'модель из прошлого поиска не бывает в этом кузове'
      }
    }
  } else if (facts.seats && facts.seats > 5) {
    // убираем кузова, где столько мест не бывает
    const seats = facts.seats
    const fits = (input.bodyTypes ?? []).filter((b) => MAX_SEATS[b] >= seats && b !== 'dostawczy')
    p.bodyTypes = fits.length ? fits : ['minivan']
    rules.bodyTypes = `${seats} человек: кузов должен вмещать столько мест`
  } else if (facts.cargo) {
    // для перевозки оборудования подходят реальные вместительные кузова каталога: dostawczy и kombi
    p.bodyTypes = [...CARGO_BODIES]
    rules.bodyTypes = 'для перевозки оборудования подходят dostawczy и kombi'
  } else if (facts.family) {
    // «BMW для семьи» — это не обязательно минивэн: подходят универсал, кроссовер и минивэн
    const fits = (prev.bodyTypes ?? []).filter((b) => FAMILY_BODIES.includes(b))
    p.bodyTypes = fits.length ? fits : [...FAMILY_BODIES]
    rules.bodyTypes = 'для семьи подходят kombi, suv и minivan'
  } else if (facts.cityCar) {
    // «для города» / «małe auto do miasta» — компактный хэтчбек, а не грузовой фургон
    p.bodyTypes = [...CITY_BODIES]
    rules.bodyTypes = 'для города подходит hatchback'
  } else {
    p.bodyTypes = list('bodyTypes', [], facts.excluded.bodyTypes, BODY_TYPES, 'кузов')
    // Если пользователь переключился на конкретную модель (или модели, напр. Volvo XC60/XC90), а кузов пришёл
    // только из прошлого поиска и не бывает ни у одной из них (напр. hatchback/minivan), снимаем его.
    if (p.bodyTypes?.length && facts.models.length >= 1 && !facts.excluded.bodyTypes.length) {
      const allowedBodies = new Set(
        facts.models.flatMap((id) => {
          const [mBrand, mName] = id.split('/')
          return CATALOG[mBrand]?.models[mName]?.body ?? []
        }),
      )
      if (allowedBodies.size > 0 && !p.bodyTypes.some((b) => allowedBodies.has(b))) {
        p.bodyTypes = null
        if (!removedFields.includes('bodyTypes')) removedFields.push('bodyTypes')
        rules.bodyTypes = 'кузов из прошлого поиска не бывает у этой модели'
      }
    }
  }

  // 4. Числа: названная граница заменяет старую; старая, которая ей противоречит, снимается
  const bounds = {
    price: ['priceMin', 'priceMax'],
    year: ['yearMin', 'yearMax'],
    horsepower: ['horsepowerMin', 'horsepowerMax'],
    mileage: ['mileageMin', 'mileageMax'],
  } as const
  for (const field of ['price', 'year', 'horsepower', 'mileage'] as const) {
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
  // объём двигателя: «оставь только 3.0» заменяет прошлый объём, иначе он остаётся
  if (facts.engine) {
    p.engineMin = facts.engine.min
    p.engineMax = facts.engine.max
    rules.engineMin = rules.engineMax = 'объём двигателя из текста'
  } else {
    p.engineMin = prev.engineMin ?? null
    p.engineMax = prev.engineMax ?? null
  }
  // «а до 30?» после разговора о бюджете — это 30 тысяч
  if (facts.bareLimit && prev.priceMax != null && !facts.numbers.length) {
    p.priceMax = facts.bareLimit * 1000
    if (p.priceMin != null && p.priceMin > p.priceMax) p.priceMin = null
    rules.priceMax = 'новый бюджет в тысячах'
  }
  // «а pomiędzy 50 a 90?» после разговора о бюджете — диапазон цены в тысячах
  if (facts.bareRange && (prev.priceMax != null || prev.priceMin != null) && !facts.numbers.length) {
    p.priceMin = facts.bareRange.min * 1000
    p.priceMax = facts.bareRange.max * 1000
    rules.priceMin = rules.priceMax = 'новый диапазон бюджета в тысячах'
  }

  // 5. Зафиксированное снижение цены (price_zl < previous_price_zl) и оценка относительно рыночной медианы
  if (groupsToRemove.includes('discount')) {
    p.priceDropped = null
  } else if (facts.priceDropped) {
    p.priceDropped = true
    rules.priceDropped = 'снижение цены из текста'
  } else if (facts.excluded.priceDropped) {
    p.priceDropped = null
    if (!isEmpty(prev.priceDropped) && !removedFields.includes('priceDropped')) removedFields.push('priceDropped')
    rules.priceDropped = 'пользователь снял фильтр снижения цены'
  } else {
    p.priceDropped = prev.priceDropped ?? null
  }

  if (groupsToRemove.includes('rating') || opts.forStats || isPriceQuestion(text)) {
    p.priceRating = null
  } else if (facts.priceRating) {
    p.priceRating = facts.priceRating
    rules.priceRating = 'оценка цены относительно рынка из текста'
  } else if (facts.excluded.priceRating && facts.excluded.priceRating === prev.priceRating) {
    p.priceRating = null
    if (!removedFields.includes('priceRating')) removedFields.push('priceRating')
    rules.priceRating = 'пользователь снял фильтр оценки цены'
  } else {
    p.priceRating = prev.priceRating ?? null
  }

  // 6. Город: из списка; город вне списка принимаем от модели, только если он есть в тексте
  if (facts.city) {
    p.city = facts.city
    rules.city = 'город из текста'
  } else if (input.city && !facts.excluded.city && saidCity(input.city, text)) p.city = input.city
  else p.city = facts.excluded.city && facts.excluded.city === prev.city ? null : prev.city ?? null

  // 7. Сортировка: только если просили
  const sorts = facts.sorts
  p.sort = sorts.length ? (input.sort && sorts.includes(input.sort) ? input.sort : sorts[0]) : prev.sort ?? null
  if (sorts.length) rules.sort = 'сортировка из текста'

  // При сбросе после нового поиска / новой задачи отмечаем, какие старые фильтры больше не действуют
  if (reset) {
    for (const [key, value] of Object.entries(before) as [keyof CarSearchParams, unknown][]) {
      if (key === 'limit' || isEmpty(value)) continue
      if (isEmpty(p[key]) && !removedFields.includes(key)) {
        removedFields.push(key)
        rules[key] = 'сброс старых фильтров для нового поиска'
      }
    }
  }

  return { params: p, rules, facts, removedFields }
}

const NON_MODEL_WORD = /^(?:машин\p{L}*|авто(?:мобил\p{L}*)?|samoch[oó]d\p{L}*|aut(?:a|o|ko|em)?|pojazd\p{L}*|cars?|vehicles?|van|cargo|sprz[eę]t\p{L}*|оборудован\p{L}*|miasto|miast\p{L}*|город\p{L}*|city|покаж\p{L}*|poka[zż]\p{L}*|show|find|diesel|benzyna|hybryda|kombi|sedan|suv|hatchback|minivan|dostawczy|kabriolet|coupe)$/iu
const CITY_STOPWORD = /^(?:miast\p{L}*|город\p{L}*|city|town|polsk\p{L}*|польш\p{L}*|poland|kraj\p{L}*|стран\p{L}*|country|покаж\p{L}*|poka[zż]\p{L}*|show|find|szuk\p{L}*|ищ\p{L}*|найд\p{L}*|авто\p{L}*|auto\p{L}*|машин\p{L}*|samoch\p{L}*|cars?|скид\p{L}*|obni[zż]\p{L}*|discount\p{L}*|цен\p{L}*|cen\p{L}*|price\p{L}*|год\p{L}*|rok\p{L}*|year\p{L}*|цвет\p{L}*|kolor\p{L}*|colou?r\p{L}*|кузов\p{L}*|nadwoz\p{L}*|body|топлив\p{L}*|paliw\p{L}*|fuel|короб\p{L}*|skrzyn\p{L}*|gearbox)$/iu
const LOCATION_PREP = /(?:^|[^\p{L}])(?:в|во|из|под|около|рядом\s+с|w|we|z|ze|pod|koło|kolo|w\s+okolicach|in|from|near|around)\s+([\p{L}-]{3,})/giu

/** Есть ли такая модель хотя бы у одной марки каталога (без учёта регистра). */
const isCatalogModel = (model: string) => {
  const name = model.toLowerCase()
  return Object.values(CATALOG).some((brand) => Object.keys(brand.models).some((m) => m.toLowerCase() === name))
}

const saidModel = (model: string, text: string) => {
  const clean = model.trim()
  // Числовые модели из каталога (500, 208, 308, 3, 6) уже распознаются через facts.models при наличии марки;
  // случайные числа вроде «150» («от 150 лошадей») или «2018» не могут подменять модель.
  if (clean.length < 2 || /^\d+(?:[.,]\d+)?$/.test(clean) || NON_MODEL_WORD.test(clean)) return false
  // модель должна быть в каталоге: «a hybrydy?» — это топливо, а не модель «hybrydy»
  if (!isCatalogModel(clean)) return false
  const key = soundKey(clean)
  const list = words(text).map(fold)
  // «make it diesel» не подтверждает модель «mokka»
  return phraseKeys(text).some((ph) => !(ph.size === 1 && COMMON_WORDS.has(list[ph.start])) && sameName(ph.key, key))
}
const saidCity = (city: string, text: string) => {
  const clean = city.trim()
  if (!clean || CITY_STOPWORD.test(clean)) return false
  const stem = soundKey(clean).slice(0, -1)
  if (stem.length < 3) return false
  // Неизвестный город (вне списка CITIES) принимаем только после предлога места («в Сопоте», «w Radomiu», «in Sopot»),
  // чтобы случайные глаголы/существительные («покажи», «do miasta») никогда не попадали в SQL-фильтр city.
  for (const m of text.matchAll(LOCATION_PREP)) {
    const candidate = m[1]
    if (CITY_STOPWORD.test(candidate)) continue
    if (soundKey(candidate).startsWith(stem)) return true
  }
  return false
}

/** Числа, которые точно не могут быть правдой (отрицательная цена, 1800 год). */
export function validateNumbers(p: CarSearchParams) {
  const thisYear = new Date().getFullYear()
  for (const value of [p.priceMin, p.priceMax, p.mileageMin, p.mileageMax, p.horsepowerMin, p.horsepowerMax, p.engineMin, p.engineMax]) {
    if (value != null && (value < 0 || !Number.isFinite(value))) throw new Error('Invalid numeric filter')
  }
  for (const year of [p.yearMin, p.yearMax]) {
    if (year != null && (year < 1950 || year > thisYear + 1)) throw new Error(`Year ${year} is out of range`)
  }
  if (p.yearMin != null && p.yearMax != null && p.yearMin > p.yearMax) throw new Error('yearMin cannot exceed yearMax')
  if (p.priceMin != null && p.priceMax != null && p.priceMin > p.priceMax) throw new Error('priceMin cannot exceed priceMax')
  return p
}
