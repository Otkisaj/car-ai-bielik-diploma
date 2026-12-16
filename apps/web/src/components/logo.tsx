import { Car } from 'lucide-react'
import { cn } from '@/lib/utils'

type LogoSize = 'sm' | 'md' | 'lg'

const sizes: Record<
  LogoSize,
  { badge: string; icon: string; text: string; gap: string }
> = {
  sm: { badge: 'size-7 rounded-lg', icon: 'size-4', text: 'text-base', gap: 'gap-2' },
  md: { badge: 'size-9 rounded-lg', icon: 'size-5', text: 'text-xl', gap: 'gap-2.5' },
  lg: { badge: 'size-12 rounded-xl', icon: 'size-6', text: 'text-2xl', gap: 'gap-3' },
}

// Бренд-знак CarSearch: иконка-бейдж + вордмарк Car + акцентная часть Search.
export function Logo({
  size = 'md',
  withWordmark = true,
  className,
}: {
  size?: LogoSize
  withWordmark?: boolean
  className?: string
}) {
  const s = sizes[size]
  return (
    <div className={cn('flex items-center', s.gap, className)}>
      <div
        className={cn(
          'bg-brand/12 text-brand ring-brand/25 flex items-center justify-center ring-1 ring-inset',
          s.badge,
        )}
      >
        <Car className={s.icon} />
      </div>
      {withWordmark && (
        <span className={cn('font-semibold tracking-tight', s.text)}>
          Car<span className="text-brand">Search</span>
        </span>
      )}
    </div>
  )
}
