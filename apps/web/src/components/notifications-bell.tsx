'use client'

import { Bell, BellRing, Check, TrendingDown } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getNotifications, markNotificationsRead } from '@/actions/account'
import { useLanguage } from '@/components/language-provider'
import { cn } from '@/lib/utils'

const KEY = ['notifications'] as const

/**
 * Powiadomienia z crona: nowe ogłoszenia pasujące do obserwowanych wyszukiwań
 * i obniżki cen ulubionych aut. Odświeżane co minutę.
 */
export function NotificationsBell({ variant = 'header' }: { variant?: 'header' | 'sidebar' }) {
  const { t, locale } = useLanguage()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { data } = useQuery({ queryKey: KEY, queryFn: getNotifications, refetchInterval: 60_000 })
  const markRead = useMutation({
    mutationFn: markNotificationsRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const unread = data?.unread ?? 0
  const isHeader = variant === 'header'

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className={
          isHeader
            ? 'border-border bg-card/85 text-muted-foreground hover:text-foreground hover:border-brand/45 relative inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors'
            : 'sidebar-link w-full'
        }
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t('notifications')}
        title={t('notifications')}
      >
        {unread ? <BellRing className="text-brand size-3.5" /> : <Bell className="size-3.5" />}
        {!isHeader && <span>{t('notifications')}</span>}
        {unread > 0 && (
          <span className="bg-brand text-brand-foreground rounded-full px-1.5 font-mono text-[10px] font-semibold">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className={cn(
            'bg-popover/95 text-popover-foreground border-border absolute z-50 w-80 overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-md',
            isHeader ? 'top-full right-0 mt-2' : 'bottom-full left-0 mb-2',
          )}
        >
          <div className="border-border flex items-center justify-between border-b px-3.5 py-2.5">
            <span className="text-sm font-semibold">{t('notifications')}</span>
            {unread > 0 && (
              <button
                className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
                onClick={() => markRead.mutate()}
              >
                <Check className="size-3" /> {t('markAllRead')}
              </button>
            )}
          </div>
          <ul className="subtle-scrollbar max-h-96 overflow-y-auto">
            {!data?.docs.length && <li className="text-muted-foreground p-4 text-xs">{t('noNotifications')}</li>}
            {data?.docs.map((n) => (
              <li key={n.id} className={cn('border-border border-b last:border-0', !n.read_at && 'bg-brand/5')}>
                <Link
                  href={n.car_id ? `/listing/${encodeURIComponent(n.car_id)}` : '/saved'}
                  target={n.car_id ? '_blank' : undefined}
                  className="hover:bg-muted flex gap-2 px-3.5 py-2.5 text-xs"
                >
                  {n.kind === 'price_drop' ? (
                    <TrendingDown className="text-brand mt-0.5 size-3.5 shrink-0" />
                  ) : (
                    <BellRing className="text-brand mt-0.5 size-3.5 shrink-0" />
                  )}
                  <span className="min-w-0">
                    <span className="block leading-snug">{n.message}</span>
                    <span className="text-muted-foreground">
                      {new Date(n.created_at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
