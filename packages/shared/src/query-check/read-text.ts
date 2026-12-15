/**
 * Шаг 1 проверки: читаем текст пользователя и достаём из него факты —
 * марки, модели, цвет, город, число людей, числа (цена/пробег/год/мощность), сортировку.
 * Здесь ничего не меняем, только «что сказал пользователь».
 */
import { BODY_TYPES, BRAND_VALUES, CATALOG, CITIES, type BodyType, type FuelType, type Transmission } from '../catalog'
import type { CarSearchParams } from '../search'
import { fold, phraseKeys, sameName, soundKey, words } from './text-match'
import { BODY_WORDS, BRAND_ALIASES, BRAND_GROUPS, CITY_RU, COLOR_WORDS, MISSING_BRANDS, MODEL_ALIASES, NUMBER_WORDS } from './dictionaries'

/** Значения, названные с отрицанием: «не BMW», «без дизеля», «кроме красных». */
export interface ExcludedFacts {
  brands: string[]
  models: string[]
  colors: string[]
  bodyTypes: BodyType[]
  fuelTypes: FuelType[]
  transmission: Transmission | null
  city: string | null
}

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
  transmission: Transmission | null
  excluded: ExcludedFacts
  /** «для семьи», «с детьми» — без точного числа людей */
  family: boolean
  /** сколько людей/мест упомянуто */
  seats: number | null
  numbers: { field: NumberField; value: number; bound: 'min' | 'max' | 'exact' }[]
  /** «а до 30?» — граница без единиц; имеет смысл, только если раньше говорили о цене */
  bareLimit: number | null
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

  const named = new Set(brands)
  const models = new Set<string>()
  for (const [brand, spec] of Object.entries(CATALOG)) {
    for (const model of Object.keys(spec.models)) {
      const id = `${brand}/${model}`
      // «3», «500», «208» без марки — это просто числа («до 500 тысяч»)
      const short = /^\d+$/.test(model) || (model.length <= 2 && !/^x\d$/.test(model))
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

  // «BMW X5» на слух совпадает с Mazda CX-5. Если есть точное написание, созвучные модели убираем.
  const raw = new Set(codeKeys(text))
  const exact = [...models].filter((id) => raw.has(codeKey(id.split('/')[1])))
  for (const id of [...models]) {
    const [brand, model] = id.split('/')
    if (exact.includes(id) || !exact.some((e) => soundKey(e.split('/')[1]) === soundKey(model))) continue
    models.delete(id)
    if (!named.has(brand) && ![...models].some((m) => m.startsWith(`${brand}/`))) brands.delete(brand)
  }

  const folded = fold(text)
  // латинские названия — целым словом («seats», «minivan» — не марки), русские — с любым окончанием
  const missingBrands = MISSING_BRANDS.filter((name) => {
    const end = /[a-z]$/.test(name) ? '(?!\\p{L})' : ''
    return new RegExp(`(^|[^\\p{L}])${fold(name)}${end}`, 'u').test(folded)
  })
  return { brands: [...brands], models: [...models], missingBrands }
}

/** Код модели без пробелов и дефисов: «CX-5» → «cx5», русская «х5» → «x5». */
const codeKey = (s: string) => fold(s).replace(/х/g, 'x').replace(/с/g, 'c').replace(/[^\p{L}\p{N}]/gu, '')
const codeKeys = (text: string) => {
  const list = words(text)
  return list.flatMap((_, i) => [1, 2, 3].map((n) => codeKey(list.slice(i, i + n).join(''))))
}

function findColors(text: string): string[] {
  const list = words(text)
  const found = new Set<string>()
  list.forEach((word) => {
    if (findCity(word)) return // «Белосток» — это город, а не «белый»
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
  list.forEach((word) => {
    if (/^(diesel|дизел|ropniak|(?:tdi|hdi|cdi)$)/u.test(word)) found.add('diesel')
    if (/^(benzyn|бензин|petrol|gasoline)/u.test(word)) found.add('benzyna')
    if (/^(hybryd|гибрид|hybrid)/u.test(word)) found.add('hybryda')
    if (/^(elektrycz|elektryk|электромоб|электрич|электрокар|electric|(?:ev|электро)$)/u.test(word)) found.add('elektryczny')
    if (/^(lpg|газ|газу|газом|газе|gaz|gazem|gazie)$/u.test(word)) found.add('lpg')
  })
  return [...found]
}

function findTransmission(text: string): Transmission | null {
  for (const word of words(text)) {
    if (/^(полуавтомат|półautomat|semi$)/u.test(word)) return 'Semi-Automatic'
    if (/^(автомат|акпп|automat|dsg$)/u.test(word)) return 'Automatic'
    if (/^(механик|механич|мкпп|manual|ręczn|reczn)/u.test(word)) return 'Manual'
  }
  return null
}

const NEGATION = /^(не|без|кроме|убери|убрать|исключи|исключая|ни|nie|bez|oprócz|usuń|wyklucz|ani|not|no|without|except|remove|exclude|nor)$/u
/** после «убери / кроме» перечисляют несколько значений: «кроме BMW и Audi» */
const NEGATION_LIST = /^(кроме|убери|исключи|исключая|oprócz|usuń|wyklucz|except|remove|exclude)$/u
/** «не дороже», «не только», «не важно» — это не исключение значения */
const NOT_EXCLUSION = /^(только|просто|важ|дорож|дешевл|старш|новее|моложе|больше|меньше|более|менее|выше|ниже|позже|раньше|ограничен|лимит|разниц|знаю|могу|tylko|ważn|droż|tańsz|starsz|nowsz|młodsz|więcej|mniej|później|wcześniej|wiem|mogę|ma$|limit|ogranicz|znaczeni|only|more|less|older|newer|over|under|later|matter|important)/u
const FILLER = /^(хочу|хотел|хотела|нужен|нужна|нужно|нужны|надо|люблю|нравится|нравятся|в|во|на|с|со|из|фильтр|фильтра|по|марку|марки|цвет|chcę|lubię|potrzebuję|w|we|z|ze|na|filtr|filtra|markę|the|a|an|any|in|with|want|like|from|filter|for)$/u

/** Делит текст на сказанное утвердительно и сказанное с отрицанием. */
export function splitNegated(text: string): { positive: string; negative: string } {
  const tokens = text.split(/(\s+|[,;.!?()]+(?=\s|$))/u).filter(Boolean)
  const bare = (t: string) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  const positive: string[] = []
  const negative: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const word = bare(tokens[i])
    const phrase: string[] = []
    let end = i
    if (NEGATION.test(word)) {
      let skipped = 0
      for (let j = i + 1; j < tokens.length; j++) {
        if (/^\s+$/u.test(tokens[j])) continue
        const next = bare(tokens[j])
        if (!next) break // знак препинания заканчивает фразу
        if (!phrase.length) {
          if (NOT_EXCLUSION.test(next)) break
          if (FILLER.test(next) && skipped++ < 3) continue
          phrase.push(tokens[j])
          end = j
          if (!NEGATION_LIST.test(word)) break
        } else if (/^(и|или|i|lub|and|or)$/u.test(next)) {
          const k = tokens.findIndex((t, n) => n > j && !/^\s+$/u.test(t))
          if (k < 0 || !bare(tokens[k])) break
          phrase.push(tokens[k])
          end = j = k
        } else break
      }
    }
    if (phrase.length) {
      negative.push(...phrase)
      positive.push(' ')
      i = end
    } else positive.push(tokens[i])
  }
  return { positive: positive.join(''), negative: negative.join(' ') }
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
  const re = /(\d{1,3}(?:[ .,]\d{3})+|\d+(?:[.,]\d+)?)\s*(тыс\p{L}*\.?|tys\p{L}*\.?|[kк](?![\p{L}\p{N}])|thousand)?\s*(zł|zl\b|pln|злот\p{L}*|złot\p{L}*|км|km|л\.?\s?с\.?|hp\b|koni|кс\b|год\p{L}*|г\.|rok\p{L}*|r\.|лет(?!\p{L})|lat(?!\p{L})|year)?/giu
  for (const m of t.matchAll(re)) {
    const raw = m[1]
    let value = /^\d{1,3}(?:[ .,]\d{3})+$/.test(raw) ? Number(raw.replace(/[ .,]/g, '')) : Number(raw.replace(',', '.'))
    if (m[2]) value *= 1000
    const unit = m[3] ?? ''
    const start = m.index ?? 0
    // что написано прямо перед числом: «до», «od», «не старше»…
    const before = t.slice(Math.max(0, start - 30), start).trim()

    // возраст: «не старше 5 лет», «do 5 lat», «under 5 years» → год выпуска не раньше
    if (value <= 40 && !m[2] && /^(лет|lat|год|rok|year)/u.test(unit)) {
      if (/(?:до|не старше|do|max\p{L}*|maks\p{L}*|не больше|nie starsz\p{L}*(?:\s+niż)?|under|up to|less than|no[t]? older than)[\s:]*$/u.test(before)) {
        out.push({ field: 'year', value: new Date().getFullYear() - value, bound: 'min' })
      }
      continue
    }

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
    // «не дороже», «nie starsze niż» переворачивают сравнение, поэтому отрицание смотрим отдельно
    const than = String.raw`(?:\s+(?:чем|niż|than|od))?[\s:]*$`
    const not = new RegExp(`(?<!\\p{L})(?:не|nie|not|no)\\s+\\p{L}+${than}`, 'u').test(before)
    const ends = (list: string) => new RegExp(`(?<!\\p{L})(?:${list})${than}`, 'u').test(before)
    if (ends(String.raw`до|do|under|below|poniżej|max\p{L}*|maks\p{L}*|up to|less|fewer|меньше|менее|ниже|дешевле|tańsz\p{L}*|taniej|cheaper|mniej|бюджет|budżet|budget|раньше|before|старше|starsz\p{L}*|older`)) bound = not ? 'min' : 'max'
    else if (ends(String.raw`от|od|from|over|above|powyżej|min\p{L}*|после|after|больше|более|выше|more|więcej|дороже|droższ\p{L}*|drożej|новее|моложе|nowsz\p{L}*|młodsz\p{L}*|newer|since|at least|co najmniej`)) bound = not ? 'max' : 'min'
    if (field === 'year' && /^\s*(?:год\p{L}*|roku|r\.)?\s*(or newer|и новее|lub nowsz|i nowsz|и моложе)/u.test(t.slice(start + raw.length))) bound = 'min'
    if (field === 'year' && (value < 1950 || value > new Date().getFullYear() + 1)) continue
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
  // «дешевле 30 тысяч» — это граница цены, а не сортировка
  const noBounds = text.replace(/(?:дешевле|tańsz\p{L}*(?:\s+niż)?|taniej\s+niż|cheaper\s+than)\s+\d/giu, '')
  if (/najtańsz|tani|tańsz|дешев|дешёв|cheap|budżetow|недорог/i.test(noBounds)) sorts.push('price_asc')
  if (/najdroż|самые дорог|most expensive|(?<!не)дорогие/i.test(text)) sorts.push('price_desc')
  if (/najmniejsz\p{L}* przebieg|минимальн\p{L}* пробег|lowest mileage|наименьш\p{L}* пробег/iu.test(text)) sorts.push('mileage_asc')
  if (/najnowsz|новейш|newest|ostatni|последн|свеж|latest|nowe ogłosz/i.test(text)) sorts.push('newest', 'year_desc')
  return sorts
}

function findBareLimit(text: string): number | null {
  const m = text.toLowerCase().match(/(?<!\p{L})(?:до|do|under|up to)\s+(\d{1,3})\s*[?!.]*$/u)
  return m && Number(m[1]) >= 5 ? Number(m[1]) : null
}

export function readTextFacts(text: string, fuzzy = true): TextFacts {
  const { positive, negative } = splitNegated(text)
  const { brands, models, missingBrands } = findBrandsAndModels(positive, fuzzy)
  const not = findBrandsAndModels(negative, fuzzy)
  return {
    brands, models, missingBrands,
    colors: findColors(positive),
    city: findCity(positive),
    bodyTypes: findBodyTypes(positive),
    fuelTypes: findFuelTypes(positive),
    transmission: findTransmission(positive),
    excluded: {
      // «не Golf» исключает модель, а не всю марку
      brands: not.models.length ? [] : not.brands,
      models: not.models,
      colors: findColors(negative),
      bodyTypes: findBodyTypes(negative),
      fuelTypes: findFuelTypes(negative),
      transmission: findTransmission(negative),
      city: findCity(negative),
    },
    family: isFamily(positive),
    seats: findSeats(text),
    numbers: findNumbers(text),
    bareLimit: findBareLimit(text),
    sorts: findSorts(text),
  }
}
