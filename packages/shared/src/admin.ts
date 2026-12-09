import { z } from 'zod'
import { BODY_TYPES, COLOR_VALUES, FUEL_TYPES, TRANSMISSIONS } from './catalog'

// ───────────────────────── Panel administratora: użytkownicy

export const AdminUserSchema = z.object({
  id: z.number(),
  email: z.string(),
  role: z.enum(['admin', 'user']),
  email_verified: z.boolean(),
  is_guest: z.boolean(),
  is_blocked: z.boolean(),
  created_at: z.coerce.string(),
  chats: z.number(),
  messages: z.number(),
  favorites: z.number(),
  last_active: z.coerce.string().nullable(),
})
export type AdminUser = z.infer<typeof AdminUserSchema>

export const AdminUsersQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.enum(['all', 'registered', 'guests', 'admins', 'blocked']).default('registered'),
  page: z.coerce.number().int().positive().default(1),
})
export type AdminUsersQuery = z.infer<typeof AdminUsersQuerySchema>

export const AdminUsersPageSchema = z.object({
  docs: z.array(AdminUserSchema),
  total: z.number(),
  page: z.number(),
  totalPages: z.number(),
})
export type AdminUsersPage = z.infer<typeof AdminUsersPageSchema>

export const AdminUserPatchSchema = z
  .object({
    role: z.enum(['admin', 'user']).optional(),
    is_blocked: z.boolean().optional(),
    email_verified: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
export type AdminUserPatch = z.infer<typeof AdminUserPatchSchema>

// ───────────────────────── Panel administratora: ogłoszenia

export const AdminCarsQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  body: z.string().max(40).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'year_desc']).default('newest'),
  page: z.coerce.number().int().positive().default(1),
})
export type AdminCarsQuery = z.infer<typeof AdminCarsQuerySchema>

export const AdminCarSchema = z.object({
  carId: z.string(),
  name: z.string(),
  brand: z.string(),
  model: z.string(),
  year: z.number(),
  price_zl: z.number(),
  previous_price_zl: z.number().nullable(),
  mileage_km: z.number(),
  fuel_type: z.string().nullable(),
  body_type: z.string().nullable(),
  color: z.string(),
  city: z.string().nullable(),
  image: z.string().nullable(),
  is_active: z.boolean(),
  published_at: z.coerce.string(),
  favorites: z.number(),
})
export type AdminCar = z.infer<typeof AdminCarSchema>

export const AdminCarsPageSchema = z.object({
  docs: z.array(AdminCarSchema),
  total: z.number(),
  page: z.number(),
  totalPages: z.number(),
})
export type AdminCarsPage = z.infer<typeof AdminCarsPageSchema>

export const AdminCarPatchSchema = z
  .object({
    price_zl: z.number().int().min(500).max(5_000_000).optional(),
    mileage_km: z.number().int().min(0).max(2_000_000).optional(),
    city: z.string().trim().min(2).max(60).optional(),
    description: z.string().trim().max(4000).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
export type AdminCarPatch = z.infer<typeof AdminCarPatchSchema>

/** Nowe ogłoszenie dodane ręcznie przez administratora. */
export const AdminCarCreateSchema = z.object({
  brand: z.string().trim().min(1).max(40),
  model: z.string().trim().min(1).max(60),
  generation: z.string().trim().max(30).optional(),
  version: z.string().trim().max(60).optional(),
  year: z.number().int().min(1980).max(new Date().getFullYear() + 1),
  price_zl: z.number().int().min(500).max(5_000_000),
  mileage_km: z.number().int().min(0).max(2_000_000),
  fuel_type: z.enum(FUEL_TYPES),
  body_type: z.enum(BODY_TYPES),
  transmission: z.enum(TRANSMISSIONS),
  color: z.enum(COLOR_VALUES),
  horsepower: z.number().int().min(20).max(1500),
  engine_volume_cm3: z.number().int().min(0).max(9000),
  city: z.string().trim().min(2).max(60),
  description: z.string().trim().max(4000).optional(),
})
export type AdminCarCreate = z.infer<typeof AdminCarCreateSchema>

export const AdminStatsSchema = z.object({
  users: z.number(),
  guests: z.number(),
  admins: z.number(),
  blocked: z.number(),
  newUsers7d: z.number(),
  carsActive: z.number(),
  carsInactive: z.number(),
  carsWithPhoto: z.number(),
  priceDrops7d: z.number(),
  chats: z.number(),
  messages24h: z.number(),
  aiRequests24h: z.number(),
  favorites: z.number(),
  savedSearches: z.number(),
})
export type AdminStats = z.infer<typeof AdminStatsSchema>

// ---- проверка качества данных (вкладка «Качество данных» в админке) ----

/** Коды проверок; тексты — в i18n веб-приложения. */
export const DATA_QUALITY_CHECKS = [
  'year_impossible',
  'price_invalid',
  'price_suspicious',
  'mileage_invalid',
  'horsepower_invalid',
  'missing_fields',
  'unknown_values',
  'young_high_mileage',
] as const
export type DataQualityCheck = (typeof DATA_QUALITY_CHECKS)[number]

export const DataQualityReportSchema = z.object({
  checkedAt: z.string(),
  totalCars: z.number(),
  /** сколько объявлений попало хотя бы в одну проверку */
  carsWithIssues: z.number(),
  checks: z.array(
    z.object({
      code: z.enum(DATA_QUALITY_CHECKS),
      count: z.number(),
      examples: z.array(
        z.object({ carId: z.string(), name: z.string(), value: z.string(), isActive: z.boolean() }),
      ),
    }),
  ),
})
export type DataQualityReport = z.infer<typeof DataQualityReportSchema>
