import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { AuthResponse, PublicUser } from '@car/shared'
import { toPublicUser, UsersService } from '../users/users.service'
import { UserRow } from '../users/users.repository'
import { MailService, type MailLocale } from '../mail/mail.service'
import { generateToken, hashToken } from './auth.tokens'
import { createHash } from 'node:crypto'

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000
const RESET_TTL_MS = 60 * 60 * 1000
const INVALID_TOKEN = 'Token is either invalid or has expired.'

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
  ) {}

  private sign(user: UserRow): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, role: user.role, email: user.email })
  }

  private async issueVerification(user: UserRow, locale: MailLocale): Promise<void> {
    const { raw, hash } = generateToken()
    await this.users.setVerificationToken(user.id, hash, new Date(Date.now() + VERIFY_TTL_MS))
    if (this.supabaseEnabled()) await this.sendSupabaseLink(user.email, raw, '/verify-email')
    else await this.mail.sendVerification(user.email, raw, locale)
  }

  private supabaseEnabled(): boolean {
    return process.env.AUTH_EMAIL_PROVIDER === 'supabase'
  }

  private loginEmailRequired(): boolean {
    return this.supabaseEnabled() && process.env.REQUIRE_LOGIN_EMAIL_CONFIRMATION !== 'false'
  }

  private async supabase(path: string, body: object) {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    if (!base || !key) throw new Error('Supabase Auth configuration is missing')
    return fetch(new URL('/auth/v1/' + path, base), {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
  }

  private verifier(token: string): string {
    return createHash('sha256').update('carsearch-pkce:' + token).digest('base64url')
  }

  private async sendSupabaseLink(email: string, token: string, path: string) {
    const redirect = new URL(path, process.env.FRONTEND_URL ?? 'http://localhost:3000')
    redirect.searchParams.set('token', token)
    const query = new URLSearchParams({ redirect_to: redirect.href })
    const response = await this.supabase('otp?' + query, {
      email,
      create_user: true,
      code_challenge: createHash('sha256').update(this.verifier(token)).digest('base64url'),
      code_challenge_method: 's256',
    })
    if (!response.ok) {
      const error = await response.json().catch(() => null) as { error_code?: string } | null
      const code = error?.error_code
      const detail = code && /^[a-z_]+$/.test(code) ? ', ' + code : ''
      throw new Error('Supabase rejected the email request (HTTP ' + response.status + detail + ')')
    }
  }

  private async proveEmail(token: string, code: string | undefined) {
    if (!this.supabaseEnabled()) return
    if (!code) throw new BadRequestException(INVALID_TOKEN)
    const response = await this.supabase('token?grant_type=pkce', {
      auth_code: code,
      code_verifier: this.verifier(token),
    })
    if (!response.ok) throw new BadRequestException(INVALID_TOKEN)
    const result = await response.json() as { user?: { email?: string; email_confirmed_at?: string } }
    if (!result.user?.email || !result.user.email_confirmed_at) throw new BadRequestException(INVALID_TOKEN)
    return result.user.email
  }

  /** Вход без регистрации: создаём анонимного пользователя и сразу выдаём токен. */
  async guest(): Promise<AuthResponse> {
    const user = await this.users.createGuest()
    return { user: toPublicUser(user), token: await this.sign(user) }
  }

  // если регистрируется гость — «апгрейдим» его, чтобы не потерять историю чатов
  async register(email: string, password: string, current?: { sub: number }, locale: MailLocale = 'pl'): Promise<AuthResponse> {
    const upgraded = current ? await this.users.upgradeGuest(current.sub, email, password) : null
    const user = upgraded ?? (await this.users.create(email, password))
    try {
      if (!this.supabaseEnabled()) await this.issueVerification(user, locale)
    } catch {
      // The account already exists. Let its owner sign in and request another link.
      console.warn('[auth] Could not send registration confirmation')
    }
    return { user: toPublicUser(user), token: await this.sign(user) }
  }

  async login(email: string, password: string): Promise<AuthResponse | { emailPending: true }> {
    const user = await this.users.validateCredentials(email, password)
    if (!user) throw new UnauthorizedException('Invalid credentials')
    if (this.loginEmailRequired()) {
      const { raw } = generateToken()
      await this.users.setVerificationToken(user.id, hashToken('login:' + raw), new Date(Date.now() + 15 * 60 * 1000))
      await this.sendSupabaseLink(user.email, raw, '/verify-email?purpose=login')
      return { emailPending: true }
    }
    return { user: toPublicUser(user), token: await this.sign(user) }
  }

  async confirmLogin(token: string, code?: string): Promise<AuthResponse> {
    if (!this.loginEmailRequired()) throw new BadRequestException(INVALID_TOKEN)
    const email = await this.proveEmail(token, code)
    const user = await this.users.verifyByToken(hashToken('login:' + token), email)
    if (!user) throw new BadRequestException(INVALID_TOKEN)
    return { user: toPublicUser(user), token: await this.sign(user) }
  }

  async changePassword(userId: number, currentPassword: string, newPassword: string): Promise<{ ok: true }> {
    const changed = await this.users.changePassword(userId, currentPassword, newPassword)
    if (!changed) throw new BadRequestException('Wrong current password')
    return { ok: true }
  }

  async me(userId: number): Promise<PublicUser> {
    const user = await this.users.findById(userId)
    if (!user) throw new UnauthorizedException()
    return toPublicUser(user)
  }

  // всегда тихо успешно — анти-энумерация
  async forgotPassword(email: string, locale: MailLocale = 'pl'): Promise<void> {
    const user = await this.users.findByEmail(email)
    if (!user) return
    const { raw, hash } = generateToken()
    if (this.supabaseEnabled()) await this.sendSupabaseLink(user.email, raw, '/reset-password')
    else await this.mail.sendPasswordReset(user.email, raw, locale)
    await this.users.setResetToken(user.id, hash, new Date(Date.now() + RESET_TTL_MS))
  }

  async resetPassword(token: string, password: string, code?: string): Promise<AuthResponse> {
    const email = await this.proveEmail(token, code)
    const passwordHash = await this.users.hashPassword(password)
    const user = await this.users.resetPasswordByToken(hashToken(token), passwordHash, email)
    if (!user) throw new BadRequestException(INVALID_TOKEN)
    return { user: toPublicUser(user), token: await this.sign(user) }
  }

  async verifyEmail(token: string, code?: string): Promise<void> {
    const email = await this.proveEmail(token, code)
    const user = await this.users.verifyByToken(hashToken(token), email)
    if (!user) throw new BadRequestException(INVALID_TOKEN)
  }

  async resendVerification(email: string, locale: MailLocale = 'pl'): Promise<void> {
    const user = await this.users.findByEmail(email)
    if (!user || user.email_verified) return
    await this.issueVerification(user, locale)
  }
}
