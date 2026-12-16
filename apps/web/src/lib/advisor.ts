/**
 * Ассистент-советчик: делает из поиска разговор о выборе машины.
 *
 * Всё считается только по данным из базы (карточки последнего поиска и медиана рынка),
 * модель здесь ничего не придумывает. Тексты — шаблоны на трёх языках.
 *
 * Что умеет:
 *  1. «какая из них лучше?» — выбирает из показанных карточек самую выгодную относительно рынка;
 *  2. «а что по пробегу у них?» — пересказывает пробег / годы / цены показанных машин и предлагает ограничение;
 *  3. «помоги выбрать», «первая машина», «езжу 80 км в день» — ведёт подбор по шагам вопросами;
 *  4. «вот эта первая норм?» — оценивает одну карточку: цена против рынка и пробег за год;
 *  5. «покажи её» после совета — ссылка на объявление машины, которую назвал советчик;
 *  6. после выдачи задаёт следующий вопрос, если важного критерия (бюджет, назначение) ещё нет.
 */
import { CITIES, FILTER_GROUPS, readTextFacts, type Car, type CarSearchParams } from '@car/shared'
import type { ChatMessage } from '@/lib/chat'
import { listingHref } from '@/lib/car-format'
import type { Locale } from '@/lib/i18n'

/** 54300 → «54 300» (обычный пробел: ответ потом снова читает readTextFacts) */
const num = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

// ---------- 1. что спрашивает пользователь ----------

const BEST_PICK = /(как(?:ая|ую|ой)\s+(?:из\s+них\s+|мне\s+)?(?:лу[чт]ш\p{L}*|взять|выбрать|брать)|что\s+(?:лучше\s+)?(?:взять|брать|посоветуешь)|что\s+посовету|котор\p{L}+\s+(?:лучше|взять|выбрать)|kt[oóu]r\p{L}*\s+(?:z\s+nich\s+)?(?:najle[pb]|le[pb][sr]?z|lepi|wzi|wybra)|co\s+(?:polecasz|wybra[ćc]|wzi[aą][ćc])|kt[oó]ry\s+polecasz|which\s+(?:one\s+)?(?:is\s+)?(?:the\s+)?best|which\s+(?:one\s+)?should\s+i|which\s+(?:one\s+)?would\s+you\s+(?:pick|choose|take|buy)|what\s+(?:do\s+you|would\s+you)\s+recommend)/iu

const ABOUT = {
  mileage: /(пробег|przebieg|mileage|how\s+many\s+km)/iu,
  year: /(год[аы]?\s+выпуска|какого\s+года|по\s+годам|сколько\s+(?:им\s+)?лет|rocznik|ile\s+maj[aą]\s+lat|how\s+old|what\s+year)/iu,
  price: /(по\s+цен|какие\s+цены|ceny\s+(?:s[aą]|maj)|jakie\s+ceny|what\s+about\s+(?:the\s+)?price|price\s+range)/iu,
}
/** вопрос о показанных машинах, а не новый фильтр: «а чё по пробегу у них?», «jaki mają przebieg?» */
const ABOUT_RESULTS = /(у\s+них|у\s+этих|по\s+пробегу|по\s+годам|по\s+цен|чё\s+по|че\s+по|что\s+по|как\s+(?:там\s+)?с|maj[aą]|te\s+auta|tych|they|them|these|those|what\s+about)/iu

const HELP_CHOOSE = /(помоги\s+(?:мне\s+)?(?:выбрать|подобрать|определиться)|не\s+разбираюсь|не\s+знаю[,]?\s+(?:что|какую|какой)|перв(?:ая|ую)\s+машин|перв(?:ое|ый)\s+авто|только\s+(?:сдал|получил)\s+(?:на\s+)?права|pom[oó][żz]\s+(?:mi\s+)?(?:wybra|dobra)|nie\s+wiem[,]?\s+(?:co|jak\p{L}*)|nie\s+znam\s+si[eę]|pierwsze\s+auto|pierwszy\s+samoch|help\s+me\s+(?:choose|pick|decide|find)|don'?t\s+know\s+(?:what|which)|first\s+car)/iu

/** «первая / вторая / третья» карточка: номер (0, 1, 2) и вопрос «норм? стоит брать?» */
const ORDINALS = [/(?<!\p{L})(?:перв\p{L}*|pierwsz\p{L}*|first)/iu, /(?<!\p{L})(?:втор\p{L}*|drug\p{L}*|second)/iu, /(?<!\p{L})(?:трет\p{L}*|trzeci\p{L}*|third)/iu]
const ONE_CAR = /(норм|стоит|брать|как\s+тебе|хорош|годн|warto|dobr|opłaca|okej|(?<!\p{L})ok(?!\p{L})|good|worth|think)/iu

function askedCarIndex(text: string): number | null {
  if (!ONE_CAR.test(text) && !/\?\s*$/.test(text)) return null
  const index = ORDINALS.findIndex((re) => re.test(text))
  return index >= 0 ? index : null
}

/** «dojeżdżam 80 km do pracy», «езжу 60 км в день» — сколько человек проезжает за день */
function dailyKm(text: string): number | null {
  const m = text.toLowerCase().match(/(\d{1,4})\s*(?:км|km|kilometr\p{L}*|километр\p{L}*)\s*(?:do\s+pracy|dziennie|codziennie|в\s+день|до\s+работы|на\s+работу|каждый\s+день|a\s+day|per\s+day|daily|to\s+work)/u)
  return m ? Number(m[1]) : null
}

/** Есть ли в сообщении конкретный фильтр — тогда это поиск, а не вопрос к советчику. */
function hasFilters(text: string): boolean {
  const f = readTextFacts(text)
  return Boolean(
    f.brands.length || f.models.length || f.bodyTypes.length || f.fuelTypes.length || f.transmission ||
    f.colors.length || f.city || f.numbers.length || f.family || f.cargo || f.cityCar || f.seats,
  )
}

// ---------- 2. последние показанные карточки ----------

type ToolPart = { type?: string; state?: string; output?: { docs?: Car[]; appliedParams?: CarSearchParams } }

/** Карточки из последнего ответа ассистента с поиском (то, что пользователь видит на экране). */
export function lastShownCars(messages: readonly ChatMessage[]): Car[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'assistant') continue
    for (const part of messages[i].parts as ToolPart[]) {
      if (part.type === 'tool-searchCars' && part.state === 'output-available' && Array.isArray(part.output?.docs)) {
        return part.output.docs
      }
    }
  }
  return []
}

// ---------- 3. ответы ----------

/**
 * Самая выгодная из показанных. Оценка = цена / медиана рынка + штраф за пробег:
 * каждые 100 000 км добавляют 0.1 (как будто машина на 10% дороже).
 * Без штрафа «лучшей» оказывалась дешёвая машина с пробегом 380 000 км.
 */
function bestPick(cars: Car[]): { car: Car; belowMarket: number | null } | null {
  if (!cars.length) return null
  const withMarket = cars.filter((c) => c.market_median)
  if (withMarket.length) {
    const ratio = (c: Car) => c.price_zl / c.market_median!
    const score = (c: Car) => ratio(c) + c.mileage_km / 1_000_000
    const best = [...withMarket].sort((a, b) => score(a) - score(b))[0]
    return { car: best, belowMarket: Math.round((1 - ratio(best)) * 100) }
  }
  // медианы нет — берём самую свежую с наименьшим пробегом
  const best = [...cars].sort((a, b) => b.year - a.year || a.mileage_km - b.mileage_km)[0]
  return { car: best, belowMarket: null }
}

/** пробег лучшей машины, округлённый вверх до 50 000: 14 900 → 50 000, 112 000 → 150 000 */
const roundUp = (km: number) => Math.max(50000, Math.ceil(km / 50000) * 50000)

function bestPickAnswer(cars: Car[], locale: Locale): string {
  const pick = bestPick(cars)!
  const c = pick.car
  const market = pick.belowMarket == null
    ? ''
    : pick.belowMarket > 0
      ? { ru: ` — на ${pick.belowMarket}% дешевле медианы похожих объявлений (${num(c.market_median!)} zł)`, pl: ` — ${pick.belowMarket}% taniej niż mediana podobnych ogłoszeń (${num(c.market_median!)} zł)`, en: ` — ${pick.belowMarket}% below the median of similar listings (${num(c.market_median!)} zł)` }[locale]
      : { ru: ` — цена около рынка (медиана ${num(c.market_median!)} zł)`, pl: ` — cena blisko rynku (mediana ${num(c.market_median!)} zł)`, en: ` — priced around the market (median ${num(c.market_median!)} zł)` }[locale]
  // большой пробег у «лучшей» — значит, все показанные такие; честно говорим и предлагаем ограничение («да» его применит)
  const highMileage = c.mileage_km > 200000
  const ending = highMileage
    ? { ru: 'Но пробег у показанных машин большой. Ограничить пробег до 200 000 км?', pl: 'Ale pokazane auta mają duży przebieg. Ograniczyć przebieg do 200 000 km?', en: 'But the cars shown have high mileage. Limit mileage to 200 000 km?' }[locale]
    : { ru: `Ограничить пробег до ${num(roundUp(c.mileage_km))} км?`, pl: `Ograniczyć przebieg do ${num(roundUp(c.mileage_km))} km?`, en: `Limit mileage to ${num(roundUp(c.mileage_km))} km?` }[locale]
  return {
    ru: `Из показанных я бы присмотрелся к ${c.name}, ${c.year} г.: ${num(c.price_zl)} zł${market}, пробег ${num(c.mileage_km)} км. Техническое состояние и историю по объявлению не проверить — это стоит уточнить у продавца. ${ending}`,
    pl: `Z pokazanych przyjrzałbym się ${c.name}, ${c.year} r.: ${num(c.price_zl)} zł${market}, przebieg ${num(c.mileage_km)} km. Stanu technicznego i historii nie da się sprawdzić z ogłoszenia — warto zapytać sprzedawcę. ${ending}`,
    en: `Of the cars shown I would look at ${c.name}, ${c.year}: ${num(c.price_zl)} zł${market}, ${num(c.mileage_km)} km. Condition and history are not in the listing — ask the seller. ${ending}`,
  }[locale]
}

function aboutAnswer(field: keyof typeof ABOUT, cars: Car[], locale: Locale): string {
  const n = cars.length
  if (field === 'mileage') {
    const km = cars.map((c) => c.mileage_km).sort((a, b) => a - b)
    // предлагаем порог около середины показанных: «давай» применит его как mileageMax
    const limit = Math.max(50000, Math.round(km[Math.floor(n / 2)] / 10000) * 10000)
    return {
      ru: `У показанных ${n} машин пробег от ${num(km[0])} до ${num(km[n - 1])} км. Ограничить пробег до ${num(limit)} км?`,
      pl: `Pokazane auta (${n}) mają przebieg od ${num(km[0])} do ${num(km[n - 1])} km. Ograniczyć przebieg do ${num(limit)} km?`,
      en: `The ${n} cars shown have ${num(km[0])}–${num(km[n - 1])} km. Limit mileage to ${num(limit)} km?`,
    }[locale]
  }
  if (field === 'year') {
    const years = cars.map((c) => c.year).sort((a, b) => a - b)
    // все карточки одного года (обычно когда сначала самые дешёвые) — «2005–2005» звучит странно
    if (years[0] === years[n - 1]) {
      return {
        ru: `Все показанные машины ${years[0]} года — сейчас сначала идут самые дешёвые. Показать сначала поновее?`,
        pl: `Wszystkie pokazane auta są z ${years[0]} r. — teraz najpierw są najtańsze. Pokazać najpierw nowsze?`,
        en: `All the cars shown are from ${years[0]} — the cheapest come first now. Show newer ones first?`,
      }[locale]
    }
    return {
      ru: `Показанные машины ${years[0]}–${years[n - 1]} годов. Оставить только не старше какого-то года? Напиши, например, «от 2018».`,
      pl: `Pokazane auta są z lat ${years[0]}–${years[n - 1]}. Zostawić tylko nowsze? Napisz np. „od 2018”.`,
      en: `The cars shown are from ${years[0]}–${years[n - 1]}. Want only newer ones? Write e.g. "from 2018".`,
    }[locale]
  }
  const prices = cars.map((c) => c.price_zl).sort((a, b) => a - b)
  return {
    ru: `Цены показанных машин — от ${num(prices[0])} до ${num(prices[n - 1])} zł. Назови бюджет, и я оставлю только подходящие.`,
    pl: `Ceny pokazanych aut: od ${num(prices[0])} do ${num(prices[n - 1])} zł. Podaj budżet, a zostawię tylko pasujące.`,
    en: `The cars shown cost ${num(prices[0])}–${num(prices[n - 1])} zł. Tell me your budget and I will keep only matching ones.`,
  }[locale]
}

/**
 * Мнение об одной машине: цена против медианы похожих и пробег за год.
 * Обычно проезжают 10–20 тысяч км в год — с этим и сравниваем.
 */
function oneCarAnswer(car: Car, locale: Locale): string {
  const age = Math.max(1, new Date().getFullYear() - car.year)
  const perYear = Math.round(car.mileage_km / age / 1000) * 1000
  let price = ''
  if (car.market_median) {
    const diff = Math.round((car.price_zl / car.market_median - 1) * 100)
    const median = num(car.market_median)
    if (diff <= -5) price = { ru: `на ${-diff}% дешевле медианы похожих (${median} zł)`, pl: `${-diff}% taniej niż mediana podobnych (${median} zł)`, en: `${-diff}% below the median of similar cars (${median} zł)` }[locale]
    else if (diff >= 5) price = { ru: `на ${diff}% дороже медианы похожих (${median} zł)`, pl: `${diff}% drożej niż mediana podobnych (${median} zł)`, en: `${diff}% above the median of similar cars (${median} zł)` }[locale]
    else price = { ru: `цена около рынка (медиана ${median} zł)`, pl: `cena blisko rynku (mediana ${median} zł)`, en: `priced around the market (median ${median} zł)` }[locale]
  }
  const mileage =
    perYear > 20000
      ? { ru: `пробег большой для её возраста — около ${num(perYear)} км в год`, pl: `przebieg duży jak na wiek — ok. ${num(perYear)} km rocznie`, en: `high mileage for its age — about ${num(perYear)} km a year` }[locale]
      : perYear < 8000
        ? { ru: `пробег небольшой — около ${num(perYear)} км в год`, pl: `przebieg mały — ok. ${num(perYear)} km rocznie`, en: `low mileage — about ${num(perYear)} km a year` }[locale]
        : { ru: `пробег обычный — около ${num(perYear)} км в год`, pl: `przebieg typowy — ok. ${num(perYear)} km rocznie`, en: `normal mileage — about ${num(perYear)} km a year` }[locale]
  const parts = [price, mileage].filter(Boolean).join('; ')
  return {
    ru: `${car.name}, ${car.year} г., ${num(car.price_zl)} zł: ${parts}. Состояние и историю по объявлению не проверить — спроси у продавца.`,
    pl: `${car.name}, ${car.year} r., ${num(car.price_zl)} zł: ${parts}. Stanu i historii nie sprawdzisz w ogłoszeniu — zapytaj sprzedawcę.`,
    en: `${car.name}, ${car.year}, ${num(car.price_zl)} zł: ${parts}. Condition and history are not in the listing — ask the seller.`,
  }[locale]
}

const HELP_ANSWER: Record<Locale, string> = {
  ru: 'Давай подберём по шагам. Скажи, сколько готов потратить и для чего машина: город, трасса или семья? Если это первая машина, обычно берут недорогую компактную — её проще парковать и не так жалко.',
  pl: 'Dobierzmy auto krok po kroku. Ile chcesz wydać i do czego ma służyć: miasto, trasa czy rodzina? Jeśli to pierwsze auto, zwykle wybiera się tanie i kompaktowe — łatwiej zaparkować i mniej szkoda.',
  en: 'Let us choose step by step. How much do you want to spend and what is the car for: city, highway or family? For a first car people usually pick something cheap and compact — easier to park and less to worry about.',
}

function tripAnswer(km: number, locale: Locale): string {
  // много ездит — экономичное топливо; вопрос в конце — предложение, «да» применит дизель и гибрид
  return {
    ru: `${km} км в день — это много, на таком пробеге обычно выгоднее дизель или гибрид. Показать дизели и гибриды?`,
    pl: `${km} km dziennie to sporo — przy takim przebiegu zwykle opłaca się diesel albo hybryda. Pokazać diesle i hybrydy?`,
    en: `${km} km a day is a lot — at that distance a diesel or a hybrid usually pays off. Show diesels and hybrids?`,
  }[locale]
}

/** Если общий совет уже звучал, второй раз спрашиваем только бюджет — без повтора целого абзаца. */
const HELP_AGAIN: Record<Locale, string> = {
  ru: 'Понял. Тогда главное — бюджет: сколько примерно готов потратить?',
  pl: 'Jasne. To najważniejsze jest budżet: ile mniej więcej chcesz wydać?',
  en: 'Got it. Then the main thing is the budget: roughly how much do you want to spend?',
}

/** «какие города есть?», «в каких городах?», «jakie miasta?», «which cities?» */
const CITIES_QUESTION = /(как\p{L}*\s+город|в\s+как\p{L}*\s+город|список\s+город|jaki\p{L}*\s+miast|w\s+jaki\p{L}*\s+miast|lista\s+miast|(?:which|what)\s+cities|list\s+of\s+cities)/iu

function citiesAnswer(locale: Locale): string {
  const list = CITIES.join(", ")
  return {
    ru: `Машины есть в этих городах: ${list}. Напиши нужный — отфильтрую.`,
    pl: `Auta są w tych miastach: ${list}. Napisz, które miasto — zawężę wyniki.`,
    en: `There are cars in these cities: ${list}. Tell me which one and I will filter.`,
  }[locale]
}

/** Тексты прошлых ответов ассистента — чтобы не повторять одни и те же вопросы. */
function assistantTexts(messages: readonly ChatMessage[]): string[] {
  return messages
    .filter((m) => m.role === 'assistant')
    .map((m) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' '))
}

/**
 * Ответ советчика или null, если сообщение — обычный поиск.
 * Вызывается до модели: здесь всё решают правила, поэтому ответы предсказуемы.
 */
/** «pokaż ją», «покажи её», «show it» — открыть машину, которую советчик только что назвал */
const SHOW_IT = /(^\s*(?:покажи|открой|poka[zż]|otw[oó]rz|show(?:\s+me)?|open)\s*[!.]?\s*$|poka[zż]\s+(?:mi\s+)?(?:j[aą]|go|t[eę]|to\s+auto)|otw[oó]rz\s+(?:j[aą]|go)|покажи\s+(?:мне\s+)?(?:е[её]|его|эту|этот)|открой\s+(?:е[её]|его|эту)|show\s+(?:me\s+)?(?:it|that\s+one|this\s+one)|open\s+it)/iu

/** «покажи вторую», «pokaż drugą», «show the second one» — номер карточки */
const SHOW_NTH = /(покажи|открой|poka[zż]|otw[oó]rz|show|open)/iu

/** «сколько ей лет?», «jaki ma przebieg?», «how old is it?» — вопрос про машину, которую только что назвали */
const ABOUT_IT = /((?<!\p{L})(?:ей|её|ее|неё|нее|ней|ему|jej|niej|it|its)(?!\p{L})|(?<!\p{L})(?:ile|jaki|jak[aą])\s+ma(?!\p{L}))/iu

/** машина из показанных, которую назвал последний ответ ассистента (по названию) */
function mentionedCar(cars: Car[], messages: readonly ChatMessage[]): Car | null {
  // последние ответы ассистента: после «да» на предложение машина могла быть названа на шаг раньше
  const last = assistantTexts(messages).slice(-3).reverse().find((t) => cars.some((c) => t.includes(c.name))) ?? ''
  // одинаковые названия бывают у разных объявлений — сверяем ещё и цену
  return cars.find((c) => last.includes(c.name) && last.includes(`${num(c.price_zl)} zł`)) ?? cars.find((c) => last.includes(c.name)) ?? null
}

function showItAnswer(car: Car, locale: Locale): string {
  const link = `[${car.name}, ${car.year}, ${num(car.price_zl)} zł](${listingHref(car)})`
  return {
    ru: `Вот она: ${link} — откроется страница объявления с фото и всеми характеристиками.`,
    pl: `Proszę: ${link} — otworzy się strona ogłoszenia ze zdjęciami i wszystkimi parametrami.`,
    en: `Here it is: ${link} — the listing page opens with photos and all the details.`,
  }[locale]
}

const WHICH_ONE: Record<Locale, string> = {
  ru: 'Какую именно показать? Напиши номер карточки (первая, вторая…) или спроси, какая из них лучше.',
  pl: 'Które auto pokazać? Napisz numer karty (pierwsza, druga…) albo zapytaj, które z nich najlepsze.',
  en: 'Which one should I show? Tell me the card number (first, second…) or ask which one is best.',
}

export function advisorAnswer(userText: string, messages: readonly ChatMessage[], locale: Locale): string | null {
  const cars = lastShownCars(messages)
  const filters = hasFilters(userText)

  if (CITIES_QUESTION.test(userText)) return citiesAnswer(locale)

  const index = askedCarIndex(userText)
  if (cars.length && SHOW_NTH.test(userText)) {
    const nth = ORDINALS.findIndex((re) => re.test(userText))
    if (nth >= 0 && cars[nth]) return showItAnswer(cars[nth], locale)
    // «покажи самую дешёвую / najtańszą / the cheapest» — из показанных карточек
    if (/(дешёв|дешев|najtańsz|najtansz|cheapest)/iu.test(userText)) {
      return showItAnswer([...cars].sort((a, b) => a.price_zl - b.price_zl)[0], locale)
    }
  }
  if (cars.length && SHOW_IT.test(userText)) {
    const car = mentionedCar(cars, messages)
    if (car) return showItAnswer(car, locale)
    // машину ещё не называли — спрашиваем, какую именно, а не здороваемся заново
    return WHICH_ONE[locale]
  }
  const it = cars.length && !filters && ABOUT_IT.test(userText) ? mentionedCar(cars, messages) : null
  if (it) return oneCarAnswer(it, locale)
  if (cars.length && !filters && BEST_PICK.test(userText)) return bestPickAnswer(cars, locale)
  if (index != null && cars[index] && !filters && !HELP_CHOOSE.test(userText)) return oneCarAnswer(cars[index], locale)
  if (cars.length && !filters && ABOUT_RESULTS.test(userText)) {
    for (const field of ['mileage', 'year', 'price'] as const) {
      if (ABOUT[field].test(userText)) return aboutAnswer(field, cars, locale)
    }
  }
  const km = dailyKm(userText)
  if (km != null && km >= 50) return tripAnswer(km, locale)
  // «какую лучше взять?» без показанных машин — тоже просьба помочь с выбором
  if (!filters && (HELP_CHOOSE.test(userText) || BEST_PICK.test(userText) || km != null)) {
    const saidBefore = assistantTexts(messages).some((t) => t.includes(HELP_ANSWER[locale]))
    return saidBefore ? HELP_AGAIN[locale] : HELP_ANSWER[locale]
  }
  return null
}

/**
 * «Вариантов много — можно сузить: …» — предлагаем только то, что ещё не выбрано:
 * если коробку уже указали, спрашивать про коробку странно.
 */
function narrowQuestion(params: CarSearchParams): Record<Locale, string> {
  const options = [
    { set: Boolean(params.transmission), ru: 'коробка', pl: 'skrzynia', en: 'gearbox' },
    { set: Boolean(params.fuelTypes?.length), ru: 'топливо', pl: 'paliwo', en: 'fuel' },
    { set: params.mileageMax != null || params.mileageMin != null, ru: 'пробег', pl: 'przebieg', en: 'mileage' },
    { set: Boolean(params.city), ru: 'город', pl: 'miasto', en: 'city' },
  ].filter((o) => !o.set)
  if (!options.length) return { ru: '', pl: '', en: '' }
  // «a, b или c»
  const list = (locale: Locale, or: string) => {
    const words = options.map((o) => o[locale])
    return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} ${or} ${words.at(-1)}`
  }
  return {
    ru: `Вариантов много — можно сузить: ${list('ru', 'или')}?`,
    pl: `Ofert jest dużo — zawęzić: ${list('pl', 'czy')}?`,
    en: `That is a lot — narrow it down by ${list('en', 'or')}?`,
  }
}

/**
 * Следующий вопрос после выдачи, чтобы разговор шёл к выбору:
 * сначала бюджет, потом назначение (кузов), потом — сузить большую выдачу.
 */
export function nextQuestion(params: CarSearchParams, totalDocs: number, locale: Locale, messages: readonly ChatMessage[]): string {
  if (!totalDocs) return ''
  const QUESTIONS = {
    budget: { ru: 'Какой у тебя бюджет?', pl: 'Jaki masz budżet?', en: 'What is your budget?' },
    purpose: { ru: 'Для чего машина: город, семья или дальние поездки?', pl: 'Do czego auto: miasto, rodzina czy dłuższe trasy?', en: 'What is the car for: city, family or long trips?' },
    narrow: narrowQuestion(params),
    compare: { ru: 'Спроси, какая из них лучше, — сравню с рынком.', pl: 'Zapytaj, która z nich najlepsza — porównam z rynkiem.', en: 'Ask me which one is best — I will compare them with the market.' },
  }
  // по порядку: бюджет → назначение → сузить → сравнить
  const wanted: (keyof typeof QUESTIONS)[] = []
  if (params.priceMax == null && params.priceMin == null) wanted.push('budget')
  if (!params.bodyTypes?.length && !params.brands?.length && !params.model) wanted.push('purpose')
  if (totalDocs > 100) wanted.push('narrow')
  if (totalDocs <= 100) wanted.push('compare')
  // уже спрошенное не повторяем: пользователь сам решит, отвечать ли
  const said = assistantTexts(messages).join(' ')
  // сравниваем начало вопроса до « — »: у «сузить» хвост меняется в зависимости от фильтров
  const next = wanted.find((key) => QUESTIONS[key][locale] && !said.includes(QUESTIONS[key][locale].split(' — ')[0]))
  return next ? QUESTIONS[next][locale] : ''
}

/**
 * Машин 0. Сервер считает, без какого фильтра машины нашлись бы (emptyHint), и сортирует по количеству.
 * Но логичнее сначала предложить снять то, что пользователь добавил только что:
 * «BMW 3 до 40 тысяч» → «а если не старше 2015» → 0 → «убрать фильтр года?», а не «убрать марку?».
 */
export function preferJustAdded<T extends { filter: string; countWithout: number }>(
  hints: T[],
  applied: CarSearchParams,
  previous: CarSearchParams | undefined,
): T[] {
  const changed = (filter: string) => {
    const keys = (FILTER_GROUPS as Record<string, readonly (keyof CarSearchParams)[]>)[filter] ?? []
    return keys.some((k) => JSON.stringify(applied[k] ?? null) !== JSON.stringify(previous?.[k] ?? null))
  }
  const fresh = hints.find((h) => h.countWithout > 0 && changed(h.filter))
  return fresh ? [fresh, ...hints.filter((h) => h !== fresh)] : hints
}
