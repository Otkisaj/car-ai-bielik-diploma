import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import {
  AdminCarCreate,
  AdminCarPatch,
  AdminCarsQuery,
  AdminUserPatch,
  AdminUsersQuery,
  bodyIllustration,
  displayCarName,
  findModelPhoto,
} from '@car/shared'
import { CarsRepository } from '../cars/cars.repository'
import { CarImagesService } from '../cars/car-images.service'
import { AdminRepository } from './admin.repository'
import { AccountService } from '../account/account.service'

const TRANSMISSION_PL = { Manual: 'manualna', Automatic: 'automatyczna', 'Semi-Automatic': 'półautomatyczna' }

@Injectable()
export class AdminService {
  constructor(
    private readonly admin: AdminRepository,
    private readonly carsRepo: CarsRepository,
    private readonly images: CarImagesService,
    private readonly account: AccountService,
  ) {}

  stats() {
    return this.admin.stats()
  }

  dataQuality() {
    return this.admin.dataQuality()
  }

  users(q: AdminUsersQuery) {
    return this.admin.users(q)
  }

  async patchUser(actorId: number, id: number, patch: AdminUserPatch) {
    const user = await this.admin.userById(id)
    if (!user) throw new NotFoundException('User not found')
    // nie odbieramy sobie uprawnień i nie zostawiamy systemu bez aktywnego admina
    if (id === actorId && (patch.role === 'user' || patch.is_blocked))
      throw new BadRequestException('You cannot demote or block yourself')
    if (user.role === 'admin' && (patch.role === 'user' || patch.is_blocked) && (await this.admin.countAdmins()) <= 1)
      throw new BadRequestException('At least one active admin is required')
    if (user.is_guest && patch.role === 'admin') throw new BadRequestException('A guest cannot be an admin')
    await this.admin.patchUser(id, patch)
    return { ok: true as const }
  }

  async removeUser(actorId: number, id: number) {
    if (id === actorId) throw new BadRequestException('You cannot delete yourself')
    const user = await this.admin.userById(id)
    if (!user) throw new NotFoundException('User not found')
    if (user.role === 'admin' && (await this.admin.countAdmins()) <= 1)
      throw new BadRequestException('At least one active admin is required')
    await this.admin.removeUser(id)
    return { ok: true as const }
  }

  listCars(q: AdminCarsQuery) {
    return this.carsRepo.adminList(q)
  }

  async patchCar(carId: string, patch: AdminCarPatch) {
    const before = patch.price_zl !== undefined ? await this.carsRepo.findByCarId(carId) : null
    if (!(await this.carsRepo.adminUpdate(carId, patch))) throw new NotFoundException('Listing not found')
    // obniżka ceny przez admina — powiadomienie dla osób, które mają auto w ulubionych
    if (before && patch.price_zl! < before.price_zl)
      await this.account.notifyPriceDrops([
        { car_id: carId, name: before.name, old_price: before.price_zl, new_price: patch.price_zl! },
      ])
    return { ok: true as const }
  }

  async removeCar(carId: string) {
    if (!(await this.carsRepo.adminRemove(carId))) throw new NotFoundException('Listing not found')
    return { ok: true as const }
  }

  /** Ogłoszenie dodane ręcznie. Zdjęcie modelu tylko w wybranym kolorze, inaczej ilustracja nadwozia. */
  async createCar(body: AdminCarCreate) {
    const carId = `admin-${randomUUID().slice(0, 8)}`
    const brand = body.brand.toLowerCase()
    const model = body.model.toLowerCase()
    const photo = findModelPhoto({ carId, brand, model, generation: body.generation, year: body.year, body_type: body.body_type, color: body.color })
    const image =
      photo && photo.color === body.color && (!photo.body || photo.body === body.body_type)
        ? photo.src
        : bodyIllustration({ body_type: body.body_type, color: body.color, model })
    const title = displayCarName(brand, model)
    const name = [title, body.generation, body.version, `${body.horsepower} KM`].filter(Boolean).join(' ')
    await this.carsRepo.bulkInsert([
      {
        carId,
        link: `/listing/${carId}`,
        name,
        price_zl: body.price_zl,
        year: body.year,
        color: body.color,
        horsepower: body.horsepower,
        engine_volume_cm3: body.engine_volume_cm3,
        mileage_km: body.mileage_km,
        brand,
        model,
        description:
          body.description ||
          `${name} z ${body.year} roku, skrzynia ${TRANSMISSION_PL[body.transmission]}, ` +
            `przebieg ${body.mileage_km.toLocaleString('pl-PL')} km, kolor ${body.color}. Lokalizacja: ${body.city}.`,
        fuel_type: body.fuel_type,
        doors: body.body_type === 'coupe' || body.body_type === 'kabriolet' ? 2 : body.body_type === 'sedan' ? 4 : 5,
        body_type: body.body_type,
        transmission: body.transmission,
        image,
        city: body.city,
        published_at: new Date(),
        generation: body.generation || null,
        version: body.version || null,
        trim: null,
      },
    ])
    return { carId }
  }

  async backfillImages() {
    return { assigned: await this.images.backfill() }
  }
}
