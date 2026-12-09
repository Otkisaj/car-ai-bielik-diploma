import { z } from 'zod'
import { CarSearchParamsSchema, applyQueryRules, validateNumbers, type CarSearchParams, type CheckedSearch } from '@car/shared'

/**
 * Что присылает модель: фильтры + текст пользователя.
 * Текст нужен, чтобы сверить с ним фильтры (packages/shared/src/query-check).
 */
const Extra = {
  userText: z.string().max(1000).optional(),
  firstTurn: z.boolean().optional(),
}
export const SearchInput = CarSearchParamsSchema.extend(Extra)
export const StatsInput = CarSearchParamsSchema.omit({ sort: true, limit: true }).extend(Extra)

export type ToolInput = CarSearchParams & { userText?: string; firstTurn?: boolean }

/** Проверка параметров: числа в разумных пределах + сверка с текстом пользователя. */
export function checkParams(raw: ToolInput): CheckedSearch & { modelParams: CarSearchParams } {
  const { userText, firstTurn, ...modelParams } = raw
  validateNumbers(modelParams)
  const checked = userText
    ? applyQueryRules(modelParams, userText, { firstTurn: firstTurn ?? false })
    : { params: modelParams, changes: [], limits: [], missingBrands: [] }
  validateNumbers(checked.params)
  return { ...checked, modelParams }
}
