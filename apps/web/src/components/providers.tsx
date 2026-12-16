'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { ClickEffects } from '@/components/click-effects'
import { LanguageProvider } from '@/components/language-provider'
import { ThemeProvider } from '@/components/theme-provider'
import { ThemeSwitcher } from '@/components/theme-switcher'
import type { Locale } from '@/lib/i18n'
import type { Theme } from '@/lib/theme'

export function Providers({
  children,
  initialLocale,
  initialTheme,
}: {
  children: React.ReactNode
  initialLocale: Locale
  initialTheme: Theme
}) {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <ThemeProvider initialTheme={initialTheme}>
      <LanguageProvider initialLocale={initialLocale}>
        <QueryClientProvider client={queryClient}>
          {children}
          <ThemeSwitcher />
          <ClickEffects />
        </QueryClientProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}
