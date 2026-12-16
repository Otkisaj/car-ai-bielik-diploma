'use client'

import { priceRating } from '@car/shared'
import { useLanguage } from '@/components/language-provider'
import { cn } from '@/lib/utils'

/**
 * Компактная шкала положения цены относительно рыночной медианы (ниже — медиана — выше).
 * Пороги точно совпадают с бейджами priceRating (≤ 0.90 good, 0.90..1.12 fair, ≥ 1.12 high).
 */
export function MarketMedianBar({
  price,
  median,
  compact = false,
  className,
}: {
  price: number
  median?: number | null
  compact?: boolean
  className?: string
}) {
  const { t } = useLanguage()
  if (!median || median <= 0) return null

  const ratio = price / median
  const rating = priceRating(price, median)
  // Нормализуем диапазон 0.72..1.28 в 6%..94%, чтобы медиана (1.00) стояла ровно в центре (50%)
  const pct = Math.max(6, Math.min(94, Math.round(((ratio - 0.72) / (1.28 - 0.72)) * 100)))

  return (
    <div className={cn('space-y-1', className)}>
      {!compact && (
        <div className="text-muted-foreground flex justify-between font-mono text-[10px]">
          <span>{t('belowMarketShort')}</span>
          <span>{t('medianShort')}</span>
          <span>{t('aboveMarketShort')}</span>
        </div>
      )}
      <div
        className="bg-border/80 relative h-1.5 w-full rounded-full"
        title={`${Math.round(ratio * 100)}% · ${t('medianShort')}`}
      >
        {/* Зона «справедливой» рыночной цены (0.90..1.12 => ~32%..71%) */}
        <span
          aria-hidden="true"
          className="bg-muted-foreground/22 absolute inset-y-0 left-[32%] right-[29%] rounded-full"
        />
        {/* Метка медианы (1.00) */}
        <span
          aria-hidden="true"
          className="bg-muted-foreground/45 absolute top-0 bottom-0 left-1/2 w-px -translate-x-1/2"
        />
        {/* Положение текущего объявления */}
        <span
          aria-hidden="true"
          className="border-card absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] shadow-xs"
          style={{
            left: `${pct}%`,
            backgroundColor: rating === 'high' ? 'var(--badge-high-fg)' : 'var(--brand)',
          }}
        />
      </div>
    </div>
  )
}
