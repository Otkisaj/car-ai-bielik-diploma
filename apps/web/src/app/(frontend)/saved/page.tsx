'use client'

import { BellRing, Heart, Loader2, Trash2 } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CarSearchParamsSchema } from '@car/shared'
import { deleteSavedSearch, getFavorites, getSavedSearches } from '@/actions/account'
import { CarCard } from '@/components/chat/car-results'
import { PageShell } from '@/components/page-shell'
import { Card } from '@/components/ui/card'
import { useLanguage } from '@/components/language-provider'
import { filterChips } from '@/lib/car-format'

/** „Moje auta”: ulubione ogłoszenia i obserwowane wyszukiwania (alerty z crona). */
export default function SavedPage() {
  const { t, locale } = useLanguage()
  const qc = useQueryClient()
  const favorites = useQuery({ queryKey: ['favorites'], queryFn: getFavorites })
  const searches = useQuery({ queryKey: ['saved-searches'], queryFn: getSavedSearches })
  const remove = useMutation({
    mutationFn: deleteSavedSearch,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['saved-searches'] }),
  })

  return (
    <PageShell backLabel={t('backToChat')}>
      <h1 className="mb-8 text-2xl font-bold tracking-tight">{t('myCars')}</h1>

      <section className="mb-10">
        <div className="mb-4 flex items-center gap-2.5">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <BellRing className="text-brand size-4" /> {t('savedSearches')}
          </h2>
          {searches.data && (
            <span className="border-border bg-card text-muted-foreground rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums">
              {searches.data.length}
            </span>
          )}
        </div>
        {searches.isLoading && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
        {searches.data?.length === 0 && (
          <div className="empty-state">
            <BellRing className="size-5 opacity-45" />
            <p className="max-w-md">{t('emptySearches')}</p>
          </div>
        )}
        <div className="grid gap-3.5 md:grid-cols-2">
          {searches.data?.map((s) => {
            const parsed = CarSearchParamsSchema.safeParse(s.params)
            const chips = parsed.success ? filterChips(parsed.data, locale) : []
            return (
              <Card key={s.id} className="surface-card gap-2.5 p-4 transition-colors hover:border-brand/40">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold tracking-tight">{s.title}</p>
                  <button
                    className="text-muted-foreground hover:bg-muted hover:text-destructive shrink-0 rounded-md p-1 transition-colors"
                    aria-label={t('deleteSearch')}
                    title={t('deleteSearch')}
                    onClick={() => remove.mutate(s.id)}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {chips.map((c) => (
                    <span key={c} className="filter-chip">
                      {c}
                    </span>
                  ))}
                </div>
                <p className="text-muted-foreground pt-1 font-mono text-[11px] tabular-nums">
                  {t('matchesNow', { count: s.matches.toLocaleString(locale) })} ·{' '}
                  <span className={s.new_matches ? 'text-brand font-semibold' : undefined}>
                    {t('newSinceSaved', { count: s.new_matches })}
                  </span>
                </p>
              </Card>
            )
          })}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center gap-2.5">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <Heart className="size-4 fill-rose-500 text-rose-500" /> {t('favorites')}
          </h2>
          {favorites.data && (
            <span className="border-border bg-card text-muted-foreground rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums">
              {favorites.data.length}
            </span>
          )}
        </div>
        {favorites.isLoading && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
        {favorites.data?.length === 0 && (
          <div className="empty-state">
            <Heart className="size-5 opacity-45" />
            <p className="max-w-md">{t('emptyFavorites')}</p>
          </div>
        )}
        <div className="car-grid">
          {favorites.data?.map((car, index) => (
            <div key={car.carId} className={car.is_active ? undefined : 'opacity-60'}>
              <CarCard car={car} index={index} />
            </div>
          ))}
        </div>
      </section>
    </PageShell>
  )
}
