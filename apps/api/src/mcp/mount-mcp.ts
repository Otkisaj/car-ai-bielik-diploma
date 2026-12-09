import { json, type Request, type Response } from 'express'
import type { INestApplication } from '@nestjs/common'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CarsService } from '../cars/cars.service'
import { mcpAccessGuard } from './mcp-access.guard'
import { createCarMcpServer } from './mcp-server'

/** Подключает POST /mcp к API. Вызывается из main.ts. */
export function mountMcp(app: INestApplication) {
  const cars = app.get(CarsService)
  const http = app.getHttpAdapter().getInstance()
  // Nest detects an existing JSON parser and skips its own. Register ours globally
  // so ordinary API routes (login, search, etc.) receive their request bodies too.
  http.use(json({ limit: '1mb' }))
  if (!process.env.MCP_TOKEN) console.warn('[mcp] MCP_TOKEN is not set: only localhost may call /mcp')

  http.post('/mcp', mcpAccessGuard(), async (req: Request, res: Response) => {
    // A fresh server and transport per request keep this endpoint stateless.
    const server = createCarMcpServer(cars)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => { void server.close() })
    try {
      await server.connect(transport)
      await transport.handleRequest(req, res, req.body)
    } catch (error) {
      console.error('[mcp] request failed', error)
      if (!res.headersSent) res.status(500).json({ error: 'MCP request failed' })
    }
  })
}
