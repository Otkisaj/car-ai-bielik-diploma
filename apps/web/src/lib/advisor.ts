/**
 * Ассистент-советчик: делает из поиска разговор о выборе машины.
 *
 * Всё считается только по данным из базы (карточки последнего поиска и медиана рынка),
 * модель здесь ничего не придумывает. Тексты — польские шаблоны, клиенту идут сразу, без пересказа Bielik.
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

// сленг: «какая норм / топ / годная», «чё брать», «która spoko», «co bierzemy», «top pick»
const BEST_PICK = /(как(?:ая|ую)\s+(?:тут\s+|из\s+них\s+)?(?:норм|топ|годн|катит|огонь)|ч[её]\s+(?:брать|взять|посоветуешь)|(?:что|какую)\s+бы\s+(?:ты\s+)?взял|самая\s+(?:годная|топовая|норм\p{L}*)|kt[oó]r\p{L}*\s+(?:spoko|git|bra[cć]|bierzemy)|co\s+bierzemy|(?:co|kt[oó]r\p{L}*)\s+by[sś]\s+wzi[aą][lł]|what\s+would\s+you\s+(?:get|buy|take)|(?:best|top)\s+pick|which\s+(?:one\s+)?is\s+(?:legit|solid)|как(?:ая|ую|ой)\s+(?:из\s+них\s+|мне\s+)?(?:лу[чт]ш\p{L}*|взять|выбрать|брать)|что\s+(?:лучше\s+)?(?:взять|брать|посоветуешь)|что\s+посовету|котор\p{L}+\s+(?:лучше|взять|выбрать)|kt[oóu]r\p{L}*\s+(?:z\s+nich\s+)?(?:najle[pb]|le[pb][sr]?z|lepi|wzi|wybra)|jak\p{L}*\s+(?:jest\s+|by\s+)?(?:z\s+nich\s+)?najle[pb]|najle[pb]\p{L}*\s+(?:ze?|spo[sś]r[oó]d|w[sś]r[oó]d)\s+(?:znalezion|pokazan|nich|tych)|co\s+(?:polecasz|wybra[ćc]|wzi[aą][ćc])|kt[oó]ry\s+polecasz|which\s+(?:one\s+)?(?:is\s+)?(?:the\s+)?best|which\s+(?:one\s+)?should\s+i|which\s+(?:one\s+)?would\s+you\s+(?:pick|choose|take|buy)|what\s+(?:do\s+you|would\s+you)\s+recommend)/iu

const ABOUT = {
  mileage: /(пробег|przebieg|mileage|how\s+many\s+km)/iu,
  year: /(год[аы]?\s+выпуска|какого\s+года|по\s+годам|сколько\s+(?:им\s+)?лет|rocznik|ile\s+maj[aą]\s+lat|how\s+old|what\s+year)/iu,
  price: /(по\s+цен|какие\s+цены|ceny\s+(?:s[aą]|maj)|jakie\s+ceny|what\s+about\s+(?:the\s+)?price|price\s+range)/iu,
}
/** вопрос о показанных машинах, а не новый фильтр: «а чё по пробегу у них?», «jaki mają przebieg?» */
const ABOUT_RESULTS = /(у\s+них|у\s+этих|по\s+пробегу|по\s+годам|по\s+цен|чё\s+по|че\s+по|что\s+по|как\s+(?:там\s+)?с|maj[aą]|te\s+auta|tych|they|them|these|those|what\s+about)/iu

const HELP_CHOOSE = /(помоги\s+(?:мне\s+)?(?:выбрать|подобрать|определиться)|не\s+разбираюсь|не\s+знаю[,]?\s+(?:что|какую|какой)|перв(?:ая|ую)\s+машин|перв(?:ое|ый)\s+авто|только\s+(?:сдал|получил)\s+(?:на\s+)?права|pom[oó][żz]\s+(?:mi\s+)?(?:wybra|dobra)|nie\s+wiem[,]?\s+(?:co|jak\p{L}*)|nie\s+znam\s+si[eę]|pierwsze\s+auto|pierwszy\s+samoch|help\s+me\s+(?:choose|pick|decide|find)|don'?t\s+know\s+(?:what|which)|first\s+car)/iu

/**
 * Номер карточки: «первая / druga / third» или «nr 2», «№2», «#2», «номер 2» (индекс 0 — первая).
 * Сравнение подписывает машины «Nr 1 / №1», поэтому номер цифрой тоже должен работать.
 */
const ordinal = (words: string, n: number) =>
  new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})|(?:(?<!\\p{L})(?:nr|numer\\p{L}*|номер\\p{L}*|number)\\.?\\s*|[№#]\\s*)${n}(?!\\d)`, 'iu')
const ORDINALS = [
  ordinal('перв\\p{L}*|pierwsz\\p{L}*|first', 1),
  ordinal('втор\\p{L}*|drug\\p{L}*|second', 2),
  ordinal('трет\\p{L}*|trzeci\\p{L}*|third', 3),
  // у 4–6 только точные окончания: иначе «пятьдесят» или «czwartek» стали бы номером карточки
  ordinal('четв[её]рт(?:ая|ую|ой|ый|ое)|czwart(?:a|ą|y|e|ego|ej)|fourth', 4),
  ordinal('пят(?:ая|ую|ой|ый|ое)|pi[aą]t(?:a|ą|y|e|ego|ej)|fifth', 5),
  ordinal('шест(?:ая|ую|ой|ый|ое)|sz[oó]st(?:a|ą|y|e|ego|ej)|sixth', 6),
]
/** «nr 2», «№2» — это номер карточки, а не число из запроса (не бюджет и не год) */
const CARD_NUMBER = /(?:(?<!\p{L})(?:nr|numer\p{L}*|номер\p{L}*|number)\.?\s*|[№#]\s*)\d+/giu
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
function rankCars(cars: Car[]): Car[] {
  const score = (c: Car) => c.price_zl / c.market_median! + c.mileage_km / 1_000_000
  const withMarket = cars.filter((c) => c.market_median).sort((a, b) => score(a) - score(b))
  // медианы нет — сначала самые свежие с наименьшим пробегом
  const rest = cars.filter((c) => !c.market_median).sort((a, b) => b.year - a.year || a.mileage_km - b.mileage_km)
  return [...withMarket, ...rest]
}

function bestPick(cars: Car[]): { car: Car; belowMarket: number | null } | null {
  const best = rankCars(cars)[0]
  if (!best) return null
  return { car: best, belowMarket: best.market_median ? Math.round((1 - best.price_zl / best.market_median) * 100) : null }
}

/** пробег лучшей машины, округлённый вверх до 50 000: 14 900 → 50 000, 112 000 → 150 000 */
const roundUp = (km: number) => Math.max(50000, Math.ceil(km / 50000) * 50000)

function bestPickAnswer(cars: Car[]): string {
  const pick = bestPick(cars)!
  const c = pick.car
  const market = pick.belowMarket == null
    ? ''
    : pick.belowMarket <= -5
      ? ` — ${-pick.belowMarket}% drożej niż mediana podobnych ogłoszeń (${num(c.market_median!)} zł), tańszych wśród pokazanych nie ma`
    : pick.belowMarket >= 5
      ? ` — ${pick.belowMarket}% taniej niż mediana podobnych ogłoszeń (${num(c.market_median!)} zł)`
      : ` — cena blisko rynku (mediana ${num(c.market_median!)} zł)`
  // большой пробег у «лучшей» — значит, все показанные такие; честно говорим и предлагаем ограничение («да» его применит)
  const highMileage = c.mileage_km > 200000
  const ending = highMileage
    ? 'Ale pokazane auta mają duży przebieg. Ograniczyć przebieg do 200 000 km?'
    : `Ograniczyć przebieg do ${num(roundUp(c.mileage_km))} km?`
  return `Z pokazanych przyjrzałbym się ${c.name}, ${c.year} r.: ${num(c.price_zl)} zł${market}, przebieg ${num(c.mileage_km)} km. Stanu technicznego i historii nie da się sprawdzić z ogłoszenia — warto zapytać sprzedawcę. ${ending}`
}

function aboutAnswer(field: keyof typeof ABOUT, cars: Car[]): string {
  const n = cars.length
  if (field === 'mileage') {
    const km = cars.map((c) => c.mileage_km).sort((a, b) => a - b)
    // предлагаем порог около середины показанных: «давай» применит его как mileageMax
    const limit = Math.max(50000, Math.round(km[Math.floor(n / 2)] / 10000) * 10000)
    return `Pokazane auta (${n}) mają przebieg od ${num(km[0])} do ${num(km[n - 1])} km. Ograniczyć przebieg do ${num(limit)} km?`
  }
  if (field === 'year') {
    const years = cars.map((c) => c.year).sort((a, b) => a - b)
    // все карточки одного года (обычно когда сначала самые дешёвые) — «2005–2005» звучит странно
    if (years[0] === years[n - 1]) {
      return `Wszystkie pokazane auta są z ${years[0]} r. — teraz najpierw są najtańsze. Pokazać najpierw nowsze?`
    }
    return `Pokazane auta są z lat ${years[0]}–${years[n - 1]}. Zostawić tylko nowsze? Napisz np. „od 2018”.`
  }
  const prices = cars.map((c) => c.price_zl).sort((a, b) => a - b)
  return `Ceny pokazanych aut: od ${num(prices[0])} do ${num(prices[n - 1])} zł. Podaj budżet, a zostawię tylko pasujące.`
}

/**
 * Мнение об одной машине: цена против медианы похожих и пробег за год.
 * Обычно проезжают 10–20 тысяч км в год — с этим и сравниваем.
 */
function oneCarAnswer(car: Car): string {
  const age = Math.max(1, new Date().getFullYear() - car.year)
  const perYear = Math.round(car.mileage_km / age / 1000) * 1000
  let price = ''
  if (car.market_median) {
    const diff = Math.round((car.price_zl / car.market_median - 1) * 100)
    const median = num(car.market_median)
    if (diff <= -5) price = `${-diff}% taniej niż mediana podobnych (${median} zł)`
    else if (diff >= 5) price = `${diff}% drożej niż mediana podobnych (${median} zł)`
    else price = `cena blisko rynku (mediana ${median} zł)`
  }
  const mileage =
    perYear > 20000
      ? `przebieg duży jak na wiek — ok. ${num(perYear)} km rocznie`
      : perYear < 8000
        ? `przebieg mały — ok. ${num(perYear)} km rocznie`
        : `przebieg typowy — ok. ${num(perYear)} km rocznie`
  const parts = [price, mileage].filter(Boolean).join('; ')
  return `${car.name}, ${car.year} r., ${num(car.price_zl)} zł, przebieg ${num(car.mileage_km)} km: ${parts}. Stanu i historii nie sprawdzisz w ogłoszeniu — zapytaj sprzedawcę.`
}

const HELP_ANSWER = 'Dobierzmy auto krok po kroku. Ile chcesz wydać i do czego ma służyć: miasto, trasa czy rodzina? Jeśli to pierwsze auto, zwykle wybiera się tanie i kompaktowe — łatwiej zaparkować i mniej szkoda.'

function tripAnswer(km: number): string {
  // много ездит — экономичное топливо; вопрос в конце — предложение, «да» применит дизель и гибрид
  return `${km} km dziennie to sporo — przy takim przebiegu zwykle opłaca się diesel albo hybryda. Pokazać diesle i hybrydy?`
}

/** Если общий совет уже звучал, второй раз спрашиваем только бюджет — без повтора целого абзаца. */
const HELP_AGAIN = 'Jasne. To najważniejsze jest budżet: ile mniej więcej chcesz wydać?'

/** «какие города есть?», «в каких городах?», «jakie miasta?», «which cities?» */
const CITIES_QUESTION = /(как\p{L}*\s+город|в\s+как\p{L}*\s+город|список\s+город|jaki\p{L}*\s+miast|w\s+jaki\p{L}*\s+miast|lista\s+miast|(?:which|what)\s+cities|list\s+of\s+cities)/iu

function citiesAnswer(): string {
  const list = CITIES.join(", ")
  return `Auta są w tych miastach: ${list}. Napisz, które miasto — zawężę wyniki.`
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
// сленг: «скинь ссылку», «кинь её», «dawaj link», «send me the link»
const SHOW_IT = /((?:кинь|скинь|дай|давай)\s+(?:мне\s+)?(?:ссылк|линк|е[её]|её)|(?:daj|wy[sś]lij|pode[sś]lij|dawaj)\s+(?:mi\s+)?(?:link|j[aą])|(?:send|drop|give)\s+(?:me\s+)?(?:the\s+)?link|^\s*(?:покажи|открой|poka[zż]|otw[oó]rz|show(?:\s+me)?|open)\s*[!.]?\s*$|poka[zż]\s+(?:mi\s+)?(?:j[aą]|go|t[eę]|to\s+auto)|otw[oó]rz\s+(?:j[aą]|go)|покажи\s+(?:мне\s+)?(?:е[её]|его|эту|этот)|открой\s+(?:е[её]|его|эту)|show\s+(?:me\s+)?(?:it|that\s+one|this\s+one)|open\s+it)/iu

/** «покажи вторую», «pokaż drugą», «show the second one» — номер карточки */
const SHOW_NTH = /(покажи|открой|poka[zż]|otw[oó]rz|show|open)/iu

/** «сколько ей лет?», «jaki ma przebieg?», «how old is it?» — вопрос про машину, которую только что назвали */
const ABOUT_IT = /((?<!\p{L})(?:ей|её|ее|неё|нее|ней|ему|jej|niej|it|its)(?!\p{L})|(?<!\p{L})(?:ile|jaki|jak[aą])\s+(?:ona\s+|on\s+)?ma(?!\p{L}))/iu

/** «почему именно она?», «dlaczego ta?», «why this one?» — объяснить выбор советчика */
// сленг: «чё она?», «нафига эта», «чем она круче», «czemu akurat ta», «how come»
const WHY = /(ч[её]\s+(?:она|эта|в\s+ней)|нафига|нахрена|с\s+чего\s+(?:бы|вдруг)|чем\s+(?:она|эта)\s+(?:круче|лучше|хороша)|czemu\s+akurat|co\s+w\s+niej\s+(?:takiego|fajnego)|how\s+come|what'?s\s+so\s+(?:good|special)|почему|зачем|чем\s+она\s+лучше|dlaczego|czemu|why)/iu

function whyAnswer(car: Car): string {
  const age = Math.max(1, new Date().getFullYear() - car.year)
  const perYear = Math.round(car.mileage_km / age / 1000) * 1000
  const diff = car.market_median ? Math.round((car.price_zl / car.market_median - 1) * 100) : null
  const median = car.market_median ? num(car.market_median) : ''
  const price = diff == null
    ? 'brak mediany rynkowej, więc patrzyłem na rocznik i przebieg'
    : diff <= -5
      ? `jest ${-diff}% tańsze niż mediana podobnych ogłoszeń (${median} zł)`
      : diff >= 5
        ? `jest ${diff}% droższe niż mediana (${median} zł), ale pozostałe pokazane są jeszcze droższe względem rynku albo mają większy przebieg`
        : `cena blisko rynku (mediana ${median} zł)`
  return `Porównuję pokazane auta pod dwoma względami: cena wobec mediany podobnych ogłoszeń i przebieg. ${car.name}: ${price}; przebieg ${num(car.mileage_km)} km — ok. ${num(perYear)} km rocznie. Wyposażenia i stanu nie ocenię z ogłoszenia — lepiej zapytać sprzedawcę.`
}

/** машина из показанных, которую назвал последний ответ ассистента (по названию) */
function mentionedCar(cars: Car[], messages: readonly ChatMessage[]): Car | null {
  // последние ответы ассистента: после «да» на предложение машина могла быть названа на шаг раньше
  const last = assistantTexts(messages).slice(-3).reverse().find((t) => cars.some((c) => t.includes(c.name))) ?? ''
  // одинаковые названия бывают у разных объявлений — сверяем ещё и цену
  return cars.find((c) => last.includes(c.name) && last.includes(`${num(c.price_zl)} zł`)) ?? cars.find((c) => last.includes(c.name)) ?? null
}

/** все машины, которые назвал последний ответ ассистента: после сравнения «pokaż je» — это обе */
function mentionedCars(cars: Car[], messages: readonly ChatMessage[]): Car[] {
  const last = assistantTexts(messages).slice(-3).reverse().find((t) => cars.some((c) => t.includes(c.name))) ?? ''
  const exact = cars.filter((c) => last.includes(c.name) && last.includes(`${num(c.price_zl)} zł`))
  return exact.length ? exact : cars.filter((c) => last.includes(c.name))
}

const carLink = (car: Car) => `[${car.name}, ${car.year}, ${num(car.price_zl)} zł](${listingHref(car)})`

function showItAnswer(car: Car): string {
  const link = carLink(car)
  return `Proszę: ${link} — otworzy się strona ogłoszenia ze zdjęciami i wszystkimi parametrami.`
}

/** «pokaż je / ich / obie», «покажи их / обе», «show them / both» — открыть все машины, которые только что назвали */
const SHOW_THEM = /(poka[zż]\s+(?:mi\s+)?(?:je|ich|obie|oba|obydw\p{L}*|te\s+(?:dwa|dwie|auta))|(?:daj|wy[sś]lij|pode[sś]lij|dawaj)\s+(?:mi\s+)?(?:linki|je|ich)|покажи\s+(?:мне\s+)?(?:их|обе|оба|эти\s+(?:две|два|машины))|(?:кинь|скинь|дай|давай)\s+(?:мне\s+)?(?:ссылки|их|обе)|show\s+(?:me\s+)?(?:them|both|those)|(?:send|give)\s+(?:me\s+)?(?:the\s+)?links|open\s+(?:them|both))(?!\p{L})/iu

function showThemAnswer(list: Car[]): string {
  if (list.length === 1) return showItAnswer(list[0])
  const links = list.map(carLink)
  const and = ' i '
  const joined = `${links.slice(0, -1).join(', ')}${and}${links[links.length - 1]}`
  return `Proszę: ${joined} — otworzą się strony ogłoszeń ze zdjęciami i wszystkimi parametrami.`
}

const WHICH_ONE = 'Które auto pokazać? Napisz numer karty (pierwsza, druga…) albo zapytaj, które z nich najlepsze.'

const userTexts = (messages: readonly ChatMessage[]) =>
  messages.filter((m) => m.role === 'user').map((m) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' '))

/** «сравни первую и вторую», «porównaj je», «compare them» — две карточки рядом: цена к рынку и пробег */
const COMPARE = /(сравни|сравнить|сравнение|por[oó]wnaj|por[oó]wna[cć]|por[oó]wnanie|compare)/iu

/** «porównaj dwie najlepsze», «сравни две лучшие», «compare the best two» */
const TWO_BEST = /(najlep\p{L}*|лучш(?:ие|их)|(?<!\p{L})(?:best|top)(?!\p{L}))/iu

/** номера карточек, названные в сообщении: «первую и третью», «nr 1 i nr 3» */
const pickedCards = (cars: Car[], text: string) => ORDINALS.map((re, i) => (re.test(text) && cars[i] ? i : -1)).filter((i) => i >= 0)

function compareAnswer(cars: Car[], userText: string): string {
  // «первую и третью» — эти две; «две лучшие» — две самые выгодные (та же оценка, что в «какая лучше»); иначе первые две
  const picked = pickedCards(cars, userText)
  const best = rankCars(cars).slice(0, 2).map((c) => cars.indexOf(c)).sort((a, b) => a - b)
  const [i, j] = picked.length >= 2 ? picked : TWO_BEST.test(userText) ? best : [0, 1]
  const diff = (c: Car) => (c.market_median ? Math.round((c.price_zl / c.market_median - 1) * 100) : null)
  const market = (c: Car) => {
    const d = diff(c)
    if (d == null) return 'brak mediany'
    if (d < 0) return `${-d}% taniej niż mediana`
    if (d > 0) return `${d}% drożej niż mediana`
    return 'równo z medianą'
  }
  const line = (k: number) => {
    const c = cars[k]
    return `Nr ${k + 1} — ${c.name}, ${c.year} r.: ${num(c.price_zl)} zł (${market(c)}), przebieg ${num(c.mileage_km)} km.`
  }
  const a = cars[i]
  const b = cars[j]
  const cheaper = diff(a) == null || diff(b) == null || diff(a) === diff(b) ? null : diff(a)! < diff(b)! ? i : j
  const lessKm = a.mileage_km === b.mileage_km ? null : a.mileage_km < b.mileage_km ? i : j
  let verdict = ''
  if (cheaper != null && cheaper === lessKm) {
    verdict = `I cenowo, i przebiegiem lepiej wypada nr ${cheaper + 1}.`
  } else {
    const parts = [
      cheaper != null ? `względem rynku korzystniej wypada nr ${cheaper + 1}` : '',
      lessKm != null ? `mniejszy przebieg ma nr ${lessKm + 1}` : '',
    ].filter(Boolean).join(', ')
    if (parts) verdict = parts.charAt(0).toUpperCase() + parts.slice(1) + '.'
  }
  return [line(i), line(j), verdict].filter(Boolean).join(' ')
}

/** «для дальних поездок», «na długie trasy», «for long trips» — фильтра для этого нет, предлагаем экономичное топливо */
const LONG_TRIPS = /(дальн\p{L}*\s+(?:поезд|дорог|путешеств|расстоян)\p{L}*|(?:по|на|для)\s+трасс\p{L}*|d[łl]ug\p{L}*\s+tras\p{L}*|d[łl]u[żz]sz\p{L}*\s+tras\p{L}*|(?:w|na)\s+tras(?:ę|e|y|a|ie)(?!\p{L})|long\s+(?:trips?|drives?|distances?|journeys?)|highways?|road\s+trips?)/iu

// вопрос тот же, что у tripAnswer: «да» на него включает дизели и гибриды
const LONG_TRIP_ANSWER = 'Na długie trasy zwykle opłaca się diesel albo hybryda — w trasie mniej palą. Pokazać diesle i hybrydy?'

export function advisorAnswer(userText: string, messages: readonly ChatMessage[]): string | null {
  const cars = lastShownCars(messages)
  // «nr 2» — номер карточки, а не фильтр
  const filters = hasFilters(userText.replace(CARD_NUMBER, ' '))

  if (CITIES_QUESTION.test(userText)) return citiesAnswer()
  if (cars.length >= 2 && !filters && COMPARE.test(userText)) return compareAnswer(cars, userText)

  const index = askedCarIndex(userText)
  // «pokaż je / ich / obie» после сравнения — ссылки на все названные машины
  if (cars.length && SHOW_THEM.test(userText)) {
    const named = mentionedCars(cars, messages)
    return named.length ? showThemAnswer(named.slice(0, 3)) : WHICH_ONE
  }
  if (cars.length && SHOW_NTH.test(userText)) {
    // «pokaż nr 2», «покажи первую и третью»
    const picked = pickedCards(cars, userText)
    if (picked.length) return showThemAnswer(picked.map((i) => cars[i]))
    // «покажи самую дешёвую / najtańszą / the cheapest» — из показанных карточек
    if (/(дешёв|дешев|najtańsz|najtansz|cheapest)/iu.test(userText)) {
      return showItAnswer([...cars].sort((a, b) => a.price_zl - b.price_zl)[0])
    }
  }
  if (cars.length && SHOW_IT.test(userText)) {
    const car = mentionedCar(cars, messages)
    if (car) return showItAnswer(car)
    // машину ещё не называли — спрашиваем, какую именно, а не здороваемся заново
    return WHICH_ONE
  }
  const why = cars.length && !filters && WHY.test(userText) ? mentionedCar(cars, messages) : null
  if (why) return whyAnswer(why)
  const it = cars.length && !filters && ABOUT_IT.test(userText) ? mentionedCar(cars, messages) : null
  if (it) return oneCarAnswer(it)
  if (cars.length && !filters && BEST_PICK.test(userText)) return bestPickAnswer(cars)
  if (index != null && cars[index] && !filters && !HELP_CHOOSE.test(userText)) return oneCarAnswer(cars[index])
  if (cars.length && !filters && ABOUT_RESULTS.test(userText)) {
    for (const field of ['mileage', 'year', 'price'] as const) {
      if (ABOUT[field].test(userText)) return aboutAnswer(field, cars)
    }
  }
  const km = dailyKm(userText)
  if (km != null && km >= 50) return tripAnswer(km)
  if (!filters && LONG_TRIPS.test(userText)) return LONG_TRIP_ANSWER
  // «какую лучше взять?» без показанных машин — тоже просьба помочь с выбором
  if (!filters && (HELP_CHOOSE.test(userText) || BEST_PICK.test(userText) || km != null)) {
    const saidBefore = assistantTexts(messages).some((t) => t.includes(HELP_ANSWER))
    return saidBefore ? HELP_AGAIN : HELP_ANSWER
  }
  return null
}

/**
 * «Вариантов много — можно сузить: …» — предлагаем только то, что ещё не выбрано:
 * если коробку уже указали, спрашивать про коробку странно.
 */
function narrowQuestion(params: CarSearchParams): string {
  const options = [
    { set: Boolean(params.transmission), word: 'skrzynia' },
    { set: Boolean(params.fuelTypes?.length), word: 'paliwo' },
    { set: params.mileageMax != null || params.mileageMin != null, word: 'przebieg' },
    { set: Boolean(params.city), word: 'miasto' },
  ].filter((o) => !o.set)
  if (!options.length) return ''
  // «a, b или c»
  const words = options.map((o) => o.word)
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} czy ${words.at(-1)}`
  return `Ofert jest dużo — zawęzić: ${list}?`
}

/**
 * Следующий вопрос после выдачи, чтобы разговор шёл к выбору:
 * сначала бюджет, потом назначение (кузов), потом — сузить большую выдачу.
 */
export function nextQuestion(params: CarSearchParams, totalDocs: number, locale: Locale, messages: readonly ChatMessage[]): string {
  if (!totalDocs) return ''
  const QUESTIONS = {
    budget: 'Jaki masz budżet?',
    purpose: 'Do czego auto: miasto, rodzina czy dłuższe trasy?',
    narrow: narrowQuestion(params),
    compare: 'Zapytaj, która z nich najlepsza — porównam z rynkiem.',
  }
  // по порядку: бюджет → назначение → сузить → сравнить
  const wanted: (keyof typeof QUESTIONS)[] = []
  if (params.priceMax == null && params.priceMin == null) wanted.push('budget')
  // назначение уже назвали («для дальних поездок») — второй раз не спрашиваем
  const purposeSaid = userTexts(messages).some((t) => LONG_TRIPS.test(t))
  if (!params.bodyTypes?.length && !params.brands?.length && !params.model && !purposeSaid) wanted.push('purpose')
  if (totalDocs > 100) wanted.push('narrow')
  if (totalDocs <= 100) wanted.push('compare')
  // уже спрошенное не повторяем: пользователь сам решит, отвечать ли
  const said = assistantTexts(messages).join(' ')
  // сравниваем начало вопроса до « — »: у «сузить» хвост меняется в зависимости от фильтров
  const next = wanted.find((key) => QUESTIONS[key] && !said.includes(QUESTIONS[key].split(' — ')[0]))
  return next ? QUESTIONS[next] : ''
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
