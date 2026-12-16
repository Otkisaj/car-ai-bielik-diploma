import { z } from 'zod'

// Одна «реплика» ассистента: что спросил пользователь, какие инструменты и с какими
// параметрами вызвала модель, сколько это заняло и сколько токенов стоило.
export const AiToolTraceSchema = z.object({
  tool: z.string().max(64),
  input: z.record(z.string(), z.unknown()).nullable(),
  // состояние до шага, распознанное действие пользователя и снятые поля
  previous: z.record(z.string(), z.unknown()).nullable().optional(),
  userAction: z.string().max(64).nullable().optional(),
  removedFields: z.array(z.string().max(40)).max(20).optional(),
  // что сервер MCP выполнил после проверки, что поправил и какой получился SQL
  applied: z.record(z.string(), z.unknown()).optional(),
  changes: z.array(z.object({ field: z.string(), from: z.unknown(), to: z.unknown(), rule: z.string() })).max(20).optional(),
  sql: z.object({ where: z.string().max(4000), params: z.array(z.unknown()).max(50) }).optional(),
  totalDocs: z.number().nullable(),
  ms: z.number(),
  error: z.string().max(500).nullable().optional(),
})

export const AiRequestLogSchema = z.object({
  model: z.string().max(128),
  language: z.string().max(32),
  userMessage: z.string().max(2000),
  tools: z.array(AiToolTraceSchema).max(20),
  steps: z.number().int(),
  totalMs: z.number(),
  inputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
  error: z.string().max(500).nullable(),
})

export type AiRequestLog = z.infer<typeof AiRequestLogSchema>
