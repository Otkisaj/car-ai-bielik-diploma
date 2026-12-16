import { z } from 'zod'
import {
  CarSearchParamsSchema,
  FILTER_GROUP_NAMES,
  activeFilters,
  applyQueryRules,
  validateNumbers,
  type CarSearchParams,
  type CheckedSearch,
  type FilterGroup,
} from '@car/shared'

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
  /** сколько машин вернул последний поиск (0 — нулевая выдача) */
  lastTotalDocs: z.number().int().min(0).optional(),
  /** вопрос ассистента, на который отвечает пользователь */
  offer: z.string().max(500).optional(),
  /** какой фильтр ассистент предложил снять в последнем вопросе */
  offeredRemoval: z.enum(FILTER_GROUP_NAMES).optional(),
}
// .strict(): любое лишнее поле («sql», «table», «userId») — ошибка, а не тихий пропуск.
// Так модель не может передать серверу ничего, кроме фильтров поиска.
export const SearchInput = CarSearchParamsSchema.extend(Extra).strict()
export const StatsInput = CarSearchParamsSchema.omit({ sort: true, limit: true }).extend(Extra).strict()

export type ToolInput = CarSearchParams & {
  userText?: string
  earlier?: string
  previous?: CarSearchParams
  lastTotalDocs?: number
  offer?: string
  offeredRemoval?: FilterGroup
}

/** Проверка параметров: числа в разумных пределах + сверка с текстом пользователя. */
export function checkParams(raw: ToolInput, forStats = false): CheckedSearch & { modelParams: CarSearchParams } {
  const { userText, earlier, previous, lastTotalDocs, offer, offeredRemoval, ...modelParams } = raw
  // с текстом выдуманные моделью числа уберут правила; без текста проверяем их как есть
  if (!userText) validateNumbers(modelParams)
  const checked: CheckedSearch = userText
    ? applyQueryRules(modelParams, userText, { earlier, previous, lastTotalDocs, offer, offeredRemoval, forStats })
    : {
        params: modelParams,
        changes: [],
        limits: [],
        missingBrands: [],
        previousParams: activeFilters(previous),
        userAction: 'new_search',
        removedFields: [],
      }
  validateNumbers(checked.params)
  return { ...checked, modelParams }
}
