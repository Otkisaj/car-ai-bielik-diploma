import { Inject, Injectable } from '@nestjs/common'
import { Pool } from 'pg'
import {
  AdminStats,
  AdminUser,
  AdminUserPatch,
  AdminUsersPage,
  AdminUsersQuery,
  BODY_TYPES,
  COLOR_VALUES,
  FUEL_TYPES,
  type DataQualityCheck,
  type DataQualityReport,
} from '@car/shared'
import { PG_POOL } from '../database/database.constants'

@Injectable()
export class AdminRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async users(q: AdminUsersQuery, pageSize = 25): Promise<AdminUsersPage> {
    const cond: string[] = []
    const params: unknown[] = []
    if (q.type === 'registered') cond.push('NOT u.is_guest')
    if (q.type === 'guests') cond.push('u.is_guest')
    if (q.type === 'admins') cond.push(`u.role = 'admin'`)
    if (q.type === 'blocked') cond.push('u.is_blocked')
    if (q.q) {
      params.push(`%${q.q}%`)
      cond.push(`u.email ILIKE $${params.length}`)
    }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : ''
    const total = (await this.pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM users u ${where}`, params))
      .rows[0].n
    const res = await this.pool.query<AdminUser>(
      `SELECT u.id, u.email, u.role, u.email_verified, u.is_guest, u.is_blocked, u.created_at,
              (SELECT COUNT(*)::int FROM chats c WHERE c.user_id = u.id) AS chats,
              (SELECT COUNT(*)::int FROM messages m WHERE m.user_id = u.id AND m.role = 'user') AS messages,
              (SELECT COUNT(*)::int FROM favorites f WHERE f.user_id = u.id) AS favorites,
              (SELECT MAX(c.updated_at) FROM chats c WHERE c.user_id = u.id) AS last_active
       FROM users u ${where}
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (q.page - 1) * pageSize],
    )
    return { docs: res.rows, total, page: q.page, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
  }

  async userById(id: number): Promise<{ id: number; role: string; is_guest: boolean } | null> {
    const res = await this.pool.query('SELECT id, role, is_guest FROM users WHERE id = $1', [id])
    return res.rows[0] ?? null
  }

  async countAdmins(): Promise<number> {
    const res = await this.pool.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND NOT is_blocked`,
    )
    return res.rows[0].n
  }

  async patchUser(id: number, patch: AdminUserPatch): Promise<void> {
    const sets: string[] = []
    const params: unknown[] = []
    for (const key of ['role', 'is_blocked', 'email_verified'] as const) {
      if (patch[key] === undefined) continue
      params.push(patch[key])
      sets.push(`${key} = $${params.length}`)
    }
    params.push(id)
    await this.pool.query(
      `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length}`,
      params,
    )
  }

  /** Usunięcie konta — czaty, wiadomości, ulubione i alerty usuwają się kaskadowo. */
  async removeUser(id: number): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM users WHERE id = $1', [id])
    return (res.rowCount ?? 0) > 0
  }

  async stats(): Promise<AdminStats> {
    const res = await this.pool.query<AdminStats>(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE NOT is_guest) AS users,
         (SELECT COUNT(*)::int FROM users WHERE is_guest) AS guests,
         (SELECT COUNT(*)::int FROM users WHERE role = 'admin') AS admins,
         (SELECT COUNT(*)::int FROM users WHERE is_blocked) AS blocked,
         (SELECT COUNT(*)::int FROM users WHERE NOT is_guest AND created_at > now() - interval '7 days') AS "newUsers7d",
         (SELECT COUNT(*)::int FROM cars WHERE is_active) AS "carsActive",
         (SELECT COUNT(*)::int FROM cars WHERE NOT is_active) AS "carsInactive",
         (SELECT COUNT(*)::int FROM cars WHERE image LIKE '/car-models/%') AS "carsWithPhoto",
         (SELECT COUNT(*)::int FROM price_history WHERE changed_at > now() - interval '7 days') AS "priceDrops7d",
         (SELECT COUNT(*)::int FROM chats) AS chats,
         (SELECT COUNT(*)::int FROM messages WHERE created_at > now() - interval '24 hours') AS "messages24h",
         (SELECT COUNT(*)::int FROM ai_requests WHERE created_at > now() - interval '24 hours') AS "aiRequests24h",
         (SELECT COUNT(*)::int FROM favorites) AS favorites,
         (SELECT COUNT(*)::int FROM saved_searches) AS "savedSearches"`,
    )
    return res.rows[0]
  }

  /**
   * Проверка качества объявлений. Каждая проверка — условие WHERE и что показать в примере.
   * Условия написаны вручную, без пользовательского ввода, поэтому их можно вставлять в SQL.
   * Списки допустимых значений передаём параметрами $1–$3.
   */
  async dataQuality(examplesPerCheck = 5): Promise<DataQualityReport> {
    const year = `EXTRACT(YEAR FROM now())::int`
    const checks: Record<DataQualityCheck, { where: string; value: string }> = {
      year_impossible: { where: `year < 1950 OR year > ${year} + 1`, value: `year::text` },
      price_invalid: { where: `price_zl <= 0`, value: `price_zl::text || ' zł'` },
      price_suspicious: { where: `price_zl BETWEEN 1 AND 999 OR price_zl > 3000000`, value: `price_zl::text || ' zł'` },
      mileage_invalid: { where: `mileage_km < 0 OR mileage_km > 1500000`, value: `mileage_km::text || ' km'` },
      horsepower_invalid: { where: `horsepower <= 0 OR horsepower > 1000`, value: `horsepower::text || ' KM'` },
      missing_fields: {
        where: `fuel_type IS NULL OR body_type IS NULL OR transmission IS NULL OR city IS NULL OR btrim(brand) = '' OR btrim(model) = ''`,
        value: `concat_ws(', ',
          CASE WHEN fuel_type IS NULL THEN 'fuel_type' END, CASE WHEN body_type IS NULL THEN 'body_type' END,
          CASE WHEN transmission IS NULL THEN 'transmission' END, CASE WHEN city IS NULL THEN 'city' END,
          CASE WHEN btrim(brand) = '' THEN 'brand' END, CASE WHEN btrim(model) = '' THEN 'model' END)`,
      },
      unknown_values: {
        where: `fuel_type <> ALL($1) OR body_type <> ALL($2) OR color <> ALL($3)`,
        value: `concat_ws(', ', fuel_type, body_type, color)`,
      },
      // почти новая машина с огромным пробегом — скорее всего ошибка в объявлении
      young_high_mileage: { where: `year >= ${year} - 1 AND mileage_km > 150000`, value: `year || ', ' || mileage_km || ' km'` },
    }
    const lists = [[...FUEL_TYPES], [...BODY_TYPES], [...COLOR_VALUES]]

    const result: DataQualityReport['checks'] = []
    for (const [code, check] of Object.entries(checks) as [DataQualityCheck, { where: string; value: string }][]) {
      const usesLists = check.where.includes('$1')
      const res = await this.pool.query<{ total: number; car_id: string | null; name: string; value: string; is_active: boolean }>(
        `SELECT COUNT(*) OVER ()::int AS total, car_id, name, ${check.value} AS value, is_active
         FROM cars WHERE ${check.where}
         ORDER BY is_active DESC, id DESC LIMIT ${examplesPerCheck}`,
        usesLists ? lists : [],
      )
      result.push({
        code,
        count: res.rows[0]?.total ?? 0,
        examples: res.rows.map((r) => ({ carId: r.car_id ?? '', name: r.name, value: r.value ?? '', isActive: r.is_active })),
      })
    }

    const all = Object.values(checks).map((c) => `(${c.where})`).join(' OR ')
    const totals = await this.pool.query<{ total: number; bad: number }>(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE ${all})::int AS bad FROM cars`,
      lists,
    )
    return {
      checkedAt: new Date().toISOString(),
      totalCars: totals.rows[0].total,
      carsWithIssues: totals.rows[0].bad,
      checks: result,
    }
  }
}
