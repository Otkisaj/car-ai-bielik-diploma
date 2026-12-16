// Отправка трассы ответа ассистента в API (таблица ai_requests).
// Вызывается из onFinish стрима — уже после ответа пользователю, поэтому токен передаём
// явно (контекст запроса с cookies к этому моменту может быть недоступен). Ошибки глотаем:
// логирование не должно ломать чат.

const BASE = process.env.API_URL ?? 'http://localhost:3001'

export interface ToolTrace {
  tool: string
  /** что прислала модель */
  input: Record<string, unknown> | null
  /** прежние фильтры до этого хода */
  previous?: Record<string, unknown> | null
  /** распознанное действие пользователя (new_search, refine, accept_remove_offer…) */
  userAction?: string | null
  /** поля, снятые на этом шаге (например, ['priceMax']) */
  removedFields?: string[]
  /** что сервер MCP реально выполнил после проверки */
  applied?: Record<string, unknown>
  /** что сервер поправил и по какому правилу */
  changes?: { field: string; from: unknown; to: unknown; rule: string }[]
  /** условие WHERE и его параметры — так выглядит запрос в PostgreSQL */
  sql?: { where: string; params: unknown[] }
  totalDocs: number | null
  ms: number
  error?: string | null
}

export interface AiRequestLog {
  model: string
  language: string
  userMessage: string
  tools: ToolTrace[]
  steps: number
  totalMs: number
  inputTokens: number | null
  outputTokens: number | null
  error: string | null
}

export async function logAiRequest(token: string | undefined, log: AiRequestLog): Promise<void> {
  if (!token || process.env.AI_LOG_ENABLED === 'false') return
  try {
    await fetch(`${BASE}/analytics/requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...log, userMessage: log.userMessage.slice(0, 2000) }),
      cache: 'no-store',
    })
  } catch (e) {
    console.warn('[ai-log] failed:', (e as Error).message)
  }
}
