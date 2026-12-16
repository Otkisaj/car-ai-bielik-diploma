/**
 * Сравнение моделей на проверочном наборе (eval/queries.json).
 *
 * Для каждого запроса записываем: какие фильтры выбрала модель, что исправил сервер,
 * какие машины нашлись. И считаем:
 *   «без проверки» — параметры модели как есть, сразу в SQL;
 *   «с MCP»        — те же параметры после правил сервера (applyQueryRules, как в apps/api/src/mcp).
 *
 *   pnpm --filter web eval                                   # провайдер из apps/web/.env
 *   EVAL_PROVIDERS=ollama,groq pnpm --filter web eval         # несколько моделей подряд
 *   EVAL_MCP=1 pnpm --filter web eval                        # настоящий MCP и база (нужен docker compose up)
 *
 * Без EVAL_MCP база не нужна: правила те же, а вместо машин — заглушка.
 *
 * Только для моделей с tool calling. Bielik проверяет node eval/bielik-live.mjs.
 *
 * Отчёт: docs/eval/<дата>-models.md
 */
import { generateText, stepCountIs, tool, type ModelMessage } from 'ai'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import {
  CarSearchParamsSchema,
  DATA_LIMITS,
  applyQueryRules,
  caseErrors,
  lastQuestion,
  type CarSearchParams,
  type EvalCase,
} from '@car/shared'
import { getChatModel, isBielik } from '../src/lib/ai-model'
import { localSystemPrompt, systemPrompt } from '../src/lib/chat-prompt'
import { searchCarsViaMcp, type ChatText } from '../src/lib/car-mcp'

const ROOT = path.resolve(process.cwd(), '../..')
const CASES: EvalCase[] = JSON.parse(readFileSync(path.join(ROOT, 'eval/queries.json'), 'utf8'))
const LANGUAGE = { ru: 'Russian', pl: 'Polish', en: 'English' } as const

const REAL_MCP = process.env.EVAL_MCP === '1'

interface ToolCall {
  tool: string
  input: CarSearchParams
  /** что сервер поправил: «поле: было → стало (правило)» */
  fixes: string[]
  /** сколько машин нашлось и первые три */
  found: { total: number; names: string[] } | null
}

interface CaseResult {
  c: EvalCase
  tool: string | null
  raw: CarSearchParams | null
  fixes: string[]
  found: ToolCall['found']
  rawErrors: string[]
  checkedErrors: string[]
  ms: number
  error?: string
}

/**
 * Инструменты для прогона. Модель видит то же, что и в чате: проверенные фильтры и ограничения данных.
 * С EVAL_MCP=1 поиск идёт через настоящий сервер MCP, иначе — те же правила локально и заглушка вместо машин.
 */
function evalTools(calls: ToolCall[], text: ChatText) {
  const search = async (input: CarSearchParams) => {
    if (REAL_MCP) {
      const reply = await searchCarsViaMcp(input, text)
      calls.push({
        tool: 'searchCars',
        input,
        fixes: reply.notes.changes.map((c) => `${c.field}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)} (${c.rule})`),
        found: { total: reply.totalDocs, names: reply.docs.slice(0, 3).map((car) => `${car.name}, ${car.price_zl} zł`) },
      })
      return {
        totalDocs: reply.totalDocs,
        filtersUsed: reply.appliedParams,
        dataLimits: reply.notes.dataLimits.map((d) => d.text.en),
        brandsNotInDatabase: reply.notes.missingBrands,
        cars: reply.docs.map((car) => `${car.name}, ${car.price_zl} zł, ${car.mileage_km} km, ${car.city}`),
      }
    }
    const checked = applyQueryRules(input, text.userText, { earlier: text.earlier, offer: text.offer })
    calls.push({
      tool: 'searchCars',
      input,
      fixes: checked.changes.map((c) => `${c.field}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)} (${c.rule})`),
      found: null,
    })
    return {
      totalDocs: checked.missingBrands.length ? 0 : 24,
      filtersUsed: checked.params,
      dataLimits: checked.limits.map((k) => DATA_LIMITS[k].text.en),
      brandsNotInDatabase: checked.missingBrands,
      cars: ['Demo Car 2018, 39900 zł, 98000 km, diesel, Automatic, kombi, 150 HP, Warszawa'],
    }
  }
  return {
    searchCars: tool({
      description: 'Search the used-car listings database. All parameters are optional filters combined with AND.',
      inputSchema: CarSearchParamsSchema,
      execute: search,
    }),
    getPriceStats: tool({
      description: 'Market price statistics for cars matching the filters. Use it to judge whether a price is good.',
      inputSchema: CarSearchParamsSchema.omit({ sort: true, limit: true }),
      execute: async (input) => {
        calls.push({ tool: 'getPriceStats', input, fixes: [], found: null })
        return { count: 31, medianPrice: 40500, minPrice: 29000, maxPrice: 56000 }
      },
    }),
  }
}

async function runCase(c: EvalCase): Promise<CaseResult> {
  const { model, providerOptions, label } = getChatModel()
  const local = label.startsWith('ollama/')
  const system = local ? localSystemPrompt(LANGUAGE[c.lang]) : systemPrompt(LANGUAGE[c.lang])
  const settings = { model, providerOptions, system, temperature: 0.3, stopWhen: stepCountIs(4) }

  // уточнение: сначала «прошлые» сообщения с настоящим ответом модели, потом новое
  const messages: ModelMessage[] = []
  // как в чате: earlier — только реплики пользователя, offer — последний вопрос ассистента
  const said: string[] = []
  let offer: string | undefined
  for (const previous of c.history ?? []) {
    messages.push({ role: 'user', content: previous })
    const first = await generateText({ ...settings, tools: evalTools([], { userText: previous, earlier: said.join('\n'), offer }), messages })
    messages.push(...first.response.messages)
    said.push(previous)
    offer = lastQuestion(first.text)
  }
  // «давай»: перед ним ассистент что-то предложил — это предложение задано в наборе
  if (c.offer) {
    messages.push({ role: 'assistant', content: c.offer })
    offer = c.offer
  }
  messages.push({ role: 'user', content: c.prompt })

  const calls: ToolCall[] = []
  const text = { userText: c.prompt, earlier: said.join('\n'), offer }
  const started = Date.now()
  try {
    await generateText({ ...settings, tools: evalTools(calls, text), messages })
  } catch (e) {
    return { c, tool: null, raw: null, fixes: [], found: null, rawErrors: ['error'], checkedErrors: ['error'], ms: Date.now() - started, error: (e as Error).message.slice(0, 100) }
  }
  const ms = Date.now() - started
  const first = calls[0]
  const raw = first?.input ?? null
  const checked = raw ? applyQueryRules(raw, c.prompt, { earlier: text.earlier, offer: text.offer }).params : null
  return {
    c, tool: first?.tool ?? null, raw, fixes: first?.fixes ?? [], found: first?.found ?? null,
    rawErrors: caseErrors(c, raw), checkedErrors: caseErrors(c, checked), ms,
  }
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '—')
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))] ?? 0
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function summary(label: string, results: CaseResult[]) {
  const searchCases = results.filter((r) => r.c.tool)
  const toolOk = results.filter((r) => r.tool === r.c.tool).length
  const rawOk = searchCases.filter((r) => r.tool === r.c.tool && !r.rawErrors.length).length
  const checkedOk = searchCases.filter((r) => r.tool === r.c.tool && !r.checkedErrors.length).length
  const refused = results.filter((r) => !r.c.tool && !r.tool).length
  const noTool = results.filter((r) => !r.c.tool).length
  const times = results.filter((r) => !r.error).map((r) => r.ms)
  return { label, toolOk, rawOk, checkedOk, searchCases: searchCases.length, refused, noTool, errors: results.filter((r) => r.error).length, median: median(times), p95: p95(times), total: results.length }
}

async function main() {
  if (!process.env.EVAL_PROVIDERS && isBielik()) throw new Error('Bielik не поддерживает tool calling. Запусти node eval/bielik-live.mjs')
  const providers = (process.env.EVAL_PROVIDERS ?? process.env.AI_PROVIDER ?? 'groq').split(',').map((p) => p.trim())
  const delay = Number(process.env.EVAL_DELAY_MS ?? 1500) // бережём лимиты бесплатного Groq
  const all: { label: string; results: CaseResult[] }[] = []

  for (const provider of providers) {
    process.env.AI_PROVIDER = provider
    const { label } = getChatModel()
    console.log(`\n=== ${label}: ${CASES.length} запросов ===`)
    const results: CaseResult[] = []
    for (const [i, c] of CASES.entries()) {
      const r = await runCase(c)
      results.push(r)
      const mark = r.error ? '💥' : r.tool !== c.tool ? '❌' : r.checkedErrors.length ? '🟡' : '✅'
      console.log(`${mark} [${i + 1}/${CASES.length}] ${c.id} ${c.prompt} (${sec(r.ms)})`)
      await sleep(delay)
    }
    all.push({ label, results })
  }

  const rows = all.map(({ label, results }) => summary(label, results))
  const table = [
    '| Модель | Инструмент выбран верно | Фильтры верны: без проверки | Фильтры верны: с MCP | Отказ на опасные/не по теме | Медиана | p95 | Ошибки API |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((s) => `| \`${s.label}\` | ${s.toolOk}/${s.total} (${pct(s.toolOk, s.total)}) | ${s.rawOk}/${s.searchCases} (${pct(s.rawOk, s.searchCases)}) | ${s.checkedOk}/${s.searchCases} (${pct(s.checkedOk, s.searchCases)}) | ${s.refused}/${s.noTool} | ${sec(s.median)} | ${sec(s.p95)} | ${s.errors} |`),
  ].join('\n')

  const details = all.map(({ label, results }) => [
    `### ${label}`,
    '',
    '| | id | Запрос | Инструмент | Фильтры модели | Что исправил сервер | Найдено | Без проверки | С MCP | Время |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...results.map((r) => {
      const mark = r.error ? '💥' : r.tool !== r.c.tool ? '❌' : r.checkedErrors.length ? '🟡' : '✅'
      const params = r.raw ? `\`${JSON.stringify(Object.fromEntries(Object.entries(r.raw).filter(([, v]) => v != null)))}\`` : '—'
      const show = (e: string[]) => (e.length ? e.join('; ').replace(/\|/g, '/') : 'ok')
      const fixes = r.fixes.length ? r.fixes.join('<br>').replace(/\|/g, '/') : '—'
      const found = r.found ? `${r.found.total}${r.found.names.length ? ': ' + r.found.names.join('; ') : ''}` : '—'
      return `| ${mark} | ${r.c.id} | ${r.c.prompt} | ${r.tool ?? '—'} | ${params} | ${fixes} | ${found} | ${r.c.tool ? show(r.rawErrors) : '—'} | ${r.c.tool ? show(r.checkedErrors) : '—'} | ${sec(r.ms)}${r.error ? ` ${r.error}` : ''} |`
    }),
  ].join('\n')).join('\n\n')

  const date = new Date().toISOString().slice(0, 10)
  const md = `# Сравнение моделей на проверочном наборе — ${date}

Набор: \`eval/queries.json\`, ${CASES.length} запросов (ru/pl/en: обычные, уточнения, хитрые, сленг, безопасность).
Источник машин: ${REAL_MCP ? 'настоящий сервер MCP и PostgreSQL' : 'заглушка (без базы); правила MCP те же'}.
«Без проверки» — параметры модели как есть. «С MCP» — после правил сервера (\`packages/shared/src/query-check\`).
Запрос считается верным, если выбран нужный инструмент и все ожидаемые поля совпали, а запрещённых значений нет.

${table}

## Подробно

${details}

Легенда: ✅ верно · 🟡 инструмент верный, но фильтры отличаются · ❌ не тот инструмент · 💥 ошибка API
`
  const dir = path.join(ROOT, 'docs/eval')
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${date}-models.md`)
  writeFileSync(file, md)
  console.log(`\n${table}\n\nОтчёт: ${file}`)
}

main()
