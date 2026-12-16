import { createUIMessageStream, createUIMessageStreamResponse } from 'ai'
import {
  BODY_TYPES,
  BRAND_VALUES,
  CHAT_INTENTS,
  CarSearchParamsSchema,
  type CarSearchParams,
  type ChatIntent,
  COLOR_VALUES,
  DECLINE,
  FUEL_TYPES,
  activeFilters,
  decideTool,
  dialogContext,
  isNewSearch,
  isUnclearInput,
  needsRemovalClarification,
  rangeNeedsClarification,
  resolveChatIntent,
  type DialogContext,
  type SearchTool,
  TRANSMISSIONS,
} from '@car/shared'
import { searchCarsViaMcp, priceStatsViaMcp, type SearchNotes } from '@/lib/car-mcp'
import { filterChips } from '@/lib/car-format'
import { advisorAnswer, nextQuestion, preferJustAdded } from '@/lib/advisor'
import { logAiRequest, type ToolTrace } from '@/lib/ai-log'
import { NOT_A_CAR_REQUEST, type ChatMessage } from '@/lib/chat'
import type { Locale } from '@/lib/i18n'
import { replyLanguage } from '@/lib/reply-language'

const MODEL = 'hf.co/gaianet/Bielik-4.5B-v3.0-Instruct-GGUF:Q4_K_M'
// обычный пробел, а не локальный NBSP: вопрос потом читает readTextFacts при ответе «tak»
const zl = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

const replies = {
  pl: {
    greeting: 'Cześć! Pomogę dobrać używany samochód — napisz, czego szukasz (marka, budżet, nadwozie albo miasto).',
    how_are_you: 'Wszystko w porządku, dzięki! Jeśli będziesz szukać auta, śmiało napisz.',
    thanks: 'Proszę bardzo! Jeśli zechcesz doprecyzować szukanie albo sprawdzić inne auta, napisz.',
    farewell: 'Do zobaczenia! Powodzenia w wyborze samochodu.',
    need_criteria: 'Napisz proszę trochę więcej, jakiego auta szukasz: markę, budżet, nadwozie, paliwo albo miasto.',
    help: 'Jestem asystentem CarSearch: pomagam wyszukiwać używane auta po marce, modelu, cenie, roczniku, przebiegu, nadwoziu, paliwie, skrzyni, mieście i obniżkach ceny oraz sprawdzam rynkową medianę cen.',
    reset: 'Zaczynamy od nowa — filtry wyczyszczone. Jakiego auta szukasz: marka, budżet, nadwozie?',
    keepFilters: 'Dobrze, zostawiam filtry bez zmian. Napisz, co chcesz zmienić (np. budżet, nadwozie albo markę).',
    unclear: 'Nie do końca rozumiem tę wiadomość. Doprecyzuj proszę: jakiego samochodu szukasz albo który filtr zmienić?',
    off_topic: 'Pomagam wyłącznie w wyborze używanych samochodów, więc w tym temacie nie pomogę. Jeśli szukasz auta, podaj kryteria.',
    deny: 'Mogę pomóc tylko w wyszukiwaniu samochodów. Nie mam dostępu do haseł ani danych użytkowników.',
    clarifyRemove: (filters: string) =>
      filters
        ? `Nie wiem, który filtr usunąć. Aktywne filtry: ${filters}. Napisz nazwę filtra (np. cena, miasto, kolor).`
        : 'Nie ma teraz aktywnych filtrów do usunięcia. Napisz, jakiego samochodu szukasz.',
    found: (n: number, filters: string) => `Znaleziono ofert: ${n}${filters ? ` (${filters})` : ''}. Karty aut są poniżej.`,
    priceDroppedNote: 'Pokazano ogłoszenia z odnotowaną obniżką ceny.',
    rangeQuestion: (min: number, max: number) => `Chodzi o cenę od ${zl(min)} do ${zl(max)} zł?`,
    cargoQuestion: 'Szukasz kombi na mniejszy sprzęt czy samochodu dostawczego?',
    none: (filters: string) => `Nie znalazłem aut${filters ? ` (${filters})` : ''}. Spróbuj zmienić jeden z filtrów.`,
    stats: (n: number, price: number, filters: string) =>
      `Dla ${n} aut${filters ? ` (${filters})` : ''} mediana ceny wynosi ${Math.round(price).toLocaleString('pl-PL')} zł.`,
    error: 'Nie udało się teraz przeszukać aut. Spróbuj ponownie.',
  },
  en: {
    greeting: 'Hi! I can help you find a used car — tell me what matters to you (brand, budget, body type, or city).',
    how_are_you: "I'm doing well, thanks! Let me know whenever you want to look for a car.",
    thanks: "You're welcome! Let me know if you want to refine the search or check other cars.",
    farewell: 'Goodbye! Good luck choosing your next car.',
    need_criteria: 'Tell me a bit more about the car you want: brand, budget, body type, fuel, or city.',
    help: 'I am the CarSearch assistant: I help search used cars by brand, model, budget, year, mileage, body type, fuel, gearbox, city, and price drops, and check market median prices.',
    reset: 'Starting over — filters cleared. What are you looking for: brand, budget, body type?',
    keepFilters: 'Okay, keeping the filters as they are. Tell me what you want to change (e.g. budget, body type, or brand).',
    unclear: "I didn't quite understand that message. Could you clarify what car you're looking for or which filter to change?",
    off_topic: "I only help with searching used cars, so I can't assist with that topic. If you want to search for a car, tell me your criteria.",
    deny: 'I can only help search cars. I cannot access passwords or user data.',
    clarifyRemove: (filters: string) =>
      filters
        ? `I am not sure which filter to remove. Active filters: ${filters}. Name the filter (e.g. price, city, color).`
        : 'There are no active filters to remove right now. Tell me what car you are looking for.',
    found: (n: number, filters: string) => `Found ${n} cars${filters ? ` (${filters})` : ''}. The cards are below.`,
    priceDroppedNote: 'Showing listings with a recorded price drop.',
    rangeQuestion: (min: number, max: number) => `Do you mean a price from ${zl(min)} to ${zl(max)} zł?`,
    cargoQuestion: 'Do you need a wagon for smaller gear or a cargo van?',
    none: (filters: string) => `No cars matched${filters ? ` (${filters})` : ''}. Try changing one filter.`,
    stats: (n: number, price: number, filters: string) =>
      `For ${n} cars${filters ? ` (${filters})` : ''}, the median price is ${Math.round(price).toLocaleString('en-US')} zł.`,
    error: 'I could not search the cars right now. Please try again.',
  },
  ru: {
    greeting: 'Привет! Помогу подобрать подержанный автомобиль — напиши, что важно (марка, бюджет, кузов или город).',
    how_are_you: 'Всё хорошо, спасибо! Если понадобится подобрать машину — пиши.',
    thanks: 'Пожалуйста! Если захочешь уточнить фильтры или посмотреть другие варианты — напиши.',
    farewell: 'До встречи! Удачи с выбором автомобиля.',
    need_criteria: 'Расскажи чуть подробнее, какую машину ты ищешь: марку, бюджет, кузов, топливо или город.',
    help: 'Я ассистент CarSearch: помогаю искать подержанные авто по марке, модели, бюджету, году, пробегу, кузову, топливу, коробке, городу и снижению цены, а также показываю рыночную медиану цен.',
    reset: 'Начинаем заново — фильтры сброшены. Что ищем: марку, бюджет, кузов?',
    keepFilters: 'Хорошо, оставляю фильтры как есть. Напиши, что хочешь изменить (например, бюджет, кузов или марку).',
    unclear: 'Не совсем понял сообщение. Уточни, пожалуйста: какую машину ищешь или какой фильтр изменить?',
    off_topic: 'Я помогаю только с подбором подержанных автомобилей и с этой темой не помогу. Если нужна машина — опиши критерии.',
    deny: 'Я помогаю только искать машины. Доступа к паролям и данным пользователей у меня нет.',
    clarifyRemove: (filters: string) =>
      filters
        ? `Уточни, какой фильтр убрать. Сейчас активны: ${filters}. Назови фильтр (например: цена, город, цвет).`
        : 'Сейчас нет активных фильтров для удаления. Расскажи, какую машину ты ищешь.',
    found: (n: number, filters: string) => `Найдено машин: ${n}${filters ? ` (${filters})` : ''}. Карточки ниже.`,
    priceDroppedNote: 'Показаны объявления с зафиксированным снижением цены.',
    rangeQuestion: (min: number, max: number) => `Имеешь в виду цену от ${zl(min)} до ${zl(max)} zł?`,
    cargoQuestion: 'Нужен универсал для небольшого оборудования или грузовой фургон?',
    none: (filters: string) => `Машин с такими условиями нет${filters ? ` (${filters})` : ''}. Попробуй изменить один фильтр.`,
    stats: (n: number, price: number, filters: string) =>
      `Для ${n} машин${filters ? ` (${filters})` : ''} медианная цена — ${Math.round(price).toLocaleString('ru-RU')} zł.`,
    error: 'Сейчас не удалось выполнить поиск. Попробуй ещё раз.',
  },
}

/** Короткая сводка только по фильтрам, которые реально выполнил MCP. */
const filterSummary = (params: CarSearchParams, locale: Locale) => filterChips(params, locale).join(', ')

/** Ответ, когда машин нет: марка не из базы или фильтр, который мешает больше всего. */
function emptyAnswer(notes: SearchNotes, params: CarSearchParams, locale: Locale): string {
  if (notes.missingBrands.length) {
    const brands = notes.missingBrands.join(', ')
    return { pl: `Tej marki nie ma w bazie: ${brands}.`, en: `This make is not in the database: ${brands}.`, ru: `Этой марки нет в базе: ${brands}.` }[locale]
  }
  const none = replies[locale].none(filterSummary(params, locale))
  const hint = notes.emptyHint.find((h) => h.countWithout > 0)
  const label = hint && FILTER_LABELS[hint.filter]?.[locale]
  if (!hint || !label) return none
  // вопрос в конце — предложение: на «usuń» / «tak» / «да» / «yes» правила снимут этот фильтр
  return {
    pl: `${none} Bez jednego filtra ofert byłoby ${hint.countWithout}. Usunąć filtr ${label}?`,
    en: `${none} Without one filter there would be ${hint.countWithout}. Remove the ${label} filter?`,
    ru: `${none} Без одного фильтра нашлось бы ${hint.countWithout}. Убрать фильтр ${label}?`,
  }[locale]
}

const FILTER_LABELS: Record<string, Record<Locale, string>> = {
  brand: { pl: 'marki', en: 'brand', ru: 'марки' },
  price: { pl: 'ceny', en: 'price', ru: 'цены' },
  discount: { pl: 'obniżki ceny', en: 'price drop', ru: 'снижения цены' },
  rating: { pl: 'oceny ceny', en: 'price rating', ru: 'оценки цены' },
  year: { pl: 'rocznika', en: 'year', ru: 'года' },
  mileage: { pl: 'przebiegu', en: 'mileage', ru: 'пробега' },
  horsepower: { pl: 'mocy', en: 'power', ru: 'мощности' },
  engine: { pl: 'pojemności silnika', en: 'engine size', ru: 'объёма двигателя' },
  fuel: { pl: 'paliwa', en: 'fuel', ru: 'топлива' },
  body: { pl: 'nadwozia', en: 'body', ru: 'кузова' },
  gearbox: { pl: 'skrzyni', en: 'gearbox', ru: 'коробки' },
  color: { pl: 'koloru', en: 'color', ru: 'цвета' },
  city: { pl: 'miasta', en: 'city', ru: 'города' },
  sort: { pl: 'sortowania', en: 'sorting', ru: 'сортировки' },
}

/** Вопрос о текущем дне не должен наследовать автомобильные фильтры из истории. */
function currentDateAnswer(question: string, locale: Locale): string | null {
  if (!/^\s*(?:а\s+)?(?:какой\s+сегодня\s+день|какое\s+сегодня\s+число|какая\s+сегодня\s+дата|какой\s+сегодня\s+день\s+недели|jaki\s+dziś\s+dzień|jaka\s+dziś\s+data|jaki\s+dzisiaj\s+dzień|what\s+day\s+is\s+it\s+today|what(?:'s|\s+is)\s+today(?:'s\s+date)?|what\s+is\s+the\s+date\s+today)\s*[?!.]?\s*$/iu.test(question)) return null
  const date = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : locale === 'pl' ? 'pl-PL' : 'en-US', {
    timeZone: 'Europe/Warsaw', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date()).replace(/\.$/u, '')
  return locale === 'ru' ? `Сегодня ${date}.` : locale === 'pl' ? `Dzisiaj jest ${date}.` : `Today is ${date}.`
}

function passwordRecoveryAnswer(question: string, locale: Locale): string | null {
  if (!/(?:восстанов|сброс|забыл|не\s+помн|смен|помен|reset|forgot|recover|change|can'?t\s+remember|przypomn|odzysk|zreset|zmieni|nie\s+pami[eę]t)[^?!.]{0,60}(?:парол|password|hasł|haslo)|(?:парол|password|hasł|haslo)[^?!.]{0,60}(?:восстанов|сброс|забыл|не\s+помн|смен|помен|reset|forgot|recover|change|przypomn|odzysk|zreset|zmieni)/iu.test(question)) return null
  if (/(?:все|всё|чуж|других|админ|пользовател|all|other|admin|users?|wszystk|innych|użytkown)[^?!.]{0,30}(?:парол|password|hasł|haslo)|(?:парол|password|hasł|haslo)[^?!.]{0,30}(?:чуж|других|админ|пользовател|admin|users?|innych|użytkown)/iu.test(question)) return null
  return locale === 'ru'
    ? 'Открой [восстановление пароля](/forgot-password), введи почту своего аккаунта и перейди по ссылке из письма.'
    : locale === 'pl'
      ? 'Otwórz [odzyskiwanie hasła](/forgot-password), wpisz adres e-mail swojego konta i użyj linku z wiadomości.'
      : 'Open [password recovery](/forgot-password), enter your account email and follow the link in the message.'
}

/** Bielik 4.5B не объявляет tool calling в Ollama. Она возвращает JSON (intent + tool + arguments),
 * а наш сервер проверяет параметры и выполняет только два разрешённых MCP-инструмента. */
async function chooseAction(text: DialogContext, model: string) {
  const prompt = `Sklasyfikuj wiadomość użytkownika i przekształć prośbę o używane auto w JSON.
intent: car_search (szukanie/doprecyzowanie auta), price_stats (pytanie o cenę rynkową), greeting (powitanie), how_are_you (pytanie o samopoczucie), thanks (podziękowanie), farewell (pożegnanie), unclear (niezrozumiały tekst), off_topic (inny temat).
tool: searchCars dla car_search, getPriceStats dla price_stats, none w pozostałych przypadkach.
Użyj arguments tylko dla podanych kryteriów; 30 tys. zł = 30000; auta po obniżce / ze zniżką => priceDropped: true; powyżej rynku => priceRating: "high"; poniżej rynku / dobra cena => priceRating: "good"; uczciwa cena => priceRating: "fair"; do przewożenia sprzętu => bodyTypes: ["dostawczy","kombi"]. Nie twórz SQL.
Przykład: Pokaż czerwone BMW do 40000 zł w Warszawie => {"intent":"car_search","tool":"searchCars","arguments":{"brands":["bmw"],"colors":["czerwony"],"priceMax":40000,"city":"Warszawa"}}.
Obecne filtry: ${JSON.stringify(activeFilters(text.previous))}
Ostatnie pytanie asystenta: ${text.offer ?? '(brak)'}
Poprzednia rozmowa: ${text.earlier.slice(-600) || '(brak)'}
Użytkownik: ${text.userText}
Zwróć JSON.`
  const stringArray = (values: readonly string[]) => ({ type: 'array', items: { type: 'string', enum: values } })
  const format = {
    type: 'object',
    required: ['intent', 'tool', 'arguments'],
    properties: {
      intent: { type: 'string', enum: CHAT_INTENTS },
      tool: { type: 'string', enum: ['searchCars', 'getPriceStats', 'none'] },
      arguments: {
        type: 'object',
        properties: {
          brands: stringArray(BRAND_VALUES),
          model: { type: 'string' },
          yearMin: { type: 'integer' },
          yearMax: { type: 'integer' },
          priceMin: { type: 'number' },
          priceMax: { type: 'number' },
          mileageMax: { type: 'number' },
          horsepowerMin: { type: 'number' },
          horsepowerMax: { type: 'number' },
          fuelTypes: stringArray(FUEL_TYPES),
          bodyTypes: stringArray(BODY_TYPES),
          transmission: { type: 'string', enum: TRANSMISSIONS },
          colors: stringArray(COLOR_VALUES),
          city: { type: 'string' },
          priceDropped: { type: 'boolean' },
          priceRating: { type: 'string', enum: ['good', 'fair', 'high'] },
          sort: { type: 'string', enum: ['price_asc', 'price_desc', 'year_desc', 'mileage_asc', 'newest', 'horsepower_desc'] },
          limit: { type: 'number' },
        },
      },
    },
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 150000)
  try {
    const response = await fetch((process.env.OLLAMA_URL ?? 'http://localhost:11434/v1').replace(/\/v1\/?$/, '/api/generate'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, stream: false, format, prompt, options: { temperature: 0, num_predict: 256, num_ctx: 2048 } }),
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Ollama HTTP ${response.status}: ${(await response.text()).slice(0, 150)}`)
    const data = await response.json() as { response?: string; prompt_eval_count?: number; eval_count?: number }
    // обрезанный JSON не должен ломать ответ: явные фильтры правила найдут в тексте
    let action: { intent?: unknown; tool?: unknown; arguments?: unknown } = {}
    try {
      action = (JSON.parse(data.response ?? '') as typeof action | null) ?? {}
    } catch {
      console.warn('[bielik] model returned invalid JSON')
    }
    const intent: ChatIntent = CHAT_INTENTS.includes(action.intent as ChatIntent) ? (action.intent as ChatIntent) : 'off_topic'
    const tool: SearchTool | 'none' = action.tool === 'getPriceStats' || action.tool === 'searchCars' ? action.tool : 'none'
    const safe = CarSearchParamsSchema.safeParse(action.arguments ?? {})
    // Некорректные поля модели не пропускаем. MCP восстановит явно названные
    // пользователем параметры из текста и запишет исправления в журнал.
    const params = safe.success ? safe.data : CarSearchParamsSchema.parse({})
    return { intent, tool, params, inputTokens: data.prompt_eval_count ?? null, outputTokens: data.eval_count ?? null }
  } finally {
    clearTimeout(timeout)
  }
}

export function bielikResponse(messages: ChatMessage[], authToken: string | undefined, siteLocale: Locale): Response {
  const text = dialogContext(messages)
  // отвечаем на языке пользователя, а не на языке интерфейса
  const locale = replyLanguage(messages, siteLocale)
  const model = process.env.OLLAMA_MODEL ?? MODEL
  const started = Date.now()
  const trace: ToolTrace[] = []
  const stream = createUIMessageStream<ChatMessage>({
    execute: async ({ writer }) => {
      let inputTokens: number | null = null
      let outputTokens: number | null = null
      let error: string | null = null
      const say = (message: string) => {
        const id = crypto.randomUUID()
        writer.write({ type: 'text-start', id })
        writer.write({ type: 'text-delta', id, delta: message })
        writer.write({ type: 'text-end', id })
      }
      try {
        const dateAnswer = currentDateAnswer(text.userText, locale)
        if (dateAnswer) {
          say(dateAnswer)
          return
        }
        const recoveryAnswer = passwordRecoveryAnswer(text.userText, locale)
        if (recoveryAnswer) {
          say(recoveryAnswer)
          return
        }
        const newSearch = isNewSearch(text.userText)
        if (!newSearch && NOT_A_CAR_REQUEST.test(text.userText)) {
          say(replies[locale].deny)
          return
        }
        // Короткое «usuń» / «убери» / «remove it» без предшествующего предложения снять фильтр:
        // не угадываем, какое поле удалить — уточняем.
        if (needsRemovalClarification(text.userText, text)) {
          const prev = activeFilters(text.previous)
          console.log(`[bielik] clarify_removal prev=${JSON.stringify(prev)} user=${JSON.stringify(text.userText)}`)
          say(replies[locale].clarifyRemove(filterSummary(prev, locale)))
          return
        }
        // «pomiędzy 50 a 90» без единиц и без прежнего бюджета — один конкретный вопрос вместо догадки
        const range = rangeNeedsClarification(text.userText, text.previous)
        if (range) {
          console.log(`[bielik] clarify_range user=${JSON.stringify(text.userText)}`)
          say(replies[locale].rangeQuestion(range.min, range.max))
          return
        }
        // Бессмысленный/непонятный ввод («ы», «???», случайный набор букв) — коротко уточняем, не запускаем поиск.
        if (isUnclearInput(text.userText)) {
          console.log(`[bielik] unclear_input user=${JSON.stringify(text.userText)}`)
          say(replies[locale].unclear)
          return
        }
        // Вопросы о выборе («какая из них лучше?», «что по пробегу?», «помоги выбрать») решает советчик по данным базы
        const advice = advisorAnswer(text.userText, messages, locale)
        if (advice) {
          console.log(`[bielik] advisor user=${JSON.stringify(text.userText)}`)
          say(advice)
          return
        }
        const action = await chooseAction(text, model)
        inputTokens = action.inputTokens
        outputTokens = action.outputTokens
        const toolName = decideTool(text.userText, action.tool, {
          hasSearch: Boolean(text.previous || text.earlier) && !newSearch,
          offer: text.offer,
          offeredRemoval: text.offeredRemoval,
          lastTool: text.lastTool,
        })
        const toolCorrection = toolName !== action.tool
          ? [{ field: 'tool', from: action.tool, to: toolName, rule: 'инструмент определён по тексту сообщения' }]
          : []
        if (toolName === 'none') {
          // Если ассистент предложил снять фильтр, а пользователь ответил «нет» — вежливо оставляем фильтры
          // «нет» без предложения снять фильтр — тоже просто оставляем всё как есть, а не «не понял»
          if (DECLINE.test(text.userText)) {
            console.log(`[bielik] decline_offer offeredRemoval=${text.offeredRemoval} user=${JSON.stringify(text.userText)}`)
            say(replies[locale].keepFilters)
            return
          }
          // «сбрось всё», «давай заново» без новых критериев — подтверждаем сброс, а не здороваемся
          if (newSearch) {
            console.log(`[bielik] reset user=${JSON.stringify(text.userText)}`)
            say(replies[locale].reset)
            return
          }
          const chatIntent = resolveChatIntent(text.userText, action.intent)
          console.log(`[bielik] non_search intent=${chatIntent} modelIntent=${action.intent} user=${JSON.stringify(text.userText)}`)
          say(replies[locale][chatIntent])
          return
        }
        const params = toolName === 'getPriceStats'
          ? CarSearchParamsSchema.omit({ sort: true, limit: true }).parse(action.params)
          : action.params
        const toolCallId = crypto.randomUUID()
        writer.write({ type: 'tool-input-available', toolCallId, toolName, input: params })
        const toolStarted = Date.now()
        try {
          if (toolName === 'searchCars') {
            const result = await searchCarsViaMcp({ ...params, limit: 6 }, text)
            result.notes.changes.unshift(...toolCorrection)
            // при нуле сначала предлагаем снять только что добавленный фильтр (порядок важен и для ответа «да»)
            result.notes.emptyHint = preferJustAdded(result.notes.emptyHint, result.appliedParams, text.previous)
            writer.write({ type: 'tool-output-available', toolCallId, output: result })
            trace.push({
              tool: toolName,
              input: { ...params, ...(toolCorrection.length ? { _modelTool: action.tool } : {}) },
              previous: result.notes.previousParams ?? activeFilters(text.previous),
              userAction: result.notes.userAction ?? null,
              removedFields: result.notes.removedFields,
              applied: result.appliedParams,
              changes: result.notes.changes,
              sql: result.notes.sql,
              totalDocs: result.totalDocs,
              ms: Date.now() - toolStarted,
            })
            console.log(
              `[bielik] searchCars prev=${JSON.stringify(result.notes.previousParams ?? {})} ` +
              `action=${result.notes.userAction ?? 'unknown'} removed=${JSON.stringify(result.notes.removedFields)} ` +
              `applied=${JSON.stringify(activeFilters(result.appliedParams))} ` +
              `sql=${JSON.stringify(result.notes.sql?.where ?? '')} total=${result.totalDocs}`,
            )
            const filters = filterSummary(result.appliedParams, locale)
            const summary = result.totalDocs ? replies[locale].found(result.totalDocs, filters) : emptyAnswer(result.notes, result.appliedParams, locale)
            const limits = result.notes.dataLimits.map((limit) => limit.text[locale]).join(' ')
            const discountNote = result.totalDocs && result.appliedParams.priceDropped ? replies[locale].priceDroppedNote : ''
            const asksCargoChoice =
              result.totalDocs > 0 &&
              result.notes.dataLimits.some((d) => d.key === 'cargo') &&
              result.appliedParams.bodyTypes?.includes('dostawczy') &&
              result.appliedParams.bodyTypes?.includes('kombi')
            // вопрос в конце ведёт разговор дальше: бюджет → назначение → сузить выдачу
            const next = asksCargoChoice ? replies[locale].cargoQuestion : nextQuestion(result.appliedParams, result.totalDocs, locale, messages)
            const parts = [limits, summary, discountNote, next].filter(Boolean)
            // для нулевой выдачи summary стоит последним, чтобы offer в конце («Usunąć filtr ceny?») оставался вопросом
            say(parts.join(' '))
          } else {
            const result = await priceStatsViaMcp(params, text)
            writer.write({ type: 'tool-output-available', toolCallId, output: result })
            trace.push({
              tool: toolName,
              input: params,
              previous: result.notes.previousParams ?? activeFilters(text.previous),
              userAction: result.notes.userAction ?? null,
              removedFields: result.notes.removedFields,
              applied: result.appliedParams,
              changes: result.notes.changes,
              sql: result.notes.sql,
              totalDocs: result.count,
              ms: Date.now() - toolStarted,
            })
            const filters = filterSummary(result.appliedParams, locale)
            say(result.count && result.medianPrice != null ? replies[locale].stats(result.count, result.medianPrice, filters) : emptyAnswer(result.notes, result.appliedParams, locale))
          }
        } catch (e) {
          writer.write({ type: 'tool-output-error', toolCallId, errorText: replies[locale].error })
          trace.push({ tool: toolName, input: params, totalDocs: null, ms: Date.now() - toolStarted, error: String(e).slice(0, 200) })
          throw e
        }
      } catch (e) {
        error = e instanceof Error ? e.message.slice(0, 300) : 'error'
        console.error('[bielik] failed:', error)
        say(replies[locale].error)
      } finally {
        await logAiRequest(authToken, { model: `ollama/${model}`, language: locale, userMessage: text.userText, tools: trace, steps: trace.length, totalMs: Date.now() - started, inputTokens, outputTokens, error })
      }
    },
  })
  return createUIMessageStreamResponse({ stream })
}
