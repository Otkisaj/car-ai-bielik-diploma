'use client'

import { useLanguage } from '@/components/language-provider'
import type { Locale } from '@/lib/i18n'

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useLanguage()
  return (
    <label className="text-muted-foreground flex items-center gap-2 text-xs">
      {!compact && <span>{t('language')}</span>}
      <select
        aria-label={t('language')}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
        className="border-border bg-card/80 text-foreground hover:border-brand/45 rounded-lg border px-2 py-1 text-xs transition-colors outline-none"
      >
        <option value="pl">Polski</option>
        <option value="en">English</option>
        <option value="ru">Русский</option>
      </select>
    </label>
  )
}
