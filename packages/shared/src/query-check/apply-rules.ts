/**
 * Шаг 2 проверки: сверяем параметры от модели с фактами из текста.
 *
 * Модель хорошо понимает смысл вопроса, но иногда:
 *  - добавляет то, чего пользователь не говорил (марку, город, сортировку);
 *  - путает поля (пробег «до 100 тыс. км» кладёт в цену);
 *  - выбирает невозможный кузов («семья из семи» → кабриолет)
 *    или слишком узкий («BMW для семьи» → только минивэн).
 * Каждое правило описывает тип ошибки, а не конкретную фразу.
 * Функция чистая (без БД и сети), поэтому её легко проверить тестами.
 */
import type { CarSearchParams } from '../search'
import { phraseKeys, sameName, soundKey } from './text-match'
import { FAMILY_BODIES, MAX_SEATS } from './dictionaries'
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
  /**
   * Текст предыдущих сообщений (и пользователя, и ассистента).
   * Фильтр, которого нет ни в новом сообщении, ни раньше в разговоре, модель придумала сама.
   * Нужен для уточнений: на «давай» модель повторяет то, что предложил ассистент, — это не выдумка.
   */
  earlier?: string
  /** выключить нормализацию (сленг, опечатки) — для сравнения в отчёте */
  fuzzy?: boolean
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Явная просьба удалить ограничение цены из предыдущего поиска. */
export const isPriceFilterRemoval = (text: string) =>
  /(?:убери|убрать|сними|снять|без|usuń|usun|bez|remove|without).*(?:цен\p{L}*|бюджет\p{L}*|cen\p{L}*|price|budget)/iu.test(text)

export function applyQueryRules(input: CarSearchParams, text: string, opts: RuleOptions = {}): CheckedSearch {
  const p: CarSearchParams = { ...input }
  const changes: RuleChange[] = []
  const set = <K extends keyof CarSearchParams>(field: K, value: CarSearchParams[K], rule: string) => {
    if (same(p[field], value)) return
    changes.push({ field, from: p[field] ?? null, to: value ?? null, rule })
    p[field] = value
  }
  const fuzzy = opts.fuzzy ?? true
  const facts = readTextFacts(text, fuzzy)
  const removePrice = isPriceFilterRemoval(text)
  // что говорилось раньше в разговоре; для первого сообщения — пусто
  const before = readTextFacts(opts.earlier ?? '', fuzzy)
  const said = (list: string[], value: string) => list.includes(value)

  // 1. Марка и модель: названные в тексте важнее догадки модели
  if (facts.brands.length) {
    set('brands', facts.brands as CarSearchParams['brands'], 'марка из текста')
  } else if (p.brands?.length && !p.brands.every((b) => said(before.brands, b))) {
    set('brands', null, 'марку никто не называл')
  } else if (!p.brands?.length && before.brands.length && !/(любые марки|все марки|any brands|dowolne marki)/i.test(text)) {
    set('brands', before.brands as CarSearchParams['brands'], 'марка из предыдущего запроса')
  }
  const textModels = facts.models.map((id) => id.split('/')[1])
  const modelSaid = (model: string, f: typeof facts, source: string) =>
    f.models.some((id) => soundKey(id.split('/')[1]) === soundKey(model)) ||
    phraseKeys(source).some((ph) => sameName(ph.key, soundKey(model)))
  if (textModels.length === 1) {
    if (!p.model || soundKey(p.model) !== soundKey(textModels[0])) set('model', textModels[0], 'модель из текста')
  } else if (p.model && !modelSaid(p.model, facts, text) && !modelSaid(p.model, before, opts.earlier ?? '')) {
    set('model', null, 'модель никто не называл')
  }
  // Малая модель иногда пишет название марки ещё и в поле model.
  // Такой фильтр исключает все автомобили этой марки из поиска.
  if (p.model && facts.brands.some((brand) => soundKey(brand) === soundKey(p.model!))) {
    set('model', null, 'марка не является моделью')
  }

  // 2. Цвет: только если назван
  if (facts.colors.length) set('colors', facts.colors as CarSearchParams['colors'], 'цвет из текста')
  else if (p.colors?.length && !p.colors.every((c) => said(before.colors, c))) set('colors', null, 'цвет никто не называл')

  // 3. Кузов. Порядок важен: явное слово → число людей → сказанное раньше → «для семьи» → выдумка
  const seats = facts.seats ?? before.seats
  if (facts.bodyTypes.length) {
    set('bodyTypes', facts.bodyTypes, 'кузов из текста')
  } else if (seats && seats > 5) {
    // убираем кузова, где столько мест не бывает
    const fits = (p.bodyTypes ?? []).filter((b) => MAX_SEATS[b] >= seats && b !== 'dostawczy')
    set('bodyTypes', fits.length ? fits : ['minivan'], `${seats} человек: кузов должен вмещать столько мест`)
  } else if (p.bodyTypes?.length && p.bodyTypes.every((b) => said(before.bodyTypes, b))) {
    // кузов назвали раньше (или ассистент предложил, а пользователь согласился) — оставляем
  } else if (/^\s*(давай(те)?|да|tak|yes|ok|okay|покажи|pokaż)[\s.!?,]*$/i.test(text) && before.bodyTypes.length === 1) {
    set('bodyTypes', before.bodyTypes, 'подтверждённое предложение ассистента')
  } else if (facts.family || before.family) {
    // «BMW для семьи» — это не обязательно минивэн: подходят универсал, кроссовер и минивэн
    set('bodyTypes', FAMILY_BODIES, 'для семьи подходят kombi, suv и minivan')
  } else if (p.bodyTypes?.length) {
    set('bodyTypes', null, 'кузов никто не называл')
  }

  // Явно названный тип топлива важнее догадки модели.
  if (facts.fuelTypes.length) set('fuelTypes', facts.fuelTypes, 'топливо из текста')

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
      continue
    }
    const mentioned = [...facts.numbers, ...before.numbers].some((n) =>
      n.value === value && (fieldOf[n.field] as readonly (string | null)[]).includes(key),
    )
    if (!mentioned) {
      set(key, null, `число ${value} никто не называл`)
    }
  }
  if (removePrice) {
    set('priceMin', null, 'пользователь убрал фильтр цены')
    set('priceMax', null, 'пользователь убрал фильтр цены')
  }
  // При уточнении малая модель может забыть ранее указанный бюджет или пробег.
  // Последнее значение из истории восстанавливаем, если пользователь не назвал новое.
  for (const n of [...before.numbers].reverse()) {
    if (removePrice && n.field === 'price') continue
    if (facts.numbers.some((current) => current.field === n.field)) continue
    const [minKey, maxKey] = fieldOf[n.field]
    const key = n.bound === 'min' ? minKey : n.bound === 'max' ? maxKey : n.field === 'year' ? minKey : null
    if (key && p[key] == null) set(key, n.value, `${n.field} из предыдущего запроса`)
  }

  // 5. Город
  if (facts.city) set('city', facts.city, 'город из текста')
  else if (p.city && p.city !== before.city) set('city', null, 'город никто не называл')

  // 6. Сортировка: по умолчанию «новее по году»; другую — только если просили
  if (p.sort && !facts.sorts.includes(p.sort) && !before.sorts.includes(p.sort)) set('sort', null, 'сортировку не просили')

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
