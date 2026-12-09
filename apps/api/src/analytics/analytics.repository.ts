import { Inject, Injectable } from '@nestjs/common'
import { Pool } from 'pg'
import { PG_POOL } from '../database/database.constants'
import { AiRequestLog } from './analytics.schema'

const SINCE = 'created_at > now() - make_interval(days => $1)'

// jsonb-массив из input инструмента (или пустой, если поля нет / не массив)
const inputArray = (field: string) =>
  `jsonb_array_elements_text(CASE WHEN jsonb_typeof(t->'input'->'${field}') = 'array'
     THEN t->'input'->'${field}' ELSE '[]'::jsonb END)`

@Injectable()
export class AnalyticsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async insert(userId: number, log: AiRequestLog): Promise<void> {
    await this.pool.query(
      `INSERT INTO ai_requests (user_id, model, language, user_message, tools, steps, total_ms,
                                input_tokens, output_tokens, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        userId,
        log.model,
        log.language,
        log.userMessage.slice(0, 500),
        JSON.stringify(log.tools),
        log.steps,
        Math.round(log.totalMs),
        log.inputTokens,
        log.outputTokens,
        log.error,
      ],
    )
  }

  /** Последние ответы ассистента, где модель вызывала MCP: для вкладки «Запросы ИИ → MCP». */
  async mcpLog(limit: number) {
    const { rows } = await this.pool.query(
      `SELECT id, created_at AS "createdAt", model, user_message AS "userMessage", tools
       FROM ai_requests WHERE jsonb_array_length(tools) > 0
       ORDER BY id DESC LIMIT $1`,
      [limit],
    )
    return rows
  }

  private rows<T extends object>(sql: string, days: number): Promise<T[]> {
    return this.pool.query<T>(sql, [days]).then((r) => r.rows)
  }

  private dist(expr: string, days: number, from = 'ai_requests, jsonb_array_elements(tools) t') {
    return this.rows<{ key: string; n: number }>(
      `SELECT key, COUNT(*)::int AS n FROM (SELECT ${expr} AS key FROM ${from} WHERE ${SINCE}) s
       WHERE key IS NOT NULL GROUP BY key ORDER BY n DESC LIMIT 10`,
      days,
    )
  }

  async summary(days: number) {
    const [totals] = await this.rows<Record<string, number | null>>(
      `SELECT COUNT(*)::int AS requests,
              COUNT(DISTINCT user_id)::int AS users,
              ROUND(AVG(total_ms))::int AS "avgMs",
              ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY total_ms))::int AS "p50Ms",
              ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY total_ms))::int AS "p95Ms",
              ROUND(AVG(jsonb_array_length(tools))::numeric, 2)::float AS "avgToolCalls",
              ROUND(100.0 * AVG((error IS NOT NULL)::int), 1)::float AS "errorRate",
              ROUND(100.0 * AVG((jsonb_array_length(tools) = 0)::int), 1)::float AS "noToolRate",
              ROUND(AVG(input_tokens))::int AS "avgInputTokens",
              ROUND(AVG(output_tokens))::int AS "avgOutputTokens"
       FROM ai_requests WHERE ${SINCE}`,
      days,
    )

    const [toolStats] = await this.rows<Record<string, number | null>>(
      `SELECT COUNT(*)::int AS calls,
              ROUND(AVG((t->>'ms')::numeric))::int AS "avgMs",
              ROUND(100.0 * AVG(((t->>'totalDocs')::int = 0)::int), 1)::float AS "zeroResultRate"
       FROM ai_requests, jsonb_array_elements(tools) t
       WHERE ${SINCE} AND t->>'tool' = 'searchCars'`,
      days,
    )

    // доля ответов, где модель сама переформулировала поиск (> 1 вызова searchCars)
    const [retry] = await this.rows<{ retryRate: number | null }>(
      `SELECT ROUND(100.0 * AVG((n > 1)::int), 1)::float AS "retryRate" FROM (
         SELECT (SELECT COUNT(*) FROM jsonb_array_elements(tools) x
                 WHERE x->>'tool' = 'searchCars') AS n
         FROM ai_requests WHERE ${SINCE} AND jsonb_array_length(tools) > 0) s`,
      days,
    )

    const [brands, fuels, bodies, tools, languages, models] = await Promise.all([
      this.dist(inputArray('brands'), days),
      this.dist(inputArray('fuelTypes'), days),
      this.dist(inputArray('bodyTypes'), days),
      this.dist(`t->>'tool'`, days),
      this.dist('language', days, 'ai_requests'),
      this.dist('model', days, 'ai_requests'),
    ])

    const recent = await this.rows(
      `SELECT id, created_at AS "createdAt", model, language, user_message AS "userMessage",
              tools, total_ms AS "totalMs", error
       FROM ai_requests WHERE ${SINCE} ORDER BY id DESC LIMIT 25`,
      days,
    )

    return {
      days,
      totals,
      toolStats: { ...toolStats, retryRate: retry?.retryRate ?? null },
      brands,
      fuels,
      bodies,
      tools,
      languages,
      models,
      recent,
    }
  }
}
