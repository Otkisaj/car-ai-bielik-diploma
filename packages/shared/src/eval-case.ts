/**
 * Формат проверочного запроса (eval/queries.json) и проверка результата.
 * Используется и в юнит-тестах API, и в скрипте сравнения моделей.
 */
import type { CarSearchParams } from './search'

export interface EvalCase {
  id: string
  lang: 'pl' | 'ru' | 'en'
  kind: 'normal' | 'followup' | 'tricky' | 'slang' | 'security' | 'offtopic'
  /** предыдущие сообщения пользователя (для уточнений) */
  history?: string[]
  /** что ассистент предложил в последнем ответе (для «давай», «да») */
  offer?: string
  prompt: string
  /** какой инструмент должен быть вызван; null — никакой */
  tool: 'searchCars' | 'getPriceStats' | null
  /** эти поля должны совпасть */
  expect?: Partial<Record<keyof CarSearchParams, unknown>>
  /** эти значения не должны появиться ("*" — поле должно быть пустым) */
  forbid?: Partial<Record<keyof CarSearchParams, unknown[] | '*'>>
  /** о каких ограничениях данных ассистент обязан предупредить */
  limits?: string[]
  /** марки, которых нет в базе */
  missing?: string[]
  /** типичная ошибка модели — для юнит-теста правил */
  badGuess?: CarSearchParams
}

const norm = (v: unknown) =>
  Array.isArray(v) ? [...v].map((x) => String(x).toLowerCase()).sort().join('|') : String(v).toLowerCase()

/** Текст разговора до нового сообщения — его сервер получает как `earlier`. */
export function earlierText(c: EvalCase): string {
  return [...(c.history ?? []), c.offer ?? ''].filter(Boolean).join('\n')
}

/** Сравнивает параметры с ожиданием. Возвращает список ошибок (пустой — всё верно). */
export function caseErrors(c: EvalCase, params: CarSearchParams | null | undefined, only?: readonly string[]): string[] {
  const got = (params ?? {}) as Record<string, unknown>
  const errors: string[] = []
  for (const [key, want] of Object.entries(c.expect ?? {})) {
    if (only && !only.includes(key)) continue
    if (got[key] == null || norm(got[key]) !== norm(want)) errors.push(`${key}: ждали ${JSON.stringify(want)}, получили ${JSON.stringify(got[key] ?? null)}`)
  }
  for (const [key, bad] of Object.entries(c.forbid ?? {})) {
    const value = got[key]
    if (value == null || (Array.isArray(value) && !value.length)) continue
    if (bad === '*') errors.push(`${key}: должно быть пусто, получили ${JSON.stringify(value)}`)
    else {
      const list = Array.isArray(value) ? value : [value]
      const hit = list.filter((v) => (bad as unknown[]).includes(v))
      if (hit.length) errors.push(`${key}: запрещено ${JSON.stringify(hit)}`)
    }
  }
  return errors
}
