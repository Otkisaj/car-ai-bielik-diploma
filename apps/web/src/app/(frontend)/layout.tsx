import React from 'react'
import { cookies } from 'next/headers'
import { JetBrains_Mono, Manrope } from 'next/font/google'
import './styles.css'
import { Providers } from '@/components/providers'
import { cn } from '@/lib/utils'
import { LOCALE_COOKIE, parseLocale, translate } from '@/lib/i18n'
import { THEME_COOKIE, THEME_META, parseTheme } from '@/lib/theme'

const manrope = Manrope({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-manrope',
})

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-jetbrains-mono',
})

export async function generateMetadata() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  return { description: translate(locale, 'siteDescription'), title: 'CarSearch' }
}

export default async function RootLayout(props: { children: React.ReactNode }) {
  const { children } = props
  const cookieStore = await cookies()
  const locale = parseLocale(cookieStore.get(LOCALE_COOKIE)?.value)
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value)
  const isDark = THEME_META[theme].isDark

  return (
    <html lang={locale} data-theme={theme} className={cn(manrope.variable, jetBrainsMono.variable, isDark && 'dark')}>
      <body className="font-sans antialiased">
        <Providers initialLocale={locale} initialTheme={theme}>
          {children}
        </Providers>
      </body>
    </html>
  )
}
