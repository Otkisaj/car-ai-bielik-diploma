import { z } from 'zod'

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
})

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const ForgotSchema = z.object({
  email: z.string().email(),
})

export const ResetSchema = z.object({
  code: z.string().min(1).max(256).optional(),
  token: z.string().min(1),
  password: z.string().min(6),
})

export const VerifySchema = z.object({
  code: z.string().min(1).max(256).optional(),
  token: z.string().min(1),
})

export const ResendSchema = z.object({
  email: z.string().email(),
})

// смена пароля из меню профиля: старый пароль + новый
export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6),
})

export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>
export type RegisterInput = z.infer<typeof RegisterSchema>
export type LoginInput = z.infer<typeof LoginSchema>
export type ForgotInput = z.infer<typeof ForgotSchema>
export type ResetInput = z.infer<typeof ResetSchema>
export type VerifyInput = z.infer<typeof VerifySchema>
export type ResendInput = z.infer<typeof ResendSchema>

export const PublicUserSchema = z.object({
  id: z.number(),
  email: z.string(),
  role: z.enum(['admin', 'user']),
  emailVerified: z.boolean(),
  // гость — создан автоматически, без регистрации
  isGuest: z.boolean().default(false),
})

export type PublicUser = z.infer<typeof PublicUserSchema>

export const AuthResponseSchema = z.object({
  user: PublicUserSchema,
  token: z.string(),
})

export type AuthResponse = z.infer<typeof AuthResponseSchema>

export const OkSchema = z.object({ ok: z.literal(true) })

export type Ok = z.infer<typeof OkSchema>
