import { notFound } from 'next/navigation'
import { CalendarDays, Camera, History, Info, MapPin, TrendingDown, TrendingUp } from 'lucide-react'
import { getListing } from '@/actions/cars'
import { getPriceHistory } from '@/actions/account'
import { FavoriteButton } from '@/components/favorite-button'
import { Card } from '@/components/ui/card'
import { Logo } from '@/components/logo'
import { CarIllustration } from '@/components/car-illustration'
import { PriceBadge, PriceDropBadge } from '@/components/chat/car-results'
import { MarketMedianBar } from '@/components/market-median-bar'
import { formatKm, formatPrice } from '@/lib/car-format'
import { cookies } from 'next/headers'
import { LOCALE_COOKIE, parseLocale, translate, translateCarTerm, type TranslationKey } from '@/lib/i18n'
import { LanguageSwitcher } from '@/components/language-switcher'
import { BackToChat } from '@/components/back-to-chat'

// Страница «оригинального объявления» вымышленного сервиса. Реальные площадки (otomoto и т.п.)
// не используются — все объявления синтетические, поэтому ссылка ведёт сюда.
export default async function ListingPage({ params }: { params: Promise<{ carId: string }> }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  const tr = (key: TranslationKey, values?: Record<string, string | number>) => translate(locale, key, values)
  const { carId } = await params
  const car = await getListing(decodeURIComponent(carId))
  if (!car) notFound()
  const history = await getPriceHistory(car.carId)
  const isPhoto = car.image?.startsWith('/car-models/')

  const allRows: [string, string | number | null | undefined][] = [
    [tr('productionYear'), car.year],
    [tr('generation'), car.generation],
    [tr('version'), car.version],
    [tr('trim'), car.trim],
    [tr('mileageLabel'), formatKm(car.mileage_km)],
    [tr('fuel'), translateCarTerm(locale, car.fuel_type)],
    [tr('transmission'), translateCarTerm(locale, car.transmission)],
    [tr('power'), `${car.horsepower} HP`],
    [tr('engineCapacity'), car.engine_volume_cm3 ? `${car.engine_volume_cm3} cm³` : '—'],
    [tr('bodyType'), translateCarTerm(locale, car.body_type)],
    [tr('doors'), car.doors],
    [tr('color'), translateCarTerm(locale, car.color)],
    [tr('location'), car.city],
  ]
  // старые объявления (до появления поколений/версий) — без пустых строк
  const rows = allRows.filter(([, v]) => v != null && v !== '')

  return (
    <main className="brand-glow bg-background min-h-screen">
      <header className="border-border bg-card/90 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <BackToChat label={tr('backToChat')} />
          <div className="flex items-center gap-2.5">
            <LanguageSwitcher compact />
            <Logo size="sm" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl p-6 sm:p-8">
        <div className="editorial-callout mt-0 mb-6 flex items-center gap-2.5">
          <Info className="text-brand size-4 shrink-0" />
          <span className="text-muted-foreground">{tr('demoListing')}</span>
        </div>

        {!car.is_active && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive mb-6 rounded-xl border px-4 py-2.5 text-sm">
            {tr('listingRemoved')}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
          <div>
            <Card className="surface-card corner-ticks relative aspect-[16/9] overflow-hidden p-0">
              <CarIllustration
                image={car.image}
                alt={car.name}
                bodyType={car.body_type}
                color={car.color}
                model={car.model}
                description={car.description}
                priority
              />
              {car.body_type && (
                <span className="car-card-badge">{translateCarTerm(locale, car.body_type)}</span>
              )}
            </Card>
            {isPhoto && (
              <p className="text-muted-foreground mt-2.5 flex items-center gap-1.5 text-xs">
                <Camera className="size-3.5 opacity-75" /> {tr('photoDisclaimer')}
              </p>
            )}

            {car.description && (
              <Card className="surface-card mt-6 gap-2 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold tracking-tight">{tr('description')}</h2>
                  <span className="border-border bg-muted/60 text-muted-foreground rounded-md border px-2 py-0.5 font-mono text-[10px]">
                    ID: {car.carId}
                  </span>
                </div>
                <p className="text-muted-foreground text-sm leading-7">{car.description}</p>
              </Card>
            )}
          </div>

          <div className="flex flex-col gap-5">
            <Card className="surface-card gap-3 p-5">
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{car.name}</h1>
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="text-brand font-mono text-3xl font-semibold tracking-tight tabular-nums">
                  {formatPrice(car.price_zl)}
                </p>
                <PriceBadge car={car} />
                <PriceDropBadge car={car} />
              </div>
              {car.previous_price_zl && car.previous_price_zl > car.price_zl && (
                <p className="text-muted-foreground -mt-1 font-mono text-sm line-through tabular-nums">
                  {formatPrice(car.previous_price_zl)}
                </p>
              )}
              {car.market_median && (
                <div className="space-y-1.5">
                  <p className="text-muted-foreground font-mono text-xs tabular-nums">
                    {tr('marketMedian', { price: formatPrice(car.market_median) })}
                  </p>
                  <MarketMedianBar price={car.price_zl} median={car.market_median} />
                </div>
              )}
              <div className="border-border text-muted-foreground flex flex-wrap gap-3 border-t pt-3 text-xs">
                {car.city && (
                  <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1">
                    <MapPin className="text-brand size-3.5" /> {car.city}
                  </span>
                )}
                {car.published_at && (
                  <span className="border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono tabular-nums">
                    <CalendarDays className="size-3.5 opacity-75" />
                    {new Date(car.published_at).toLocaleDateString(locale)}
                  </span>
                )}
              </div>
              <div className="pt-1">
                <FavoriteButton carId={car.carId} variant="inline" className="w-full justify-center" />
              </div>
            </Card>

            <Card className="surface-card gap-0 p-0">
              <dl className="divide-border divide-y text-sm">
                {rows.map(([k, v]) => (
                  <div key={k} className="hover:bg-muted/25 flex items-center justify-between gap-4 px-4 py-2.5 transition-colors">
                    <dt className="text-muted-foreground text-xs">{k}</dt>
                    <dd className="text-right font-mono text-xs font-medium tabular-nums">{v ?? '—'}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>

        <Card className="surface-card mt-6 gap-3 p-5">
          <h2 className="flex items-center gap-2 font-semibold tracking-tight">
            <History className="text-brand size-4" /> {tr('priceHistory')}
          </h2>
          {history.length === 0 ? (
            <p className="text-muted-foreground text-sm">{tr('priceHistoryEmpty')}</p>
          ) : (
            <ol className="border-border ml-2 space-y-3 border-l pl-4 text-sm">
              {history.map((h, i) => {
                const down = h.new_price < h.old_price
                const pct = Math.round(Math.abs(1 - h.new_price / h.old_price) * 100)
                return (
                  <li key={i} className="relative flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span
                      aria-hidden="true"
                      className="bg-brand ring-background absolute top-1.5 -left-[21px] size-2 rounded-full ring-4"
                    />
                    <span className="text-muted-foreground w-24 font-mono text-xs tabular-nums">
                      {new Date(h.changed_at).toLocaleDateString(locale)}
                    </span>
                    {down ? (
                      <TrendingDown className="text-brand size-4" />
                    ) : (
                      <TrendingUp className="text-destructive size-4" />
                    )}
                    <span className="text-muted-foreground font-mono text-xs line-through tabular-nums">
                      {formatPrice(h.old_price)}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {formatPrice(h.new_price)}
                    </span>
                    <span className={down ? 'text-brand font-mono text-xs font-medium' : 'text-destructive font-mono text-xs font-medium'}>
                      {down ? '−' : '+'}
                      {pct}%
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {tr('priceChangedBy', { source: tr(h.source === 'admin' ? 'sourceAdmin' : 'sourceMarket') })}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
        </Card>
      </div>
    </main>
  )
}
