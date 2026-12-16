'use client'

import { Logo } from '@/components/logo'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { useLanguage } from '@/components/language-provider'

export function ChatHeader({ title }: { title?: string | null }) {
  const { t } = useLanguage()
  return (
    <header className="border-border bg-background/80 flex h-12 shrink-0 items-center justify-between border-b px-6 backdrop-blur-sm">
      <span className="truncate text-sm font-medium">{title || t('newConversation')}</span>
      <div className="flex shrink-0 items-center gap-3">
        <ThemeSwitcher showLabel />
        <Logo size="sm" withWordmark={false} />
      </div>
    </header>
  )
}
