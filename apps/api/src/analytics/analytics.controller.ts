import { Body, Controller, Get, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common'
import { JwtAuthGuard } from '../common/jwt-auth.guard'
import { AdminGuard } from '../common/admin.guard'
import { AuthUser, CurrentUser } from '../common/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { AnalyticsRepository } from './analytics.repository'
import { AiRequestLog, AiRequestLogSchema } from './analytics.schema'

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly repo: AnalyticsRepository) {}

  // web пишет сюда трассу каждого ответа ассистента
  @Post('requests')
  async log(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(AiRequestLogSchema)) body: AiRequestLog,
  ) {
    await this.repo.insert(user.sub, body)
    return { ok: true }
  }

  @Get('mcp-log')
  @UseGuards(AdminGuard)
  mcpLog() {
    return this.repo.mcpLog(30)
  }

  @Get('summary')
  @UseGuards(AdminGuard)
  summary(@Query('days', new ParseIntPipe({ optional: true })) days?: number) {
    return this.repo.summary(Math.min(Math.max(days ?? 30, 1), 365))
  }
}
