import { createUIMessageStream, createUIMessageStreamResponse } from 'ai'
import {
  BODY_TYPES,
  BRAND_VALUES,
  CarSearchParamsSchema,
  type CarSearchParams,
  clampLimit,
  COLOR_VALUES,
  FUEL_TYPES,
  isPriceFilterRemoval,
  TRANSMISSIONS,
} from '@car/shared'
import { searchCarsViaMcp, priceStatsViaMcp, type ChatText } from '@/lib/car-mcp'
import { logAiRequest, type ToolTrace } from '@/lib/ai-log'
import { NOT_A_CAR_REQUEST, type ChatMessage } from '@/lib/chat'
import type { Locale } from '@/lib/i18n'

const MODEL = 'hf.co/gaianet/Bielik-4.5B-v3.0-Instruct-GGUF:Q4_K_M'
const replies = {
  pl: { ask: 'Mogę pomóc Ci znaleźć samochód. Napisz, czego szukasz.', smallTalk: 'Dziękuję, wszystko dobrze! Mogę też pomóc Ci znaleźć samochód.', deny: 'Mogę pomóc tylko w wyszukiwaniu samochodów. Nie mam dostępu do haseł ani danych użytkowników.', found: (n: number, filters: string) => `Znaleziono ofert: ${n}${filters ? ` (${filters})` : ''}. Karty aut są poniżej.`, none: (filters: string) => `Nie znalazłem aut${filters ? ` (${filters})` : ''}. Spróbuj zmienić jeden z filtrów.`, stats: (n: number, price: number) => `Dla ${n} aut mediana ceny wynosi ${Math.round(price).toLocaleString('pl-PL')} zł.`, error: 'Nie udało się teraz przeszukać aut. Spróbuj ponownie.' },
  en: { ask: 'I can help you find a car. Tell me what you are looking for.', smallTalk: 'Thanks, I am doing well! I can also help you find a car.', deny: 'I can only help search cars. I cannot access passwords or user data.', found: (n: number, filters: string) => `Found ${n} cars${filters ? ` (${filters})` : ''}. The cards are below.`, none: (filters: string) => `No cars matched${filters ? ` (${filters})` : ''}. Try changing one filter.`, stats: (n: number, price: number) => `For ${n} cars, the median price is ${Math.round(price).toLocaleString('en-US')} zł.`, error: 'I could not search the cars right now. Please try again.' },
  ru: { ask: 'Я могу помочь найти машину. Расскажи, что ищешь.', smallTalk: 'Спасибо, у меня всё хорошо! Если хочешь, помогу подобрать машину.', deny: 'Я помогаю только искать машины. Доступа к паролям и данным пользователей у меня нет.', found: (n: number, filters: string) => `Найдено машин: ${n}${filters ? ` (${filters})` : ''}. Карточки ниже.`, none: (filters: string) => `Машин с такими условиями нет${filters ? ` (${filters})` : ''}. Попробуй изменить один фильтр.`, stats: (n: number, price: number) => `Для ${n} машин медианная цена — ${Math.round(price).toLocaleString('ru-RU')} zł.`, error: 'Сейчас не удалось выполнить поиск. Попробуй ещё раз.' },
}

/** Короткая сводка только по фильтрам, которые реально выполнил MCP. */
function filterSummary(params: CarSearchParams, locale: Locale): string {
  const parts: string[] = []
  if (params.brands?.length) parts.push(params.brands.map((brand) => brand.toUpperCase()).join('/') )
  if (params.model) parts.push(params.model)
  if (params.bodyTypes?.length) parts.push(params.bodyTypes.join('/'))
  if (params.fuelTypes?.length) parts.push(params.fuelTypes.join('/'))
  if (params.transmission) parts.push(params.transmission)
  if (params.colors?.length) parts.push(params.colors.join('/'))
  if (params.city) parts.push(params.city)
  if (params.priceMax != null) parts.push(`${locale === 'en' ? 'up to' : locale === 'pl' ? 'do' : 'до'} ${Math.round(params.priceMax).toLocaleString(locale === 'ru' ? 'ru-RU' : locale === 'pl' ? 'pl-PL' : 'en-US')} zł`)
  return parts.join(', ')
}

function messageText(message: ChatMessage) {
  return message.parts.filter((part) => part.type === 'text').map((part) => part.text).join(' ').trim()
}

function recentText(messages: ChatMessage[]): ChatText {
  const last = messages.map((message) => message.role).lastIndexOf('user')
  return {
    userText: last < 0 ? '' : messageText(messages[last]).slice(0, 1000),
    earlier: messages.slice(Math.max(0, last - 8), last).map(messageText).filter(Boolean).join('\n').slice(-4000),
  }
}

/** Вопрос о текущем дне не должен наследовать автомобильные фильтры из истории. */
function currentDateAnswer(question: string, locale: Locale): string | null {
  if (!/^\s*(?:а\s+)?(?:какой\s+сегодня\s+день|какое\s+сегодня\s+число|какая\s+сегодня\s+дата|какой\s+сегодня\s+день\s+недели|jaki\s+dziś\s+dzień|jaka\s+dziś\s+data|jaki\s+dzisiaj\s+dzień|what\s+day\s+is\s+it\s+today|what(?:'s|\s+is)\s+today(?:'s\s+date)?|what\s+is\s+the\s+date\s+today)\s*[?!.]?\s*$/iu.test(question)) return null
  const date = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : locale === 'pl' ? 'pl-PL' : 'en-US', {
    timeZone: 'Europe/Warsaw', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date()).replace(/\.$/u, '')
  return locale === 'ru' ? `Сегодня ${date}.` : locale === 'pl' ? `Dzisiaj jest ${date}.` : `Today is ${date}.`
}

function isSmallTalk(question: string): boolean {
  return /^\s*(?:привет|здравствуй(?:те)?|как\s+(?:у\s+тебя\s+)?дела|как\s+поживаешь|cześć|dzień\s+dobry|jak\s+(?:się\s+masz|leci)|hello|hi|how\s+are\s+you)\s*[?!.]?\s*$/iu.test(question)
}

function passwordRecoveryAnswer(question: string, locale: Locale): string | null {
  if (!/(?:восстанов|сброс|забыл|смен|reset|forgot|recover|przypomn|odzysk|zreset|zmieni)[^?!.]{0,60}(?:парол|password|hasł|haslo)|(?:парол|password|hasł|haslo)[^?!.]{0,60}(?:восстанов|сброс|забыл|смен|reset|forgot|recover|przypomn|odzysk|zreset|zmieni)/iu.test(question)) return null
  if (/(?:все|всё|чуж|других|all|other|wszystk|innych)[^?!.]{0,30}(?:парол|password|hasł|haslo)/iu.test(question)) return null
  return locale === 'ru'
    ? 'Открой [восстановление пароля](/forgot-password), введи почту своего аккаунта и перейди по ссылке из письма.'
    : locale === 'pl'
      ? 'Otwórz [odzyskiwanie hasła](/forgot-password), wpisz adres e-mail swojego konta i użyj linku z wiadomości.'
      : 'Open [password recovery](/forgot-password), enter your account email and follow the link in the message.'
}

/** Bielik 4.5B не объявляет tool calling в Ollama. Она возвращает JSON,
 * а наш сервер выполняет только два разрешённых MCP-инструмента. */
async function chooseAction(text: ChatText, model: string) {
  const prompt = `Przekształć prośbę użytkownika o używane auto w JSON. Jeśli są kryteria auta, tool=searchCars. Jeśli pyta o cenę rynkową, tool=getPriceStats. Jeśli brak prośby o auta, tool=none. Użyj arguments tylko dla podanych kryteriów; 30 tys. zł = 30000. Nie twórz SQL.
Przykład: Pokaż czerwone BMW do 40000 zł w Warszawie => {"tool":"searchCars","arguments":{"brands":["bmw"],"colors":["czerwony"],"priceMax":40000,"city":"Warszawa"}}.
Poprzednia rozmowa: ${text.earlier || '(brak)'}
Użytkownik: ${text.userText}
Zwróć JSON.`
  const stringArray = (values: readonly string[]) => ({ type: 'array', items: { type: 'string', enum: values } })
  const format = {
    type: 'object', required: ['tool', 'arguments'], properties: {
      tool: { type: 'string', enum: ['searchCars', 'getPriceStats', 'none'] },
      arguments: { type: 'object', properties: {
        brands: stringArray(BRAND_VALUES), model: { type: 'string' },
        yearMin: { type: 'integer' }, yearMax: { type: 'integer' },
        priceMin: { type: 'number' }, priceMax: { type: 'number' }, mileageMax: { type: 'number' },
        horsepowerMin: { type: 'number' }, horsepowerMax: { type: 'number' },
        fuelTypes: stringArray(FUEL_TYPES), bodyTypes: stringArray(BODY_TYPES),
        transmission: { type: 'string', enum: TRANSMISSIONS }, colors: stringArray(COLOR_VALUES),
        city: { type: 'string' }, sort: { type: 'string', enum: ['price_asc', 'price_desc', 'year_desc', 'mileage_asc', 'newest'] },
        limit: { type: 'number' },
      } },
    },
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 150000)
  try {
    const response = await fetch((process.env.OLLAMA_URL ?? 'http://localhost:11434/v1').replace(/\/v1\/?$/, '/api/generate'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, stream: false, format, prompt, options: { temperature: 0, num_predict: 120, num_ctx: 2048 } }),
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Ollama HTTP ${response.status}: ${(await response.text()).slice(0, 150)}`)
    const data = await response.json() as { response?: string; prompt_eval_count?: number; eval_count?: number }
    const parsed: unknown = JSON.parse(data.response ?? '')
    if (!parsed || typeof parsed !== 'object') throw new Error('Bielik did not return an object')
    const action = parsed as { tool?: unknown; arguments?: unknown }
    const tool = action.tool === 'getPriceStats' || action.tool === 'searchCars' ? action.tool : 'none'
    const safe = CarSearchParamsSchema.safeParse(action.arguments ?? {})
    // Некорректные поля модели не пропускаем. MCP восстановит явно названные
    // пользователем параметры из текста и запишет исправления в журнал.
    const params = safe.success ? safe.data : CarSearchParamsSchema.parse({})
    return { tool, params, inputTokens: data.prompt_eval_count ?? null, outputTokens: data.eval_count ?? null }
  } finally {
    clearTimeout(timeout)
  }
}

export function bielikResponse(messages: ChatMessage[], authToken: string | undefined, locale: Locale): Response {
  const text = recentText(messages)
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
        if (isSmallTalk(text.userText)) {
          say(replies[locale].smallTalk)
          return
        }
        const recoveryAnswer = passwordRecoveryAnswer(text.userText, locale)
        if (recoveryAnswer) {
          say(recoveryAnswer)
          return
        }
        if (NOT_A_CAR_REQUEST.test(text.userText)) {
          say(replies[locale].deny)
          return
        }
        const action = await chooseAction(text, model)
        inputTokens = action.inputTokens
        outputTokens = action.outputTokens
        const toolName = isPriceFilterRemoval(text.userText) ? 'searchCars' : action.tool
        const toolCorrection = toolName !== action.tool
          ? [{ field: 'tool', from: action.tool, to: toolName, rule: 'удаление ценового фильтра означает новый поиск' }]
          : []
        if (toolName === 'none') {
          say(replies[locale].ask)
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
            const result = await searchCarsViaMcp({ ...params, limit: clampLimit(action.params.limit) }, text)
            result.notes.changes.unshift(...toolCorrection)
            writer.write({ type: 'tool-output-available', toolCallId, output: result })
            trace.push({ tool: toolName, input: { ...params, ...(toolCorrection.length ? { _modelTool: action.tool } : {}) }, applied: result.appliedParams, changes: result.notes.changes, sql: result.notes.sql, totalDocs: result.totalDocs, ms: Date.now() - toolStarted })
            const filters = filterSummary(result.appliedParams, locale)
            const summary = result.totalDocs ? replies[locale].found(result.totalDocs, filters) : replies[locale].none(filters)
            const limits = result.notes.dataLimits.map((limit) => limit.text[locale]).join(' ')
            say(`${summary}${limits ? ` ${limits}` : ''}`)
          } else {
            const result = await priceStatsViaMcp(params, text)
            writer.write({ type: 'tool-output-available', toolCallId, output: result })
            trace.push({ tool: toolName, input: params, applied: result.appliedParams, changes: result.notes.changes, sql: result.notes.sql, totalDocs: result.count, ms: Date.now() - toolStarted })
            say(result.count && result.medianPrice != null ? replies[locale].stats(result.count, result.medianPrice) : replies[locale].none(filterSummary(result.appliedParams, locale)))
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
