'use client'

import { BellRing, ChevronDown, Heart, KeyRound, LogIn, LogOut, Shield, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { changePassword } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLanguage } from '@/components/language-provider'
import { useTheme } from '@/components/theme-provider'
import { THEMES, THEME_META } from '@/lib/theme'
import { cn } from '@/lib/utils'

/**
 * Кружок профиля в шапке. Раньше клик по нему сразу разлогинивал,
 * теперь открывается панель: избранное, поиски, тема, админка и выход внизу.
 * Закрывается кликом мимо панели или клавишей Esc.
 */
export function ProfileMenu({
  userEmail,
  isGuest,
  isAdmin,
  avatarLetter,
  onLogout,
}: {
  userEmail: string | null
  isGuest?: boolean
  isAdmin?: boolean
  avatarLetter: string
  onLogout: () => void
}) {
  const { t } = useLanguage()
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onClick = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onClick)
    }
  }, [open])

  const itemClass =
    'hover:bg-muted flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors'

  return (
    <>
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={isGuest ? t('guest') : (userEmail ?? '')}
        className="border-border bg-card hover:border-brand/50 inline-flex h-8 items-center gap-1.5 rounded-full border pr-2 pl-1 text-xs font-medium transition-colors"
      >
        <span className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold">
          {avatarLetter}
        </span>
        <ChevronDown className={cn('text-muted-foreground size-3.5 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="menu"
          className="border-border bg-card absolute top-10 right-0 z-50 w-64 rounded-xl border p-1.5 shadow-xl"
        >
          {/* Кто вошёл */}
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <span className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold">
              {avatarLetter}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{isGuest ? t('guest') : (userEmail ?? '—')}</p>
              {isAdmin && <p className="text-muted-foreground text-xs">{t('roleAdmin')}</p>}
            </div>
          </div>

          <div className="bg-border my-1 h-px" />

          <Link href="/saved" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            <Heart className="text-muted-foreground size-4" /> {t('favorites')}
          </Link>
          <Link href="/saved" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            <BellRing className="text-muted-foreground size-4" /> {t('savedSearches')}
          </Link>
          {isAdmin && (
            <Link href="/admin" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
              <Shield className="text-muted-foreground size-4" /> {t('adminPanel')}
            </Link>
          )}

          <div className="bg-border my-1 h-px" />

          {/* Тема: кружки с цветом каждой палитры */}
          <div className="px-2.5 py-2">
            <p className="text-muted-foreground mb-2 text-xs">{t('theme')}</p>
            <div className="flex gap-2">
              {THEMES.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  aria-pressed={theme === id}
                  title={t(THEME_META[id].labelKey)}
                  className={cn(
                    'size-6 rounded-full border border-black/15 transition-transform hover:scale-110 dark:border-white/20',
                    theme === id && 'ring-brand ring-2 ring-offset-2 ring-offset-[var(--card)]',
                  )}
                  style={{
                    background: `linear-gradient(135deg, ${THEME_META[id].swatch} 50%, ${THEME_META[id].surface} 50%)`,
                  }}
                />
              ))}
            </div>
          </div>

          <div className="bg-border my-1 h-px" />

          {isGuest ? (
            <>
              <Link href="/login" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
                <LogIn className="text-muted-foreground size-4" /> {t('signIn')}
              </Link>
              <Link href="/register" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
                <UserPlus className="text-muted-foreground size-4" /> {t('register')}
              </Link>
            </>
          ) : (
            <>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                setPasswordOpen(true)
              }}
              className={itemClass}
            >
              <KeyRound className="text-muted-foreground size-4" /> {t('changePassword')}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onLogout()
              }}
              className={cn(itemClass, 'text-destructive')}
            >
              <LogOut className="size-4" /> {t('logout')}
            </button>
            </>
          )}
        </div>
      )}
    </div>
    {/* окно выносим в body: у шапки backdrop-blur, и fixed внутри неё обрезается по шапке */}
    {passwordOpen && createPortal(<ChangePasswordDialog onClose={() => setPasswordOpen(false)} />, document.body)}
    </>
  )
}

/** Окно смены пароля: старый пароль, новый, кнопка. Проверка старого пароля — на сервере. */
function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentPassword) return setError(t('wrongPassword'))
    if (newPassword.length < 6) return setError(t('newPasswordMin'))
    setBusy(true)
    const result = await changePassword({ currentPassword, newPassword })
    setBusy(false)
    if ('error' in result) setError(result.error)
    else setDone(true)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="border-border bg-card w-full max-w-sm space-y-3 rounded-xl border p-5 shadow-xl"
      >
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <KeyRound className="text-brand size-4" /> {t('changePassword')}
        </h2>
        {done ? (
          <>
            <p className="text-sm">{t('passwordChanged')}</p>
            <Button type="button" className="w-full" onClick={onClose}>OK</Button>
          </>
        ) : (
          <>
            <Input
              type="password"
              autoFocus
              autoComplete="current-password"
              placeholder={t('currentPassword')}
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value)
                setError('')
              }}
            />
            <Input
              type="password"
              autoComplete="new-password"
              placeholder={t('newPasswordMin')}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value)
                setError('')
              }}
            />
            {error && <p className="text-destructive text-sm">{error}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
                {t('cancel')}
              </Button>
              <Button type="submit" className="flex-1" disabled={busy}>
                {t('save')}
              </Button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
