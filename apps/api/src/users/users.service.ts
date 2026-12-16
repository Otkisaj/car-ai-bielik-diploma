import { ForbiddenException, Injectable } from '@nestjs/common'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'
import { PublicUser } from '@car/shared'
import { UserRow, UsersRepository } from './users.repository'

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    emailVerified: row.email_verified,
    isGuest: row.is_guest,
  }
}

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 10)
  }

  async create(email: string, password: string): Promise<UserRow> {
    return this.users.create(email, await this.hashPassword(password))
  }

  async createGuest(): Promise<UserRow> {
    const id = randomBytes(6).toString('hex')
    // пароль гостю не нужен для входа — ставим случайный, чтобы по нему нельзя было залогиниться
    return this.users.createGuest(`guest-${id}@guest.local`, await this.hashPassword(randomBytes(24).toString('hex')))
  }

  async upgradeGuest(id: number, email: string, password: string): Promise<UserRow | null> {
    return this.users.upgradeGuest(id, email, await this.hashPassword(password))
  }

  deleteStaleGuests(days: number): Promise<number> {
    return this.users.deleteStaleGuests(days)
  }

  findByEmail(email: string): Promise<UserRow | null> {
    return this.users.findByEmail(email)
  }

  // true — пароль сменён, false — старый пароль не подошёл
  async changePassword(id: number, currentPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.users.findById(id)
    if (!user || user.is_guest) return false
    if (!(await bcrypt.compare(currentPassword, user.password))) return false
    await this.users.setPassword(id, await this.hashPassword(newPassword))
    return true
  }

  findById(id: number): Promise<UserRow | null> {
    return this.users.findById(id)
  }

  async validateCredentials(email: string, password: string): Promise<UserRow | null> {
    const user = await this.users.findByEmail(email)
    if (!user) return null
    if (!(await bcrypt.compare(password, user.password))) return null
    // konto zablokowane w panelu administratora
    if (user.is_blocked) throw new ForbiddenException('Account is blocked')
    return user
  }

  async upsertAdmin(email: string, password: string): Promise<void> {
    await this.users.upsertAdmin(email, await this.hashPassword(password))
  }

  setVerificationToken(userId: number, hash: string, expires: Date): Promise<void> {
    return this.users.setVerificationToken(userId, hash, expires)
  }

  verifyByToken(hash: string, email?: string): Promise<UserRow | null> {
    return this.users.verifyByToken(hash, email)
  }

  setResetToken(userId: number, hash: string, expires: Date): Promise<void> {
    return this.users.setResetToken(userId, hash, expires)
  }

  resetPasswordByToken(hash: string, passwordHash: string, email?: string): Promise<UserRow | null> {
    return this.users.resetPasswordByToken(hash, passwordHash, email)
  }
}
