/**
 * Шаг 1 проверки: читаем текст пользователя и достаём из него факты —
 * марки, модели, цвет, город, число людей, числа (цена/пробег/год/мощность), сортировку.
 * Здесь ничего не меняем, только «что сказал пользователь».
 */
import { BODY_TYPES, BRAND_VALUES, CATALOG, CITIES, type BodyType, type FuelType, type Transmission } from '../catalog'
import type { PriceRating } from '../car'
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
  priceDropped: boolean
  priceRating: PriceRating | null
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
  /** «для перевозки оборудования / груза», «do przewożenia sprzętu» */
  cargo: boolean
  /** «для города», «маленькое авто», «do miasta», «city car» */
  cityCar: boolean
  /** «на скидках», «подешевевшие», «po obniżce», «price dropped» */
  priceDropped: boolean
  /** «выше рынка» (high), «ниже рынка / хорошая цена» (good), «справедливая цена» (fair) */
  priceRating: PriceRating | null
  /** сколько людей/мест упомянуто */
  seats: number | null
  numbers: { field: NumberField; value: number; bound: 'min' | 'max' | 'exact' }[]
  /** «а до 30?» — граница без единиц; имеет смысл, только если раньше говорили о цене */
  bareLimit: number | null
  /** «pomiędzy 50 a 90» — диапазон без единиц: цена в тысячах, только если раньше говорили о цене, иначе уточняем */
  bareRange: { min: number; max: number } | null
  /** объём двигателя в cm³: «3.0 бензин», «до 1.6», «2 литра» */
  engine: { min: number | null; max: number | null } | null
  sorts: NonNullable<CarSearchParams['sort']>[]
}

export type NumberField = 'price' | 'mileage' | 'year' | 'horsepower'

/** Обычные слова, которые на слух похожи на модели: «make it diesel» — не Opel Mokka. */
export const COMMON_WORDS = new Set(['make', 'made', 'like'])

/** Ищем марки и модели. fuzzy=false — старый способ (точное слово), нужен для сравнения. */
/** «business class», «klasa biznes», «бизнес-класс» — это уровень машины, а не Mercedes klasa C */
const BUSINESS_CLASS = /(?:business|biznes\p{L}*|бизнес)[\s-]*(?:class|klas\p{L}*|класс\p{L}*)|klas\p{L}*\s+(?:biznes|premium)\p{L}*|(?:premium|премиум)[\s-]*(?:class|klas\p{L}*|класс\p{L}*)/giu

export function findBrandsAndModels(text: string, fuzzy = true) {
  text = text.replace(BUSINESS_CLASS, ' ')
  // «C klasa», «klasy C» → «klasa c»: иначе на слух «c klasa» совпадает с «klasa a» (c→k, двойные буквы схлопываются)
  text = text
    .replace(/(?<!\p{L})klas\p{L}*\s+([acegsv])(?!\p{L})/giu, 'klasa $1')
    .replace(/(?<!\p{L})([cegsv]|a-)\s*-?\s*klas\p{L}*(?!\p{L})/giu, (_: string, letter: string) => `klasa ${letter[0]}`)
  const phrases = phraseKeys(text)
  const rawWords = words(text).map(fold)
  const has = (name: string, allowShortTypo = true) => {
    // короткие («vw», «киа», «бмв») сравниваем как есть: ключ «vw» → «v» совпал бы с предлогом «в»
    if (name.length <= 3) return rawWords.includes(fold(name))
    const key = soundKey(name)
    return phrases.some((p) => sameName(p.key, key, fuzzy && p.size === 1, allowShortTypo))
  }

  const brands = new Set<string>()
  for (const brand of BRAND_VALUES) {
    // "man" — это и марка, и английское слово; без модели (TGE) не считаем
    if (brand === 'man') continue
    const canonical = [brand, CATALOG[brand]?.label ?? brand]
    const aliases = fuzzy ? BRAND_ALIASES[brand] ?? [] : []
    // Короткие сленговые алиасы («бэшка») не матчим по 1-буквенной опечатке, иначе «ешка»/«цешка» дают BMW
    if (canonical.some((n) => has(n, true)) || aliases.some((n) => has(n, false))) brands.add(brand)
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
      // иначе «model 3» похоже на «model y»; короткие 5-буквенные модели и сленговые алиасы («ешка»/«цешка»)
      // не ищем по 1-буквенной опечатке
      const aliases = new Set(fuzzy ? MODEL_ALIASES[id] ?? [] : [])
      const found = names.some((name) => {
        const key = soundKey(name)
        const allowShortTypo = brands.has(brand) && !aliases.has(name)
        // «klasa a» из двух слов должно совпасть двумя словами: ключ «klasaa» → «klasa» равен одному слову «klasa»
        const wordsInName = name.split(/[\s-]+/).length
        return phrases.some((p) => p.size >= wordsInName && !(p.size === 1 && COMMON_WORDS.has(rawWords[p.start])) && sameName(p.key, key, fuzzy && p.size === 1 && key.length >= 4 && !name.includes(' '), allowShortTypo))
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
    // опечатки и сленг: «dizel», «w dizlu», «disel», «na ropę», «solarka»
    if (/^(diesel|diesl|dizel|dizl|disel|дизел|ropniak|solark|соляр|(?:rop[aęey]|ropie|tdi|hdi|cdi)$)/u.test(word)) found.add('diesel')
    if (/^(benzyn|бензин|petrol|gasoline)/u.test(word)) found.add('benzyna')
    if (/^(hybryd|гибрид|hybrid)/u.test(word)) found.add('hybryda')
    if (/^(elektrycz|elektryk|электромоб|электрич|электрокар|electric|(?:ev|электро)$)/u.test(word)) found.add('elektryczny')
    if (/^(lpg|газ|газа|газу|газом|газе|gaz|gazu|gazem|gazie)$/u.test(word)) found.add('lpg')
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

const NEGATION = /^(не|без|кроме|убери|убрать|исключи|исключая|ни|забей|забудь|nie|bez|oprócz|usuń|wyklucz|ani|zapomnij|not|no|without|except|remove|exclude|nor|forget)$/u
/** после «убери / кроме» перечисляют несколько значений: «кроме BMW и Audi» */
const NEGATION_LIST = /^(кроме|убери|исключи|исключая|забей|забудь|oprócz|usuń|wyklucz|zapomnij|except|remove|exclude|forget)$/u
/** «не дороже», «не только», «не важно» — это не исключение значения */
const NOT_EXCLUSION = /^(только|просто|важ|дорож|дешевл|старш|новее|моложе|больше|меньше|более|менее|выше|ниже|позже|раньше|ограничен|лимит|разниц|знаю|могу|tylko|ważn|droż|tańsz|starsz|nowsz|młodsz|więcej|mniej|później|wcześniej|wiem|mogę|ma$|limit|ogranicz|znaczeni|only|more|less|older|newer|over|under|later|matter|important)/u
const FILLER = /^(хочу|хотел|хотела|нужен|нужна|нужно|нужны|надо|люблю|нравится|нравятся|в|во|на|о|об|про|с|со|из|фильтр|фильтра|по|марку|марки|марке|цвет|цвета|цветом|кузов|кузова|топливо|топлива|chcę|lubię|potrzebuję|w|we|z|ze|na|o|filtr|filtra|markę|marki|kolor|koloru|kolorze|nadwozia|paliwa|the|a|an|any|in|with|want|like|from|about|filter|for|colou?r|fuel|body)$/u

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
          if (NOT_EXCLUSION.test(next) || /^(и|или|i|lub|and|or)$/u.test(next)) break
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

function isCargoPurpose(text: string) {
  return /(?<!\p{L})(?:(?:для\s+)?перевоз\p{L}*|возить\s+(?:оборудован|груз|инструмент|товар|вещ)|оборудован|стройматериал|do\s+przewo[zż]\p{L}*|przewo[zż]eni\p{L}*|przew[oó]z|sprzęt|towar\p{L}*|ładun\p{L}*|narzędzi|carry\p{L}*\s+(?:equipment|gear|cargo|tools|goods)|haul\p{L}*\s+(?:equipment|gear|cargo|tools|goods)|transport\p{L}*\s+(?:equipment|gear|cargo|tools|goods)|for\s+(?:equipment|cargo|tools|hauling|deliveries))/iu.test(text)
}

function isCityCar(text: string) {
  return /(?<!\p{L})(?:(?:для|по)\s+город[аеу]?|в\s+город(?!\p{L})|в\s+городе(?=\s*(?:$|[,.!?;]))|(?:маленьк|небольш)\p{L}*\s+тачк|маленьк(?:ая|ую)(?!\s+(?:цен|скидк|разниц))|^\s*(?:город|miasto|city)\s*[.!]?\s*$|городск\p{L}*|маленьк\p{L}*\s+(?:машин|авто)|компактн\p{L}*|do\s+miasta|miejsk\p{L}*|mał\p{L}*\s+(?:aut|samoch)|city\s+car|city\s+driving|driving\s+in\s+(?:the\s+)?city|for\s+(?:the\s+)?city|po\s+mie[śs]cie|small\s+car|compact\s+car)/iu.test(text)
}

function isPriceDropped(text: string) {
  return /(?<!\p{L})(?:скид(?:к|ок)\p{L}*|скидоч\p{L}*|подешевевш\p{L}*|подешевел\p{L}*|снижен\p{L}*\s+цен\p{L}*|со\s+сниж\p{L}*\s+цен\p{L}*|цен\p{L}*\s+снижен\p{L}*|уцен[её]н\p{L}*|акци[яию]|распродаж\p{L}*|obni[zż][kc]\p{L}*|obni[zż]on\p{L}*\s+cen\p{L}*|cen\p{L}*\s+obni[zż]on\p{L}*|przecen\p{L}*|rabat\p{L}*|promocj\p{L}*|staniał\p{L}*|price\s+drop\p{L}*|dropped\s+price|reduced\s+price|price\s+reduc\p{L}*|discount\p{L}*|on\s+sale|marked\s+down|lowered\s+price)/iu.test(text)
}

function findPriceRating(text: string): PriceRating | null {
  if (/(?<!\p{L})(?:powyżej\s+rynk\p{L}*|ponad\s+rynk\p{L}*|droż(?:ej|sz\p{L}*)\s+(?:niż|od)\s+rynk\p{L}*|zawyżon\p{L}*\s+cen\p{L}*|выше\s+рынк\p{L}*|дороже\s+рынк\p{L}*|завышен\p{L}*\s+цен\p{L}*|above\s+(?:the\s+)?market|overpriced)/iu.test(text)) {
    return 'high'
  }
  if (/(?<!\p{L})(?:poniżej\s+rynk\p{L}*|taniej\s+(?:niż|od)\s+rynk\p{L}*|dobr(?:a|ą|ej)\s+cen(?:a|ą|ę|y)|ниже\s+рынк\p{L}*|дешевле\s+рынк\p{L}*|хорош(?:ая|ей|ую)\s+цен\p{L}*|выгодн(?:ая|ой|ую)\s+цен\p{L}*|below\s+(?:the\s+)?market|good\s+price)/iu.test(text)) {
    return 'good'
  }
  if (/(?<!\p{L})(?:uczciw(?:a|ą|ej)\s+cen(?:a|ą|ę|y)|cen(?:a|ą|ę|y)\s+rynkow\p{L}*|справедлив(?:ая|ой|ую)\s+цен\p{L}*|по\s+рынк\p{L}*|рыночн(?:ая|ой|ую)\s+цен\p{L}*|fair\s+price|market\s+price)/iu.test(text)) {
    return 'fair'
  }
  return null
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

/**
 * Разговорные числа приводим к обычному виду до разбора:
 * «сорокет» → «40 тыс», «тыщ 60» / «тысяч 30» (единица перед числом) → «60 тыс»,
 * «40 koła» → «40 tys». Только от 10: «4 koła» — это колёса, а не 4 тысячи.
 */
const SLANG_NUMBERS: [RegExp, string][] = [
  [/(?<!\p{L})сорокет\p{L}*/gu, '40 тыс'],
  [/(?<!\p{L})(?:полтос|полтинник)\p{L}*/gu, '50 тыс'],
  [/(?<!\p{L})(?<!\d\s*)(тыс\p{L}*|тыщ\p{L}*)\s+(\d{1,3})(?![\d\s]*(?:тыс|тыщ|zł|zl|злот|км|km))/gu, '$2 тыс'],
  // «до 30 косарей» (и с опечаткой «касарей»), «50 кусков» — русский сленг для тысяч
  [/(?<![\p{L}\d])(\d{1,3})\s*(?:к[оа]сар\p{L}*|к[оа]сых|кус(?:ок|ка|ков))(?!\p{L})/gu, '$1 тыс'],
  // «40 koła», «budżet koło 40 koła» — польский сленг: koło = тысяча злотых
  [/(?<![\p{L}\d])(\d{2,3})\s*ko[łl]a(?!\p{L})/gu, '$1 tys'],
  // «do 20 klocków», «30 patyków», «50 kafli» — тоже польский сленг для тысяч
  [/(?<![\p{L}\d])(\d{2,3})\s*(?:klock\p{L}*|kloc(?:ek|ki)|patyk\p{L}*|patol\p{L}*|kafl\p{L}*|kafel)(?!\p{L})/gu, '$1 tys'],
]
export function normalizeNumbers(text: string): string {
  let t = text.toLowerCase().replace(/\u00a0/g, ' ') // неразрывный пробел (40 000 из Worda) → обычный
  for (const [re, to] of SLANG_NUMBERS) t = t.replace(re, to)
  return t
}

/** «80 km do pracy», «езжу 50 км в день» — это расстояние поездок, а не мощность и не пробег. */
const TRIP_AFTER = /^\s*(?:do\s+pracy|dziennie|codziennie|w\s+jedną\s+stronę|в\s+день|до\s+работы|на\s+работу|каждый\s+день|a\s+day|per\s+day|daily|to\s+work)/u
const TRIP_BEFORE = /(dojeżdżam|dojazd|jeżdżę|езжу|еду|проезжаю|commute|drive)\p{L}*(?:\s+\p{L}+)?\s*$/u

/** Числа с единицами: цена, пробег, год, мощность. */
function findNumbers(text: string): TextFacts['numbers'] {
  const out: TextFacts['numbers'] = []
  const t = normalizeNumbers(text)
  // число + (тыс.) + единица; слово перед числом подсказывает «до» или «от»
  const re = /(\d{1,3}(?:[ .,]\d{3})+|\d+(?:[.,]\d+)?)\s*(тыс\p{L}*\.?|тыщ\p{L}*|tys\p{L}*\.?|[kк](?![\p{L}\p{N}])|thousand|grand)?\s*(zł|zl\b|pln|злот\p{L}*|złot\p{L}*|км|km|л\.?\s?с\.?|hp\b|koni|moc[yąa]?(?!\p{L})|horse\s?power|кс\b|лошад\p{L}*(?:\s+сил\p{L}*)?|сил(?!\p{L})|год\p{L}*|г\.|rok\p{L}*|r\.|лет(?!\p{L})|lat(?!\p{L})|year)?/giu
  const ranges = findRanges(t)
  for (const m of t.matchAll(re)) {
    // числа внутри найденного диапазона уже разобраны вместе
    if (ranges.spans.some(([s, e]) => (m.index ?? 0) >= s && (m.index ?? 0) < e)) continue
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

    const after = t.slice(start + m[0].length)
    // «80 km do pracy» — расстояние, а не фильтр
    if (/км|km/.test(unit) && (TRIP_AFTER.test(after) || TRIP_BEFORE.test(before))) continue

    let field: NumberField | null = null
    if (/zł|zl|pln|злот|złot/.test(unit)) field = 'price'
    // «до 150 тыщ пробег» — слово «пробег» стоит после числа
    else if (/^\s*(?:пробег|przebieg|mileage)/u.test(after)) field = 'mileage'
    else if (/л\.?\s?с|hp|koni|moc|horse|кс|лошад|сил/.test(unit)) field = 'horsepower'
    else if (/км|km/.test(unit)) {
      // польское «KM» после небольшого числа — это лошадиные силы («115 KM»)
      field = value < 1000 && !/пробег|przebieg|mileage/.test(before) ? 'horsepower' : 'mileage'
    } else if (/год|г\.|rok|r\.|year/.test(unit)) field = 'year'
    else if (/(пробег|przebieg|mileage)\p{L}*\s*(?:до|do|не\s+больше|не\s+более|меньше|менее|ниже|max\p{L}*|maks\p{L}*|poniżej|mniej|up\s+to|under|below|less\s+than)?$/u.test(before)) field = 'mileage'
    else if (!m[2] && value >= 1950 && value <= 2035 && Number.isInteger(value)) field = 'year'
    else if (/(мощн\p{L}*|moc\p{L}*|power)\s*(?:от|od|больше|более|выше|не\s+меньше|не\s+менее|min\p{L}*|powyżej|więcej|from|over|above|more\s+than|at\s+least)?$/u.test(before)) field = 'horsepower'
    // «бюджет 100» без «тысяч» — машину за 100 zł никто не ищет, значит это тысячи
    else if (value >= 5 && value < 1000 && /(?:бюджет|budżet|budzet|budget)\p{L}*[\s:]*(?:до|do|около|примерно|ok\.?|około|about|around|up\s+to)?$/u.test(before)) {
      value *= 1000
      field = 'price'
    } else if (m[2] || value >= 1000) field = 'price'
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

  out.push(...ranges.items)
  return out
}

// ---------- диапазоны: «pomiędzy 50 a 90 koła», «между 50 и 90 тысяч», «between 50 and 90k», «50–90 tys zł» ----------
const RANGE_NUM = String.raw`(\d{1,3}(?:[ .]\d{3})+|\d+(?:[.,]\d+)?)`
/** множитель «тысяча»; разговорное польское «koła» — только внутри числового диапазона */
const RANGE_THOUSAND = String.raw`тыс\p{L}*\.?|тыщ\p{L}*|tys\p{L}*\.?|[kк](?![\p{L}\p{N}])|thousand|grand|ko[łl]a(?!\p{L})`
const RANGE_UNIT = String.raw`letn\p{L}*|летн\p{L}*|zł|zl(?!\p{L})|pln|злот\p{L}*|złot\p{L}*|км|km|л\.?\s?с\.?|hp(?!\p{L})|koni|лошад\p{L}*|год\p{L}*|г\.|rok\p{L}*|r\.|лет(?!\p{L})|lat(?!\p{L})|years?`
const RANGE_RE = new RegExp(
  String.raw`(?<!\p{L})(od|от|from|between|między|pomiędzy|между|w\s+przedziale|в\s+диапазоне|в\s+пределах)?\s*` +
    `${RANGE_NUM}\\s*(${RANGE_THOUSAND})?\\s*(${RANGE_UNIT})?\\s*` +
    String.raw`((?<!\p{L})(?:до|do|to|and|a|а|i|и)(?!\p{L})|[-–—])\s*` +
    `${RANGE_NUM}\\s*(${RANGE_THOUSAND})?\\s*(${RANGE_UNIT})?`,
  'giu',
)
const parseNum = (raw: string) =>
  /^\d{1,3}(?:[ .]\d{3})+$/.test(raw) ? Number(raw.replace(/[ .]/g, '')) : Number(raw.replace(',', '.'))
const isYear = (n: number) => Number.isInteger(n) && n >= 1950 && n <= new Date().getFullYear() + 1

/**
 * Диапазон из двух чисел. Словесная связка («a», «и», «and», «do») — только после «od / между / pomiędzy…»,
 * дефис — и без него. Поле определяем по единицам: zł → цена, km → пробег (или KM-мощность), годы → год.
 * Два небольших числа без единиц («pomiędzy 50 a 90») не угадываем — это bare.
 */
function findRanges(t: string): {
  items: TextFacts['numbers']
  spans: [number, number][]
  bare: { min: number; max: number } | null
} {
  const items: TextFacts['numbers'] = []
  const spans: [number, number][] = []
  let bare: { min: number; max: number } | null = null
  for (const m of t.matchAll(RANGE_RE)) {
    const [whole, intro, n1, k1, u1, conn, n2, k2, u2] = m
    if (!intro && !/^[-–—]$/u.test(conn)) continue
    const start = m.index ?? 0
    const unit = (u2 || u1 || '').toLowerCase()
    // «od 3 do 5 lat», «3-5 letnie», «от 3 до 5 лет» — возраст машины: переводим в годы выпуска
    if (/^(лет|lat|year|letn|летн)/u.test(unit)) {
      const young = Math.min(parseNum(n1), parseNum(n2))
      const old = Math.max(parseNum(n1), parseNum(n2))
      if (old > 40) continue
      const thisYear = new Date().getFullYear()
      items.push({ field: 'year', value: thisYear - old, bound: 'min' }, { field: 'year', value: thisYear - young, bound: 'max' })
      spans.push([start, start + whole.length])
      continue
    }
    const before = t.slice(Math.max(0, start - 30), start)
    const mileageWord = /(пробег|przebieg|mileage)\p{L}*\s*$/u.test(before)
    // «бюджет 70-90», «budżet 30–40» — это цена в тысячах
    const budgetWord = /(бюджет|budżet|budzet|budget)\p{L}*[\s:]*$/u.test(before)
    const thousand = Boolean(k1 || k2)
    let a = parseNum(n1)
    let b = parseNum(n2)
    // «od 2018 do 60 tys zł» — это год «od 2018» и отдельно бюджет «do 60 tys», а не один диапазон
    if (isYear(a) && !k1 && !u1 && !isYear(b)) continue
    if (k1) a *= 1000
    if (k2) b *= 1000
    if (k2 && !k1 && a < 1000) a *= 1000 // «50 a 90 tys»: «тысяч» относится к обоим числам

    let field: NumberField | null = null
    if (/zł|zl|pln|злот|złot/u.test(unit)) field = 'price'
    else if (/км|km/u.test(unit)) field = !thousand && b < 1000 && !mileageWord ? 'horsepower' : 'mileage'
    else if (/л\.?\s?с|hp|koni|лошад/u.test(unit)) field = 'horsepower'
    else if (/год|г\.|rok|r\./u.test(unit)) field = 'year'
    else if (mileageWord && (thousand || b >= 1000)) field = 'mileage'
    else if (thousand) field = 'price'
    else if (isYear(a) && isYear(b)) field = 'year'
    else if (b >= 1000) field = 'price'
    else if (budgetWord) {
      field = 'price'
      a *= 1000
      b *= 1000
    } else {
      // без единиц и с маленькими числами смысл неясен: цена в тысячах? годы? места?
      if (intro && /^[\s?!.]*$/u.test(t.slice(start + whole.length))) bare = { min: Math.min(a, b), max: Math.max(a, b) }
      continue
    }
    // «od 50 do 90 000 zł» — первое число тоже в тысячах
    if ((field === 'price' || field === 'mileage') && a < 1000 && b >= 1000 && a * 1000 <= b) a *= 1000
    if (field === 'year' && (!isYear(a) || !isYear(b))) continue
    if (a > b) [a, b] = [b, a]
    items.push({ field, value: a, bound: 'min' }, { field, value: b, bound: 'max' })
    spans.push([start, start + whole.length])
  }
  return { items, spans, bare }
}

function findSorts(text: string): TextFacts['sorts'] {
  const sorts: TextFacts['sorts'] = []
  // «дешевле 30 тысяч» — граница цены, «подешевевшие» — фильтр снижения цены, а не сортировка
  const noBounds = text
    .replace(/(?:дешевле|tańsz\p{L}*(?:\s+niż)?|taniej\s+niż|cheaper\s+than)\s+\d/giu, '')
    .replace(/подешевевш\p{L}*|подешевел\p{L}*/giu, '')
  if (/najtańsz|(?<!\p{L})tani\p{L}{0,2}(?!\p{L})|tańsz|дешев|дешёв|cheap|budżetow|недорог/iu.test(noBounds)) sorts.push('price_asc')
  if (/najdroż|самые дорог|most expensive|(?<!не)дорогие/i.test(text)) sorts.push('price_desc')
  // «z mniejszym przebiegiem», «с пробегом поменьше», «less mileage» — сначала с меньшим пробегом
  if (/(?:najmniejsz|mniejsz|минимальн|наименьш|меньш)\p{L}*\s+(?:przebieg|пробег)|(?:przebieg|пробег)\p{L}*\s+(?:поменьше|меньше|mniejsz)|(?:lowest|lower|less|low)\s+mileage/iu.test(text)) sorts.push('mileage_asc')
  // «крутые», «мощные», «спортивные», «szybkie», «cool cars» — сначала самые мощные
  if (/(?:крут|мощн|спортивн|быстр|szybk|sportow|mocn|fajn|powerful|sporty|fast|cool)\p{L}*\s+(?:машин|тачк|авто|samoch|aut|car)|самые\s+мощн|(?:сначала|вначале)\s+мощн|мощн\p{L}*\s+сначала|najpierw\s+mocn|mocn\p{L}*\s+najpierw|powerful\s+first|najmocniejsz|most\s+powerful|(?:по)?мощнее|побольше\s+(?:сил|лошад|мощност)|сил\p{L}*\s+под\s+капот|wi[eę]cej\s+(?:mocy|koni)|mocniejsz|more\s+(?:power|horsepower|powerful)/iu.test(text)) sorts.push('horsepower_desc')
  // «свежие объявления» — по дате объявления; «посвежее» про машину — это моложе, ниже year_desc
  if (/najnowsz|новейш|newest|ostatni|последн|(?<!по)свеж(?!ее)|latest|nowe ogłosz/i.test(text)) sorts.push('newest', 'year_desc')
  // «a coś nowszego?», «а поновее?» — сначала более свежие машины (если после слова нет числа — это не граница года)
  else if (/(?:nowsz\p{L}*|поновее|посвежее|newer)(?!\s*(?:niż|od|чем|than)?\s*\d)/iu.test(text)) sorts.push('year_desc')
  return sorts
}

function findBareLimit(text: string): number | null {
  const m = text.toLowerCase().match(/(?<!\p{L})(?:до|do|under|up to)\s+(\d{1,3})\s*[?!.]*$/u)
  return m && Number(m[1]) >= 5 ? Number(m[1]) : null
}

/** «бус для семьи», «bus na 7 osób» — пассажирский минивэн, а не грузовой фургон */
function passengerBus(bodies: BodyType[], family: boolean, seats: number | null, cargo: boolean): BodyType[] {
  if (!bodies.includes('dostawczy') || cargo || (!family && !seats)) return bodies
  return [...new Set(bodies.map((b): BodyType => (b === 'dostawczy' ? 'minivan' : b)))]
}

/**
 * Объём двигателя. Пишут его по-разному:
 *   «3.0 бензин», «2,0 TDI», «1.6 l», «двигатель 3 литра», «2-литровый», «1998 cm3»,
 *   «от 2.0», «до 1.6», «powyżej 2.0», «under 2 litres».
 * Результат в cm³. В базе 3.0 — это 2979, 2993, 2998…, поэтому «3.0» = от 2950 до 3049.
 */
export function findEngine(text: string): { min: number | null; max: number | null } | null {
  const t = text.toLowerCase()
  let cm3: number | null = null
  let start = -1

  // «3.0», «2,0», «1.6l» — дробное число; не «2.5 тыс», не «1.5 mln», не «3.5 km»
  const decimal = /(?<![\d.,])(\d)[.,](\d)(?![\d.,])(?!\s*(?:тыс|тыщ|tys|k(?!\p{L})|mln|млн|км|km|zł|zl|зл|%|раз|times|razy))/u.exec(t)
  // «3 литра», «2-литровый», «2 l», «2 litry»; не «5 л.с.» (это мощность)
  const liters = /(?<![\d.,])(\d)\s*-?\s*(?:литр\p{L}*|л(?![\p{L}.])|litr\p{L}*|liter\p{L}*|litre\p{L}*|l(?!\p{L}))/u.exec(t)
  // «1998 cm3», «2000 куб»
  const cubic = /(?<!\d)(\d{3,4})\s*(?:cm3|cm³|см3|см³|ccm|куб\p{L}*)/u.exec(t)

  if (cubic) {
    cm3 = Number(cubic[1])
    start = cubic.index
  } else if (liters) {
    cm3 = Number(liters[1]) * 1000
    start = liters.index
  } else if (decimal) {
    const value = Number(decimal[1] + '.' + decimal[2])
    // 0.6–6.9 л — реальные объёмы; «7.5» скорее версия модели (Golf 7.5), а не двигатель
    if (value < 0.6 || value > 6.9) return null
    cm3 = Math.round(value * 1000)
    start = decimal.index
  }
  if (cm3 === null) return null

  // слово перед числом говорит, граница это или точное значение
  const before = t.slice(Math.max(0, start - 20), start)
  if (/(?:от|od|from|powyżej|больше|более|минимум|min\p{L}*|at\s+least|over|above|не\s+меньше)\s*$/u.test(before)) {
    return { min: cm3 - 50, max: null }
  }
  if (/(?:до|do|up\s+to|poniżej|меньше|максимум|max\p{L}*|under|below|не\s+больше)\s*$/u.test(before)) {
    return { min: null, max: cm3 + 49 }
  }
  return { min: cm3 - 50, max: cm3 + 49 }
}

export function readTextFacts(text: string, fuzzy = true): TextFacts {
  const { positive, negative } = splitNegated(text)
  const { brands, models, missingBrands } = findBrandsAndModels(positive, fuzzy)
  const not = findBrandsAndModels(negative, fuzzy)
  return {
    brands, models, missingBrands,
    colors: findColors(positive),
    city: findCity(positive),
    bodyTypes: passengerBus(findBodyTypes(positive), isFamily(positive), findSeats(text), isCargoPurpose(positive)),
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
      priceDropped: isPriceDropped(negative),
      priceRating: findPriceRating(negative),
    },
    family: isFamily(positive),
    cargo: isCargoPurpose(positive),
    cityCar: isCityCar(positive),
    priceDropped: isPriceDropped(positive),
    priceRating: findPriceRating(positive),
    seats: findSeats(text),
    numbers: findNumbers(text),
    bareLimit: findBareLimit(text),
    bareRange: findRanges(normalizeNumbers(text)).bare,
    engine: findEngine(text),
    sorts: findSorts(text),
  }
}
