import { z } from 'zod'
import { CarSearchParamsSchema, applyQueryRules, validateNumbers, type CarSearchParams, type CheckedSearch } from '@car/shared'

/**
 * Что присылает веб-приложение: фильтры от модели + текст разговора.
 * userText — последнее сообщение пользователя, earlier — что было сказано до него.
 * По тексту сервер проверяет фильтры (packages/shared/src/query-check).
 */
const Extra = {
  userText: z.string().max(1000).optional(),
  earlier: z.string().max(4000).optional(),
}
// .strict(): любое лишнее поле («sql», «table», «userId») — ошибка, а не тихий пропуск.
// Так модель не может передать серверу ничего, кроме фильтров поиска.
export const SearchInput = CarSearchParamsSchema.extend(Extra).strict()
export const StatsInput = CarSearchParamsSchema.omit({ sort: true, limit: true }).extend(Extra).strict()

export type ToolInput = CarSearchParams & { userText?: string; earlier?: string }

/** Проверка параметров: числа в разумных пределах + сверка с текстом пользователя. */
export function checkParams(raw: ToolInput): CheckedSearch & { modelParams: CarSearchParams } {
  const { userText, earlier, ...modelParams } = raw
  validateNumbers(modelParams)
  const checked = userText
    ? applyQueryRules(modelParams, userText, { earlier })
    : { params: modelParams, changes: [], limits: [], missingBrands: [] }
  validateNumbers(checked.params)
  return { ...checked, modelParams }
}
