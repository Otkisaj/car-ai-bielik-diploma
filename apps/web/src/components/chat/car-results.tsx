'use client'

import { Bell, BellRing, ChevronDown, Code2, ExternalLink, Info, Loader2, MapPin, SlidersHorizontal, TrendingDown } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CarIllustration } from '@/components/car-illustration'
import { searchForCars } from '@/actions/cars'
import { saveSearch } from '@/actions/account'
import { FavoriteButton } from '@/components/favorite-button'
import { MarketMedianBar } from '@/components/market-median-bar'
import {
  clampLimit,
  priceDropPercent,
  priceRating,
  toCarWhere,
  toSort,
  type Car,
  type CarSearchParams,
  type PaginatedCars,
} from '@car/shared'
import { carSpecs, filterChips, formatEngine, formatPrice, listingHref } from '@/lib/car-format'
import { cn } from '@/lib/utils'
import { useLanguage } from '@/components/language-provider'
import { translateCarTerm, type Locale } from '@/lib/i18n'
import type { SearchNotes } from '@/lib/car-mcp'

export function CarResults({
  output,
  params,
  modelParams,
  notes,
  canPaginate = true,
}: {
  output: PaginatedCars
  params?: CarSearchParams
  modelParams?: CarSearchParams
  /** предупреждения сервера: чего нет в базе, какой фильтр мешает */
  notes?: SearchNotes
  /** false для старых сохранённых чатов, где input инструмента в другом формате */
  canPaginate?: boolean
}) {
  const { locale, t } = useLanguage()
  // «Показать ещё» грузит следующую страницу напрямую из API — без повторного вызова LLM
  const [docs, setDocs] = useState(output.docs)
  const [page, setPage] = useState(output.page ?? 1)
  const [hasMore, setHasMore] = useState(output.hasNextPage)
  const [loading, setLoading] = useState(false)
  const [showQuery, setShowQuery] = useState(false)

  const chips = filterChips(params, locale)
  // машин нет — показываем только объяснение, почему
  if (!docs.length) return notes ? <SearchNotesBox notes={notes} locale={locale} /> : null

  const loadMore = async () => {
    if (!params) return
    setLoading(true)
    try {
      const next = await searchForCars({
        where: toCarWhere(params),
        sort: toSort(params),
        limit: clampLimit(params.limit),
        page: page + 1,
      })
      setDocs((d) => [...d, ...next.docs.filter((n) => !d.some((x) => x.id === n.id))])
      setPage(page + 1)
      setHasMore(next.hasNextPage)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mt-4">
      <div className="text-muted-foreground mb-3 flex flex-wrap items-center gap-1.5 text-xs">
        <SlidersHorizontal className="text-brand/80 size-3.5" />
        <span className="font-mono text-[11px] tabular-nums">
          {t('matches', { shown: docs.length, total: output.totalDocs.toLocaleString(locale) })}
        </span>
        {chips.map((c) => (
          <span key={c} className="filter-chip">
            {c}
          </span>
        ))}
        {params && <WatchSearchButton params={params} title={chips.join(' · ')} />}
        {params && (
          <button
            className="border-border bg-card/60 hover:border-brand/45 hover:text-foreground inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors"
            onClick={() => setShowQuery((v) => !v)}
          >
            <Code2 className="size-3" />
            {showQuery ? t('hideQuery') : t('showQuery')}
          </button>
        )}
      </div>

      {notes && <SearchNotesBox notes={notes} locale={locale} />}

      {showQuery && params && <QueryInspector params={params} modelParams={modelParams} notes={notes} />}

      <div className="car-grid">
        {docs.map((car, index) => (
          <CarCard car={car} key={car.id} index={index} />
        ))}
      </div>

      {canPaginate && hasMore && params && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" size="sm" onClick={loadMore} disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : <ChevronDown />}
            {t('showMore')}
          </Button>
        </div>
      )}
    </div>
  )
}

/**
 * Zapisuje filtry wyszukiwania (te same parametry, które wysłał model) — cron sprawdza nowe
 * ogłoszenia i tworzy powiadomienia.
 */
function WatchSearchButton({ params, title }: { params: CarSearchParams; title: string }) {
  const { t } = useLanguage()
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sort, limit, ...filters } = params
  const save = async () => {
    setState('saving')
    try {
      await saveSearch({ title: title || t('savedSearches'), params: filters })
      setState('saved')
    } catch {
      setState('error')
    }
  }
  return (
    <button
      className={cn(
        'border-border bg-card/60 ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors',
        state === 'saved' ? 'border-brand/45 bg-brand/12 text-brand' : 'hover:border-brand/45 hover:text-foreground',
      )}
      onClick={save}
      disabled={state === 'saving' || state === 'saved'}
      title={t('watchHint')}
    >
      {state === 'saving' ? (
        <Loader2 className="size-3 animate-spin" />
      ) : state === 'saved' ? (
        <BellRing className="size-3" />
      ) : (
        <Bell className="size-3" />
      )}
      {state === 'saved' ? t('watching') : t('watchSearch')}
    </button>
  )
}

/** Прозрачность tool calling: что модель отправила и какой фильтр из этого построил сервер. */
function QueryInspector({ params, modelParams, notes }: { params: CarSearchParams; modelParams?: CarSearchParams; notes?: SearchNotes }) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v != null))
  return (
    <div className="mb-4 grid gap-3 md:grid-cols-2">
      <div>
        <p className="text-muted-foreground mb-1 text-[11px] uppercase tracking-wide">
          MCP → checked <span className="text-brand">searchCars</span>
        </p>
        <pre className="query-pre">{JSON.stringify(clean, null, 2)}</pre>
        {notes?.previousParams && Object.keys(notes.previousParams).length > 0 && (
          <p className="text-muted-foreground mt-1 font-mono text-[11px]">
            Previous: {JSON.stringify(notes.previousParams)}
          </p>
        )}
        {notes?.userAction && (
          <p className="text-muted-foreground mt-1 font-mono text-[11px]">
            Action: <span className="text-brand">{notes.userAction}</span>
            {notes.removedFields?.length ? ` · removed: ${notes.removedFields.join(', ')}` : ''}
          </p>
        )}
        {modelParams && JSON.stringify(modelParams) !== JSON.stringify(params) && (
          <p className="text-muted-foreground mt-1 font-mono text-[11px]">Model proposed: {JSON.stringify(modelParams)}</p>
        )}
        {notes?.changes.map((c) => (
          <p key={c.field + c.rule} className="text-muted-foreground mt-1 text-[11px]">
            fix <span className="text-brand">{c.field}</span>: {JSON.stringify(c.from)} → {JSON.stringify(c.to)} ({c.rule})
          </p>
        ))}
      </div>
      <div>
        <p className="text-muted-foreground mb-1 text-[11px] uppercase tracking-wide">
          Server → SQL filter (whitelisted)
        </p>
        <pre className="query-pre">
          {notes?.sql
            ? `SELECT … FROM cars
WHERE is_active AND ${notes.sql.where}

params: ${JSON.stringify(notes.sql.params)}`
            : JSON.stringify({ where: toCarWhere(params), sort: toSort(params) }, null, 2)}
        </pre>
      </div>
    </div>
  )
}

const FILTER_NAMES: Record<Locale, Record<string, string>> = {
  en: { brand: 'brand/model', price: 'price', discount: 'price drop', rating: 'price rating', year: 'year', mileage: 'mileage', horsepower: 'power', engine: 'engine size', fuel: 'fuel', body: 'body type', gearbox: 'gearbox', color: 'color', city: 'city' },
  pl: { brand: 'marka/model', price: 'cena', discount: 'obniżka ceny', rating: 'ocena ceny', year: 'rocznik', mileage: 'przebieg', horsepower: 'moc', engine: 'pojemność silnika', fuel: 'paliwo', body: 'nadwozie', gearbox: 'skrzynia', color: 'kolor', city: 'miasto' },
  ru: { brand: 'марка/модель', price: 'цена', discount: 'снижение цены', rating: 'оценка цены', year: 'год', mileage: 'пробег', horsepower: 'мощность', engine: 'объём двигателя', fuel: 'топливо', body: 'кузов', gearbox: 'коробка', color: 'цвет', city: 'город' },
}

const NOTE_TEXT = {
  en: { missing: 'Not in our listings: {list}.', blocker: 'Most limiting filter: {filter} (without it — {count} cars).' },
  pl: { missing: 'Brak w naszych ogłoszeniach: {list}.', blocker: 'Najbardziej ogranicza filtr: {filter} (bez niego — {count} aut).' },
  ru: { missing: 'В наших объявлениях нет: {list}.', blocker: 'Больше всего мешает фильтр: {filter} (без него — {count} машин).' },
}

/** Честные пояснения под результатом: ограничения данных и почему пусто. */
function SearchNotesBox({ notes, locale }: { notes: SearchNotes; locale: Locale }) {
  const text = NOTE_TEXT[locale]
  const lines = [
    ...notes.dataLimits.map((d) => d.text[locale]),
    ...(notes.missingBrands.length ? [text.missing.replace('{list}', notes.missingBrands.join(', '))] : []),
    ...notes.emptyHint
      .filter((h) => h.countWithout > 0)
      .slice(0, 1)
      .map((h) => text.blocker.replace('{filter}', FILTER_NAMES[locale][h.filter] ?? h.filter).replace('{count}', h.countWithout.toLocaleString(locale))),
  ]
  if (!lines.length) return null
  return (
    <div className="editorial-callout">
      {lines.map((line) => (
        <p key={line} className="flex gap-2">
          <Info className="text-brand mt-0.5 size-3.5 shrink-0" />
          <span>{line}</span>
        </p>
      ))}
    </div>
  )
}

const RATING = {
  good: { label: 'goodPrice', className: 'rating-good' },
  fair: { label: 'fairPrice', className: 'rating-fair' },
  high: { label: 'aboveMarket', className: 'rating-high' },
} as const

export function PriceBadge({ car, className }: { car: Car; className?: string }) {
  const { t } = useLanguage()
  const rating = priceRating(car.price_zl, car.market_median)
  if (!rating) return null
  const r = RATING[rating]
  return (
    <span
      className={cn('rating-badge', r.className, className)}
      title={t('marketMedian', { price: formatPrice(car.market_median!) })}
    >
      {t(r.label)}
    </span>
  )
}

/** Znaczek „−7%” — sprzedający obniżył cenę (cron lub administrator). */
export function PriceDropBadge({ car, className }: { car: Car; className?: string }) {
  const { t } = useLanguage()
  const pct = priceDropPercent(car.price_zl, car.previous_price_zl)
  if (!pct) return null
  return (
    <span
      className={cn('price-drop-badge', className)}
      title={`${t('priceDrop')}: ${formatPrice(car.previous_price_zl!)} → ${formatPrice(car.price_zl)}`}
    >
      <TrendingDown className="size-3" />−{pct}%
    </span>
  )
}

export function CarCard({ car, index = 0 }: { car: Car; index?: number }) {
  const { locale } = useLanguage()
  const specs = carSpecs(car, locale)
  const primarySpecs = specs.slice(0, 2).join(' · ')
  const secondarySpecs = specs.slice(2).join(' · ')
  const hasDrop = Boolean(priceDropPercent(car.price_zl, car.previous_price_zl))

  return (
    <Link
      href={listingHref(car)}
      target="_blank"
      className="car-card-enter group"
      style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
    >
      <Card className="car-card">
        <div className="car-card-media">
          <CarIllustration
            image={car.image}
            alt={car.name}
            bodyType={car.body_type}
            color={car.color}
            model={car.model}
            description={car.description}
            priority={index < 6}
            className="car-card-image"
          />
          <div className="absolute top-2.5 left-2.5">
            <PriceBadge car={car} />
          </div>
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
            {hasDrop && <PriceDropBadge car={car} />}
            <FavoriteButton carId={car.carId} />
          </div>
          {car.body_type && <span className="car-card-badge">{translateCarTerm(locale, car.body_type)}</span>}
          <div className="bg-card/85 text-foreground ring-border absolute right-2.5 bottom-2.5 flex size-7 items-center justify-center rounded-full opacity-0 ring-1 backdrop-blur transition-opacity group-hover:opacity-100">
            <ExternalLink className="size-3.5" />
          </div>
        </div>
        <div className="car-card-body">
          <h3 className="car-card-title" title={car.name}>
            {car.name}
          </h3>
          <p className="car-card-price flex items-baseline gap-2">
            <span>{formatPrice(car.price_zl)}</span>
            {hasDrop && (
              <span className="text-muted-foreground text-xs font-normal line-through">
                {formatPrice(car.previous_price_zl!)}
              </span>
            )}
          </p>
          <MarketMedianBar price={car.price_zl} median={car.market_median} />
          <div className="border-border space-y-1 border-t pt-2">
            <p className="car-card-specs">
              {primarySpecs} · {car.engine_volume_cm3 > 0 ? `${formatEngine(car.engine_volume_cm3)} · ` : ''}
              {car.horsepower} HP
            </p>
            <p className="car-card-specs flex items-center justify-between gap-2">
              <span className="truncate">{secondarySpecs}</span>
              {car.city && (
                <span className="inline-flex shrink-0 items-center gap-1">
                  <MapPin className="size-3 opacity-75" /> {car.city}
                </span>
              )}
            </p>
          </div>
        </div>
      </Card>
    </Link>
  )
}
