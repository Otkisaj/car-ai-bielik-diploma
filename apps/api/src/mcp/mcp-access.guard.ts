import { timingSafeEqual } from 'crypto'
import type { NextFunction, Request, Response } from 'express'

/**
 * Доступ к /mcp только с ключом MCP_TOKEN (заголовок Authorization: Bearer …).
 * Ключ знает только наш web-сервер. Без ключа в .env пускаем лишь запросы с этого же компьютера.
 */
export function mcpAccessGuard(token = process.env.MCP_TOKEN) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? ''
    const sent = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (token) {
      const ok = sent.length === token.length && timingSafeEqual(Buffer.from(sent), Buffer.from(token))
      if (ok) return next()
    } else if (['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) {
      return next()
    }
    console.warn(`[mcp] rejected request from ${req.socket.remoteAddress}`)
    res.status(401).json({ error: 'MCP access denied' })
  }
}
