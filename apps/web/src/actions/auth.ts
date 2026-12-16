'use server'

import { cookies } from 'next/headers'
import { z } from 'zod'
import { AuthResponseSchema, OkSchema, type PublicUser, PublicUserSchema } from '@car/shared'
import { apiFetch, AUTH_COOKIE, AUTH_COOKIE_OPTIONS } from '@/lib/api'
import { LOCALE_COOKIE, parseLocale, translate, type TranslationKey } from '@/lib/i18n'

async function authError(key: TranslationKey): Promise<string> {
  return translate(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value), key)
}

async function mailLocale() {
  return parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)
}

async function setAuthCookie(token: string) {
  const store = await cookies()
  store.set(AUTH_COOKIE, token, AUTH_COOKIE_OPTIONS)
}

export async function register(input: {
  email: string
  password: string
}): Promise<{ user: PublicUser } | { error: string }> {
  try {
    const { user, token } = await apiFetch('/auth/register', AuthResponseSchema, {
      method: 'POST',
      headers: { 'accept-language': await mailLocale() },
      body: JSON.stringify(input),
    })
    await setAuthCookie(token)
    return { user }
  } catch (e) {
    return { error: await authError(e instanceof Error && /already registered/i.test(e.message) ? 'emailRegistered' : 'registrationFailed') }
  }
}

export async function login(input: {
  email: string
  password: string
}): Promise<{ user: PublicUser } | { error: string } | { emailPending: true }> {
  try {
    const result = await apiFetch('/auth/login', z.union([AuthResponseSchema, z.object({ emailPending: z.literal(true) })]), {
      method: 'POST',
      body: JSON.stringify(input),
    })
    if ('emailPending' in result) return result
    await setAuthCookie(result.token)
    return { user: result.user }
  } catch {
    return { error: await authError('invalidCredentials') }
  }
}

// всегда generic-успех (анти-энумерация)
export async function forgotPassword(input: { email: string }): Promise<{ ok: true }> {
  try {
    await apiFetch('/auth/forgot-password', OkSchema, {
      method: 'POST',
      headers: { 'accept-language': await mailLocale() },
      body: JSON.stringify(input),
    })
  } catch {
    // глотаем, чтобы не раскрывать существование email
  }
  return { ok: true }
}

export async function resetPassword(input: {
  code?: string
  token: string
  password: string
}): Promise<{ user: PublicUser } | { error: string }> {
  try {
    const { user, token } = await apiFetch('/auth/reset-password', AuthResponseSchema, {
      method: 'POST',
      body: JSON.stringify(input),
    })
    await setAuthCookie(token)
    return { user }
  } catch {
    return { error: await authError('invalidToken') }
  }
}

export async function verifyEmail(input: {
  purpose?: string
  code?: string
  token: string
}): Promise<{ ok: true } | { error: string }> {
  try {
    if (input.purpose === 'login') {
      const result = await apiFetch('/auth/confirm-login', AuthResponseSchema, {
        method: 'POST',
        body: JSON.stringify(input),
      })
      await setAuthCookie(result.token)
      return { ok: true }
    }
    await apiFetch('/auth/verify-email', OkSchema, {
      method: 'POST',
      body: JSON.stringify(input),
    })
    return { ok: true }
  } catch {
    return { error: await authError('invalidToken') }
  }
}

export async function resendVerification(input: { email: string }): Promise<{ ok: true } | { error: string }> {
  try {
    await apiFetch('/auth/resend-verification', OkSchema, {
      method: 'POST',
      headers: { 'accept-language': await mailLocale() },
      body: JSON.stringify(input),
    })
  } catch {
    return { error: await authError('resendFailed') }
  }
  return { ok: true }
}

export async function changePassword(input: {
  currentPassword: string
  newPassword: string
}): Promise<{ ok: true } | { error: string }> {
  try {
    await apiFetch('/auth/change-password', OkSchema, { method: 'POST', body: JSON.stringify(input) })
    return { ok: true }
  } catch (e) {
    const wrong = e instanceof Error && /wrong current password/i.test(e.message)
    return { error: await authError(wrong ? 'wrongPassword' : 'passwordChangeFailed') }
  }
}

export async function logout(): Promise<void> {
  const store = await cookies()
  store.delete(AUTH_COOKIE)
}

// REQUIRE_EMAIL_VERIFICATION=false (по умолчанию) — не блокируем чат до подтверждения email.
// Для демо/защиты удобнее: письма Ethereal не нужно открывать из логов.
const requireVerification = process.env.REQUIRE_EMAIL_VERIFICATION === 'true'

export async function getCurrentUser(): Promise<PublicUser | null> {
  try {
    const user = await apiFetch('/auth/me', PublicUserSchema)
    return requireVerification ? user : { ...user, emailVerified: true }
  } catch {
    return null
  }
}
