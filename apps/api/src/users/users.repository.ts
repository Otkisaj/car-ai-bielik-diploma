import { ConflictException, Inject, Injectable } from '@nestjs/common'
import { Pool } from 'pg'
import { PG_POOL } from '../database/database.constants'

export interface UserRow {
  id: number
  email: string
  password: string
  role: 'admin' | 'user'
  email_verified: boolean
  is_guest: boolean
  is_blocked: boolean
}

const COLS = 'id, email, password, role, email_verified, is_guest, is_blocked'

@Injectable()
export class UsersRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async create(email: string, passwordHash: string): Promise<UserRow> {
    try {
      const res = await this.pool.query<UserRow>(
        `INSERT INTO users (email, password) VALUES ($1, $2) RETURNING ${COLS}`,
        [email, passwordHash],
      )
      return res.rows[0]
    } catch (e) {
      if ((e as { code?: string }).code === '23505') {
        throw new ConflictException('Email already registered')
      }
      throw e
    }
  }

  async createGuest(email: string, passwordHash: string): Promise<UserRow> {
    const res = await this.pool.query<UserRow>(
      `INSERT INTO users (email, password, email_verified, is_guest) VALUES ($1, $2, true, true)
       RETURNING ${COLS}`,
      [email, passwordHash],
    )
    return res.rows[0]
  }

  /** Гость регистрируется — превращаем его в обычный аккаунт, история чатов сохраняется. */
  async upgradeGuest(id: number, email: string, passwordHash: string): Promise<UserRow | null> {
    try {
      const res = await this.pool.query<UserRow>(
        `UPDATE users SET email = $2, password = $3, is_guest = false, email_verified = false,
                updated_at = now()
         WHERE id = $1 AND is_guest RETURNING ${COLS}`,
        [id, email, passwordHash],
      )
      return res.rows[0] ?? null
    } catch (e) {
      if ((e as { code?: string }).code === '23505') {
        throw new ConflictException('Email already registered')
      }
      throw e
    }
  }

  /** Удаляет гостей без активности дольше `days` дней (чаты удалятся каскадом). */
  async deleteStaleGuests(days: number): Promise<number> {
    const res = await this.pool.query(
      `DELETE FROM users u WHERE u.is_guest
         AND u.created_at < now() - make_interval(days => $1)
         AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.user_id = u.id
                         AND c.updated_at > now() - make_interval(days => $1))`,
      [days],
    )
    return res.rowCount ?? 0
  }

  async findByEmail(email: string): Promise<UserRow | null> {
    const res = await this.pool.query<UserRow>(`SELECT ${COLS} FROM users WHERE email = $1`, [email])
    return res.rows[0] ?? null
  }

  async findById(id: number): Promise<UserRow | null> {
    const res = await this.pool.query<UserRow>(`SELECT ${COLS} FROM users WHERE id = $1`, [id])
    return res.rows[0] ?? null
  }

  async setPassword(id: number, passwordHash: string): Promise<void> {
    await this.pool.query(`UPDATE users SET password = $1, updated_at = now() WHERE id = $2`, [passwordHash, id])
  }

  async setVerificationToken(userId: number, hash: string, expires: Date): Promise<void> {
    await this.pool.query(
      `UPDATE users SET verification_token_hash = $1, verification_token_expires = $2, updated_at = now() WHERE id = $3`,
      [hash, expires, userId],
    )
  }

  async verifyByToken(hash: string, email?: string): Promise<UserRow | null> {
    const res = await this.pool.query<UserRow>(
      `UPDATE users
       SET email_verified = true, verification_token_hash = NULL, verification_token_expires = NULL, updated_at = now()
       WHERE verification_token_hash = $1 AND verification_token_expires > now()
         AND ($2::text IS NULL OR lower(email) = lower($2))
       RETURNING ${COLS}`,
      [hash, email ?? null],
    )
    return res.rows[0] ?? null
  }

  async setResetToken(userId: number, hash: string, expires: Date): Promise<void> {
    await this.pool.query(
      `UPDATE users SET reset_token_hash = $1, reset_token_expires = $2, updated_at = now() WHERE id = $3`,
      [hash, expires, userId],
    )
  }

  async resetPasswordByToken(hash: string, passwordHash: string, email?: string): Promise<UserRow | null> {
    const res = await this.pool.query<UserRow>(
      `UPDATE users
       SET password = $1, reset_token_hash = NULL, reset_token_expires = NULL, updated_at = now()
       WHERE reset_token_hash = $2 AND reset_token_expires > now()
         AND ($3::text IS NULL OR lower(email) = lower($3))
       RETURNING ${COLS}`,
      [passwordHash, hash, email ?? null],
    )
    return res.rows[0] ?? null
  }

  // seed: создать или повысить существующего юзера до admin (+verified)
  async upsertAdmin(email: string, passwordHash: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO users (email, password, role, email_verified)
       VALUES ($1, $2, 'admin', true)
       ON CONFLICT (email) DO UPDATE SET role = 'admin', email_verified = true, updated_at = now()`,
      [email, passwordHash],
    )
  }
}
