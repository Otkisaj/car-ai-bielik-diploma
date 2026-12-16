import { Body, Controller, Get, Headers, Post, UseGuards } from '@nestjs/common'
import {
  ChangePasswordInput,
  ChangePasswordSchema,
  ForgotInput,
  ForgotSchema,
  LoginInput,
  LoginSchema,
  RegisterInput,
  RegisterSchema,
  ResendInput,
  ResendSchema,
  ResetInput,
  ResetSchema,
  VerifyInput,
  VerifySchema,
} from '@car/shared'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { JwtAuthGuard } from '../common/jwt-auth.guard'
import { OptionalAuthGuard } from '../common/optional-auth.guard'
import { AuthUser, CurrentUser } from '../common/current-user.decorator'
import { AuthService } from './auth.service'
import { parseMailLocale } from '../mail/mail.service'

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('guest')
  guest() {
    return this.auth.guest()
  }

  @Post('register')
  @UseGuards(OptionalAuthGuard)
  register(
    @Body(new ZodValidationPipe(RegisterSchema)) body: RegisterInput,
    @CurrentUser() user?: AuthUser,
    @Headers('accept-language') language?: string,
  ) {
    return this.auth.register(body.email, body.password, user, parseMailLocale(language))
  }

  @Post('login')
  login(@Body(new ZodValidationPipe(LoginSchema)) body: LoginInput) {
    return this.auth.login(body.email, body.password)
  }

  @Post('confirm-login')
  confirmLogin(@Body(new ZodValidationPipe(VerifySchema)) body: VerifyInput) {
    return this.auth.confirmLogin(body.token, body.code)
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.sub)
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  changePassword(
    @Body(new ZodValidationPipe(ChangePasswordSchema)) body: ChangePasswordInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.auth.changePassword(user.sub, body.currentPassword, body.newPassword)
  }

  @Post('logout')
  logout() {
    return { ok: true }
  }

  @Post('forgot-password')
  async forgotPassword(@Body(new ZodValidationPipe(ForgotSchema)) body: ForgotInput, @Headers('accept-language') language?: string) {
    await this.auth.forgotPassword(body.email, parseMailLocale(language))
    return { ok: true }
  }

  @Post('reset-password')
  resetPassword(@Body(new ZodValidationPipe(ResetSchema)) body: ResetInput) {
    return this.auth.resetPassword(body.token, body.password, body.code)
  }

  @Post('verify-email')
  async verifyEmail(@Body(new ZodValidationPipe(VerifySchema)) body: VerifyInput) {
    await this.auth.verifyEmail(body.token, body.code)
    return { ok: true }
  }

  @Post('resend-verification')
  async resendVerification(@Body(new ZodValidationPipe(ResendSchema)) body: ResendInput, @Headers('accept-language') language?: string) {
    await this.auth.resendVerification(body.email, parseMailLocale(language))
    return { ok: true }
  }
}
