export const THEMES = ['ivory', 'cobalt', 'slate-light', 'obsidian', 'asphalt'] as const
export type Theme = (typeof THEMES)[number]

export const DEFAULT_THEME: Theme = 'ivory'
export const THEME_COOKIE = 'carsearch-theme'
export const THEME_STORAGE_KEY = 'carsearch-theme'

export function parseTheme(value: string | undefined | null): Theme {
  const v = value?.toLowerCase()
  // Мягкая миграция со старых имён тем
  if (v === 'amber') return 'obsidian'
  if (v === 'slate' || v === 'carvertical') return 'cobalt'
  return THEMES.find((theme) => theme === v) ?? DEFAULT_THEME
}

export type ThemeLabelKey =
  | 'themeIvory'
  | 'themeCobalt'
  | 'themeSlateLight'
  | 'themeObsidian'
  | 'themeAsphalt'

/** Визуальные метаданные 5 палитр (2 светлые + 3 тёмные). */
export const THEME_META: Record<
  Theme,
  {
    swatch: string
    accent2: string
    surface: string
    cardBg: string
    isDark: boolean
    labelKey: ThemeLabelKey
  }
> = {
  ivory: {
    swatch: '#B83728',
    accent2: '#D97706',
    surface: '#F6F4EF',
    cardBg: '#FFFFFF',
    isDark: false,
    labelKey: 'themeIvory',
  },
  cobalt: {
    swatch: '#2E7CF6',
    accent2: '#F5A623',
    surface: '#0B1221',
    cardBg: '#142038',
    isDark: true,
    labelKey: 'themeCobalt',
  },
  'slate-light': {
    swatch: '#2563A8',
    accent2: '#D97706',
    surface: '#F2F5F8',
    cardBg: '#FFFFFF',
    isDark: false,
    labelKey: 'themeSlateLight',
  },
  obsidian: {
    swatch: '#D96B43',
    accent2: '#E5A93C',
    surface: '#121110',
    cardBg: '#1D1B19',
    isDark: true,
    labelKey: 'themeObsidian',
  },
  asphalt: {
    swatch: '#DF4B4F',
    accent2: '#E5A93C',
    surface: '#0F1014',
    cardBg: '#191B22',
    isDark: true,
    labelKey: 'themeAsphalt',
  },
}
