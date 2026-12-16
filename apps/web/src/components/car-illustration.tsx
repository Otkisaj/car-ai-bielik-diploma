import Image from 'next/image'
import { bodyIllustration, isLocalCarImage } from '@car/shared'
import { cn } from '@/lib/utils'

/**
 * Obraz ogłoszenia: zdjęcie modelu i generacji (`/car-models/…jpg`, wypełnia kadr) albo
 * ilustracja nadwozia w kolorze ogłoszenia (`/car-cards-dark/…png`, przezroczyste tło).
 * Dla starych rekordów bez lokalnego obrazu — ilustracja wyliczona z nadwozia i koloru.
 */
export function CarIllustration({
  image,
  bodyType,
  color,
  model,
  description,
  alt = '',
  className,
  priority,
}: {
  image?: string | null
  bodyType?: string | null
  color?: string | null
  model?: string | null
  description?: string | null
  alt?: string
  className?: string
  priority?: boolean
}) {
  const src = isLocalCarImage(image)
    ? image!
    : bodyIllustration({ body_type: bodyType, color, model, description })
  const isPhoto = src.startsWith('/car-models/')

  return (
    <Image
      src={src}
      alt={alt}
      width={isPhoto ? 764 : 480}
      height={isPhoto ? 508 : 300}
      sizes="(max-width: 640px) 95vw, (max-width: 1024px) 48vw, 380px"
      priority={priority}
      className={cn('h-full w-full', isPhoto ? 'object-cover' : 'object-contain p-2', className)}
    />
  )
}
