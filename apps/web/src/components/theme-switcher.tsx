'use client'

import { useLanguage } from '@/components/language-provider'
import { useTheme } from '@/components/theme-provider'
import { THEMES, THEME_META } from '@/lib/theme'
import { cn } from '@/lib/utils'

/** Компактный переключатель 3 тем: Графит и янтарь, Асфальт и кармин, Холодный сланец. */
export function ThemeSwitcher({ showLabel = false, className }: { showLabel?: boolean; className?: string }) {
  const { theme, setTheme } = useTheme()
  const { t } = useLanguage()
  const currentLabel = t(THEME_META[theme].labelKey)

  return (
    <div
      role="group"
      aria-label={t('theme')}
      className={cn(
        'border-border bg-card/75 inline-flex items-center gap-1.5 rounded-full border px-2 py-1 backdrop-blur-sm',
        className,
      )}
    >
      {showLabel && (
        <span className="text-muted-foreground hidden pr-1 pl-1 text-[11px] font-medium tracking-wide sm:inline">
          {currentLabel}
        </span>
      )}
      <div className="flex items-center gap-1">
        {THEMES.map((id) => {
          const meta = THEME_META[id]
          const label = t(meta.labelKey)
          const active = theme === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTheme(id)}
              aria-pressed={active}
              aria-label={`${t('theme')}: ${label}`}
              title={label}
              className={cn(
                'group relative flex size-6 items-center justify-center rounded-full transition-transform duration-150 active:scale-90',
                active ? 'bg-muted/90 ring-1 ring-foreground/25' : 'hover:bg-muted/60',
              )}
            >
              <span
                className={cn(
                  'block size-3 rounded-full transition-transform duration-150',
                  active ? 'scale-100 ring-1 ring-white/30' : 'scale-90 opacity-75 group-hover:scale-100 group-hover:opacity-100',
                )}
                style={{
                  background: `linear-gradient(135deg, ${meta.swatch} 0%, ${meta.swatch} 55%, ${meta.surface} 56%, ${meta.surface} 100%)`,
                }}
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}
