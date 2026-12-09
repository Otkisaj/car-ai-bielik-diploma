import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import {
  AdminCarCreate,
  AdminCarCreateSchema,
  AdminCarPatch,
  AdminCarPatchSchema,
  AdminCarsQuery,
  AdminCarsQuerySchema,
  AdminUserPatch,
  AdminUserPatchSchema,
  AdminUsersQuery,
  AdminUsersQuerySchema,
} from '@car/shared'
import { JwtAuthGuard } from '../common/jwt-auth.guard'
import { AdminGuard } from '../common/admin.guard'
import { AuthUser, CurrentUser } from '../common/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { AdminService } from './admin.service'

/** Panel administratora: użytkownicy, ogłoszenia, statystyki. Tylko rola admin. */
@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('stats')
  stats() {
    return this.admin.stats()
  }

  /** Объявления с невозможным годом, неверной ценой, пропущенными полями и т. п. */
  @Get('data-quality')
  dataQuality() {
    return this.admin.dataQuality()
  }

  @Get('users')
  users(@Query(new ZodValidationPipe(AdminUsersQuerySchema)) q: AdminUsersQuery) {
    return this.admin.users(q)
  }

  @Patch('users/:id')
  patchUser(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(AdminUserPatchSchema)) body: AdminUserPatch,
  ) {
    return this.admin.patchUser(actor.sub, id, body)
  }

  @Delete('users/:id')
  removeUser(@CurrentUser() actor: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.admin.removeUser(actor.sub, id)
  }

  @Get('cars')
  cars(@Query(new ZodValidationPipe(AdminCarsQuerySchema)) q: AdminCarsQuery) {
    return this.admin.listCars(q)
  }

  @Post('cars')
  createCar(@Body(new ZodValidationPipe(AdminCarCreateSchema)) body: AdminCarCreate) {
    return this.admin.createCar(body)
  }

  @Patch('cars/:carId')
  patchCar(
    @Param('carId') carId: string,
    @Body(new ZodValidationPipe(AdminCarPatchSchema)) body: AdminCarPatch,
  ) {
    return this.admin.patchCar(carId, body)
  }

  @Delete('cars/:carId')
  removeCar(@Param('carId') carId: string) {
    return this.admin.removeCar(carId)
  }

  @Post('images/backfill')
  backfillImages() {
    return this.admin.backfillImages()
  }
}
