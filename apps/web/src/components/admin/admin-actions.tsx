'use client'

import { ImageIcon, Loader2, Pencil, RefreshCw, RotateCcw, Shield, ShieldOff, Trash2, UserCheck, UserX, EyeOff, Check, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { AdminCar, AdminUser } from '@car/shared'
import {
  backfillImages,
  deleteCar,
  deleteUser,
  patchCar,
  patchUser,
  runIngest,
  type ActionResult,
} from '@/actions/admin'
import { useLanguage } from '@/components/language-provider'
import { cn } from '@/lib/utils'

/** Wywołuje akcję serwera, pokazuje błąd i odświeża dane strony (server component). */
function useAdminAction() {
  const router = useRouter()
  const { t } = useLanguage()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const exec = <T,>(fn: () => Promise<ActionResult<T>>, onOk?: (data?: T) => string | void) =>
    start(async () => {
      const res = await fn()
      if (res.ok) {
        const text = onOk?.(res.data)
        setMessage(text ? { ok: true, text } : null)
        router.refresh()
      } else setMessage({ ok: false, text: t('actionFailed', { error: res.error }) })
    })
  return { pending, message, exec }
}

function Msg({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null
  return <span className={cn('text-xs', message.ok ? 'text-brand' : 'text-destructive')}>{message.text}</span>
}

// ───────────────────────── przegląd

export function OverviewActions() {
  const { t } = useLanguage()
  const { pending, message, exec } = useAdminAction()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        className="admin-btn"
        disabled={pending}
        onClick={() =>
          exec(runIngest, (d) =>
            d
              ? t('ingestDone', { added: d.added, deactivated: d.deactivated, drops: d.priceDrops, notes: d.notifications })
              : undefined,
          )
        }
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        {t('runIngest')}
      </button>
      <button
        className="admin-btn"
        disabled={pending}
        onClick={() => exec(backfillImages, (d) => (d ? t('imagesAssigned', { count: d.assigned }) : undefined))}
      >
        <ImageIcon className="size-3.5" /> {t('assignImages')}
      </button>
      <Msg message={message} />
    </div>
  )
}

// ───────────────────────── użytkownicy

export function UserActions({ user, isSelf }: { user: AdminUser; isSelf: boolean }) {
  const { t } = useLanguage()
  const { pending, message, exec } = useAdminAction()
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {!user.is_guest && (
        <button
          className="admin-btn"
          disabled={pending || isSelf}
          onClick={() => exec(() => patchUser(user.id, { role: user.role === 'admin' ? 'user' : 'admin' }))}
        >
          {user.role === 'admin' ? <ShieldOff className="size-3.5" /> : <Shield className="size-3.5" />}
          {user.role === 'admin' ? t('makeUser') : t('makeAdmin')}
        </button>
      )}
      {!user.is_guest && !user.email_verified && (
        <button className="admin-btn" disabled={pending} onClick={() => exec(() => patchUser(user.id, { email_verified: true }))}>
          <UserCheck className="size-3.5" /> {t('verifyEmail')}
        </button>
      )}
      <button
        className="admin-btn"
        disabled={pending || isSelf}
        onClick={() => exec(() => patchUser(user.id, { is_blocked: !user.is_blocked }))}
      >
        {user.is_blocked ? <UserCheck className="size-3.5" /> : <UserX className="size-3.5" />}
        {user.is_blocked ? t('unblock') : t('block')}
      </button>
      <button
        className="admin-btn admin-btn-danger"
        disabled={pending || isSelf}
        aria-label={t('deleteUser')}
        title={t('deleteUser')}
        onClick={() => {
          if (confirm(t('confirmDeleteUser', { email: user.email }))) exec(() => deleteUser(user.id))
        }}
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
      </button>
      <Msg message={message} />
    </div>
  )
}

// ───────────────────────── ogłoszenia

export function CarActions({ car }: { car: AdminCar }) {
  const { t } = useLanguage()
  const { pending, message, exec } = useAdminAction()
  const [editing, setEditing] = useState(false)
  const [price, setPrice] = useState(String(car.price_zl))
  const [mileage, setMileage] = useState(String(car.mileage_km))

  if (editing)
    return (
      <form
        className="flex flex-wrap items-center justify-end gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          exec(
            () => patchCar(car.carId, { price_zl: Number(price), mileage_km: Number(mileage) }),
            () => {
              setEditing(false)
              return t('saved')
            },
          )
        }}
      >
        <input
          className="admin-input w-24"
          type="number"
          min={500}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-label={t('fieldPrice')}
          title={t('fieldPrice')}
        />
        <input
          className="admin-input w-24"
          type="number"
          min={0}
          value={mileage}
          onChange={(e) => setMileage(e.target.value)}
          aria-label={t('fieldMileage')}
          title={t('fieldMileage')}
        />
        <button className="admin-btn" disabled={pending} type="submit" aria-label={t('save')} title={t('save')}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
        </button>
        <button className="admin-btn" type="button" onClick={() => setEditing(false)} aria-label={t('cancel')} title={t('cancel')}>
          <X className="size-3.5" />
        </button>
        <Msg message={message} />
      </form>
    )

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <button className="admin-btn" onClick={() => setEditing(true)}>
        <Pencil className="size-3.5" /> {t('edit')}
      </button>
      <button
        className="admin-btn"
        disabled={pending}
        onClick={() => exec(() => patchCar(car.carId, { is_active: !car.is_active }))}
      >
        {car.is_active ? <EyeOff className="size-3.5" /> : <RotateCcw className="size-3.5" />}
        {car.is_active ? t('deactivate') : t('activate')}
      </button>
      <button
        className="admin-btn admin-btn-danger"
        disabled={pending}
        aria-label={t('deleteListing')}
        title={t('deleteListing')}
        onClick={() => {
          if (confirm(t('confirmDeleteListing', { name: car.name }))) exec(() => deleteCar(car.carId))
        }}
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
      </button>
      <Msg message={message} />
    </div>
  )
}
