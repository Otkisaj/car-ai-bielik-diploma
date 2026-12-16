'use client'

import { ArrowUpRight, Car as CarIcon } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { getCarsMeta } from '@/actions/cars'
import { Logo } from '@/components/logo'
import { useLanguage } from '@/components/language-provider'

const RULER_TICKS = Array.from({ length: 25 }, (_, i) => i)

// примеры запросов на пустом экране — клик подставляет текст в поле ввода
export function Hero({ onSuggestion }: { onSuggestion: (text: string) => void }) {
  const { locale, t, suggestions } = useLanguage()
  // живая статистика базы: видно, что cron-импорт работает (обновление раз в минуту)
  const { data: meta } = useQuery({
    queryKey: ['carsMeta'],
    queryFn: getCarsMeta,
    refetchInterval: 60_000,
  })

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-7 overflow-auto px-6 py-6 text-center">
      <div className="hero-rise flex flex-col items-center gap-4">
        <Logo size="lg" />
        <div className="max-w-lg space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('heroTitle')}</h1>
          <p className="text-muted-foreground text-sm leading-relaxed sm:text-[15px]">
            {t('heroDescription')}
          </p>
        </div>
      </div>

      {meta && (
        <div className="hero-rise flex flex-col items-center gap-2.5" style={{ animationDelay: '70ms' }}>
          <div className="stat-strip corner-ticks">
            <Stat value={meta.active.toLocaleString(locale)} label={t('activeListings')} />
            <Stat value={`+${meta.addedLast24h}`} label={t('newIn24h')} live />
            <Stat value={String(meta.brands)} label={t('brands')} />
          </div>
          {/* Минималистичная шкала-линейка в стиле автомобильной приборки */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 8"
            className="text-muted-foreground/35 h-2 w-48"
            fill="none"
          >
            {RULER_TICKS.map((i) => {
              const x = i * 10
              const major = i % 6 === 0
              const center = i === 12
              return (
                <line
                  key={i}
                  x1={x}
                  x2={x}
                  y1={center ? 0 : major ? 1.5 : 3.5}
                  y2={8}
                  stroke={center ? 'var(--brand)' : 'currentColor'}
                  strokeWidth={center ? 1.4 : 1}
                  strokeOpacity={center ? 0.8 : major ? 0.7 : 0.45}
                />
              )
            })}
          </svg>
        </div>
      )}

      <div
        className="hero-rise flex max-w-xl flex-wrap justify-center gap-2"
        style={{ animationDelay: '130ms' }}
      >
        {suggestions.map((s) => (
          <button key={s} className="suggestion-chip group" onClick={() => onSuggestion(s)}>
            <CarIcon className="text-muted-foreground/75 group-hover:text-brand size-3.5 transition-colors" />
            <span>{s}</span>
            <ArrowUpRight className="text-muted-foreground/40 group-hover:text-brand size-3 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </button>
        ))}
      </div>
    </div>
  )
}

function Stat({ value, label, live }: { value: string; label: string; live?: boolean }) {
  return (
    <div className="stat-tile">
      <span className="text-brand inline-flex items-center gap-1.5 font-mono text-base font-semibold tracking-tight tabular-nums sm:text-lg">
        {live && <span className="bg-brand size-1.5 rounded-full opacity-80" aria-hidden="true" />}
        {value}
      </span>
      <span className="text-muted-foreground mt-0.5 text-[11px]">{label}</span>
    </div>
  )
}
