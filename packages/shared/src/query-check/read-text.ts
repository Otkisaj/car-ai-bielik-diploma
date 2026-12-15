/**
 * Шаг 1 проверки: читаем текст пользователя и достаём из него факты —
 * марки, модели, цвет, город, число людей, числа (цена/пробег/год/мощность), сортировку.
 * Здесь ничего не меняем, только «что сказал пользователь».
 */
import { BODY_TYPES, BRAND_VALUES, CATALOG, CITIES, type BodyType, type FuelType } from '../catalog'
import type { CarSearchParams } from '../search'
import { fold, phraseKeys, sameName, soundKey, words } from './text-match'
import { BODY_WORDS, BRAND_ALIASES, BRAND_GROUPS, CITY_RU, COLOR_WORDS, MISSING_BRANDS, MODEL_ALIASES, NUMBER_WORDS } from './dictionaries'

export interface TextFacts {
  brands: string[]
  /** найденные модели в виде "brand/model" */
  models: string[]
  missingBrands: string[]
  colors: string[]
  city: string | null
  /** кузова, названные словами («универсал», «kombi») */
  bodyTypes: BodyType[]
  fuelTypes: FuelType[]
  /** «для семьи», «с детьми» — без точного числа людей */
  family: boolean
  /** сколько людей/мест упомянуто */
  seats: number | null
  numbers: { field: NumberField; value: number; bound: 'min' | 'max' | 'exact' }[]
  sorts: NonNullable<CarSearchParams['sort']>[]
}

export type NumberField = 'price' | 'mileage' | 'year' | 'horsepower'

/** Ищем марки и модели. fuzzy=false — старый способ (точное слово), нужен для сравнения. */
export function findBrandsAndModels(text: string, fuzzy = true) {
  const phrases = phraseKeys(text)
  const rawWords = words(text).map(fold)
  const has = (name: string) => {
    // короткие («vw», «киа», «бмв») сравниваем как есть: ключ «vw» → «v» совпал бы с предлогом «в»
    if (name.length <= 3) return rawWords.includes(fold(name))
    const key = soundKey(name)
    return phrases.some((p) => sameName(p.key, key, fuzzy && p.size === 1))
  }

  const brands = new Set<string>()
  for (const brand of BRAND_VALUES) {
    const names = [brand, CATALOG[brand]?.label ?? brand, ...(fuzzy ? BRAND_ALIASES[brand] ?? [] : [])]
    // "man" — это и марка, и английское слово; без модели (TGE) не считаем
    if (brand === 'man') continue
    if (names.some(has)) brands.add(brand)
  }
  if (fuzzy) {
    for (const group of BRAND_GROUPS) if (group.words.test(text)) group.brands.forEach((b) => brands.add(b))
  }

  const models = new Set<string>()
  for (const [brand, spec] of Object.entries(CATALOG)) {
    for (const model of Object.keys(spec.models)) {
      const id = `${brand}/${model}`
      // «3», «500», «208» без марки — это просто числа («до 500 тысяч»)
      const short = /^\d+$/.test(model) || model.length <= 2
      if (short && !brands.has(brand)) continue
      const names = [model, ...(fuzzy ? MODEL_ALIASES[id] ?? [] : [])]
      // однословные длинные названия ищем «на слух»; «model y», «seria 3» — только точно,
      // иначе «model 3» похоже на «model y»
      const found = names.some((name) => {
        const key = soundKey(name)
        return phrases.some((p) => sameName(p.key, key, fuzzy && p.size === 1 && key.length >= 4 && !name.includes(' ')))
      })
      if (found) {
        models.add(id)
        brands.add(brand)
      }
    }
  }

  const folded = fold(text)
  // латинские названия — целым словом («seats», «minivan» — не марки), русские — с любым окончанием
  const missingBrands = MISSING_BRANDS.filter((name) => {
    const end = /[a-z]$/.test(name) ? '(?!\\p{L})' : ''
    return new RegExp(`(^|[^\\p{L}])${fold(name)}${end}`, 'u').test(folded)
  })
  return { brands: [...brands], models: [...models], missingBrands }
}

function findColors(text: string): string[] {
  const list = words(text)
  const found = new Set<string>()
  list.forEach((word, i) => {
    if (findCity(word)) return // «Белосток» — это город, а не «белый»
    if (['не', 'nie', 'not', 'без', 'bez'].includes(list[i - 1] ?? '')) return // «не красный»
    for (const c of COLOR_WORDS) {
      if (c.exact?.includes(word) || c.prefixes.some((p) => word.startsWith(p))) found.add(c.color)
    }
  })
  return [...found]
}

function findCity(text: string): string | null {
  for (const word of words(text)) {
    const w = fold(word)
    for (const city of CITIES) {
      const stem = fold(city).replace(/[aeiouy]$/, '')
      const stems = [stem, ...(CITY_RU[city] ?? []).map(fold)]
      if (stems.some((s) => w.startsWith(s) && w.length - s.length <= 4)) return city
    }
  }
  return null
}

function findBodyTypes(text: string): BodyType[] {
  const t = text.toLowerCase()
  return BODY_TYPES.filter((body) =>
    BODY_WORDS[body].some((word) => new RegExp(`(?<!\\p{L})${word}`, 'u').test(t)),
  )
}

function findFuelTypes(text: string): FuelType[] {
  const list = words(text)
  const found = new Set<FuelType>()
  list.forEach((word, i) => {
    if (['не', 'без', 'nie', 'bez', 'not', 'no'].includes(list[i - 1] ?? '')) return
    if (/^(diesel|дизел)/u.test(word)) found.add('diesel')
    if (/^(benzyn|бензин|petrol|gasoline)/u.test(word)) found.add('benzyna')
    if (/^(hybryd|гибрид|hybrid)/u.test(word)) found.add('hybryda')
    if (/^(elektry|электр|electric)/u.test(word)) found.add('elektryczny')
    if (word === 'lpg') found.add('lpg')
  })
  return [...found]
}

function isFamily(text: string) {
  return /(?<!\p{L})(семь[яиюе]|семейн|rodzin|family|дет[иеь]|ребен|ребён|dzieci|dzieck|kids|children)/iu.test(text)
}

/** «семья из семи», «7 мест», «na 7 osób», «seven-seater», «с пятью детьми». */
function findSeats(text: string): number | null {
  const t = text.toLowerCase()
  const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBER_WORDS[s] ?? null)
  const n = String.raw`(\d+|[\p{L}]+)`

  const compound = t.match(/(\d+|сем|пят|шест|восьм|siedm|pięci|sześci|ośmi|seven|five|six|eight)[\s-]*(?:местн|osobow|seater|miejscow)/u)
  if (compound) {
    const stem: Record<string, number> = { сем: 7, пят: 5, шест: 6, восьм: 8, siedm: 7, pięci: 5, sześci: 6, ośmi: 8, seven: 7, five: 5, six: 6, eight: 8 }
    return /^\d+$/.test(compound[1]) ? Number(compound[1]) : stem[compound[1]]
  }
  const people = t.match(new RegExp(`${n}\\s+(?:человек|чел|мест|пассажир|os[oó]b|miejsc|pasażer|people|persons?|seats|passengers)`, 'u'))
  if (people && num(people[1])) return num(people[1])
  // сначала дети: «rodzina z pięciorgiem dzieci» — это 5 детей + 2 взрослых, а не семья из пяти
  const kids = t.match(new RegExp(`${n}\\s+(?:детьми|детей|дети|ребенком|dzieci|dzieckiem|kids|children)`, 'u'))
  if (kids && num(kids[1])) return num(kids[1])! + 2 // двое взрослых + дети
  const family = t.match(new RegExp(`(?:семья|семьи|семью|rodzin\\p{L}*|family)\\s+(?:из|z|of)\\s+${n}`, 'u'))
  if (family && num(family[1])) return num(family[1])
  return null
}

/** Числа с единицами: цена, пробег, год, мощность. */
function findNumbers(text: string): TextFacts['numbers'] {
  const out: TextFacts['numbers'] = []
  const t = text.toLowerCase().replace(/\u00a0/g, ' ') // неразрывный пробел (40 000 из Worda) → обычный
  // число + (тыс.) + единица; слово перед числом подсказывает «до» или «от»
  const re = /(\d{1,3}(?:[ .,]\d{3})+|\d+(?:[.,]\d+)?)\s*(тыс\p{L}*\.?|tys\p{L}*\.?|k\b|thousand)?\s*(zł|zl\b|pln|злот\p{L}*|złot\p{L}*|км|km|л\.?\s?с\.?|hp\b|koni|кс\b|год\p{L}*|г\.|rok\p{L}*|r\.|year)?/giu
  for (const m of t.matchAll(re)) {
    const raw = m[1]
    let value = /^\d{1,3}(?:[ .,]\d{3})+$/.test(raw) ? Number(raw.replace(/[ .,]/g, '')) : Number(raw.replace(',', '.'))
    if (m[2]) value *= 1000
    const unit = m[3] ?? ''
    const start = m.index ?? 0
    // что написано прямо перед числом: «до», «od», «не старше»…
    const before = t.slice(Math.max(0, start - 30), start).trim()

    let field: NumberField | null = null
    if (/zł|zl|pln|злот|złot/.test(unit)) field = 'price'
    else if (/л\.?\s?с|hp|koni|кс/.test(unit)) field = 'horsepower'
    else if (/км|km/.test(unit)) {
      // польское «KM» после небольшого числа — это лошадиные силы («115 KM»)
      field = value < 1000 && !/пробег|przebieg|mileage/.test(before) ? 'horsepower' : 'mileage'
    } else if (/год|г\.|rok|r\.|year/.test(unit)) field = 'year'
    else if (/(пробег|przebieg|mileage)\p{L}*\s*(до|do|up to|under)?$/u.test(before)) field = 'mileage'
    else if (!m[2] && value >= 1950 && value <= 2035 && Number.isInteger(value)) field = 'year'
    else if (/(мощн\p{L}*|moc\p{L}*|power)\s*(от|od|from)?$/u.test(before)) field = 'horsepower'
    else if (m[2] || value >= 1000) field = 'price'
    if (!field) continue

    let bound: 'min' | 'max' | 'exact' = 'exact'
    if (/(до|do|under|below|poniżej|max\p{L}*|maks\p{L}*|дороже|drożej|droższ\p{L}* niż|up to|less than|не больше|nie więcej niż|бюджет|budżet|budget)[\s:]*$/u.test(before)) bound = 'max'
    if (/(от|od|from|over|above|powyżej|min\p{L}*|после|after|newer than|не старше|starsz\p{L}* niż|at least|не ниже|не меньше|co najmniej)[\s:]*$/u.test(before)) bound = 'min'
    if (field === 'year' && /^\s*(?:год\p{L}*|roku|r\.)?\s*(or newer|и новее|lub nowsz|i nowsz|и моложе)/u.test(t.slice(start + raw.length))) bound = 'min'
    out.push({ field, value, bound })
  }

  // диапазон «от 20 до 40 тыс» — «тыс» относится к обоим числам
  const range = t.match(/(?:от|od|from|between|między|между)\s*(\d+)\s*(?:до|do|to|and|а|i)\s*(\d+)\s*(тыс|tys|k\b|thousand)/u)
  if (range) {
    const min = Number(range[1]) * 1000
    const max = Number(range[2]) * 1000
    const minIdx = out.findIndex((n) => n.value === Number(range[1]))
    if (minIdx >= 0) out.splice(minIdx, 1)
    if (!out.some((n) => n.field === 'price' && n.value === min)) out.push({ field: 'price', value: min, bound: 'min' })
    const maxItem = out.find((n) => n.value === max)
    if (maxItem) { maxItem.field = 'price'; maxItem.bound = 'max' }
  }
  return out
}

function findSorts(text: string): TextFacts['sorts'] {
  const sorts: TextFacts['sorts'] = []
  if (/najtańsz|tani|дешев|дешёв|cheap|budżetow|недорог/i.test(text)) sorts.push('price_asc')
  if (/najdroż|самые дорог|most expensive|дорогие/i.test(text)) sorts.push('price_desc')
  if (/najmniejsz\p{L}* przebieg|минимальн\p{L}* пробег|lowest mileage|наименьш\p{L}* пробег/iu.test(text)) sorts.push('mileage_asc')
  if (/najnowsz|новейш|newest|ostatni|последн|свеж|latest|nowe ogłosz/i.test(text)) sorts.push('newest', 'year_desc')
  return sorts
}

export function readTextFacts(text: string, fuzzy = true): TextFacts {
  const { brands, models, missingBrands } = findBrandsAndModels(text, fuzzy)
  return {
    brands, models, missingBrands,
    colors: findColors(text),
    city: findCity(text),
    bodyTypes: findBodyTypes(text),
    fuelTypes: findFuelTypes(text),
    family: isFamily(text),
    seats: findSeats(text),
    numbers: findNumbers(text),
    sorts: findSorts(text),
  }
}
