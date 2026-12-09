/**
 * Помогают ли наши правила нормализации (сленг, опечатки, русские названия)?
 * Модель не нужна: берём текст каждого запроса из eval/queries.json и смотрим,
 * нашёл ли сервер в нём ожидаемую марку и модель — с нормализацией и без неё.
 *
 *   pnpm --filter web eval:rules
 *
 * Отчёт: docs/eval/<дата>-rules.md
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { applyQueryRules, caseErrors, earlierText, readTextFacts, type EvalCase } from '@car/shared'

const ROOT = path.resolve(process.cwd(), '../..')
const CASES: EvalCase[] = JSON.parse(readFileSync(path.join(ROOT, 'eval/queries.json'), 'utf8'))

/** Нашли ли в тексте ожидаемые марки и модель. */
function found(c: EvalCase, fuzzy: boolean) {
  const facts = readTextFacts(c.prompt, fuzzy)
  const brands = (c.expect?.brands as string[] | undefined) ?? []
  const model = c.expect?.model as string | undefined
  const brandOk = brands.every((b) => facts.brands.includes(b))
  const modelOk = !model || facts.models.some((id) => id.endsWith(`/${model}`))
  return brandOk && modelOk
}

const withNames = CASES.filter((c) => !c.history && (c.expect?.brands || c.expect?.model))
const rows = withNames.map((c) => ({ c, before: found(c, false), after: found(c, true) }))
const count = (list: typeof rows, key: 'before' | 'after') => list.filter((r) => r[key]).length
const slang = rows.filter((r) => r.c.kind === 'slang')

// типичные ошибки моделей (badGuess в наборе): исправляют ли их правила
const guesses = CASES.filter((c) => c.badGuess)
const fixed = guesses.filter((c) => !caseErrors(c, applyQueryRules(c.badGuess!, c.prompt, { earlier: earlierText(c) }).params, Object.keys(c.badGuess!)).length)
const brokenBefore = guesses.filter((c) => caseErrors(c, c.badGuess, Object.keys(c.badGuess!)).length)

const date = new Date().toISOString().slice(0, 10)
const md = `# Правила нормализации и проверки — ${date}

Без модели: только текст запроса и правила сервера (\`packages/shared/src/query-check\`).

## Распознавание марки и модели в тексте

| Набор | Без нормализации (точное слово) | С нормализацией (сленг, опечатки, кириллица) |
| --- | --- | --- |
| Сленг и опечатки (${slang.length}) | ${count(slang, 'before')}/${slang.length} | ${count(slang, 'after')}/${slang.length} |
| Все запросы с маркой/моделью (${rows.length}) | ${count(rows, 'before')}/${rows.length} | ${count(rows, 'after')}/${rows.length} |

| id | Запрос | Без | С |
| --- | --- | --- | --- |
${rows.map((r) => `| ${r.c.id} | ${r.c.prompt} | ${r.before ? '✅' : '❌'} | ${r.after ? '✅' : '❌'} |`).join('\n')}

## Типичные ошибки моделей

Для ${guesses.length} запросов в наборе записана типичная ошибка модели (поле \`badGuess\`):
кабриолет для семьи из семи, пробег в поле цены, год в поле цены, лишний цвет из «Белостока» и т. п.
Без проверки ошибочны ${brokenBefore.length} из ${guesses.length}; после правил MCP исправлены ${fixed.length} из ${guesses.length}.
Это проверка самих правил, а не модели: реальные ответы моделей — в отчёте \`pnpm --filter web eval\`.

| id | Запрос | Ошибка модели | После правил |
| --- | --- | --- | --- |
${guesses.map((c) => `| ${c.id} | ${c.prompt} | \`${JSON.stringify(c.badGuess)}\` | \`${JSON.stringify(applyQueryRules(c.badGuess!, c.prompt, { earlier: earlierText(c) }).params)}\` |`).join('\n')}
`
mkdirSync(path.join(ROOT, 'docs/eval'), { recursive: true })
const file = path.join(ROOT, 'docs/eval', `${date}-rules.md`)
writeFileSync(file, md)
console.log(`Сленг: ${count(slang, 'before')}/${slang.length} → ${count(slang, 'after')}/${slang.length}`)
console.log(`Все с маркой: ${count(rows, 'before')}/${rows.length} → ${count(rows, 'after')}/${rows.length}`)
console.log(`Ошибки моделей исправлены: ${fixed.length}/${guesses.length}`)
console.log(`Отчёт: ${file}`)
