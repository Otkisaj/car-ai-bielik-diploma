/**
 * Демонстрация одного запроса по шагам (для защиты):
 *   1) вопрос → 2) параметры от модели → 3) проверка в MCP → 4) запрос к PostgreSQL → 5) карточки и ответ.
 *
 * Нужны запущенные API (docker compose up) и модель с tool calling в apps/web/.env (Groq или Qwen3 в Ollama).
 * С Bielik скрипт не работает: её шаги видны в чате («Показать запрос») и в eval/bielik-live.mjs.
 *   pnpm --filter web demo:flow
 *   pnpm --filter web demo:flow -- "Нужна машина на семью из семи человек"
 */
import { generateText, stepCountIs, tool } from 'ai'
import { CarSearchParamsSchema, type CarSearchParams } from '@car/shared'
import { getChatModel, isBielik } from '../src/lib/ai-model'
import { detectLanguage, systemPrompt } from '../src/lib/chat-prompt'
import { searchCarsViaMcp } from '../src/lib/car-mcp'

const question = process.argv.slice(2).join(' ') || 'Нужна машина на семью из семи человек, до 60 тысяч'
const step = (n: number, title: string) => console.log(`\n\x1b[36m${n}. ${title}\x1b[0m`)
const show = (value: unknown) => console.log(JSON.stringify(value, null, 2))

async function main() {
  if (isBielik()) throw new Error('Bielik не поддерживает tool calling. Запусти node eval/bielik-live.mjs или выбери другую модель в .env')
  const { model, providerOptions, label } = getChatModel()

  step(1, 'Вопрос пользователя')
  console.log(question)

  let modelParams: CarSearchParams | null = null
  const searchCars = tool({
    description: 'Search the used-car listings database. All parameters are optional filters combined with AND.',
    inputSchema: CarSearchParamsSchema,
    execute: async (params) => {
      modelParams = params
      step(2, `Модель (${label}) выбрала инструмент searchCars с параметрами`)
      show(Object.fromEntries(Object.entries(params).filter(([, v]) => v != null)))

      const reply = await searchCarsViaMcp(params, { userText: question, earlier: '' })

      step(3, 'Проверка в MCP (сервер API)')
      if (!reply.notes.changes.length) console.log('Сервер ничего не исправил — параметры совпадают с текстом.')
      for (const c of reply.notes.changes) console.log(`  ${c.field}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}   (${c.rule})`)
      for (const d of reply.notes.dataLimits) console.log(`  ограничение данных: ${d.text.ru}`)
      for (const b of reply.notes.missingBrands) console.log(`  марки нет в базе: ${b}`)

      step(4, 'Запрос к PostgreSQL (строит сервер, значения — параметрами)')
      if (reply.notes.sql) {
        console.log(`SELECT … FROM cars WHERE is_active AND ${reply.notes.sql.where}`)
        console.log(`параметры: ${JSON.stringify(reply.notes.sql.params)}`)
      }
      console.log(`найдено: ${reply.totalDocs}`)
      for (const h of reply.notes.emptyHint) console.log(`  без фильтра «${h.filter}» было бы ${h.countWithout}`)

      step(5, 'Карточки')
      for (const car of reply.docs) console.log(`  • ${car.name} — ${car.price_zl.toLocaleString('pl-PL')} zł, ${car.year}, ${car.city}`)

      return {
        totalDocs: reply.totalDocs,
        filtersUsed: reply.appliedParams,
        dataLimits: reply.notes.dataLimits.map((d) => d.text.en),
        brandsNotInDatabase: reply.notes.missingBrands,
        emptyResultHint: reply.notes.emptyHint.map((h) => `without ${h.filter} filter: ${h.countWithout} cars`),
        cars: reply.docs.map((c) => `${c.name}, ${c.price_zl} zł, ${c.mileage_km} km, ${c.body_type}`),
      }
    },
  })

  const result = await generateText({
    model,
    providerOptions,
    system: systemPrompt(detectLanguage(question)),
    prompt: question,
    tools: { searchCars },
    temperature: 0.3,
    stopWhen: stepCountIs(3),
  })

  if (!modelParams) console.log('\nМодель не вызвала инструмент (для вопросов не по теме это правильно).')
  console.log('\n\x1b[36mОтвет ассистента\x1b[0m')
  console.log(result.text)
}

main().catch((e) => {
  console.error('Не получилось:', e instanceof Error ? e.message : e)
  console.error('Проверьте, что API запущен (docker compose up) и в apps/web/.env указаны MCP_TOKEN и модель.')
  process.exit(1)
})
