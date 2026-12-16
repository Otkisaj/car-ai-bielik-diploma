'use client'

import { Heart } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getFavoriteIds, setFavorite } from '@/actions/account'
import { useLanguage } from '@/components/language-provider'
import { cn } from '@/lib/utils'

export const FAVORITES_KEY = ['favorite-ids'] as const

/** Lista ulubionych z jednego zapytania (cache TanStack Query) — wspólna dla wszystkich kart. */
export function useFavoriteIds() {
  return useQuery({ queryKey: FAVORITES_KEY, queryFn: getFavoriteIds, staleTime: 60_000 })
}

export function FavoriteButton({
  carId,
  className,
  variant = 'overlay',
}: {
  carId: string
  className?: string
  variant?: 'overlay' | 'inline'
}) {
  const { t } = useLanguage()
  const qc = useQueryClient()
  const { data: ids = [] } = useFavoriteIds()
  const active = ids.includes(carId)

  const toggle = useMutation({
    mutationFn: (on: boolean) => setFavorite(carId, on),
    // od razu zmieniamy serce; przy błędzie wracamy do poprzedniego stanu
    onMutate: async (on) => {
      await qc.cancelQueries({ queryKey: FAVORITES_KEY })
      const prev = qc.getQueryData<string[]>(FAVORITES_KEY) ?? []
      qc.setQueryData<string[]>(FAVORITES_KEY, on ? [carId, ...prev] : prev.filter((id) => id !== carId))
      return { prev }
    },
    onError: (_e, _on, ctx) => ctx && qc.setQueryData(FAVORITES_KEY, ctx.prev),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: FAVORITES_KEY })
      void qc.invalidateQueries({ queryKey: ['favorites'] })
    },
  })

  const label = active ? t('removeFavorite') : t('addFavorite')
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      title={label}
      onClick={(e) => {
        // przycisk leży na karcie-linku — nie otwieramy ogłoszenia
        e.preventDefault()
        e.stopPropagation()
        toggle.mutate(!active)
      }}
      className={cn(
        variant === 'overlay'
          ? 'bg-card/85 hover:bg-card ring-border flex size-8 items-center justify-center rounded-full ring-1 backdrop-blur transition-colors'
          : 'border-border bg-card hover:border-brand/60 inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-sm transition-colors',
        className,
      )}
    >
      <Heart className={cn('size-4 transition-colors', active ? 'fill-rose-500 text-rose-500' : 'text-foreground')} />
      {variant === 'inline' && <span>{label}</span>}
    </button>
  )
}
