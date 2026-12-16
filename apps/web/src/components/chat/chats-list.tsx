'use client'

import { BarChart3, Heart, LogIn, LogOut, MessageSquare, Plus, Shield, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/logo'
import { cn } from '@/lib/utils'
import { logout } from '@/actions/auth'
import { useLanguage } from '@/components/language-provider'
import { LanguageSwitcher } from '@/components/language-switcher'
import { NotificationsBell } from '@/components/notifications-bell'

type Chat = { id: number; title: string | null }

export function ChatsList({
  chats,
  currentChatId,
  userEmail,
  isGuest,
  isAdmin,
  onSelect,
  onDelete,
}: {
  chats: Chat[]
  currentChatId: number | null
  userEmail: string | null
  isGuest?: boolean
  isAdmin?: boolean
  onSelect: (id: number | null) => void
  onDelete: (id: number) => void
}) {
  const router = useRouter()
  const { t } = useLanguage()

  const handleLogout = async () => {
    await logout()
    router.push('/login')
    router.refresh()
  }

  const avatarLetter = isGuest
    ? t('guest').slice(0, 1).toUpperCase()
    : (userEmail?.slice(0, 1).toUpperCase() ?? '•')

  return (
    <aside className="bg-sidebar text-sidebar-foreground border-border flex w-64 shrink-0 flex-col border-r">
      <div className="border-border flex h-12 items-center border-b px-3">
        <Logo size="sm" />
        <div className="ml-auto">
          <LanguageSwitcher compact />
        </div>
      </div>

      <div className="p-3">
        <Button
          size="lg"
          className="h-9 w-full rounded-lg font-medium shadow-xs transition-transform active:scale-[0.98]"
          onClick={() => onSelect(null)}
        >
          <Plus />
          {t('newChat')}
        </Button>
      </div>

      <ul className="subtle-scrollbar flex-1 space-y-1 overflow-y-auto px-2 pb-2">
        {chats.length === 0 && (
          <li className="text-muted-foreground flex flex-col items-center gap-2.5 px-4 py-10 text-center text-xs">
            <span className="border-border bg-card/60 flex size-9 items-center justify-center rounded-xl border">
              <MessageSquare className="size-4 opacity-55" />
            </span>
            <span className="max-w-[11rem] leading-relaxed">{t('emptyChats')}</span>
          </li>
        )}
        {chats.map((chat) => (
          <ChatListItem
            key={chat.id}
            chat={chat}
            active={chat.id === currentChatId}
            onSelect={onSelect}
            onDelete={onDelete}
            newChatLabel={t('newChat')}
            deleteChatLabel={t('deleteChat')}
          />
        ))}
      </ul>

      <div className="border-border space-y-0.5 border-t px-2.5 py-2">
        <Link href="/saved" className="sidebar-link">
          <Heart className="size-4" /> {t('myCars')}
        </Link>
        <NotificationsBell />
        {isAdmin && (
          <>
            <Link href="/admin" className="sidebar-link">
              <Shield className="size-4" /> {t('adminPanel')}
            </Link>
            <Link href="/insights" className="sidebar-link">
              <BarChart3 className="size-4" /> {t('aiInsights')}
            </Link>
          </>
        )}
      </div>

      {isGuest && (
        <div className="border-border bg-card/60 mx-3 mb-3 rounded-xl border p-3 text-xs">
          <p className="text-muted-foreground mb-2.5 leading-relaxed">{t('guestInfo')}</p>
          <div className="flex items-center gap-2">
            <Link
              href="/register"
              className="bg-brand/15 text-brand ring-brand/30 hover:bg-brand/22 rounded-md px-2 py-1 font-medium ring-1 transition-colors"
            >
              {t('saveAccount')}
            </Link>
            <Link href="/login" className="text-muted-foreground hover:text-foreground px-1 py-1 transition-colors">
              {t('signIn')}
            </Link>
          </div>
        </div>
      )}

      <div className="border-border flex items-center gap-2.5 border-t px-3 py-2.5">
        <span className="border-border bg-card text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold">
          {avatarLetter}
        </span>
        <span
          className="text-muted-foreground min-w-0 flex-1 truncate text-xs"
          title={userEmail ?? undefined}
        >
          {isGuest ? t('guest') : (userEmail ?? '—')}
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={handleLogout}
          aria-label={isGuest ? t('signIn') : t('logout')}
          title={isGuest ? t('signIn') : t('logout')}
          className="hover:text-foreground shrink-0"
        >
          {isGuest ? <LogIn /> : <LogOut />}
        </Button>
      </div>
    </aside>
  )
}

function ChatListItem({
  chat,
  active,
  onSelect,
  onDelete,
  newChatLabel,
  deleteChatLabel,
}: {
  chat: Chat
  active: boolean
  onSelect: (id: number) => void
  onDelete: (id: number) => void
  newChatLabel: string
  deleteChatLabel: string
}) {
  return (
    <li className="group/item relative">
      <button
        onClick={() => onSelect(chat.id)}
        className={cn(
          'relative w-full truncate rounded-lg px-3 py-2 pr-9 text-left text-sm transition-colors',
          active
            ? 'bg-brand/12 text-foreground ring-brand/35 font-medium ring-1'
            : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
        )}
      >
        {active && (
          <span
            aria-hidden="true"
            className="bg-brand absolute top-2 bottom-2 left-1 w-0.5 rounded-full"
          />
        )}
        {chat.title || newChatLabel}
      </button>
      <Button
        onClick={() => onDelete(chat.id)}
        size="icon-sm"
        variant="ghost"
        aria-label={deleteChatLabel}
        className="hover:text-destructive absolute top-1/2 right-1 -translate-y-1/2 opacity-0 transition-opacity group-hover/item:opacity-100"
      >
        <Trash2 />
      </Button>
    </li>
  )
}
