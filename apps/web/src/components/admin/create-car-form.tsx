'use client'

import { Loader2, Plus, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import {
  BODY_TYPES,
  CATALOG,
  CITIES,
  COLOR_VALUES,
  FUEL_TYPES,
  TRANSMISSIONS,
  type AdminCarCreate,
} from '@car/shared'
import { createCar } from '@/actions/admin'
import { useLanguage } from '@/components/language-provider'
import { translateCarTerm } from '@/lib/i18n'
import type { TranslationKey } from '@/lib/i18n'

/** Ręczne dodanie ogłoszenia przez administratora (zdjęcie dobierane automatycznie). */
export function CreateCarForm() {
  const { t, locale } = useLanguage()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [brand, setBrand] = useState('volkswagen')

  if (!open)
    return (
      <button className="admin-btn" onClick={() => setOpen(true)}>
        <Plus className="size-3.5" /> {t('addListing')}
      </button>
    )

  const submit = (form: FormData) => {
    const n = (k: string) => Number(form.get(k))
    const s = (k: string) => String(form.get(k) ?? '').trim()
    const body: AdminCarCreate = {
      brand: s('brand'),
      model: s('model'),
      generation: s('generation') || undefined,
      version: s('version') || undefined,
      year: n('year'),
      price_zl: n('price_zl'),
      mileage_km: n('mileage_km'),
      fuel_type: s('fuel_type') as AdminCarCreate['fuel_type'],
      body_type: s('body_type') as AdminCarCreate['body_type'],
      transmission: s('transmission') as AdminCarCreate['transmission'],
      color: s('color') as AdminCarCreate['color'],
      horsepower: n('horsepower'),
      engine_volume_cm3: n('engine_volume_cm3'),
      city: s('city'),
      description: s('description') || undefined,
    }
    start(async () => {
      const res = await createCar(body)
      if (!res.ok) return setError(t('actionFailed', { error: res.error }))
      setOpen(false)
      setError(null)
      router.push(`/admin?tab=cars&q=${res.data?.carId ?? ''}`)
      router.refresh()
    })
  }

  const field = (label: TranslationKey, el: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-xs">
      <span className="text-muted-foreground">{t(label)}</span>
      {el}
    </label>
  )
  const models = Object.keys(CATALOG[brand]?.models ?? {})

  return (
    <form action={submit} className="border-border bg-card/60 mb-4 rounded-lg border p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">{t('addListing')}</p>
        <button type="button" className="admin-btn" onClick={() => setOpen(false)} aria-label={t('cancel')}>
          <X className="size-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {field('fieldBrand',
          <select name="brand" className="admin-input" value={brand} onChange={(e) => setBrand(e.target.value)}>
            {Object.entries(CATALOG).map(([k, b]) => <option key={k} value={k}>{b.label}</option>)}
          </select>)}
        {field('fieldModel',
          <select name="model" className="admin-input" key={brand}>
            {models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>)}
        {field('fieldGeneration', <input name="generation" className="admin-input" placeholder="VII" />)}
        {field('fieldVersion', <input name="version" className="admin-input" placeholder="1.6 TDI" />)}
        {field('fieldYear', <input name="year" type="number" required defaultValue={2018} min={1980} className="admin-input" />)}
        {field('fieldPrice', <input name="price_zl" type="number" required defaultValue={45000} min={500} className="admin-input" />)}
        {field('fieldMileage', <input name="mileage_km" type="number" required defaultValue={120000} min={0} className="admin-input" />)}
        {field('fieldCity',
          <select name="city" className="admin-input">{CITIES.map((c) => <option key={c}>{c}</option>)}</select>)}
        {field('fieldFuel',
          <select name="fuel_type" className="admin-input">
            {FUEL_TYPES.map((f) => <option key={f} value={f}>{translateCarTerm(locale, f)}</option>)}
          </select>)}
        {field('fieldBody',
          <select name="body_type" className="admin-input">
            {BODY_TYPES.map((b) => <option key={b} value={b}>{translateCarTerm(locale, b)}</option>)}
          </select>)}
        {field('fieldGearbox',
          <select name="transmission" className="admin-input">
            {TRANSMISSIONS.map((g) => <option key={g} value={g}>{translateCarTerm(locale, g)}</option>)}
          </select>)}
        {field('fieldColor',
          <select name="color" className="admin-input">
            {COLOR_VALUES.map((c) => <option key={c} value={c}>{translateCarTerm(locale, c)}</option>)}
          </select>)}
        {field('fieldHp', <input name="horsepower" type="number" required defaultValue={115} min={20} className="admin-input" />)}
        {field('fieldCm3', <input name="engine_volume_cm3" type="number" required defaultValue={1598} min={0} className="admin-input" />)}
      </div>
      <div className="mt-3">
        {field('fieldDescription', <textarea name="description" rows={2} className="admin-input h-auto py-1.5" />)}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="submit" className="admin-btn bg-brand/15 ring-brand/40" disabled={pending}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
          {t('addListing')}
        </button>
        {error && <span className="text-destructive text-xs">{error}</span>}
      </div>
    </form>
  )
}
