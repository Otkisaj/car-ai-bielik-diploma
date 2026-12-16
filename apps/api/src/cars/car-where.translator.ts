import { CarWhere } from '@car/shared'

// Whitelist полей — он же защита от SQL-инъекций: ключ не из мапы игнорируется.
export const FIELD_TO_COLUMN: Record<string, string> = {
  id: 'id',
  carId: 'car_id',
  link: 'link',
  name: 'name',
  price_zl: 'price_zl',
  year: 'year',
  color: 'color',
  horsepower: 'horsepower',
  engine_volume_cm3: 'engine_volume_cm3',
  mileage_km: 'mileage_km',
  brand: 'brand',
  model: 'model',
  description: 'description',
  fuel_type: 'fuel_type',
  doors: 'doors',
  body_type: 'body_type',
  transmission: 'transmission',
  city: 'city',
}

// поля, по которым можно только сортировать (в CarWhere их нет)
const SORT_ONLY: Record<string, string> = { published_at: 'published_at' }
// image не входит в CarWhere (по нему не фильтруют), поэтому в whitelist его нет.

export interface SqlFragment {
  sql: string
  params: unknown[]
}

// Рыночная медиана похожих активных авто (та же марка/модель, год ±1, минимум 3 объявления) —
// та же формула, что считает значки «Dobra cena / Uczciwa cena / Powyżej rynku» (≤ 0.9 / < 1.12 / ≥ 1.12).
const MARKET_MEDIAN_SQL =
  '(SELECT CASE WHEN COUNT(*) >= 3 ' +
  'THEN ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY m.price_zl))::int END ' +
  'FROM cars m WHERE m.is_active AND m.brand = cars.brand AND m.model = cars.model ' +
  'AND m.year BETWEEN cars.year - 1 AND cars.year + 1)'

// Рекурсивно строит параметризованный WHERE. `start` — стартовый номер плейсхолдера ($n),
// протягивается в под-выражения and/or, чтобы нумерация была глобально непрерывной.
export function buildWhere(where: CarWhere, start = 1): SqlFragment {
  const clauses: string[] = []
  const params: unknown[] = []
  let i = start

  const push = (sql: string, value: unknown) => {
    clauses.push(sql)
    params.push(value)
    i += 1
  }

  for (const [field, ops] of Object.entries(where)) {
    if (field === 'and' || field === 'or') continue
    if (field === 'price_dropped') {
      if (ops && typeof ops === 'object' && 'equals' in ops) {
        const val = (ops as { equals?: boolean }).equals
        if (val === true) clauses.push('previous_price_zl IS NOT NULL AND price_zl < previous_price_zl')
        else if (val === false) clauses.push('(previous_price_zl IS NULL OR price_zl >= previous_price_zl)')
      }
      continue
    }
    if (field === 'price_rating') {
      if (ops && typeof ops === 'object' && 'equals' in ops) {
        const val = (ops as { equals?: string }).equals
        const ratio = `(price_zl::double precision / NULLIF(${MARKET_MEDIAN_SQL}, 0))`
        if (val === 'good') clauses.push(`${ratio} <= 0.9`)
        else if (val === 'high') clauses.push(`${ratio} >= 1.12`)
        else if (val === 'fair') clauses.push(`${ratio} > 0.9 AND ${ratio} < 1.12`)
      }
      continue
    }
    const col = FIELD_TO_COLUMN[field]
    if (!col || !ops || typeof ops !== 'object') continue

    for (const [op, val] of Object.entries(ops as Record<string, unknown>)) {
      if (val === undefined) continue
      switch (op) {
        case 'equals':
          push(`${col} = $${i}`, val)
          break
        case 'not_equals':
          push(`${col} <> $${i}`, val)
          break
        case 'greater_than':
          push(`${col} > $${i}`, val)
          break
        case 'greater_than_or_equal':
          push(`${col} >= $${i}`, val)
          break
        case 'less_than':
          push(`${col} < $${i}`, val)
          break
        case 'less_than_or_equal':
          push(`${col} <= $${i}`, val)
          break
        case 'like':
        case 'contains':
          push(`${col} ILIKE '%' || $${i} || '%'`, val)
          break
        case 'in':
          push(`${col} = ANY($${i})`, val)
          break
        case 'not_in':
          push(`${col} <> ALL($${i})`, val)
          break
        case 'exists':
          clauses.push(val ? `${col} IS NOT NULL` : `${col} IS NULL`)
          break
      }
    }
  }

  for (const key of ['and', 'or'] as const) {
    const arr = where[key]
    if (!arr || !arr.length) continue
    const parts: string[] = []
    for (const sub of arr) {
      const frag = buildWhere(sub, i)
      i += frag.params.length
      params.push(...frag.params)
      parts.push(`(${frag.sql})`)
    }
    clauses.push(`(${parts.join(key === 'and' ? ' AND ' : ' OR ')})`)
  }

  return { sql: clauses.length ? clauses.join(' AND ') : 'TRUE', params }
}

// Payload-style sort: 'field' (asc) / '-field' (desc). Поле через whitelist, дефолт id ASC.
export function parseSort(sort?: string): string {
  if (!sort) return 'id ASC'
  const desc = sort.startsWith('-')
  const key = desc ? sort.slice(1) : sort
  const col = FIELD_TO_COLUMN[key] ?? SORT_ONLY[key]
  if (!col) return 'id ASC'
  // id вторым ключом — стабильный порядок при одинаковых значениях (важно для пагинации)
  return `${col} ${desc ? 'DESC' : 'ASC'}, id ASC`
}
