'use client'

import { BarChart3, Heart, History, LogIn, LogOut, MessageSquare, Plus, Shield, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/logo'
import { LanguageSwitcher } from '@/components/language-switcher'
import { NotificationsBell } from '@/components/notifications-bell'
import { ProfileMenu } from '@/components/chat/profile-menu'
import { logout } from '@/actions/auth'
import { useLanguage } from '@/components/language-provider'
import { cn } from '@/lib/utils'

type Chat = { id: number; title: string | null }

/**
 * Верхняя редакционная навигация Варианта B (Автосалон / Editorial Showroom)
 * и выдвижная шторка истории чатов — без тяжёлого постоянного сайдбара.
 */
export function EditorialNav({
  chats,
  currentChatId,
  currentTitle,
  hasMessages,
  userEmail,
  isGuest,
  isAdmin,
  onSelect,
  onDelete,
}: {
  chats: Chat[]
  currentChatId: number | null
  currentTitle?: string | null
  hasMessages: boolean
  userEmail: string | null
  isGuest?: boolean
  isAdmin?: boolean
  onSelect: (id: number | null) => void
  onDelete: (id: number) => void
}) {
  const router = useRouter()
  const { t } = useLanguage()
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const handleLogout = async () => {
    await logout()
    router.push('/login')
    router.refresh()
  }

  const avatarLetter = isGuest
    ? t('guest').slice(0, 1).toUpperCase()
    : (userEmail?.slice(0, 1).toUpperCase() ?? '•')

  return (
    <>
      <header className="border-border bg-card/90 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Левая часть: бренд + навигация */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="shrink-0 rounded-lg focus:outline-none"
              title={t('newChat')}
            >
              <Logo size="sm" />
            </button>

            <span aria-hidden="true" className="bg-border hidden h-4 w-px sm:block" />

            <nav className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className={cn('nav-pill', drawerOpen && 'nav-pill-active')}
              >
                <History className="size-3.5" />
                <span>{t('chatHistory')}</span>
                {chats.length > 0 && (
                  <span className="bg-muted text-foreground rounded-full px-1.5 font-mono text-[10px]">
                    {chats.length}
                  </span>
                )}
              </button>

              {hasMessages && (
                <button
                  type="button"
                  onClick={() => onSelect(null)}
                  className="bg-primary text-primary-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-90"
                >
                  <Plus className="size-3.5" />
                  <span className="hidden sm:inline">{t('newChat')}</span>
                </button>
              )}

              <Link href="/saved" className="nav-pill hidden md:inline-flex">
                <Heart className="size-3.5" />
                <span>{t('myCars')}</span>
              </Link>

              {isAdmin && (
                <>
                  <Link href="/admin" className="nav-pill hidden lg:inline-flex">
                    <Shield className="size-3.5" />
                    <span>{t('adminPanel')}</span>
                  </Link>
                  <Link href="/insights" className="nav-pill hidden lg:inline-flex">
                    <BarChart3 className="size-3.5" />
                    <span>{t('aiInsights')}</span>
                  </Link>
                </>
              )}
            </nav>

            {hasMessages && currentTitle && (
              <span className="text-muted-foreground hidden max-w-[14rem] truncate pl-2 text-xs xl:inline">
                / {currentTitle}
              </span>
            )}
          </div>

          {/* Правая часть: уведомления, язык, аккаунт */}
          <div className="flex shrink-0 items-center gap-2">
            <NotificationsBell variant="header" />
            <LanguageSwitcher compact />
            <ProfileMenu
              userEmail={userEmail}
              isGuest={isGuest}
              isAdmin={isAdmin}
              avatarLetter={avatarLetter}
              onLogout={handleLogout}
            />
          </div>
        </div>
      </header>

      {/* Выдвижная шторка истории чатов */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="drawer-enter bg-sidebar text-sidebar-foreground border-border relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r shadow-2xl">
            <div className="border-border flex h-14 items-center justify-between border-b px-4">
              <div className="flex items-center gap-2">
                <History className="text-brand size-4" />
                <span className="text-sm font-semibold">{t('chatHistory')}</span>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => setDrawerOpen(false)}
                aria-label={t('closeDrawer')}
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="p-3.5">
              <Button
                size="lg"
                className="h-9 w-full rounded-xl font-medium shadow-xs"
                onClick={() => {
                  onSelect(null)
                  setDrawerOpen(false)
                }}
              >
                <Plus />
                {t('newChat')}
              </Button>
            </div>

            <ul className="subtle-scrollbar flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
              {chats.length === 0 && (
                <li className="text-muted-foreground flex flex-col items-center gap-2.5 px-4 py-12 text-center text-xs">
                  <span className="border-border bg-card flex size-10 items-center justify-center rounded-2xl border">
                    <MessageSquare className="size-4 opacity-55" />
                  </span>
                  <span className="max-w-[12rem] leading-relaxed">{t('emptyChats')}</span>
                </li>
              )}
              {chats.map((chat) => {
                const active = chat.id === currentChatId
                return (
                  <li key={chat.id} className="group/item relative">
                    <button
                      onClick={() => {
                        onSelect(chat.id)
                        setDrawerOpen(false)
                      }}
                      className={cn(
                        'relative w-full truncate rounded-xl px-3.5 py-2.5 pr-9 text-left text-sm transition-colors',
                        active
                          ? 'bg-brand/12 text-foreground ring-brand/35 font-medium ring-1'
                          : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                      )}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="bg-brand absolute top-2.5 bottom-2.5 left-1.5 w-0.5 rounded-full"
                        />
                      )}
                      {chat.title || t('newChat')}
                    </button>
                    <Button
                      onClick={() => onDelete(chat.id)}
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t('deleteChat')}
                      className="hover:text-destructive absolute top-1/2 right-1 -translate-y-1/2 opacity-0 transition-opacity group-hover/item:opacity-100"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </li>
                )
              })}
            </ul>

            <div className="border-border space-y-0.5 border-t px-3 py-2.5">
              <Link href="/saved" className="sidebar-link" onClick={() => setDrawerOpen(false)}>
                <Heart className="size-4" /> {t('myCars')}
              </Link>
              {isAdmin && (
                <>
                  <Link href="/admin" className="sidebar-link" onClick={() => setDrawerOpen(false)}>
                    <Shield className="size-4" /> {t('adminPanel')}
                  </Link>
                  <Link href="/insights" className="sidebar-link" onClick={() => setDrawerOpen(false)}>
                    <BarChart3 className="size-4" /> {t('aiInsights')}
                  </Link>
                </>
              )}
            </div>

            {isGuest && (
              <div className="border-border bg-card mx-3.5 mb-3 rounded-xl border p-3 text-xs">
                <p className="text-muted-foreground mb-2.5 leading-relaxed">{t('guestInfo')}</p>
                <div className="flex items-center gap-2">
                  <Link
                    href="/register"
                    className="bg-brand/12 text-brand ring-brand/30 hover:bg-brand/20 rounded-lg px-2.5 py-1 font-medium ring-1 transition-colors"
                  >
                    {t('saveAccount')}
                  </Link>
                  <Link href="/login" className="text-muted-foreground hover:text-foreground px-1 py-1 transition-colors">
                    {t('signIn')}
                  </Link>
                </div>
              </div>
            )}

            <div className="border-border flex items-center gap-2.5 border-t px-4 py-3">
              <span className="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold">
                {avatarLetter}
              </span>
              <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs" title={userEmail ?? undefined}>
                {isGuest ? t('guest') : (userEmail ?? '—')}
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={handleLogout}
                aria-label={isGuest ? t('signIn') : t('logout')}
                title={isGuest ? t('signIn') : t('logout')}
              >
                {isGuest ? <LogIn className="size-4" /> : <LogOut className="size-4" />}
              </Button>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
