export const THEMES = ['amber', 'asphalt', 'slate'] as const
export type Theme = (typeof THEMES)[number]

export const DEFAULT_THEME: Theme = 'asphalt'
export const THEME_COOKIE = 'carsearch-theme'
export const THEME_STORAGE_KEY = 'carsearch-theme'

export function parseTheme(value: string | undefined | null): Theme {
  return THEMES.find((theme) => theme === value?.toLowerCase()) ?? DEFAULT_THEME
}

/** Визуальные метаданные для компактного переключателя (акцентная точка + тон фона). */
export const THEME_META: Record<Theme, { swatch: string; surface: string; labelKey: 'themeAmber' | 'themeAsphalt' | 'themeSlate' }> = {
  amber: { swatch: '#E29244', surface: '#1D1915', labelKey: 'themeAmber' },
  asphalt: { swatch: '#DF4B4F', surface: '#18191D', labelKey: 'themeAsphalt' },
  slate: { swatch: '#609EE8', surface: '#17202C', labelKey: 'themeSlate' },
}
