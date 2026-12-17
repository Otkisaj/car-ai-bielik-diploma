import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { z } from 'zod'
import {
  CarSearchParamsSchema,
  PaginatedCarsSchema,
  PriceStatsSchema,
  type CarSearchParams,
  type FilterGroup,
} from '@car/shared'

// One short-lived connection per tool call. The API keeps the SQL and filter rules.
async function callCarTool(name: 'searchCars' | 'getPriceStats', params: Record<string, unknown>) {
  const url = process.env.MCP_URL ?? `${process.env.API_URL ?? 'http://localhost:3001'}/mcp`
  // ключ знает только сервер web; в браузер он не попадает
  const headers: Record<string, string> = process.env.MCP_TOKEN ? { Authorization: `Bearer ${process.env.MCP_TOKEN}` } : {}
  const client = new Client({ name: 'car-web', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } })
  await client.connect(transport)
  try {
    const reply = await client.callTool({ name, arguments: params })
    if (reply.isError) throw new Error(`MCP ${name} failed: ${JSON.stringify(reply.content)}`)
    return reply.structuredContent as Record<string, unknown> | undefined
  } finally {
    await client.close()
  }
}

/** Что сервер дополнительно сообщает о поиске (см. apps/api/src/mcp/mcp-server.ts). */
export const SearchNotesSchema = z.object({
  changes: z.array(z.object({ field: z.string(), from: z.unknown(), to: z.unknown(), rule: z.string() })).default([]),
  dataLimits: z.array(z.object({ key: z.string(), text: z.object({ en: z.string(), pl: z.string(), ru: z.string() }) })).default([]),
  missingBrands: z.array(z.string()).default([]),
  emptyHint: z.array(z.object({ filter: z.string(), countWithout: z.number() })).default([]),
  previousParams: z.record(z.string(), z.unknown()).optional(),
  userAction: z.string().optional(),
  removedFields: z.array(z.string()).default([]),
  sql: z.object({ where: z.string(), params: z.array(z.unknown()) }).optional(),
  /** язык ответа чата: подсказки и чипы под ответом пишем на нём же, а не на языке сайта */
  replyLocale: z.enum(['en', 'pl', 'ru']).optional(),
})
export type SearchNotes = z.infer<typeof SearchNotesSchema>

/** Текст разговора и состояние прошлого поиска, по которым сервер проверяет фильтры модели. */
export interface ChatText {
  /** последнее сообщение пользователя */
  userText: string
  /** предыдущие сообщения (пусто для первого сообщения) */
  earlier: string
  /** фильтры прошлого поиска и вопрос ассистента (см. dialogContext) */
  previous?: CarSearchParams
  lastTotalDocs?: number
  offer?: string
  offeredRemoval?: FilterGroup
}

const textArgs = ({ userText, earlier, previous, lastTotalDocs, offer, offeredRemoval }: ChatText) => ({
  userText,
  earlier,
  ...(previous ? { previous } : {}),
  ...(lastTotalDocs != null ? { lastTotalDocs } : {}),
  ...(offer ? { offer } : {}),
  ...(offeredRemoval ? { offeredRemoval } : {}),
})

export async function searchCarsViaMcp(params: CarSearchParams, text: ChatText) {
  const reply = await callCarTool('searchCars', { ...params, ...textArgs(text) })
  return {
    ...PaginatedCarsSchema.parse(reply?.result),
    appliedParams: CarSearchParamsSchema.parse(reply?.appliedParams),
    notes: SearchNotesSchema.parse(reply ?? {}),
  }
}

export async function priceStatsViaMcp(params: Omit<CarSearchParams, 'sort' | 'limit'>, text: ChatText) {
  const reply = await callCarTool('getPriceStats', { ...params, ...textArgs(text) })
  return {
    ...PriceStatsSchema.parse(reply?.result),
    appliedParams: CarSearchParamsSchema.parse(reply?.appliedParams),
    notes: SearchNotesSchema.parse(reply ?? {}),
  }
}
