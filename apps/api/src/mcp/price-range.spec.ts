import {
  FAMILY_BODIES,
  applyQueryRules,
  decideTool,
  dialogContext,
  rangeNeedsClarification,
  readTextFacts,
  toCarWhere,
  type CarSearchParams,
} from '@car/shared'
import { checkParams } from './check-params'
import { buildWhere } from '../cars/car-where.translator'

/**
 * Диапазон цены: «pomiędzy 50 a 90 koła» раньше давал «не понял», «pomiędzy 50 a 90 tys» — только priceMax.
 * Проверяем всю цепочку: разбор фразы → состояние диалога → параметры MCP → SQL.
 */
const RANGE_50_90 = [
  'pomiędzy 50 a 90 koła',
  'pomiędzy 50 a 90 kola',
  'pomiędzy 50 a 90 tys',
  'między 50 a 90 tys',
  'między 50 a 90 tys zł',
  'od 50 do 90 tys',
  '50–90 tys zł',
  '50-90 tys',
  'pomiędzy 50 000 a 90 000 zł',
  'od 50 000 do 90 000 zł',
  'od 50 do 90 000 zł',
  'между 50 и 90 тысяч',
  'от 50 до 90 тыс',
  'between 50 and 90k',
  'between 50k and 90k',
  'between 50 and 90 thousand',
]

const priceOf = (text: string) =>
  readTextFacts(text).numbers.filter((n) => n.field === 'price').map(({ value, bound }) => ({ value, bound }))

describe('разбор диапазона цены', () => {
  it.each(RANGE_50_90)('%s → priceMin 50000, priceMax 90000', (text) => {
    expect(priceOf(text)).toEqual([
      { value: 50000, bound: 'min' },
      { value: 90000, bound: 'max' },
    ])
    expect(applyQueryRules({}, text).params).toMatchObject({ priceMin: 50000, priceMax: 90000 })
  })

  it('обратный порядок чисел всё равно даёт min ≤ max', () => {
    expect(applyQueryRules({}, 'pomiędzy 90 a 50 tys').params).toMatchObject({ priceMin: 50000, priceMax: 90000 })
  })

  it('«koła» без числового диапазона — не цена', () => {
    expect(readTextFacts('auto na 4 koła').numbers).toEqual([])
    expect(readTextFacts('nowe koła zimowe').numbers).toEqual([])
    expect(applyQueryRules({}, 'auto na 4 koła').params.priceMax ?? null).toBeNull()
  })

  it('диапазон пробега не превращается в цену', () => {
    for (const text of ['Toyota z przebiegiem od 50 do 90 tys km', 'пробег от 50 до 90 тыс км', 'mileage between 50 and 90 thousand km']) {
      const p = applyQueryRules({}, text).params
      expect(p.priceMin ?? null).toBeNull()
      expect(p.priceMax ?? null).toBeNull()
      expect(p.mileageMax).toBe(90000)
    }
  })

  it('диапазон лет не превращается в цену', () => {
    for (const text of ['Skoda od 2015 do 2018 roku', 'pomiędzy 2015 a 2018', 'между 2015 и 2018 годом', 'BMW 2017-2021 года']) {
      const p = applyQueryRules({}, text).params
      expect(p.priceMin ?? null).toBeNull()
      expect(p.priceMax ?? null).toBeNull()
      expect(p.yearMin).toBeLessThan(p.yearMax!)
    }
  })

  it('«od 2018 do 60 tys zł» — год от 2018 и бюджет до 60 тысяч, а не один диапазон', () => {
    expect(applyQueryRules({}, 'BMW X5 od 2018 do 60 tys zł').params).toMatchObject({ yearMin: 2018, priceMin: null, priceMax: 60000 })
  })

  it('мощность «od 100 do 150 KM» — диапазон мощности', () => {
    expect(applyQueryRules({}, 'od 100 do 150 KM').params).toMatchObject({ horsepowerMin: 100, horsepowerMax: 150, priceMax: null })
  })

  it('возраст «od 3 do 5 lat» и места «5-7 osób» — не цена', () => {
    expect(applyQueryRules({}, 'od 3 do 5 lat').params.priceMax ?? null).toBeNull()
    expect(priceOf('5-7 osób')).toEqual([])
  })
})

describe('диапазон без единиц: «pomiędzy 50 a 90»', () => {
  it('без прежнего бюджета — один уточняющий вопрос с предполагаемой ценой', () => {
    expect(rangeNeedsClarification('pomiędzy 50 a 90', { bodyTypes: [...FAMILY_BODIES] })).toEqual({ min: 50000, max: 90000 })
    // с единицами вопрос не нужен
    expect(rangeNeedsClarification('pomiędzy 50 a 90 tys', undefined)).toBeNull()
  })

  it('если бюджет уже обсуждали — это тысячи zł', () => {
    const prev: CarSearchParams = { bodyTypes: [...FAMILY_BODIES], priceMax: 120000 }
    expect(rangeNeedsClarification('pomiędzy 50 a 90', prev)).toBeNull()
    expect(applyQueryRules({}, 'pomiędzy 50 a 90', { previous: prev }).params).toMatchObject({ priceMin: 50000, priceMax: 90000 })
  })

  it('ответ «tak» на вопрос о диапазоне применяет обе границы и сохраняет семейные кузова', () => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Szukam auta dla rodziny' }] },
      { role: 'assistant', parts: [
        { type: 'tool-searchCars', state: 'output-available', output: { totalDocs: 3702, appliedParams: { bodyTypes: [...FAMILY_BODIES] } } },
        { type: 'text', text: 'Znaleziono ofert: 3702. Karty aut są poniżej.' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: 'pomiędzy 50 a 90' }] },
      { role: 'assistant', parts: [{ type: 'text', text: 'Chodzi o cenę od 50 000 do 90 000 zł?' }] },
      { role: 'user', parts: [{ type: 'text', text: 'tak' }] },
    ])
    expect(decideTool(ctx.userText, 'none', { hasSearch: true, offer: ctx.offer })).toBe('searchCars')
    const checked = applyQueryRules({}, ctx.userText, ctx)
    expect(checked.params).toMatchObject({ priceMin: 50000, priceMax: 90000 })
    expect([...(checked.params.bodyTypes ?? [])].sort()).toEqual([...FAMILY_BODIES].sort())
  })
})

describe('уточнение после поиска семейных машин', () => {
  const afterFamily = (reply: string, modelParams: CarSearchParams = {}) => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Szukam auta dla rodziny' }] },
      { role: 'assistant', parts: [
        { type: 'tool-searchCars', state: 'output-available', output: { totalDocs: 3702, appliedParams: { bodyTypes: [...FAMILY_BODIES] } } },
        { type: 'text', text: 'Znaleziono ofert: 3702 (kombi, suv, minivan). Karty aut są poniżej.' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: reply }] },
    ])
    return { ctx, checked: checkParams({ ...modelParams, userText: ctx.userText, earlier: ctx.earlier, previous: ctx.previous }) }
  }

  it.each(['pomiędzy 50 a 90 koła', 'pomiędzy 50 a 90 tys', 'między 50 a 90 tys', 'od 50 do 90 tys', '50–90 tys zł'])(
    '%s: кузова сохраняются, цена — диапазон 50–90 тысяч, MCP и SQL применяют обе границы',
    (reply) => {
      // Bielik часто присылает только верхнюю границу — правила должны вернуть нижнюю
      const { ctx, checked } = afterFamily(reply, { priceMax: 90000 })
      expect(decideTool(ctx.userText, 'none', { hasSearch: true })).toBe('searchCars')
      expect(checked.params).toMatchObject({ priceMin: 50000, priceMax: 90000 })
      expect([...(checked.params.bodyTypes ?? [])].sort()).toEqual([...FAMILY_BODIES].sort())

      const sql = buildWhere(toCarWhere(checked.params))
      expect(sql.sql).toMatch(/price_zl >= \$\d+/)
      expect(sql.sql).toMatch(/price_zl <= \$\d+/)
      expect(sql.params).toEqual(expect.arrayContaining([50000, 90000]))
    },
  )
})
