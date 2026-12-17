/**
 * «я же просил», «no przecież prosiłem», «I already said» — пользователь недоволен ответом.
 * Вместо «не понял»:
 *  - если перед этим бот что-то предложил («Pokazać diesle i hybrydy?») — считаем жалобу согласием;
 *  - иначе обрабатываем прошлую просьбу пользователя ещё раз.
 * Если в жалобе есть новые условия («я же просил седан») — ничего не подменяем, их разберут обычные правила.
 */
import { dialogContext, isActionableOffer } from '@car/shared'
import type { ChatMessage } from '@/lib/chat'

const REPEAT_REQUEST =
  /(я\s+же\s+(?:просил|сказал|писал|говорил)\p{L}*|przecie[żz]\s+(?:prosi[łl]|m[oó]wi[łl]|pisa[łl])\p{L}*|ju[żz]\s+(?:prosi[łl]|m[oó]wi[łl]|pisa[łl])\p{L}*|i\s+(?:already\s+)?(?:asked|said|told\s+you))/giu
const FILLER = /(?<!\p{L})(?:no|ну|ведь|же|but|well|so)(?!\p{L})/giu

const textOf = (m: ChatMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' ').trim()
const replaceLast = (messages: ChatMessage[], text: string) =>
  [...messages.slice(0, -1), { ...messages[messages.length - 1], parts: [{ type: 'text', text }] } as ChatMessage]

export function withRepeatedRequest(messages: ChatMessage[]): ChatMessage[] {
  const last = messages.at(-1)
  if (!last || last.role !== 'user') return messages
  const text = textOf(last)
  if (!text.match(REPEAT_REQUEST)) return messages
  const rest = text.replace(REPEAT_REQUEST, ' ').replace(FILLER, ' ').replace(/[^\p{L}]/gu, '')
  if (rest.length >= 3) return messages
  const ctx = dialogContext(messages)
  if (isActionableOffer(ctx.offer, ctx.offeredRemoval)) return replaceLast(messages, 'ok')
  const previous = messages.slice(0, -1).reverse().find((m) => m.role === 'user')
  return previous ? replaceLast(messages, textOf(previous)) : messages
}
