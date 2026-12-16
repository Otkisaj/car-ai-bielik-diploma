import { BODY_TYPES, BRAND_VALUES, CATALOG, COLOR_VALUES, FUEL_TYPES, type Car, type CarSearchParams } from '@car/shared'
import { translateCarTerm, type Locale } from '@/lib/i18n'

const ALL_BRANDS = [...new Set(BRAND_VALUES)]
const EXTRA_BRAND_LABELS: Record<string, string> = {
  citroen: 'Citroën',
  iveco: 'Iveco',
  nissan: 'Nissan',
  man: 'MAN',
}
const brandLabel = (b: string) => CATALOG[b]?.label ?? EXTRA_BRAND_LABELS[b] ?? (b ? b[0].toUpperCase() + b.slice(1) : b)

function pushListOrExclusion(
  chips: string[],
  selected: readonly string[] | null | undefined,
  all: readonly string[],
  label: (v: string) => string,
  locale: Locale,
) {
  if (!selected?.length) return
  const uniq = [...new Set(selected)]
  const missing = all.filter((v) => !uniq.includes(v))
  // Когда пользователь сказал «не красный» или «без дизеля», показываем короткое «кроме: красный»
  // вместо перечисления 12 остальных цветов или 21 марки.
  if (missing.length > 0 && missing.length <= 2 && uniq.length >= all.length - 2 && all.length >= 4) {
    const prefix = locale === 'ru' ? 'кроме' : locale === 'pl' ? 'bez' : 'not'
    chips.push(`${prefix}: ${missing.map(label).join(', ')}`)
    return
  }
  uniq.forEach((v) => chips.push(label(v)))
}

export const formatPrice = (zl: number) => `${zl.toLocaleString('pl-PL')} zł`
export const formatKm = (km: number) => `${km.toLocaleString('pl-PL')} km`

export function carSpecs(car: Car, locale: Locale): string[] {
  return [
    String(car.year),
    formatKm(car.mileage_km),
    translateCarTerm(locale, car.fuel_type),
    car.transmission ? translateCarTerm(locale, car.transmission) : null,
  ].filter((x): x is string => Boolean(x))
}

/** 2998 cm³ → «3.0 l» */
export const formatEngine = (cm3: number) => `${(cm3 / 1000).toFixed(1)} l`

/** Чип объёма: точное значение «3.0 l» хранится как 2950–3049, показываем его одним числом. */
function engineChip(min?: number | null, max?: number | null): string {
  if (min != null && max != null) {
    const middle = Math.round((min + max) / 2)
    return max - min < 100 ? formatEngine(middle) : `${formatEngine(min + 50)} – ${formatEngine(max - 49)}`
  }
  return min != null ? `≥ ${formatEngine(min + 50)}` : `≤ ${formatEngine(max! - 49)}`
}

// листинг на нашем «сервисе»: старые записи хранили внешний URL — всегда ведём на свою страницу
export const listingHref = (car: Car) => `/listing/${encodeURIComponent(car.carId)}`

/** Человекочитаемые чипы применённых фильтров ("BMW", "≤ 50 000 zł", "diesel"…). */
export function filterChips(p: CarSearchParams | null | undefined, locale: Locale): string[] {
  if (!p) return []
  const chips: string[] = []
  pushListOrExclusion(chips, p.brands, ALL_BRANDS, brandLabel, locale)
  if (p.model) chips.push(p.model)
  if (p.priceMin != null || p.priceMax != null)
    chips.push(
      p.priceMin != null && p.priceMax != null
        ? `${formatPrice(p.priceMin)} – ${formatPrice(p.priceMax)}`
        : p.priceMax != null
          ? `≤ ${formatPrice(p.priceMax)}`
          : `≥ ${formatPrice(p.priceMin!)}`,
    )
  if (p.yearMin != null || p.yearMax != null)
    chips.push(`${p.yearMin ?? '…'}–${p.yearMax ?? '…'}`)
  if (p.mileageMin != null && p.mileageMax != null) chips.push(`${formatKm(p.mileageMin)} – ${formatKm(p.mileageMax)}`)
  else if (p.mileageMax != null) chips.push(`≤ ${formatKm(p.mileageMax)}`)
  else if (p.mileageMin != null) chips.push(`≥ ${formatKm(p.mileageMin)}`)
  if (p.horsepowerMin != null && p.horsepowerMax != null) chips.push(`${p.horsepowerMin} – ${p.horsepowerMax} HP`)
  else if (p.horsepowerMin != null) chips.push(`≥ ${p.horsepowerMin} HP`)
  else if (p.horsepowerMax != null) chips.push(`≤ ${p.horsepowerMax} HP`)
  if (p.engineMin != null || p.engineMax != null) chips.push(engineChip(p.engineMin, p.engineMax))
  pushListOrExclusion(chips, p.fuelTypes, FUEL_TYPES, (f) => translateCarTerm(locale, f), locale)
  pushListOrExclusion(chips, p.bodyTypes, BODY_TYPES, (b) => translateCarTerm(locale, b), locale)
  if (p.transmission) chips.push(translateCarTerm(locale, p.transmission))
  pushListOrExclusion(chips, p.colors, COLOR_VALUES, (c) => translateCarTerm(locale, c), locale)
  if (p.city) chips.push(p.city)
  if (p.sort === 'horsepower_desc') chips.push(locale === 'ru' ? 'сначала мощные' : locale === 'pl' ? 'najmocniejsze najpierw' : 'most powerful first')
  if (p.priceDropped) {
    chips.push(locale === 'ru' ? 'цена снижена' : locale === 'pl' ? 'obniżona cena' : 'price dropped')
  }
  if (p.priceRating) {
    const ratingLabels = {
      good: { ru: 'хорошая цена', pl: 'dobra cena', en: 'good price' },
      fair: { ru: 'справедливая цена', pl: 'uczciwa cena', en: 'fair price' },
      high: { ru: 'выше рынка', pl: 'powyżej rynku', en: 'above market' },
    } as const
    chips.push(ratingLabels[p.priceRating][locale])
  }
  return chips
}
