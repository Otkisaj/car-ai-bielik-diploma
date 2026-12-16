'use client'

import { Check, ChevronRight, Palette } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/components/language-provider'
import { useTheme } from '@/components/theme-provider'
import { THEMES, THEME_META } from '@/lib/theme'
import { cn } from '@/lib/utils'

/**
 * Выдвижная панель выбора палитры на правом краю экрана:
 * в свёрнутом состоянии занимает лишь аккуратный язычок (не захламляет шапку),
 * по клику плавно выезжает список из 5 тем с живым предпросмотром прямо поверх страницы.
 */
export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const dockRef = useRef<HTMLDivElement>(null)
  const activeMeta = THEME_META[theme]
  const activeLabel = t(activeMeta.labelKey)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointerDown = (e: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  return (
    <div
      ref={dockRef}
      className={cn(
        'fixed top-1/2 right-0 z-40 flex -translate-y-1/2 items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
        open ? 'translate-x-0' : 'translate-x-[264px]',
      )}
    >
      {/* Выдвижной язычок-триггер на правом краю */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${t('theme')}: ${activeLabel}`}
        title={`${t('theme')}: ${activeLabel}`}
        className={cn(
          'group border-border bg-card/92 hover:border-brand/55 relative z-10 -mr-px flex flex-col items-center gap-2 rounded-l-2xl border border-r-0 px-2.5 py-3 shadow-lg backdrop-blur-md transition-colors',
          open && 'border-brand/45',
        )}
      >
        <span
          className="block size-4 rounded-full border border-black/15 shadow-xs transition-transform duration-200 group-hover:scale-110 dark:border-white/20"
          style={{
            background: `linear-gradient(135deg, ${activeMeta.swatch} 0%, ${activeMeta.swatch} 52%, ${activeMeta.surface} 53%, ${activeMeta.surface} 100%)`,
          }}
        />
        <span aria-hidden="true" className="bg-border h-px w-3.5" />
        {open ? (
          <ChevronRight className="text-muted-foreground group-hover:text-foreground size-3.5 transition-transform group-hover:translate-x-0.5" />
        ) : (
          <Palette className="text-muted-foreground group-hover:text-brand size-3.5 transition-colors" />
        )}
      </button>

      {/* Выдвижная карточка с 5 палитрами */}
      <div
        role="region"
        aria-label={t('theme')}
        aria-hidden={!open}
        className={cn(
          'border-border bg-card/95 w-[264px] rounded-l-2xl border border-r-0 p-3 backdrop-blur-xl transition-shadow duration-300',
          open ? 'shadow-2xl' : 'pointer-events-none shadow-none',
        )}
      >
        <div className="mb-2.5 flex items-center justify-between px-1">
          <span className="flex items-center gap-1.5 text-xs font-semibold tracking-tight">
            <Palette className="text-brand size-3.5" />
            {t('theme')}
          </span>
          <span className="border-border bg-muted/70 text-muted-foreground rounded-full border px-2 py-0.5 font-mono text-[10px]">
            {THEMES.length}
          </span>
        </div>

        <div className="space-y-1.5">
          {THEMES.map((id) => {
            const meta = THEME_META[id]
            const label = t(meta.labelKey)
            const active = theme === id
            return (
              <button
                key={id}
                type="button"
                tabIndex={open ? 0 : -1}
                onClick={() => setTheme(id)}
                aria-pressed={active}
                className={cn(
                  'group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all duration-150',
                  active
                    ? 'bg-brand/12 text-foreground ring-brand/45 ring-1'
                    : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                )}
              >
                {/* Мини-превью реальной палитры: фон + карточка + основной и вторичный акцент */}
                <span
                  aria-hidden="true"
                  className="grid h-7 w-10 shrink-0 grid-cols-[1fr_10px] overflow-hidden rounded-lg border border-black/15 shadow-xs dark:border-white/15"
                  style={{ backgroundColor: meta.surface }}
                >
                  <span className="flex flex-col justify-between p-1">
                    <span
                      className="block h-1.5 w-4 rounded-full"
                      style={{ backgroundColor: meta.swatch }}
                    />
                    <span
                      className="block h-2 w-full rounded-[3px] border border-black/10 dark:border-white/10"
                      style={{ backgroundColor: meta.cardBg }}
                    />
                  </span>
                  <span className="flex flex-col">
                    <span className="flex-1" style={{ backgroundColor: meta.swatch }} />
                    <span className="h-2.5" style={{ backgroundColor: meta.accent2 }} />
                  </span>
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{label}</span>
                  <span className="text-muted-foreground block font-mono text-[10px]">
                    {meta.isDark ? t('themeDarkMode') : t('themeLightMode')}
                  </span>
                </span>

                {active && <Check className="text-brand size-3.5 shrink-0" />}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
