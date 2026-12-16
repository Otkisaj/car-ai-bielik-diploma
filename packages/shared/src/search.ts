import { z } from 'zod'
import { CarWhereSchema, type CarWhere } from './car'
import {
  BODY_TYPES,
  BRAND_VALUES,
  CITIES,
  COLOR_VALUES,
  FUEL_TYPES,
  TRANSMISSIONS,
  normalizeCity,
} from './catalog'

/**
 * «Плоские» параметры поиска для LLM (tool calling).
 *
 * Почему не отдаём модели CarWhere напрямую: рекурсивная схема с and/or и десятками операторов
 * плохо понимается небольшими/бесплатными моделями (Groq и т.п.) — они путают операторы и
 * ошибаются в польских словах. Плоская схема с enum-значениями из каталога надёжнее, а в
 * безопасный CarWhere её переводит наш код (toCarWhere), а не модель.
 *
 * .nullish() — потому что часть моделей присылает null вместо пропуска поля.
 */
export const CarSearchParamsSchema = z.object({
  brands: z
    .array(z.enum(BRAND_VALUES))
    .nullish()
    .describe('Brands (lowercase keys). Several = OR, e.g. ["bmw","audi"].'),
  model: z
    .string()
    .nullish()
    .describe('Model name or its fragment, lowercase, e.g. "golf", "seria 3", "x5", "corolla".'),
  yearMin: z.number().int().nullish().describe('Production year from (inclusive).'),
  yearMax: z.number().int().nullish().describe('Production year to (inclusive).'),
  priceMin: z.number().nullish().describe('Minimum price in PLN (zł).'),
  priceMax: z.number().nullish().describe('Maximum price in PLN (zł) — the user budget.'),
  mileageMin: z.number().nullish().describe('Minimum mileage in km (rarely needed: "mileage from 50 000 km").'),
  mileageMax: z.number().nullish().describe('Maximum mileage in km.'),
  horsepowerMin: z.number().nullish().describe('Minimum power in HP.'),
  horsepowerMax: z.number().nullish().describe('Maximum power in HP.'),
  engineMin: z.number().nullish().describe('Minimum engine capacity in cm3 (2.0 l = 2000).'),
  engineMax: z.number().nullish().describe('Maximum engine capacity in cm3.'),
  fuelTypes: z
    .array(z.enum(FUEL_TYPES))
    .nullish()
    .describe('Fuel types (Polish values). Several = OR. elektryczny = electric, hybryda = hybrid, benzyna = petrol.'),
  bodyTypes: z
    .array(z.enum(BODY_TYPES))
    .nullish()
    .describe('Body types (Polish values). Several = OR. kombi = wagon/estate, kabriolet = convertible.'),
  transmission: z
    .enum(TRANSMISSIONS)
    .nullish()
    .describe('Gearbox.'),
  colors: z.array(z.enum(COLOR_VALUES)).nullish().describe('Body colors (Polish values), e.g. czerwony = red, czarny = black.'),
  city: z
    .string()
    .nullish()
    .describe(`City in Poland, written in Polish. Listings exist in: ${CITIES.join(', ')}.`),
  priceDropped: z
    .boolean()
    .nullish()
    .describe('True = only listings with a recorded price drop (price_zl < previous_price_zl).'),
  priceRating: z
    .enum(['good', 'fair', 'high'])
    .nullish()
    .describe('Price vs market median: good (<= 90% median, below market), fair (market price), high (>= 112% median, above market).'),
  sort: z
    .enum(['price_asc', 'price_desc', 'year_desc', 'mileage_asc', 'newest', 'horsepower_desc'])
    .nullish()
    .describe('Sort order. Default year_desc (newest cars within the filters). Use price_asc only when the user asks for the cheapest. newest = most recently published listings.'),
  // без min/max в схеме: Groq валидирует аргументы на своей стороне и роняет весь ответ;
  // ограничиваем в коде (clampLimit)
  limit: z.number().nullish().describe('How many cars to return (default and max 6; the UI can load more).'),
})

export type CarSearchParams = z.infer<typeof CarSearchParamsSchema>

const SORTS: Record<NonNullable<CarSearchParams['sort']>, string> = {
  price_asc: 'price_zl',
  price_desc: '-price_zl',
  year_desc: '-year',
  mileage_asc: 'mileage_km',
  newest: '-published_at',
  horsepower_desc: '-horsepower',
}

/** Детерминированный перевод плоских параметров в CarWhere (без участия LLM). */
export function toCarWhere(p: CarSearchParams): CarWhere {
  const w: CarWhere = {}
  const range = (min?: number | null, max?: number | null) => {
    const r: { greater_than_or_equal?: number; less_than_or_equal?: number } = {}
    if (min != null) r.greater_than_or_equal = min
    if (max != null) r.less_than_or_equal = max
    return Object.keys(r).length ? r : undefined
  }

  if (p.brands?.length) w.brand = { in: [...p.brands] }
  if (p.model?.trim()) w.model = { contains: p.model.trim().toLowerCase() }
  if (p.fuelTypes?.length) w.fuel_type = { in: [...p.fuelTypes] }
  if (p.bodyTypes?.length) w.body_type = { in: [...p.bodyTypes] }
  if (p.colors?.length) w.color = { in: [...p.colors] }
  if (p.transmission) w.transmission = { equals: p.transmission }
  // «Slupsk» / «SŁUPSK» → «Słupsk»: ILIKE не учитывает регистр, но учитывает диакритику
  if (p.city?.trim()) w.city = { contains: normalizeCity(p.city) }

  const year = range(p.yearMin, p.yearMax)
  if (year) w.year = year
  const price = range(p.priceMin, p.priceMax)
  if (price) w.price_zl = price
  const hp = range(p.horsepowerMin, p.horsepowerMax)
  if (hp) w.horsepower = hp
  const engine = range(p.engineMin, p.engineMax)
  if (engine) w.engine_volume_cm3 = engine
  const mileage = range(p.mileageMin, p.mileageMax)
  if (mileage) w.mileage_km = mileage
  if (p.priceDropped) w.price_dropped = { equals: true }
  if (p.priceRating) w.price_rating = { equals: p.priceRating }

  return w
}

export const clampLimit = (n?: number | null) => Math.min(6, Math.max(1, Math.round(n ?? 6)))

export function toSort(p: CarSearchParams): string {
  return SORTS[p.sort ?? 'year_desc']
}

// ---- статистика цен (второй инструмент LLM: «это хорошая цена?») ----

export const PriceStatsRequestSchema = z.object({
  where: CarWhereSchema.optional(),
})

export type PriceStatsRequest = z.infer<typeof PriceStatsRequestSchema>

export const PriceStatsSchema = z.object({
  count: z.number(),
  avgPrice: z.number().nullable(),
  minPrice: z.number().nullable(),
  maxPrice: z.number().nullable(),
  medianPrice: z.number().nullable(),
  avgMileage: z.number().nullable(),
  avgYear: z.number().nullable(),
})

export type PriceStats = z.infer<typeof PriceStatsSchema>
