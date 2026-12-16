'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_THEME, THEME_COOKIE, THEME_META, THEME_STORAGE_KEY, type Theme } from '@/lib/theme'

type ThemeContextValue = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function applyThemeToDocument(theme: Theme) {
  const root = document.documentElement
  const isDark = THEME_META[theme].isDark
  root.dataset.theme = theme
  root.classList.toggle('dark', isDark)
  root.style.colorScheme = isDark ? 'dark' : 'light'
}

export function ThemeProvider({ initialTheme = DEFAULT_THEME, children }: { initialTheme?: Theme; children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(initialTheme)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    applyThemeToDocument(theme)
  }, [theme])

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  const setTheme = useCallback((next: Theme) => {
    const root = document.documentElement
    root.classList.add('theme-switching')
    applyThemeToDocument(next)
    setThemeState(next)
    document.cookie = `${THEME_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // приватный режим браузера — cookie достаточно
    }
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      root.classList.remove('theme-switching')
    }, 240)
  }, [])

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('ThemeProvider is missing')
  return ctx
}
