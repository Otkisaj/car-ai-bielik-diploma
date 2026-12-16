import { decideTool, dialogContext, readTextFacts, toCarWhere } from '@car/shared'
import { checkParams } from './check-params'
import { buildWhere } from '../cars/car-where.translator'

/**
 * Объём двигателя: «оставь только 3.0 бензин» раньше оставлял просто бензин,
 * а «3.0» молча терялся. Проверяем разбор, диалог, параметры MCP и SQL.
 */
describe('разбор объёма двигателя', () => {
  it.each([
    ['оставь только 3.0 бензин', { min: 2950, max: 3049 }],
    ['BMW 2.0 diesel', { min: 1950, max: 2049 }],
    ['golf 1.4 tsi do 30 tys', { min: 1350, max: 1449 }],
    ['двигатель 3 литра', { min: 2950, max: 3049 }],
    ['2-литровый дизель', { min: 1950, max: 2049 }],
    ['silnik 2,0', { min: 1950, max: 2049 }],
    ['1998 cm3', { min: 1948, max: 2047 }],
    ['до 1.6', { min: null, max: 1649 }],
    ['powyżej 2.0', { min: 1950, max: null }],
    ['under 2 litres', { min: null, max: 2049 }],
  ])('%s', (text, engine) => {
    expect(readTextFacts(text).engine).toEqual(engine)
  })

  it.each(['до 2.5 тыс', 'auto do 45,5 tys zł', '150 л.с.', 'do 5 lat', 'golf 7.5', 'пробег 1.5 km'])(
    '%s — это не объём двигателя',
    (text) => {
      expect(readTextFacts(text).engine).toBeNull()
    },
  )

  it('цена рядом с объёмом не теряется', () => {
    const f = readTextFacts('golf 1.4 tsi do 30 tys')
    expect(f.numbers).toEqual([{ field: 'price', value: 30000, bound: 'max' }])
  })
})

describe('«оставь только 3.0 бензин» после поиска', () => {
  const after = (reply: string, previous: object) => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'BMW седан до 80 тысяч' }] },
      { role: 'assistant', parts: [
        { type: 'tool-searchCars', state: 'output-available', output: { totalDocs: 500, appliedParams: previous } },
        { type: 'text', text: 'Нашёл 500 объявлений.' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: reply }] },
    ])
    // Bielik обычно присылает только топливо — объём должны добавить правила
    return { ctx, checked: checkParams({ fuelTypes: ['benzyna'], userText: ctx.userText, earlier: ctx.earlier, previous: ctx.previous }) }
  }
  const previous = { brands: ['bmw'], bodyTypes: ['sedan'], priceMax: 80000 }

  it('прошлые фильтры остаются, добавляются бензин и объём 3.0, SQL ограничивает engine_volume_cm3', () => {
    const { ctx, checked } = after('оставь только 3.0 бензин', previous)
    expect(decideTool(ctx.userText, 'none', { hasSearch: true })).toBe('searchCars')
    expect(checked.params).toMatchObject({
      brands: ['bmw'], bodyTypes: ['sedan'], priceMax: 80000,
      fuelTypes: ['benzyna'], engineMin: 2950, engineMax: 3049,
    })
    const sql = buildWhere(toCarWhere(checked.params))
    expect(sql.sql).toMatch(/engine_volume_cm3 >= \$\d+/)
    expect(sql.sql).toMatch(/engine_volume_cm3 <= \$\d+/)
    expect(sql.params).toEqual(expect.arrayContaining([2950, 3049]))
  })

  it('объём держится в следующих репликах и снимается по просьбе', () => {
    const withEngine = { ...previous, fuelTypes: ['benzyna'], engineMin: 2950, engineMax: 3049 }
    expect(after('а подешевле?', withEngine).checked.params).toMatchObject({ engineMin: 2950, engineMax: 3049 })
    const removed = after('убери объём двигателя', withEngine).checked.params
    expect(removed.engineMin ?? null).toBeNull()
    expect(removed.engineMax ?? null).toBeNull()
  })
})
