/**
 * Разговор из нескольких сообщений: что значит новая реплика относительно уже найденного.
 *
 * Состояние поиска — это фильтры, которые сервер применил в прошлый раз (appliedParams),
 * плюс структурированное предложение ассистента снять мешающий фильтр после нулевой выдачи.
 * Мы не угадываем прошлые фильтры заново из склеенного текста: новая реплика только меняет
 * состояние — добавляет, заменяет, снимает фильтр (явно или по согласию с предложением),
 * либо начинает новый поиск.
 */
import { CarSearchParamsSchema, type CarSearchParams } from '../search'
import { DATA_LIMITS } from './data-limits'
import { readTextFacts } from './read-text'

/** Группы фильтров. Те же имена использует подсказка о пустом результате. */
export const FILTER_GROUPS = {
  brand: ['brands', 'model'],
  model: ['model'],
  price: ['priceMin', 'priceMax'],
  discount: ['priceDropped'],
  rating: ['priceRating'],
  year: ['yearMin', 'yearMax'],
  mileage: ['mileageMin', 'mileageMax'],
  horsepower: ['horsepowerMin', 'horsepowerMax'],
  engine: ['engineMin', 'engineMax'],
  fuel: ['fuelTypes'],
  body: ['bodyTypes'],
  gearbox: ['transmission'],
  color: ['colors'],
  city: ['city'],
  sort: ['sort'],
} as const satisfies Record<string, readonly (keyof CarSearchParams)[]>
export type FilterGroup = keyof typeof FILTER_GROUPS
export const FILTER_GROUP_NAMES = Object.keys(FILTER_GROUPS) as [FilterGroup, ...FilterGroup[]]

const NOUNS: Record<FilterGroup, string> = {
  brand: String.raw`марк\p{L}*|бренд\p{L}*|mark(?:a|i|ę|ach|ą)|brands?|makes?`,
  model: String.raw`модел\p{L}*|model(?:u|i|e)?`,
  price: String.raw`цен\p{L}*|бюджет\p{L}*|стоимост\p{L}*|cen(?:a|y|ę|ie|ą|owy|owe|owego)|budżet\p{L}*|prices?|budget`,
  discount: String.raw`скид(?:к|ок)\p{L}*|снижен\p{L}*(?:\s+цен\p{L}*)?|уцен\p{L}*|obni[zż][kc]\p{L}*(?:\s+cen\p{L}*)?|przecen\p{L}*|rabat\p{L}*|discounts?|price\s+drop\p{L}*`,
  rating: String.raw`оценк\p{L}*\s+цен\p{L}*|выше\s+рынк\p{L}*|ниже\s+рынк\p{L}*|ocen\p{L}*\s+cen\p{L}*|powyżej\s+rynk\p{L}*|poniżej\s+rynk\p{L}*|price\s+rating|above\s+(?:the\s+)?market|below\s+(?:the\s+)?market`,
  year: String.raw`год(?:а|у|ом)?|rok(?:u|iem)?|rocznik\p{L}*|years?`,
  mileage: String.raw`пробег\p{L}*|przebieg\p{L}*|mileage`,
  horsepower: String.raw`мощност\p{L}*|moc(?:y|ą)?|power|horsepower`,
  engine: String.raw`объ[её]м\p{L}*|двигател\p{L}*|мотор\p{L}*|pojemno\p{L}*|silnik\p{L}*|engine|displacement`,
  fuel: String.raw`топлив\p{L}*|paliw\p{L}*|fuel`,
  body: String.raw`кузов\p{L}*|nadwozi\p{L}*|body`,
  gearbox: String.raw`короб\p{L}*|skrzyni\p{L}*|gearbox|transmission`,
  color: String.raw`цвет\p{L}*|kolor\p{L}*|colou?rs?`,
  city: String.raw`город\p{L}*|miast\p{L}*|mieści\p{L}*|city|cities|location`,
  sort: String.raw`сортировк\p{L}*|поряд\p{L}*|sortowani\p{L}*|sorting|sort(?:\s+order)?`,
}
const REMOVE = String.raw`убери|убрать|убирай|сними|снять|удали|удалить|сбрось|отмени|без\s+(?:ограничен|лимит|фильтр)\p{L}*|люб(?:ой|ая|ое|ые|ую|ого|ом|ым|ых)|не\s?важ\p{L}*|вс[её]\s+равно|usuń|usun|usunąć|zdejmij|skasuj|bez\s+(?:limit|ogranicze|filtr)\p{L}*|dowoln\p{L}*|obojętn\p{L}*|nieważn\p{L}*|każd\p{L}*|remove|drop|any|no\s+(?:limit|filter)\p{L}*|without\s+(?:a\s+)?(?:limit|filter)\p{L}*`
const INDIFFERENT = String.raw`не\s?важ\p{L}*|любой|любая|любые|без\s+разницы|obojętn\p{L}*|nieważn\p{L}*|bez\s+znaczenia|dowoln\p{L}*|doesn'?t\s+matter|not\s+important|any`
const L = String.raw`(?<![\p{L}\p{N}])`
const R = String.raw`(?![\p{L}\p{N}])`

const removalRules = (Object.keys(NOUNS) as FilterGroup[]).map((group) => {
  const noun = `${L}(?:${NOUNS[group]})${R}`
  // «все марки» — снять фильтр, «без бюджета / без скидок» — снять цену / скидки
  const extra = group === 'brand' ? '|все|wszystkie|all' : group === 'price' || group === 'discount' ? '|без|bez|without' : ''
  return {
    group,
    // между глаголом и полем — только слова той же фразы: «BMW без ДТП, цена до 40000» не снимает цену
    before: new RegExp(`${L}(?:${REMOVE}${extra})${R}[^.,;!?\\d]{0,25}?${noun}`, 'iu'),
    after: new RegExp(`${noun}[^.,;!?\\d]{0,12}?${L}(?:${INDIFFERENT})${R}`, 'iu'),
  }
})
const ANYWHERE = /(по\s+всей\s+польше|вся\s+польша|cał(?:a|ej)\s+pols|w\s+całym\s+kraju|anywhere|whole\s+country|all\s+(?:of|over)\s+poland)/iu

/** Какие фильтры пользователь попросил снять: «любой город», «убери цену», «cena nieważna». */
export function removedFilters(text: string): FilterGroup[] {
  const found = removalRules.filter((r) => r.before.test(text) || r.after.test(text)).map((r) => r.group)
  // «убрать фильтр снижения цены» / «убрать оценку цены» — это скидка / оценка, а не priceMin/priceMax
  if ((found.includes('discount') || found.includes('rating')) && found.includes('price')) {
    return found.filter((g) => g !== 'price')
  }
  if (ANYWHERE.test(text) && !found.includes('city')) found.push('city')
  return found
}

/** «Начнём заново», «передумал», «zmieniam zdanie», «clear all filters» — прежние фильтры больше не действуют. */
export const isNewSearch = (text: string) =>
  /(нов(?:ый|ого)\s+поиск|(?:начн|нача|давай)\p{L}*\s+(?:заново|сначала|с\s+начала|с\s+нуля|по\s+новой)|(?:^|[\s,])(?:заново|по\s+новой|с\s+нуля)(?=[\s,.!?]|$)|(?:zacznijmy|jeszcze\s+raz)\s+od\s+nowa|start\s+again|from\s+scratch|забей(?![\s,]+(?:на|про)\s)|забудь(?!\s+(?:о|об|про)\s)|передумал\p{L}*|(?:сбрось|сбросить|очисти|убери|удали|сними)\s+(?:вс[её]\s+)?фильтры|сбрось\s+(?:вс[её]|поиск)|now(?:e|ego)\s+wyszukiwani|od\s+(?:nowa|początku|zera)|zapomnij(?!\s+o\s)|zmieni(?:ł\p{L}*|am)\s+zdanie|(?:wyczyść|usuń|usun|zresetuj)\s+(?:wszystkie\s+)?filtry|start\s+over|new\s+search|chang(?:ed|ing)\s+my\s+mind|never\s?mind|(?:clear|reset|remove)\s+(?:all\s+)?(?:the\s+)?filters)/iu.test(text)

// кроме «да» — короткие «сделай это»: «ok limit it then», «давай ограничь», «tak, ogranicz»
const YES = 'давай(?:те)?|да|ага|угу|ок|окей|хорошо|конечно|покажи|ограничь|сделай|тогда|tak|dobrze|jasne|pewnie|poproszę|pokaż|ogranicz|zrób to|wtedy|ok(?:ay)?|yes|yeah|sure|please|go ahead|show (?:me|them)|limit it|do it|then'
/** Короткое согласие на предложение ассистента: «давай», «да, покажи», «tak», «sure». */
export const AGREEMENT = new RegExp(`^\\s*(?:${YES})(?:[\\s.!,)]+(?:${YES}))*[\\s.!,)]*$`, 'iu')

const BARE_REMOVE_VERB = String.raw`usuń|usun|usunąć|zdejmij|skasuj|wyłącz|wylacz|убери|убрать|убирай|сними|снять|удали|удалить|сбрось|remove|drop|delete|clear`
const BARE_REMOVE_OBJ = String.raw`go|ją|ja|je|to|ten\s+filtr|filtr|его|е[её]|их|это|этот\s+фильтр|фильтр|it|that|this\s+filter|the\s+filter|filter`
const BARE_REMOVE_TAIL = String.raw`proszę|prosze|пожалуйста|please|plz`
const BARE_REMOVAL_RE = new RegExp(
  `^\\s*(?:(?:${YES})[\\s,!]+)?(?:${BARE_REMOVE_VERB})(?:\\s+(?:${BARE_REMOVE_OBJ}))?(?:[\\s,]+(?:${BARE_REMOVE_TAIL}))?[\\s.!,?)]*$`,
  'iu',
)

/**
 * Короткая команда снять фильтр без указания, какой именно:
 * «usuń», «usuń go», «tak, usuń», «убери», «сними», «да, убери», «remove it», «yes, remove it».
 */
export function isBareRemoval(text: string): boolean {
  if (isNewSearch(text) || removedFilters(text).length > 0) return false
  return BARE_REMOVAL_RE.test(text)
}

/** Принял ли пользователь предложение снять конкретный фильтр («usuń», «tak», «да», «убери», «yes», «remove it»). */
export function isRemovalConfirmation(text: string, offeredRemoval?: FilterGroup): boolean {
  return Boolean(offeredRemoval && (AGREEMENT.test(text) || isBareRemoval(text)))
}

/** Пользователь написал «usuń» / «убери» / «remove it», но ассистент не предлагал снимать конкретный фильтр. */
export function needsRemovalClarification(text: string, context: { offeredRemoval?: FilterGroup }): boolean {
  return !context.offeredRemoval && isBareRemoval(text)
}

/**
 * «pomiędzy 50 a 90» без единиц и без прежнего бюджета: неясно, цена ли это (в тысячах), годы или что-то ещё.
 * Возвращает предполагаемый диапазон цены в zł, чтобы задать один конкретный вопрос; иначе null.
 */
export function rangeNeedsClarification(text: string, previous?: CarSearchParams | null): { min: number; max: number } | null {
  const f = readTextFacts(text)
  if (!f.bareRange || f.numbers.length) return null
  if (previous?.priceMin != null || previous?.priceMax != null) return null // бюджет уже обсуждали — это тысячи zł
  return { min: f.bareRange.min * 1000, max: f.bareRange.max * 1000 }
}

/** Вопрос ассистента содержит конкретное действие (снять фильтр или добавить критерий), а не общую просьбу уточнить. */
export function isActionableOffer(offer?: string, offeredRemoval?: FilterGroup): boolean {
  if (offeredRemoval) return true
  if (!offer) return false
  if (removedFilters(offer).length > 0) return true
  const f = readTextFacts(offer)
  // Вопрос выбора «универсал или фургон?» — не да/нет предложение
  if (f.bodyTypes.length >= 2 && /(?<!\p{L})(?:или|czy|or)(?!\p{L})/iu.test(offer)) return false
  return Boolean(
    f.brands.length || f.models.length || f.bodyTypes.length || f.fuelTypes.length ||
    f.transmission || f.colors.length || f.city || f.numbers.length || f.engine || f.priceDropped || f.priceRating || f.sorts.length,
  )
}

export const DECLINE = /^\s*(?:нет|неа|не\s+надо|не\s+нужно|оставь|nie|nie\s+trzeba|zostaw|no|nope|don'?t|keep\s+it)[?!.\s]*$/iu
const OFFER_REMOVAL_VERB = /(?<!\p{L})(usuń|usun|usunąć|zdejmij|skasuj|bez\s+filtr|убер|убрать|сним|снять|удал|remove|drop|clear|without\s+(?:this|the)\s+filter)/iu
const VALID_GROUPS = new Set<string>(FILTER_GROUP_NAMES)

/** Определяет, какой именно фильтр ассистент предложил снять в последнем вопросе. */
export function offeredFilterRemoval(
  offer?: string,
  emptyHint?: readonly { filter?: unknown; countWithout?: unknown }[],
): FilterGroup | undefined {
  if (!offer) return undefined
  const groups = removedFilters(offer)
  if (groups.length === 1) return groups[0]
  if (groups.length === 0 && emptyHint?.length && OFFER_REMOVAL_VERB.test(offer)) {
    const top = emptyHint.find((h) => typeof h.countWithout === 'number' && h.countWithout > 0)?.filter
    if (typeof top === 'string' && VALID_GROUPS.has(top)) return top as FilterGroup
  }
  return undefined
}

const LEAD_IN = String.raw`(?:(?:ну\s+)?тогда|хорошо|ладно|ок|окей|то\s+может|w\s+takim\s+razie|to\s+może|dobra|ok(?:ay)?|well|then)`
const STANDALONE_SEARCH_START = new RegExp(
  String.raw`^\s*(?:${LEAD_IN}[\s,]+)?(?:покаж\p{L}*|ищу|найд\p{L}*|подбер\p{L}*|хочу|нужн\p{L}*|poka[zż]\p{L}*|szukam|znajd\p{L}*|chc[eę]|potrzebuj\p{L}*|show(?:\s+me)?|find(?:\s+me)?|looking\s+for|i\s+(?:want|need))(?!\p{L})`,
  'iu',
)
const LEAD_IN_START = new RegExp(`^\\s*${LEAD_IN}[\\s,]+`, 'iu')
const PIVOT_NEW_CAR = /(?<!\p{L})(?:(?:покаж\p{L}*|давай)\s+лучше|лучше\s+покаж\p{L}*|poka[zż]\p{L}*\s+lepiej|lepiej\s+poka[zż]\p{L}*|actually\s+(?:show|find|looking\s+for))(?!\p{L})/iu
const REFINE_MARKER = /(?<!\p{L})(теперь|только|ещ[её]|добав\p{L}*|также|тоже|вместо|подешевле|дешевле|дороже|новее|teraz|tylko|jeszcze|dodaj\p{L}*|te[zż]|równie[zż]|zamiast|tańsz\p{L}*|nowsz\p{L}*|now|only|also|add|instead|cheaper|newer)(?!\p{L})/iu
/** «coś innego», «nie pasuje mi», «inne auto» — клиент отказался от прежней машины и хочет другую. */
const OTHER_CAR = /(?<!\p{L})(?:co[sś]\s+inn\p{L}*|inn\p{L}*\s+(?:auto|samoch[oó]d|w[oó]z)|nie\s+pasuje|что[-\s]?(?:то|нибудь)\s+друг\p{L}*|друг\p{L}*\s+машин\p{L}*|не\s+подходит|something\s+else|another\s+car)(?!\p{L})/iu
const GENERIC_CAR_NOUN = /(?<!\p{L})(машин\p{L}*|авто(?:мобил\p{L}*)?|samoch[oó]d\p{L}*|aut(?:a|o|ko)?|cars?|vehicles?)(?!\p{L})/iu

/**
 * После нулевой выдачи полный самостоятельный запрос («pokaż samochód rodzinny», «ну тогда BMW X5 до 90 тысяч»)
 * начинает чистый поиск и не тащит за собой старый невыполнимый фильтр (например, priceMax=3000 или старый цвет).
 */
export function isFreshSearchAfterEmpty(text: string, lastTotalDocs?: number): boolean {
  if (lastTotalDocs !== 0) return false
  if (AGREEMENT.test(text) || isBareRemoval(text) || removedFilters(text).length > 0 || REFINE_MARKER.test(text)) return false
  const f = readTextFacts(text)
  if (STANDALONE_SEARCH_START.test(text)) {
    return Boolean(
      f.brands.length || f.models.length || f.missingBrands.length || f.bodyTypes.length ||
      f.fuelTypes.length || f.transmission || f.seats || f.family || f.cargo || f.cityCar || f.colors.length || f.city || f.priceDropped,
    )
  }
  // «ну тогда BMW X5 до 90 тысяч» / «to może Skoda Octavia» после нулевой выдачи / отсутствующей марки
  if (LEAD_IN_START.test(text)) {
    return Boolean(f.brands.length || f.models.length || f.missingBrands.length || f.bodyTypes.length || f.family || f.cargo || f.cityCar)
  }
  return false
}

/**
 * «а покажи просто хонды», «все тойоты», «po prostu hondy», «wszystkie bmw», «just hondas», «all audis» —
 * новый поиск только по названной марке/модели: старые бюджет, кузов, цвет и сортировка не нужны.
 * «только / tylko / only» сюда не входят: «tylko diesel» — это уточнение, а не новый поиск.
 */
const JUST_THIS = /(?<!\p{L})(?:просто|вс[еёю]|po\s+prostu|wszystkie|just|all)(?!\p{L})/iu

export function isJustThisSearch(text: string): boolean {
  if (!JUST_THIS.test(text)) return false
  const f = readTextFacts(text)
  if (!f.brands.length && !f.models.length) return false
  // кроме марки/модели ничего не названо
  return !(
    f.bodyTypes.length || f.fuelTypes.length || f.transmission || f.colors.length || f.city || f.numbers.length ||
    f.engine || f.priceDropped || f.priceRating || f.sorts.length || f.family || f.cargo || f.cityCar || f.seats
  )
}

/**
 * Новая самостоятельная задача поиска (не уточнение старого):
 * например, после «Audi до 15000 zł» запрос «pokaż mi samochody do przewożenia sprzętu»
 * или «покажи лучше Porsche Cayenne» не должен наследовать старые фильтры.
 */
export function isNewPurposeSearch(text: string, previous?: CarSearchParams): boolean {
  if (!previous || !Object.keys(activeFilters(previous)).length) return false
  if (REFINE_MARKER.test(text) || removedFilters(text).length > 0) return false
  const f = readTextFacts(text)
  const prevBrands = previous.brands ?? []
  const repeatsBrand = Boolean(f.brands.length && f.brands.some((b) => prevBrands.includes(b as never)))
  if (repeatsBrand) return false
  // «nie pasuje mi, znajdźmy coś innego: sedan czarny do 40 tys» — старая марка не нужна, берём только новое
  if (OTHER_CAR.test(text) && (f.brands.length || f.models.length || f.bodyTypes.length || f.fuelTypes.length || f.colors.length || f.numbers.length || f.transmission || f.family || f.cargo || f.cityCar)) {
    return true
  }
  // Явный разворот на другую марку/модель: «покажи лучше Porsche Cayenne», «actually show me ...»
  if (PIVOT_NEW_CAR.test(text) && (f.brands.length || f.models.length || f.missingBrands.length || f.bodyTypes.length || f.family || f.cargo || f.cityCar)) {
    return true
  }
  // Перевозка оборудования/груза без указания прежней марки — новая цель поиска
  if (f.cargo && !previous.bodyTypes?.includes('dostawczy')) return true
  // Самостоятельный новый запрос с общим словом «машина/samochód/car» (или явным кузовом) и новой целью (семья / город / много мест)
  if ((f.family || f.cityCar || (f.seats != null && f.seats > 5)) && STANDALONE_SEARCH_START.test(text) && (GENERIC_CAR_NOUN.test(text) || f.bodyTypes.length > 0)) {
    if (f.cityCar && !previous.bodyTypes?.includes('hatchback')) return true
    const alreadyFamily = Boolean(previous.bodyTypes?.includes('minivan') && previous.bodyTypes?.includes('kombi'))
    if ((f.family || (f.seats != null && f.seats > 5)) && !alreadyFamily) return true
  }
  return false
}

/** Только непустые фильтры (без null / пустых массивов / limit) — для чистого состояния и журнала. */
export function activeFilters(params?: CarSearchParams | null): CarSearchParams {
  if (!params) return {}
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(params)) {
    if (key === 'limit' || value == null || value === '') continue
    if (Array.isArray(value) && value.length === 0) continue
    out[key] = value
  }
  return out as CarSearchParams
}

/** Структурная проверка непонятного ввода («ы», «???», «...», случайный набор букв). */
const VALID_SHORT = new Set(['да', 'ок', 'ok', 'hi', 'no', 'pa', 'vw', 'ev', 'lpg', 'suv', 'bmw', 'kia', 'man', 'tak', 'yes', 'nie', 'нет'])
const HAS_VOWEL = /[aeiouyąęóаеёиоуыэюя]/iu

export function isUnclearInput(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return true
  const letters = trimmed.match(/[\p{L}\p{N}]/gu) ?? []
  if (!letters.length) return true // только знаки препинания: «???», «...»
  const lower = trimmed.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  if (VALID_SHORT.has(lower)) return false
  if (/^[a-z]\d$/i.test(lower) || /^x\d$/i.test(lower)) return false // коды моделей: A4, X5, Q5
  if (letters.length === 1) return true // одна буква: «ы», «а», «?»
  if (/^([\p{L}])\1+$/u.test(lower)) return true // повтор одной буквы: «ыыы», «ааа»
  // Одинокое слово без гласных (кроме известных аббревиатур/моделей) — случайный набор клавиш
  if (!/\s/.test(lower) && !/\d/.test(lower) && lower.length >= 2 && lower.length <= 8 && !HAS_VOWEL.test(lower)) {
    const f = readTextFacts(trimmed)
    const hasFacts = Boolean(f.brands.length || f.models.length || f.bodyTypes.length || f.fuelTypes.length || f.city)
    if (!hasFacts) return true
  }
  return false
}

export const CHAT_INTENTS = [
  'car_search',
  'price_stats',
  'greeting',
  'how_are_you',
  'thanks',
  'farewell',
  'unclear',
  'off_topic',
] as const
export type ChatIntent = (typeof CHAT_INTENTS)[number]

export type NonSearchIntent = Exclude<ChatIntent, 'car_search' | 'price_stats'> | 'need_criteria' | 'help'

const GREETING_CORE = String.raw`прив(?:ет)?|здравствуй(?:те)?|добрый\s+(?:день|вечер)|доброе\s+утро|хай|cześć|hej|siema|siemka|dzień\s+dobry|dobry\s+wieczór|hello|hi|hey(?:\s+there)?|good\s+(?:morning|afternoon|evening)`
const THANKS_CORE = String.raw`(?:(?:понял|поняла|ок|окей|хорошо)[\s,]+)?(?:(?:большое|огромное)\s+)?(?:спасибо|благодарю|спс|мерси|dzięki|dziękuję|dzieki|dziekuje|thanks|thank\s+you|thx|cheers)(?:\s+(?:большое|огромное|тебе|вам|bardzo|wielkie|a\s+lot|so\s+much|very\s+much))?`
const FAREWELL_CORE = String.raw`пока(?:-пока)?|до\s+свидания|до\s+встречи|всего\s+доброго|прощай|pa+|na\s+razie|do\s+zobaczenia|do\s+widzenia|żegnaj|bye(?:-?bye)?|goodbye|see\s+you|take\s+care`
// «jak sprawy», «как сам», «what's up» — тоже вопрос «как дела»
const HOW_ARE_YOU_CORE = String.raw`как\s+(?:у\s+(?:тебя|вас)\s+|твои\s+|ваши\s+)?дела|как\s+поживаешь|как\s+(?:сам|жизнь|ты)|что\s+нового|jak\s+(?:się\s+masz|tam|leci|sprawy|życie|zycie|się\s+czujesz)|co\s+(?:słychać|tam)|co\s+u\s+(?:ciebie|was)|how\s+are\s+you|how(?:'s|\s+is)\s+it\s+going|how'?s\s+life|what'?s\s+up`
const HELP_CORE = String.raw`кто\s+ты|что\s+ты\s+умеешь|как\s+ты\s+работаешь|помоги|помощь|kim\s+jesteś|co\s+potrafisz|jak\s+działasz|pomoc(?:y)?|who\s+are\s+you|what\s+can\s+you\s+do|how\s+do\s+you\s+work|help`

// в конце может стоять что угодно, кроме букв и цифр: «спасибо))», «jak sprawy?/», «привет 👋»
const RE_FAREWELL = new RegExp(`^\\s*(?:(?:${THANKS_CORE})[\\s,!.]*)?(?:${FAREWELL_CORE})(?:[\\s,!.]*(?:${THANKS_CORE}))?[^\\p{L}\\d]*$`, 'iu')
const RE_THANKS = new RegExp(`^\\s*(?:${THANKS_CORE})[^\\p{L}\\d]*$`, 'iu')
const RE_HOW_ARE_YOU = new RegExp(`^\\s*(?:(?:${GREETING_CORE})[\\s,!.]*)?(?:${HOW_ARE_YOU_CORE})[^\\p{L}\\d]*$`, 'iu')
const RE_GREETING = new RegExp(`^\\s*(?:${GREETING_CORE})[^\\p{L}\\d]*$`, 'iu')
const RE_HELP = new RegExp(`^\\s*(?:${HELP_CORE})[?!.\\s]*$`, 'iu')
const BARE_UNACTIONABLE = /^\s*(?:нет|неа|ау|не\s+знаю|nie|no|nope|\d{1,4})[?!.\s]*$/iu

/**
 * Уточняет разговорный intent, когда поиск не выполняется:
 * основную классификацию делает Bielik, а лёгкие проверки страхуют от путаницы
 * (например, «привет» ≠ «как дела», «спасибо, пока» → прощание, «кто ты?» → помощь, «хочу машину» → уточнить критерии, «ы»/«ок» без контекста → уточнение).
 */
export function resolveChatIntent(text: string, modelIntent?: ChatIntent): NonSearchIntent {
  if (isUnclearInput(text)) return 'unclear'
  const t = text.trim()
  if (RE_FAREWELL.test(t)) return 'farewell'
  if (RE_THANKS.test(t)) return 'thanks'
  if (RE_HOW_ARE_YOU.test(t)) return 'how_are_you'
  if (RE_GREETING.test(t)) return 'greeting'
  if (RE_HELP.test(t)) return 'help'
  if (CAR_WORDS.test(t) && !ANOTHER_TASK.test(t)) return 'need_criteria'
  // «расскажи анекдот», «napisz wiersz» — ясная просьба не про машины: «не по теме», а не «не понял»
  if (ANOTHER_TASK.test(t)) return 'off_topic'
  // Короткое «ок» / «да» / «нет» / «давай» / «123» без активного предложения ассистента — уточняем, а не «не по теме»
  if (AGREEMENT.test(t) || BARE_UNACTIONABLE.test(t)) return 'unclear'
  if (modelIntent && modelIntent !== 'car_search' && modelIntent !== 'price_stats') return modelIntent
  return 'off_topic'
}

/** Вопрос о рыночной цене. «По хорошей цене» или «только добрая цена» — это фильтр поиска, а не вопрос о медиане. */
export const isPriceQuestion = (text: string) => {
  if (/(?<!\p{L})(?:только|покаж\p{L}*|найд\p{L}*|ищ\p{L}*|tylko|poka[zż]\p{L}*|znajd\p{L}*|szuk\p{L}*|only|show|find)(?!\p{L})/iu.test(text) &&
      !/(сколько\s+(?:\p{L}+\s+){0,2}сто[ия]т|средн\p{L}*\s+(?:\p{L}+\s+)?(?:цен|стоим)|медиан|ile\s+(?:\p{L}+\s+){0,2}koszt|średni\p{L}*\s+cen|mediana|how\s+much|(?:average|median|typical)\s+(?:\p{L}+\s+)?price)/iu.test(text)) {
    return false
  }
  return /(сколько\s+(?:\p{L}+\s+){0,2}сто[ия]т|средн\p{L}*\s+(?:\p{L}+\s+)?(?:цен|стоим)|медиан|(?<!по\s)(?<!с\s)(?:хорош|нормальн|адекватн|справедлив|рыночн|выгодн)\p{L}*\s+(?:ли\s+)?(?:\p{L}+\s+)?цен|цена\s+(?:\p{L}+\s+)?(?:хорош|нормальн|адекватн|справедлив)|ile\s+(?:\p{L}+\s+){0,2}koszt|średni\p{L}*\s+cen|mediana|(?<!z\s)(?:dobra|uczciwa|rynkowa|normalna)\s+(?:to\s+)?cena|cena\s+(?:\p{L}+\s+)?(?:dobra|uczciwa|rynkowa)|how\s+much\s+(?:is|are|does|do|would)|(?:average|median|typical)\s+(?:\p{L}+\s+)?price|(?<!at\s(?:a\s)?)(?<!with\s(?:a\s)?)(?:good|fair|market)\s+price|worth\s+(?:the|it))/iu.test(text)
}

const GIVE_UP = /^\s*(?:ну\s+)?(?:ладно|и\s+ладно|ок|окей|хорошо|ok(?:ay)?|okej|dobra|trudno|no\s+to|fine|alright)[\s,!.]+(?:тогда\s+|wtedy\s+|then\s+)?(?:без|bez|without)\s+\p{L}+(?:\s+\p{L}+)?[\s.!]*$/iu
const CAR_WORDS = /(?<!\p{L})(машин|авто(?!р)|тачк|fur(?:a|ę|ka|kę|y)(?!\p{L})|bryk\p{L}*|объявлен|предложен|вариант|samoch|aut(?:o|a|em)?(?!\p{L})|pojazd|ogłosze|ofert|cars?(?!\p{L})|vehicle|listing)/iu
const ANOTHER_TASK = /(?<!\p{L})(стих|анекдот|рецепт|песн|сочинен|перевед|wiersz|żart|kawa[łl]|przepis|piosenk|przetłumacz|poem|joke|recipe|song|essay|translate)/iu

export type SearchTool = 'searchCars' | 'getPriceStats'

/**
 * Какой инструмент выполнить. Модель 4.5B часто путает их в уточнениях, поэтому ясные
 * случаи решает текст, а выбор модели остаётся для неоднозначных.
 */
export function decideTool(
  text: string,
  modelTool: SearchTool | 'none',
  context: { hasSearch: boolean; offer?: string; offeredRemoval?: FilterGroup; lastTool?: SearchTool },
): SearchTool | 'none' {
  if (ANOTHER_TASK.test(text) || isUnclearInput(text)) return 'none'
  const offeredRemoval = context.offeredRemoval ?? offeredFilterRemoval(context.offer)
  // Короткое «usuń» / «убери» / «remove it»: с предложением снять фильтр → searchCars,
  // без предложения → none (уточним у пользователя, не угадываем фильтр).
  if (isBareRemoval(text)) return offeredRemoval ? 'searchCars' : 'none'
  if (AGREEMENT.test(text)) return isActionableOffer(context.offer, offeredRemoval) ? 'searchCars' : 'none'
  // «ну ладно, без полного», «trudno, bez 4x4» — отказались от того, чего нет в базе: показываем тот же поиск
  if (context.hasSearch && GIVE_UP.test(text)) return 'searchCars'

  const f = readTextFacts(text)
  const ex = f.excluded
  const namesCar = Boolean(
    f.brands.length || f.models.length || f.missingBrands.length || f.bodyTypes.length || f.fuelTypes.length ||
    f.transmission || f.seats || f.family || f.cargo || f.cityCar,
  )
  const refines = Boolean(
    f.colors.length || f.city || f.numbers.length || f.engine || f.sorts.length || f.priceDropped || f.priceRating || ((f.bareLimit || f.bareRange) && context.hasSearch) ||
    ex.brands.length || ex.models.length || ex.colors.length || ex.bodyTypes.length || ex.fuelTypes.length || ex.transmission || ex.city || ex.priceDropped || ex.priceRating,
  )
  const carWords = CAR_WORDS.test(text)

  if (isPriceQuestion(text)) return namesCar || refines || carWords || context.hasSearch ? 'getPriceStats' : 'none'
  if (removedFilters(text).length && (context.hasSearch || namesCar || refines)) return 'searchCars'
  if (namesCar || refines) {
    // «а Audi A4?» / «а в Варшаве?» сразу после вопроса о цене — это снова вопрос о цене,
    // если пользователь не просит показать машины и не задаёт бюджет/сортировку.
    const hasSearchVerb = /(?<!\p{L})(?:покаж\p{L}*|найд\p{L}*|ищ\p{L}*|подбер\p{L}*|хочу|нужн\p{L}*|poka[zż]\p{L}*|znajd\p{L}*|szuk\p{L}*|chc[eę]|potrzebuj\p{L}*|show|find|looking\s+for|want|need)/iu.test(text)
    const hasSearchOnlyConstraint = Boolean(
      f.numbers.some((n) => n.field === 'price') || f.bareLimit || f.bareRange || f.priceDropped || f.priceRating || f.sorts.length,
    )
    const isEllipticalQuestion = /^\s*(?:а|и|a|i|and|what\s+about|how\s+about)(?!\p{L})/iu.test(text) || /\?\s*$/.test(text)
    const stillPrices =
      context.lastTool === 'getPriceStats' &&
      !hasSearchVerb &&
      !hasSearchOnlyConstraint &&
      (modelTool === 'getPriceStats' || isEllipticalQuestion)
    return stillPrices ? 'getPriceStats' : 'searchCars'
  }
  const asksMissingData = Object.values(DATA_LIMITS).some((d) => d.words.test(text))
  if (asksMissingData && (context.hasSearch || carWords)) return 'searchCars'
  if (carWords) {
    // Общая реплика без единого критерия («хочу машину», «szukam auta») до первого поиска → уточним критерии
    const wantsAll = /(?<!\p{L})(?:все|всё|любые|wszystkie|dowolne|all|any)\s+(?:машин|авто|aut|samoch|cars|vehicles)/iu.test(text)
    if (!context.hasSearch && !wantsAll) return 'none'
    return modelTool === 'none' ? 'none' : 'searchCars'
  }
  return 'none'
}

export interface DialogContext {
  /** последнее сообщение пользователя */
  userText: string
  /** реплики пользователя после последнего поиска (обычно пусто) */
  earlier: string
  /** фильтры последнего поиска (в т.ч. при 0 машин — чтобы согласие «usuń» знало, что чистить) */
  previous?: CarSearchParams
  /** сколько машин нашёл последний searchCars (0 важно отличать от непустой выдачи) */
  lastTotalDocs?: number
  /** вопрос, которым закончился последний ответ ассистента: «Usunąć filtr ceny?» */
  offer?: string
  /** какой фильтр ассистент предложил снять в последнем вопросе */
  offeredRemoval?: FilterGroup
  lastTool?: SearchTool
}

interface DialogMessage {
  role: string
  parts: readonly unknown[]
}
type LoosePart = {
  type?: string
  text?: string
  state?: string
  output?: {
    appliedParams?: unknown
    totalDocs?: unknown
    notes?: { emptyHint?: { filter?: unknown; countWithout?: unknown }[] }
  }
}

/** Собирает контекст из сообщений чата. Прошлые фильтры берём из результата инструмента, а не из текста. */
export function dialogContext(messages: readonly DialogMessage[]): DialogContext {
  const textOf = (m: DialogMessage) =>
    (m.parts as LoosePart[]).map((p) => (p.type === 'text' ? p.text ?? '' : '')).join(' ').trim()
  const last = messages.map((m) => m.role).lastIndexOf('user')
  if (last < 0) return { userText: '', earlier: '' }

  let previous: CarSearchParams | undefined
  let lastTotalDocs: number | undefined
  let lastTool: SearchTool | undefined
  let pending: string[] = []
  for (const message of messages.slice(0, last)) {
    if (message.role === 'user') {
      pending.push(textOf(message).replace(/\s+/g, ' '))
      continue
    }
    for (const part of message.parts as LoosePart[]) {
      if (part.state !== 'output-available') continue
      const tool = part.type === 'tool-searchCars' ? 'searchCars' : part.type === 'tool-getPriceStats' ? 'getPriceStats' : undefined
      if (!tool || !part.output?.appliedParams) continue
      const applied = CarSearchParamsSchema.safeParse(part.output.appliedParams)
      if (!applied.success) continue
      // статистика считается без бюджета — он остаётся в силе для следующего поиска
      const budget = tool === 'getPriceStats'
        ? { priceMin: applied.data.priceMin ?? previous?.priceMin, priceMax: applied.data.priceMax ?? previous?.priceMax }
        : {}
      previous = { ...applied.data, ...budget }
      if (tool === 'searchCars' && typeof part.output.totalDocs === 'number') {
        lastTotalDocs = part.output.totalDocs
      }
      lastTool = tool
      pending = []
    }
  }
  const before = messages[last - 1]
  const offer = before?.role === 'assistant' ? lastQuestion(textOf(before)) : undefined
  const beforeEmptyHint = before?.role === 'assistant'
    ? (before.parts as LoosePart[]).find((p) => p.type === 'tool-searchCars' && p.state === 'output-available')?.output?.notes?.emptyHint
    : undefined
  const offeredRemoval = offeredFilterRemoval(offer, beforeEmptyHint)
  return {
    userText: textOf(messages[last]).slice(0, 1000),
    // Если в истории уже есть реальный результат инструмента (previous), промежуточные
    // не-поисковые реплики («напиши стих про Audi», «ы», «нет») не должны менять состояние фильтров.
    earlier: previous ? '' : pending.filter(Boolean).join('\n').slice(-4000),
    ...(previous ? { previous } : {}),
    ...(lastTotalDocs != null ? { lastTotalDocs } : {}),
    ...(offer ? { offer } : {}),
    ...(offeredRemoval ? { offeredRemoval } : {}),
    ...(lastTool ? { lastTool } : {}),
  }
}

/** Последнее предложение текста, если это вопрос. */
export function lastQuestion(text: string): string | undefined {
  return text.trim().match(/[^.!?\n]+\?$/u)?.[0].trim().slice(0, 500)
}
