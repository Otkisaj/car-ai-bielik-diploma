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
  /** фильтры прошлого поиска: та же схема, поэтому ничего, кроме фильтров, передать нельзя */
  previous: CarSearchParamsSchema.strict().optional(),
  /** вопрос ассистента, на который отвечает пользователь */
  offer: z.string().max(500).optional(),
}
// .strict(): любое лишнее поле («sql», «table», «userId») — ошибка, а не тихий пропуск.
// Так модель не может передать серверу ничего, кроме фильтров поиска.
export const SearchInput = CarSearchParamsSchema.extend(Extra).strict()
export const StatsInput = CarSearchParamsSchema.omit({ sort: true, limit: true }).extend(Extra).strict()

export type ToolInput = CarSearchParams & { userText?: string; earlier?: string; previous?: CarSearchParams; offer?: string }

/** Проверка параметров: числа в разумных пределах + сверка с текстом пользователя. */
export function checkParams(raw: ToolInput, forStats = false): CheckedSearch & { modelParams: CarSearchParams } {
  const { userText, earlier, previous, offer, ...modelParams } = raw
  // с текстом выдуманные моделью числа уберут правила; без текста проверяем их как есть
  if (!userText) validateNumbers(modelParams)
  const checked = userText
    ? applyQueryRules(modelParams, userText, { earlier, previous, offer, forStats })
    : { params: modelParams, changes: [], limits: [], missingBrands: [] }
  validateNumbers(checked.params)
  return { ...checked, modelParams }
}
