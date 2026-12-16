import { toCarWhere, type CarSearchParams } from '@car/shared'
import type { CarsService } from '../cars/cars.service'

// группы фильтров для объяснения пустого результата
const FILTER_GROUPS: Record<string, (keyof CarSearchParams)[]> = {
  brand: ['brands', 'model'],
  price: ['priceMin', 'priceMax'],
  discount: ['priceDropped'],
  rating: ['priceRating'],
  year: ['yearMin', 'yearMax'],
  mileage: ['mileageMin', 'mileageMax'],
  horsepower: ['horsepowerMin', 'horsepowerMax'],
  engine: ['engineMin', 'engineMax'],
  fuel: ['fuelTypes'],
  body: ['bodyTypes'],
  gearbox: ['transmission'],
  color: ['colors'],
  city: ['city'],
}

/** Фильтр задан: не пустой и не пустой список. */
const isSet = (value: unknown) => value != null && !(Array.isArray(value) && value.length === 0)

export interface EmptyHint {
  filter: string
  countWithout: number
}

/**
 * Машин не нашлось — какой фильтр мешает больше всего?
 * По очереди убираем одну группу фильтров и считаем, сколько машин стало бы.
 */
export async function explainEmpty(cars: CarsService, p: CarSearchParams): Promise<EmptyHint[]> {
  const hints: EmptyHint[] = []
  for (const [filter, keys] of Object.entries(FILTER_GROUPS)) {
    if (!keys.some((k) => isSet(p[k]))) continue
    const without: CarSearchParams = { ...p }
    for (const k of keys) delete without[k]
    const { totalDocs } = await cars.search({ where: toCarWhere(without), limit: 1 })
    hints.push({ filter, countWithout: totalDocs })
  }
  return hints.sort((a, b) => b.countWithout - a.countWithout)
}
