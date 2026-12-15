import { cookies } from 'next/headers'
import { ChatMessage, streamResponse } from '@/lib/chat'
import { getCurrentUser } from '@/actions/auth'
import { AUTH_COOKIE } from '@/lib/api'
import { LOCALE_COOKIE, parseLocale } from '@/lib/i18n'

// reasoning-модели + несколько шагов tool calling могут занять дольше 30 с
export const maxDuration = 180

export async function POST(req: Request) {
  // модель доступна только с сессией (гостевой или аккаунтом; email — если включено)
  const user = await getCurrentUser()
  if (!user) {
    return new Response('Unauthorized', { status: 401 })
  }
  if (!user.emailVerified) {
    return new Response('Email not verified', { status: 403 })
  }

  const { messages }: { messages: ChatMessage[] } = await req.json()
  const cookieStore = await cookies()
  const token = cookieStore.get(AUTH_COOKIE)?.value
  const locale = parseLocale(cookieStore.get(LOCALE_COOKIE)?.value)

  return await streamResponse(messages, token, locale)
}
