import { z } from 'zod'

const numberOperators = z
  .object({
    equals: z.number().optional(),
    not_equals: z.number().optional(),
    greater_than: z.number().optional(),
    less_than: z.number().optional(),
    greater_than_or_equal: z.number().optional(),
    less_than_or_equal: z.number().optional(),
    in: z.array(z.number()).optional(),
    not_in: z.array(z.number()).optional(),
    exists: z.boolean().optional(),
  })
  .optional()

const stringOperators = z
  .object({
    equals: z.string().optional(),
    not_equals: z.string().optional(),
    like: z.string().optional(),
    contains: z.string().optional(),
    in: z.array(z.string()).optional(),
    not_in: z.array(z.string()).optional(),
    exists: z.boolean().optional(),
  })
  .optional()

const transmissionOperators = z
  .object({
    equals: z.enum(['Manual', 'Automatic', 'Semi-Automatic']).optional(),
    not_equals: z.enum(['Manual', 'Automatic', 'Semi-Automatic']).optional(),
    in: z.array(z.enum(['Manual', 'Automatic', 'Semi-Automatic'])).optional(),
    not_in: z.array(z.enum(['Manual', 'Automatic', 'Semi-Automatic'])).optional(),
    exists: z.boolean().optional(),
  })
  .optional()

const booleanOperators = z
  .object({
    equals: z.boolean().optional(),
  })
  .optional()

const priceRatingOperators = z
  .object({
    equals: z.enum(['good', 'fair', 'high']).optional(),
  })
  .optional()

// Type defined manually to break the recursive reference (and/or reference CarWhere).
export interface CarWhere {
  id?: z.infer<typeof numberOperators>
  carId?: z.infer<typeof stringOperators>
  link?: z.infer<typeof stringOperators>
  name?: z.infer<typeof stringOperators>
  price_zl?: z.infer<typeof numberOperators>
  price_dropped?: z.infer<typeof booleanOperators>
  price_rating?: z.infer<typeof priceRatingOperators>
  year?: z.infer<typeof numberOperators>
  color?: z.infer<typeof stringOperators>
  horsepower?: z.infer<typeof numberOperators>
  engine_volume_cm3?: z.infer<typeof numberOperators>
  mileage_km?: z.infer<typeof numberOperators>
  brand?: z.infer<typeof stringOperators>
  model?: z.infer<typeof stringOperators>
  description?: z.infer<typeof stringOperators>
  fuel_type?: z.infer<typeof stringOperators>
  doors?: z.infer<typeof numberOperators>
  body_type?: z.infer<typeof stringOperators>
  transmission?: z.infer<typeof transmissionOperators>
  city?: z.infer<typeof stringOperators>
  and?: CarWhere[]
  or?: CarWhere[]
}

export const CarWhereSchema: z.ZodType<CarWhere> = z.lazy(() =>
  z.object({
    id: numberOperators,
    carId: stringOperators,
    link: stringOperators,
    name: stringOperators,
    price_zl: numberOperators,
    price_dropped: booleanOperators,
    price_rating: priceRatingOperators,
    year: numberOperators,
    color: stringOperators,
    horsepower: numberOperators,
    engine_volume_cm3: numberOperators,
    mileage_km: numberOperators,
    brand: stringOperators,
    model: stringOperators,
    description: stringOperators,
    fuel_type: stringOperators,
    doors: numberOperators,
    body_type: stringOperators,
    transmission: transmissionOperators,
    city: stringOperators,
    and: z.array(CarWhereSchema).optional(),
    or: z.array(CarWhereSchema).optional(),
  }),
)

export const CarSchema = z.object({
  id: z.number(),
  carId: z.string(),
  link: z.string(),
  name: z.string(),
  price_zl: z.number(),
  year: z.number(),
  color: z.string(),
  horsepower: z.number(),
  engine_volume_cm3: z.number(),
  mileage_km: z.number(),
  brand: z.string(),
  model: z.string(),
  description: z.string().nullable().optional(),
  fuel_type: z.string().nullable().optional(),
  doors: z.number().nullable().optional(),
  body_type: z.string().nullable().optional(),
  transmission: z.enum(['Manual', 'Automatic', 'Semi-Automatic']).nullable().optional(),
  image: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  // ISO-строка; дата «публикации» синтетического объявления
  published_at: z.string().nullable().optional(),
  // generacja / wersja silnikowa / wyposażenie — z prawdziwych danych technicznych modelu
  generation: z.string().nullable().optional(),
  version: z.string().nullable().optional(),
  trim: z.string().nullable().optional(),
  // медиана цены похожих объявлений (та же модель, год ±1); null — мало данных для сравнения
  market_median: z.number().nullable().optional(),
  // poprzednia cena (przed ostatnią obniżką) — znaczek „−7%” i historia cen
  previous_price_zl: z.number().nullable().optional(),
})

export type Car = z.infer<typeof CarSchema>

export const PaginatedCarsSchema = z.object({
  docs: z.array(CarSchema),
  hasNextPage: z.boolean(),
  hasPrevPage: z.boolean(),
  limit: z.number(),
  nextPage: z.number().nullable().optional(),
  page: z.number().optional(),
  pagingCounter: z.number(),
  prevPage: z.number().nullable().optional(),
  totalDocs: z.number(),
  totalPages: z.number(),
})

export type PaginatedCars = z.infer<typeof PaginatedCarsSchema>

export const CarSearchRequestSchema = z.object({
  where: CarWhereSchema.optional(),
  limit: z.number().int().positive().optional(),
  page: z.number().int().positive().optional(),
  sort: z.string().optional(),
})

export type CarSearchRequest = z.infer<typeof CarSearchRequestSchema>

export const CarsMetaSchema = z.object({
  active: z.number(),
  addedLast24h: z.number(),
  soldLast24h: z.number(),
  brands: z.number(),
  lastPublishedAt: z.coerce.string().nullable(),
})
export type CarsMeta = z.infer<typeof CarsMetaSchema>

/** Оценка цены относительно рынка (для бейджа на карточке и для LLM). */
export type PriceRating = 'good' | 'fair' | 'high'
export function priceRating(price: number, median?: number | null): PriceRating | null {
  if (!median) return null
  const r = price / median
  return r <= 0.9 ? 'good' : r >= 1.12 ? 'high' : 'fair'
}

/** Obniżka ceny w % (dodatnia liczba) albo null, gdy cena nie spadła. */
export function priceDropPercent(price: number, previous?: number | null): number | null {
  if (!previous || previous <= price) return null
  const pct = Math.round((1 - price / previous) * 100)
  return pct >= 1 ? pct : null
}

export const PriceHistoryPointSchema = z.object({
  old_price: z.number(),
  new_price: z.number(),
  source: z.string(),
  changed_at: z.coerce.string(),
})
export type PriceHistoryPoint = z.infer<typeof PriceHistoryPointSchema>
