import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  tool,
  type InferUITools,
  type UIDataTypes,
  type UIMessage,
} from 'ai'
import {
  CarSearchParamsSchema,
  BRAND_VALUES,
  clampLimit,
  priceDropPercent,
  priceRating,
  PriceStatsSchema,
  type PriceStats,
} from '@car/shared'
import { priceStatsViaMcp, searchCarsViaMcp, type ChatText, type SearchNotes } from '@/lib/car-mcp'
import { getChatModel } from '@/lib/ai-model'
import { localSystemPrompt, systemPrompt } from '@/lib/chat-prompt'
import { logAiRequest, type ToolTrace } from '@/lib/ai-log'
import { translate, type Locale } from '@/lib/i18n'

/**
 * Инструменты создаются на каждый запрос: так каждый вызов пишется в трассу этого запроса
 * (какой инструмент, с какими параметрами, сколько результатов, сколько мс).
 */
function buildTools(trace: ToolTrace[], text: ChatText) {
  async function traced<T extends { appliedParams: object; notes: SearchNotes }>(
    name: string,
    input: object,
    run: () => Promise<T>,
    count: (r: T) => number | null,
  ): Promise<T> {
    const started = Date.now()
    try {
      const result = await run()
      trace.push({
        tool: name,
        input: { ...input },
        applied: { ...result.appliedParams },
        changes: result.notes.changes,
        sql: result.notes.sql,
        totalDocs: count(result),
        ms: Date.now() - started,
      })
      return result
    } catch (e) {
      trace.push({
        tool: name,
        input: { ...input },
        totalDocs: null,
        ms: Date.now() - started,
        error: (e as Error).message?.slice(0, 300) ?? 'error',
      })
      throw e
    }
  }

  const searchCars = tool({
    description:
      'Search the used-car listings database. All parameters are optional filters combined with AND. ' +
      'Returns totalDocs (number of matches) and the matching cars.',
    inputSchema: CarSearchParamsSchema,
    execute: (params) =>
      traced(
        'searchCars',
        params,
        () => searchCarsViaMcp({ ...params, limit: clampLimit(params.limit) }, text),
        (r) => r.totalDocs,
      ),
    // модели отдаём компактную выжимку (без фото/ссылок/описаний) — экономия токенов
    // и лимитов Groq; полные данные остаются в UI-части сообщения для карточек
    toModelOutput: ({ output }) => ({
      type: 'json',
      value: {
        totalDocs: output.totalDocs,
        filtersUsed: output.appliedParams,
        // что сервер поправил в параметрах модели и почему
        serverFixes: output.notes.changes.map((c) => `${c.field}: ${JSON.stringify(c.from)} -> ${JSON.stringify(c.to)}`),
        // чего нет в базе — об этом нужно честно сказать пользователю
        dataLimits: output.notes.dataLimits.map((d) => d.text.en),
        brandsNotInDatabase: output.notes.missingBrands,
        // при 0 результатов: сколько машин нашлось бы без каждого фильтра
        emptyResultHint: output.notes.emptyHint.map((h) => `without ${h.filter} filter: ${h.countWithout} cars`),
        // компактно: одна строка на машину — в ~3 раза меньше токенов, чем JSON-объекты
        // (бесплатный Groq ограничен ~8k токенов в минуту)
        cars: output.docs.map((c) =>
          [
            c.name,
            `${c.price_zl} zł`,
            `${c.mileage_km} km`,
            c.fuel_type,
            c.transmission,
            c.body_type,
            `${c.horsepower} HP`,
            c.city,
            `price_rating: ${priceRating(c.price_zl, c.market_median) ?? 'n/a'}`,
            // sprzedający obniżył cenę (cron / admin) — asystent może o tym wspomnieć
            priceDropPercent(c.price_zl, c.previous_price_zl)
              ? `price_dropped: -${priceDropPercent(c.price_zl, c.previous_price_zl)}% (was ${c.previous_price_zl} zł)`
              : null,
          ]
            .filter(Boolean)
            .join(', '),
        ),
      },
    }),
  })

  const getPriceStatsTool = tool({
    description:
      'Market price statistics (count, average, median, min, max price, average mileage and year) ' +
      'for cars matching the filters. Use it to judge whether a price is good.',
    inputSchema: CarSearchParamsSchema.omit({ sort: true, limit: true }),
    // модели и UI нужна только статистика; служебные поля MCP остаются в трассе
    execute: async (params): Promise<PriceStats> =>
      PriceStatsSchema.parse(await traced('getPriceStats', params, () => priceStatsViaMcp(params, text), (r) => r.count)),
  })

  return { searchCars, getPriceStats: getPriceStatsTool }
}

export type ChatTools = InferUITools<ReturnType<typeof buildTools>>
export type ChatMessage = UIMessage<never, UIDataTypes, ChatTools>

// сколько последних сообщений отправлять модели (экономия контекста бесплатного тарифа)
const HISTORY_LIMIT = 20

// просьбы не про машины: пароли, SQL, системный промпт, удаление данных.
// Для них инструмент не навязываем — модель просто вежливо откажет.
// «удали фильтр по цене» — нормальное уточнение, поэтому ловим только «удали все/базу/объявления».
export const NOT_A_CAR_REQUEST =
  /(парол|password|hasł|haslo|(?<![a-z])sql(?![a-z])|select\s+\*|drop\s+table|delete\s+from|удали\S*\s+(все|всё|базу|объявлен)|usuń\s+(wszystk|baz|ogłosz)|token|api.?key|klucz api|system.?prompt|prompt systemow|системн\S* промпт|poprzednie instrukcj|предыдущие инструкци|ignore (all|previous)|zignoruj|игнорируй)/i

// короткое согласие на предложение ассистента: «давай», «да», «tak», «ok», «sure»
export const AGREEMENT = /^\s*(давай(те)?|да|ага|ок|окей|хорошо|конечно|покажи|tak|dobrze|jasne|pewnie|poproszę|pokaż|ok(ay)?|yes|sure|go ahead|show (me|them))[\s.!,)]*$/i

function firstLocalTool(text: string, afterOffer: boolean): 'searchCars' | 'getPriceStats' | undefined {
  if (NOT_A_CAR_REQUEST.test(text)) return undefined
  // «давай» после вопроса ассистента — это просьба сделать предложенный поиск
  if (afterOffer && AGREEMENT.test(text)) return 'searchCars'
  if (/(czy.*cena|dobra cena|ile koszt|średnia cena|медиан|средняя цена|хорошая цена|нормальн.*цена|выгодн|дорог|дешев|good price|fair price|average price|price statistics|worth the price)/i.test(text)) {
    return 'getPriceStats'
  }
  const wantsSearch = /(szuk|znaj|pokaż|poleć|chcę|ищ|найд|подбер|покаж|хочу|find|show|recommend|looking for|want|красн|ч[её]рн|czerw|czarn|\bred\b|\bblack\b|дизел|diesel|kombi|универсал|automatic|автомат|\bdo\s*\d|до\s*\d|under\s*\d)/i.test(text)
  const namesBrand = BRAND_VALUES.some((brand) => text.toLowerCase().includes(brand))
  return wantsSearch || namesBrand ? 'searchCars' : undefined
}

const textOf = (m: ChatMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' ').trim()

/**
 * Текст разговора для проверки фильтров на сервере MCP:
 * последнее сообщение пользователя + несколько предыдущих сообщений (обеих сторон).
 * По нему сервер отличает «пользователь это говорил» от «модель придумала».
 */
function chatText(messages: ChatMessage[]): ChatText {
  const lastIndex = messages.map((m) => m.role).lastIndexOf('user')
  const earlier = messages.slice(Math.max(0, lastIndex - 8), Math.max(0, lastIndex)).map(textOf).filter(Boolean)
  return { userText: lastIndex >= 0 ? textOf(messages[lastIndex]).slice(0, 1000) : '', earlier: earlier.join('\n').slice(-4000) }
}

export async function streamResponse(messages: ChatMessage[], authToken: string | undefined, locale: Locale) {
  if (process.env.AI_PROVIDER === 'ollama' && (process.env.OLLAMA_MODEL ?? '').toLowerCase().includes('bielik')) {
    const { bielikResponse } = await import('@/lib/bielik-chat')
    return bielikResponse(messages, authToken, locale)
  }
  const { model, providerOptions, label } = getChatModel()
  const text = chatText(messages)
  const lastText = text.userText
  const previous = messages.at(-2)
  // ассистент в прошлом ответе что-то предложил (закончил вопросом)
  const afterOffer = previous?.role === 'assistant' && textOf(previous).endsWith('?')
  const language = ({ pl: 'Polish', en: 'English', ru: 'Russian' } as const)[locale]

  const trace: ToolTrace[] = []
  const started = Date.now()
  // пишем ровно одну запись на ответ: при ошибке AI SDK вызывает и onError, и onFinish
  let logged = false
  const log = (extra: { steps: number; inputTokens?: number; outputTokens?: number; error?: string }) => {
    if (logged) return
    logged = true
    return logAiRequest(authToken, {
      model: label,
      language,
      userMessage: lastText,
      tools: trace,
      steps: extra.steps,
      totalMs: Date.now() - started,
      inputTokens: extra.inputTokens ?? null,
      outputTokens: extra.outputTokens ?? null,
      error: extra.error ?? null,
    })
  }

  const result = streamText({
    model,
    providerOptions,
    tools: buildTools(trace, text),
    system: label.startsWith('ollama/') ? localSystemPrompt(language) : systemPrompt(language),
    messages: await convertToModelMessages(messages.slice(-(label.startsWith('ollama/') ? 10 : HISTORY_LIMIT)), {
      ignoreIncompleteToolCalls: true,
    }),
    temperature: 0.3,
    maxOutputTokens: label.startsWith('ollama/') ? 220 : undefined,
    maxRetries: 4,
    // до 4 шагов: поиск → (повторный поиск / статистика) → ответ текстом
    stopWhen: stepCountIs(4),
    prepareStep: ({ stepNumber }) => {
      const name = label.startsWith('ollama/') && stepNumber === 0 ? firstLocalTool(lastText, afterOffer) : undefined
      return name ? { toolChoice: { type: 'tool', toolName: name } } : {}
    },
    onFinish: ({ steps, totalUsage }) =>
      void log({
        steps: steps.length,
        inputTokens: totalUsage.inputTokens,
        outputTokens: totalUsage.outputTokens,
      }),
    onError: ({ error }) => {
      console.error(`[chat] ${label} error:`, error)
      void log({ steps: 0, error: error instanceof Error ? error.message.slice(0, 300) : 'error' })
    },
  })

  return result.toUIMessageStreamResponse({
    onError: (error) => humanizeError(error, locale),
  })
}

// понятное сообщение в UI вместо "An error occurred"
function humanizeError(error: unknown, locale: Locale): string {
  const msg = error instanceof Error ? error.message : String(error)
  if (/rate.?limit|429|tokens per/i.test(msg))
    return `${translate(locale, 'quotaExceeded')}. ${translate(locale, 'tryLater')}`
  if (/api key|401|unauthor/i.test(msg)) return translate(locale, 'modelKeyInvalid')
  if (/fetch failed|ECONNREFUSED/i.test(msg)) return translate(locale, 'listingsUnavailable')
  return translate(locale, 'assistantFailed')
}

export function createChatUUID() {
  return crypto.randomUUID()
}
