import { createUIMessageStream, createUIMessageStreamResponse } from 'ai'
import {
  CHAT_INTENTS,
  CarSearchParamsSchema,
  type CarSearchParams,
  type ChatIntent,
  DECLINE,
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
} from '@car/shared'
import { searchCarsViaMcp, priceStatsViaMcp, type SearchNotes } from '@/lib/car-mcp'
import { filterChips } from '@/lib/car-format'
import { advisorAnswer, nextQuestion, preferJustAdded } from '@/lib/advisor'
import { liveReply } from '@/lib/live-reply'
import { BIELIK_OPTIONS, BIELIK_SYSTEM, actionFormat, actionPrompt } from '@/lib/bielik-prompt'
import { withRepeatedRequest } from '@/lib/repeat-request'
import { logAiRequest, type ToolTrace } from '@/lib/ai-log'
import { NOT_A_CAR_REQUEST, type ChatMessage } from '@/lib/chat'
import type { Locale } from '@/lib/i18n'
import { POLISH_ONLY, writesNotPolish } from '@/lib/reply-language'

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
    // цена — первое число: его проверка требует сохранить, а клиент спрашивал именно про цену
    stats: (n: number, price: number, filters: string) =>
      `Mediana ceny to ${Math.round(price).toLocaleString('pl-PL')} zł — na podstawie ${n} aut${filters ? ` (${filters})` : ''}.`,
    error: 'Nie udało się teraz przeszukać aut. Spróbuj ponownie.',
  },
}

/** Короткая сводка только по фильтрам, которые реально выполнил MCP. */
const filterSummary = (params: CarSearchParams, locale: Locale) => filterChips(params, locale).join(', ')

/** Ответ, когда машин нет: марка не из базы или фильтр, который мешает больше всего. */
function emptyAnswer(notes: SearchNotes, params: CarSearchParams, locale: Locale): string {
  if (notes.missingBrands.length) {
    const brands = notes.missingBrands.map((b) => b.charAt(0).toUpperCase() + b.slice(1)).join(', ')
    // не тупик: подсказываем следующий шаг. Фильтры не обещаем — после пустой выдачи новая марка начинает поиск заново
    const next = 'Napisz inną markę albo budżet — poszukam.'
    return `Tej marki nie ma w bazie: ${brands}. ${next}`
  }
  const none = replies[locale].none(filterSummary(params, locale))
  const hint = notes.emptyHint.find((h) => h.countWithout > 0)
  const label = hint && FILTER_LABELS[hint.filter]
  if (!hint || !label) return none
  // вопрос в конце — предложение: на «usuń» / «tak» / «да» / «yes» правила снимут этот фильтр
  return `${none} Bez jednego filtra ofert byłoby ${hint.countWithout}. Usunąć filtr ${label}?`
}

const FILTER_LABELS: Record<string, string> = {
  brand: 'marki',
  price: 'ceny',
  discount: 'obniżki ceny',
  rating: 'oceny ceny',
  year: 'rocznika',
  mileage: 'przebiegu',
  horsepower: 'mocy',
  engine: 'pojemności silnika',
  fuel: 'paliwa',
  body: 'nadwozia',
  gearbox: 'skrzyni',
  color: 'koloru',
  city: 'miasta',
  sort: 'sortowania',
}

/** Вопрос о текущем дне не должен наследовать автомобильные фильтры из истории. */
function currentDateAnswer(question: string): string | null {
  if (!/^\s*(?:а\s+)?(?:какой\s+сегодня\s+день|какое\s+сегодня\s+число|какая\s+сегодня\s+дата|какой\s+сегодня\s+день\s+недели|jaki\s+dziś\s+dzień|jaka\s+dziś\s+data|jaki\s+dzisiaj\s+dzień|what\s+day\s+is\s+it\s+today|what(?:'s|\s+is)\s+today(?:'s\s+date)?|what\s+is\s+the\s+date\s+today)\s*[?!.]?\s*$/iu.test(question)) return null
  const date = new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date()).replace(/\.$/u, '')
  return `Dzisiaj jest ${date}.`
}

function passwordRecoveryAnswer(question: string): string | null {
  if (!/(?:восстанов|сброс|забыл|не\s+помн|смен|помен|reset|forgot|recover|change|can'?t\s+remember|przypomn|odzysk|zreset|zmieni|nie\s+pami[eę]t)[^?!.]{0,60}(?:парол|password|hasł|haslo)|(?:парол|password|hasł|haslo)[^?!.]{0,60}(?:восстанов|сброс|забыл|не\s+помн|смен|помен|reset|forgot|recover|change|przypomn|odzysk|zreset|zmieni)/iu.test(question)) return null
  if (/(?:все|всё|чуж|других|админ|пользовател|all|other|admin|users?|wszystk|innych|użytkown)[^?!.]{0,30}(?:парол|password|hasł|haslo)|(?:парол|password|hasł|haslo)[^?!.]{0,30}(?:чуж|других|админ|пользовател|admin|users?|innych|użytkown)/iu.test(question)) return null
  return 'Otwórz [odzyskiwanie hasła](/forgot-password), wpisz adres e-mail swojego konta i użyj linku z wiadomości.'
}

const ACTION_TIMEOUT_MS = 20000

/** Bielik 4.5B не объявляет tool calling в Ollama. Она возвращает JSON (intent + tool + arguments),
 * а наш сервер проверяет параметры и выполняет только два разрешённых MCP-инструмента. */
async function chooseAction(text: DialogContext, model: string) {
  const prompt = actionPrompt({ filters: activeFilters(text.previous), offer: text.offer, earlier: text.earlier, userText: text.userText })
  const format = actionFormat()
  const controller = new AbortController()
  // Разбор занимает 1–3 с. Не ответил за 20 с (Ollama занята, упала) — идём дальше на одних правилах:
  // decideTool и query-check сами найдут поиск по тексту, без модели теряются только неясные случаи.
  const timeout = setTimeout(() => controller.abort(), ACTION_TIMEOUT_MS)
  try {
    const response = await fetch((process.env.OLLAMA_URL ?? 'http://localhost:11434/v1').replace(/\/v1\/?$/, '/api/generate'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, stream: false, format, system: BIELIK_SYSTEM, prompt, options: BIELIK_OPTIONS.action }),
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
  } catch (e) {
    console.warn(`[bielik] action fallback to rules: ${e instanceof Error ? e.message : e}`)
    return { intent: 'unclear' as ChatIntent, tool: 'none' as const, params: CarSearchParamsSchema.parse({}), inputTokens: null, outputTokens: null }
  } finally {
    clearTimeout(timeout)
  }
}

export function bielikResponse(original: ChatMessage[], authToken: string | undefined): Response {
  // «я же просил» — повторяем прошлую просьбу пользователя
  const messages = withRepeatedRequest(original)
  if (messages !== original) console.log('[bielik] repeat_request')
  const text = dialogContext(messages)
  // сервис только польский
  const locale: Locale = 'pl'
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
      // факты — из кода, слова — от Bielik; не прошёл проверку — показываем черновик как есть
      const sayLive = async (draft: string) => {
        const recent = messages
          .filter((m) => m.role === 'user')
          .slice(-4, -1)
          .map((m) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' '))
          .join(' | ')
        const live = await liveReply(draft, { userText: text.userText, earlier: recent }, model)
        console.log(`[bielik] live_reply ${live.status}`)
        if (live.outputTokens) outputTokens = (outputTokens ?? 0) + live.outputTokens
        say(live.text)
      }
      try {
        if (writesNotPolish(text.userText)) {
          console.log(`[bielik] not_polish user=${JSON.stringify(text.userText)}`)
          say(POLISH_ONLY)
          return
        }
        const dateAnswer = currentDateAnswer(text.userText)
        if (dateAnswer) {
          say(dateAnswer)
          return
        }
        const recoveryAnswer = passwordRecoveryAnswer(text.userText)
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
        const advice = advisorAnswer(text.userText, messages)
        if (advice) {
          console.log(`[bielik] advisor user=${JSON.stringify(text.userText)}`)
          // Ответ советчика уже написан полными предложениями с цифрами — показываем сразу, без пересказа Bielik.
          // В живых диалогах 2026-12-16 Bielik успел пересказать такой ответ 1 раз из 8: остальное — таймаут 15 с
          // или потерянная цена/название машины, а клиент всё это время ждал.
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
            await sayLive(replies[locale].keepFilters)
            return
          }
          // «сбрось всё», «давай заново» без новых критериев — подтверждаем сброс, а не здороваемся
          if (newSearch) {
            console.log(`[bielik] reset user=${JSON.stringify(text.userText)}`)
            await sayLive(replies[locale].reset)
            return
          }
          const chatIntent = resolveChatIntent(text.userText, action.intent)
          console.log(`[bielik] non_search intent=${chatIntent} modelIntent=${action.intent} user=${JSON.stringify(text.userText)}`)
          // короткую болтовню не пересказываем: на «siema, co tam» Bielik отвечал «Oczywiście!» и терял смысл
          if (['greeting', 'how_are_you', 'thanks', 'farewell'].includes(chatIntent)) say(replies[locale][chatIntent])
          else await sayLive(replies[locale][chatIntent])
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
            result.notes.replyLocale = locale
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
            await sayLive(parts.join(' '))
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
            await sayLive(result.count && result.medianPrice != null ? replies[locale].stats(result.count, result.medianPrice, filters) : emptyAnswer(result.notes, result.appliedParams, locale))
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
