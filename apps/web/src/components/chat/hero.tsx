'use client'

import { ArrowUpRight, Car as CarIcon, MapPin, TrendingDown } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { priceDropPercent } from '@car/shared'
import { getCarsMeta, searchForCars } from '@/actions/cars'
import { CarIllustration } from '@/components/car-illustration'
import { MarketMedianBar } from '@/components/market-median-bar'
import { formatKm, formatPrice, listingHref } from '@/lib/car-format'
import { useLanguage } from '@/components/language-provider'
import { translateCarTerm } from '@/lib/i18n'

/**
 * Главный экран Варианта B — «Автосалон / Editorial Showroom»:
 * асимметричная 2-колоночная композиция с редакционным заголовком и полем поиска слева
 * и живой витринной карточкой «Выбор дня · Ниже рынка» + статистикой базы справа.
 */
export function Hero({
  onSuggestion,
  composer,
}: {
  onSuggestion: (text: string) => void
  composer?: ReactNode
}) {
  const { locale, t, suggestions } = useLanguage()

  const { data: meta } = useQuery({
    queryKey: ['carsMeta'],
    queryFn: getCarsMeta,
    refetchInterval: 60_000,
  })

  // Реальное объявление со сниженной ценой ниже рыночной медианы для витрины «Выбор дня»
  const { data: featured } = useQuery({
    queryKey: ['heroFeaturedPick'],
    queryFn: async () => {
      const dropped = await searchForCars({
        where: { price_dropped: { equals: true }, price_rating: { equals: 'good' } },
        sort: '-published_at',
        limit: 1,
      })
      if (dropped.docs[0]) return dropped.docs[0]
      const good = await searchForCars({
        where: { price_rating: { equals: 'good' } },
        sort: '-published_at',
        limit: 1,
      })
      if (good.docs[0]) return good.docs[0]
      const latest = await searchForCars({ where: {}, sort: '-published_at', limit: 1 })
      return latest.docs[0] ?? null
    },
    staleTime: 5 * 60_000,
  })
  const featuredDrop = featured ? priceDropPercent(featured.price_zl, featured.previous_price_zl) : null

  return (
    <div className="flex flex-1 items-center overflow-y-auto px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Левая колонка: редакционный заголовок, живой бейдж каталога, поле поиска и подсказки */}
        <div className="hero-rise space-y-6 lg:col-span-7">
          <div className="border-border bg-card inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-medium shadow-xs">
            <span className="bg-brand size-1.5 rounded-full" aria-hidden="true" />
            <span className="text-brand">{t('editorialTag')}</span>
            {meta && (
              <>
                <span className="text-muted-foreground/50">·</span>
                <span className="text-muted-foreground tabular-nums">
                  {meta.active.toLocaleString(locale)} {t('activeListings').toLowerCase()}
                </span>
              </>
            )}
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl leading-[1.08] font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]">
              {t('heroTitle')}
            </h1>
            <p className="text-muted-foreground max-w-xl text-sm leading-relaxed sm:text-base">
              {t('heroDescription')}
            </p>
          </div>

          {composer && <div className="max-w-2xl">{composer}</div>}

          <div className="flex flex-wrap gap-2 pt-0.5">
            {suggestions.map((s) => (
              <button key={s} type="button" className="suggestion-chip group" onClick={() => onSuggestion(s)}>
                <CarIcon className="text-muted-foreground/75 group-hover:text-brand size-3.5 transition-colors" />
                <span>{s}</span>
                <ArrowUpRight className="text-muted-foreground/45 group-hover:text-brand size-3 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Правая колонка: витринная карточка реального авто «Выбор дня» + 3 метрики базы */}
        <div className="hero-rise space-y-4 lg:col-span-5" style={{ animationDelay: '70ms' }}>
          {featured ? (
            <Link href={listingHref(featured)} target="_blank" className="group block">
              <div className="surface-card corner-ticks relative overflow-hidden transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-brand/50">
                <div className="border-border flex items-center justify-between border-b px-4 py-2.5 text-xs">
                  <span className="font-semibold tracking-tight">{t('featuredPick')}</span>
                  {featuredDrop && (
                    <span className="price-drop-badge">
                      <TrendingDown className="size-3" />−{featuredDrop}%
                    </span>
                  )}
                </div>

                <div className="bg-muted/60 relative aspect-[16/10] overflow-hidden">
                  <CarIllustration
                    image={featured.image}
                    alt={featured.name}
                    bodyType={featured.body_type}
                    color={featured.color}
                    model={featured.model}
                    description={featured.description}
                    priority
                    className="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                  />
                  {featured.body_type && (
                    <span className="car-card-badge">{translateCarTerm(locale, featured.body_type)}</span>
                  )}
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight" title={featured.name}>
                      {featured.name}
                    </h2>
                    <ArrowUpRight className="text-muted-foreground group-hover:text-brand size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </div>

                  <div className="flex items-baseline gap-2.5">
                    <span className="text-brand font-mono text-xl font-bold tracking-tight tabular-nums">
                      {formatPrice(featured.price_zl)}
                    </span>
                    {featured.previous_price_zl && featuredDrop && (
                      <span className="text-muted-foreground font-mono text-xs line-through tabular-nums">
                        {formatPrice(featured.previous_price_zl)}
                      </span>
                    )}
                  </div>

                  <MarketMedianBar price={featured.price_zl} median={featured.market_median} />

                  <div className="border-border text-muted-foreground flex items-center justify-between border-t pt-2.5 font-mono text-[11px]">
                    <span>
                      {featured.year} · {formatKm(featured.mileage_km)} · {featured.horsepower} HP
                    </span>
                    {featured.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3 opacity-75" /> {featured.city}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Link>
          ) : (
            <div className="surface-card h-80 animate-pulse p-5" />
          )}

          {meta && (
            <div className="stat-strip">
              <Stat value={meta.active.toLocaleString(locale)} label={t('activeListings')} />
              <Stat value={`+${meta.addedLast24h}`} label={t('newIn24h')} accent />
              <Stat value={String(meta.brands)} label={t('brands')} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Stat({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="stat-tile">
      <span
        className={`inline-flex items-center gap-1.5 font-mono text-base font-bold tracking-tight tabular-nums sm:text-lg ${
          accent ? 'text-brand' : 'text-foreground'
        }`}
      >
        {accent && <span className="bg-brand size-1.5 rounded-full" aria-hidden="true" />}
        {value}
      </span>
      <span className="text-muted-foreground mt-0.5 text-[11px]">{label}</span>
    </div>
  )
}
