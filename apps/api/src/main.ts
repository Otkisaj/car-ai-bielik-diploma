import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { AllExceptionsFilter } from './common/all-exceptions.filter'
import { mountMcp } from './mcp/mount-mcp'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.useGlobalFilters(new AllExceptionsFilter())
  mountMcp(app)
  const port = process.env.PORT ?? 3001
  await app.listen(port)
  console.log(`[api] listening on :${port}`)
}

bootstrap()
