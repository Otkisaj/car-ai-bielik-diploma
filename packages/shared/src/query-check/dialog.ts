/**
 * Разговор из нескольких сообщений: что значит новая реплика относительно уже найденного.
 *
 * Состояние поиска — это фильтры, которые сервер применил в прошлый раз (appliedParams).
 * Мы не угадываем их заново из склеенного текста: новая реплика только меняет состояние —
 * добавляет, заменяет или снимает фильтр, либо начинает поиск заново.
 */
import { CarSearchParamsSchema, type CarSearchParams } from '../search'
import { DATA_LIMITS } from './data-limits'
import { readTextFacts } from './read-text'

/** Группы фильтров. Те же имена использует подсказка о пустом результате. */
export const FILTER_GROUPS = {
  brand: ['brands', 'model'],
  model: ['model'],
  price: ['priceMin', 'priceMax'],
  year: ['yearMin', 'yearMax'],
  mileage: ['mileageMax'],
  horsepower: ['horsepowerMin', 'horsepowerMax'],
  fuel: ['fuelTypes'],
  body: ['bodyTypes'],
  gearbox: ['transmission'],
  color: ['colors'],
  city: ['city'],
} as const satisfies Record<string, readonly (keyof CarSearchParams)[]>
export type FilterGroup = keyof typeof FILTER_GROUPS

const NOUNS: Record<FilterGroup, string> = {
  brand: String.raw`марк\p{L}*|бренд\p{L}*|mark(?:a|i|ę|ach|ą)|brands?|makes?`,
  model: String.raw`модел\p{L}*|model(?:u|i|e)?`,
  price: String.raw`цен\p{L}*|бюджет\p{L}*|стоимост\p{L}*|cen(?:a|y|ę|ie|ą|owy|owe|owego)|budżet\p{L}*|prices?|budget`,
  year: String.raw`год(?:а|у|ом)?|rok(?:u|iem)?|rocznik\p{L}*|years?`,
  mileage: String.raw`пробег\p{L}*|przebieg\p{L}*|mileage`,
  horsepower: String.raw`мощност\p{L}*|moc(?:y|ą)?|power|horsepower`,
  fuel: String.raw`топлив\p{L}*|paliw\p{L}*|fuel`,
  body: String.raw`кузов\p{L}*|nadwozi\p{L}*|body`,
  gearbox: String.raw`короб\p{L}*|skrzyni\p{L}*|gearbox|transmission`,
  color: String.raw`цвет\p{L}*|kolor\p{L}*|colou?rs?`,
  city: String.raw`город\p{L}*|miast\p{L}*|mieści\p{L}*|city|cities|location`,
}
const REMOVE = String.raw`убери|убрать|убирай|сними|снять|удали|удалить|сбрось|отмени|без\s+(?:ограничен|лимит|фильтр)\p{L}*|люб(?:ой|ая|ое|ые|ую|ого|ом|ым|ых)|не\s?важ\p{L}*|вс[её]\s+равно|usuń|usunąć|zdejmij|skasuj|bez\s+(?:limit|ogranicze|filtr)\p{L}*|dowoln\p{L}*|obojętn\p{L}*|nieważn\p{L}*|każd\p{L}*|remove|drop|any|no\s+(?:limit|filter)\p{L}*|without\s+(?:a\s+)?(?:limit|filter)\p{L}*`
const INDIFFERENT = String.raw`не\s?важ\p{L}*|любой|любая|любые|без\s+разницы|obojętn\p{L}*|nieważn\p{L}*|bez\s+znaczenia|dowoln\p{L}*|doesn'?t\s+matter|not\s+important|any`
const L = String.raw`(?<![\p{L}\p{N}])`
const R = String.raw`(?![\p{L}\p{N}])`

const removalRules = (Object.keys(NOUNS) as FilterGroup[]).map((group) => {
  const noun = `${L}(?:${NOUNS[group]})${R}`
  // «все марки» — снять фильтр, «без бюджета» — снять бюджет; для остальных полей эти слова неоднозначны
  const extra = group === 'brand' ? '|все|wszystkie|all' : group === 'price' ? '|без|bez|without' : ''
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
  if (ANYWHERE.test(text) && !found.includes('city')) found.push('city')
  return found
}

/** «Начнём заново», «nowe wyszukiwanie», «clear all filters» — прежние фильтры больше не действуют. */
export const isNewSearch = (text: string) =>
  /(нов(?:ый|ого)\s+поиск|(?:начн|нача)\p{L}*\s+(?:заново|сначала|с\s+начала|с\s+нуля)|забудь|(?:сбрось|сбросить|очисти|убери|удали|сними)\s+(?:вс[её]\s+)?фильтры|сбрось\s+(?:вс[её]|поиск)|now(?:e|ego)\s+wyszukiwani|od\s+(?:nowa|początku|zera)|zapomnij|(?:wyczyść|usuń|zresetuj)\s+(?:wszystkie\s+)?filtry|start\s+over|new\s+search|(?:clear|reset|remove)\s+(?:all\s+)?(?:the\s+)?filters)/iu.test(text)

const YES = 'давай(?:те)?|да|ага|угу|ок|окей|хорошо|конечно|покажи|tak|dobrze|jasne|pewnie|poproszę|pokaż|ok(?:ay)?|yes|yeah|sure|please|go ahead|show (?:me|them)'
/** Короткое согласие на предложение ассистента: «давай», «да, покажи», «tak», «sure». */
export const AGREEMENT = new RegExp(`^\\s*(?:${YES})(?:[\\s.!,)]+(?:${YES}))*[\\s.!,)]*$`, 'iu')

/** Вопрос о рыночной цене. «По хорошей цене» — это просьба найти машину, а не вопрос. */
export const isPriceQuestion = (text: string) =>
  /(сколько\s+(?:\p{L}+\s+){0,2}сто[ия]т|средн\p{L}*\s+(?:\p{L}+\s+)?(?:цен|стоим)|медиан|(?<!по\s)(?:хорош|нормальн|адекватн|справедлив|рыночн|выгодн)\p{L}*\s+(?:ли\s+)?(?:\p{L}+\s+)?цен|цена\s+(?:\p{L}+\s+)?(?:хорош|нормальн|адекватн|справедлив)|ile\s+(?:\p{L}+\s+){0,2}koszt|średni\p{L}*\s+cen|mediana|(?:dobra|uczciwa|rynkowa|normalna)\s+(?:to\s+)?cena|cena\s+(?:\p{L}+\s+)?(?:dobra|uczciwa|rynkowa)|how\s+much\s+(?:is|are|does|do|would)|(?:average|median|typical)\s+(?:\p{L}+\s+)?price|(?<!at\s(?:a\s)?)(?:good|fair|market)\s+price|worth\s+(?:the|it))/iu.test(text)

const CAR_WORDS = /(?<!\p{L})(машин|авто(?!р)|тачк|объявлен|предложен|вариант|samoch|aut(?:o|a|em)?(?!\p{L})|pojazd|ogłosze|ofert|cars?(?!\p{L})|vehicle|listing)/iu
const ANOTHER_TASK = /(?<!\p{L})(стих|анекдот|рецепт|песн|сочинен|перевед|wiersz|żart|przepis|piosenk|przetłumacz|poem|joke|recipe|song|essay|translate)/iu

export type SearchTool = 'searchCars' | 'getPriceStats'

/**
 * Какой инструмент выполнить. Модель 4.5B часто путает их в уточнениях, поэтому ясные
 * случаи решает текст, а выбор модели остаётся для неоднозначных.
 */
export function decideTool(
  text: string,
  modelTool: SearchTool | 'none',
  context: { hasSearch: boolean; offer?: string; lastTool?: SearchTool },
): SearchTool | 'none' {
  if (ANOTHER_TASK.test(text)) return 'none'
  if (AGREEMENT.test(text)) return context.hasSearch || context.offer ? 'searchCars' : 'none'

  const f = readTextFacts(text)
  const ex = f.excluded
  const namesCar = Boolean(
    f.brands.length || f.models.length || f.missingBrands.length || f.bodyTypes.length || f.fuelTypes.length ||
    f.transmission || f.seats || f.family,
  )
  const refines = Boolean(
    f.colors.length || f.city || f.numbers.length || f.sorts.length || (f.bareLimit && context.hasSearch) ||
    ex.brands.length || ex.models.length || ex.colors.length || ex.bodyTypes.length || ex.fuelTypes.length || ex.transmission || ex.city,
  )
  const carWords = CAR_WORDS.test(text)

  if (isPriceQuestion(text)) return namesCar || refines || carWords || context.hasSearch ? 'getPriceStats' : 'none'
  if (removedFilters(text).length && (context.hasSearch || namesCar || refines)) return 'searchCars'
  if (namesCar || refines) {
    // «а для Audi?» сразу после вопроса о цене — это снова вопрос о цене
    const stillPrices = context.lastTool === 'getPriceStats' && modelTool === 'getPriceStats' && !/покаж|найд|ищ|poka[zż]|znajd|szuk|show|find/iu.test(text)
    return stillPrices ? 'getPriceStats' : 'searchCars'
  }
  const asksMissingData = Object.values(DATA_LIMITS).some((d) => d.words.test(text))
  if (asksMissingData && (context.hasSearch || carWords)) return 'searchCars'
  if (carWords) return modelTool === 'none' ? 'none' : 'searchCars'
  return 'none'
}

export interface DialogContext {
  /** последнее сообщение пользователя */
  userText: string
  /** реплики пользователя после последнего удачного поиска (обычно пусто) */
  earlier: string
  /** фильтры последнего удачного поиска */
  previous?: CarSearchParams
  /** вопрос, которым закончился последний ответ ассистента: «Убрать фильтр цены?» */
  offer?: string
  lastTool?: SearchTool
}

interface DialogMessage {
  role: string
  parts: readonly unknown[]
}
type LoosePart = { type?: string; text?: string; state?: string; output?: { appliedParams?: unknown } }

/** Собирает контекст из сообщений чата. Прошлые фильтры берём из результата инструмента, а не из текста. */
export function dialogContext(messages: readonly DialogMessage[]): DialogContext {
  const textOf = (m: DialogMessage) =>
    (m.parts as LoosePart[]).map((p) => (p.type === 'text' ? p.text ?? '' : '')).join(' ').trim()
  const last = messages.map((m) => m.role).lastIndexOf('user')
  if (last < 0) return { userText: '', earlier: '' }

  let previous: CarSearchParams | undefined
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
      lastTool = tool
      pending = []
    }
  }
  const before = messages[last - 1]
  const offer = before?.role === 'assistant' ? lastQuestion(textOf(before)) : undefined
  return {
    userText: textOf(messages[last]).slice(0, 1000),
    earlier: pending.filter(Boolean).join('\n').slice(-4000),
    ...(previous ? { previous } : {}),
    ...(offer ? { offer } : {}),
    ...(lastTool ? { lastTool } : {}),
  }
}

/** Последнее предложение текста, если это вопрос. */
export function lastQuestion(text: string): string | undefined {
  return text.trim().match(/[^.!?\n]+\?$/u)?.[0].trim().slice(0, 500)
}
