import { applyQueryRules, readTextFacts, toCarWhere } from '@car/shared'
import { buildWhere } from '../cars/car-where.translator'

/** Снятые ограничения: пробег «от», возраст машины в годах, «business class», «klasa a / klasa c». */
const params = (text: string, previous = {}) => applyQueryRules({}, text, { previous }).params
const thisYear = new Date().getFullYear()

describe('пробег «от» и диапазон пробега', () => {
  it.each([
    ['пробег от 50 тыс км', 50000, null],
    ['mileage over 100k km', 100000, null],
    ['przebieg od 50 do 90 tys km', 50000, 90000],
    ['BMW do 40 tys, przebieg do 150 tys km', null, 150000],
  ])('%s', (text, min, max) => {
    const p = params(text)
    expect(p.mileageMin ?? null).toBe(min)
    expect(p.mileageMax ?? null).toBe(max)
  })

  it('SQL ограничивает пробег с двух сторон', () => {
    const sql = buildWhere(toCarWhere(params('przebieg od 50 do 90 tys km')))
    expect(sql.sql).toMatch(/mileage_km >= \$\d+/)
    expect(sql.sql).toMatch(/mileage_km <= \$\d+/)
    expect(sql.params).toEqual(expect.arrayContaining([50000, 90000]))
  })

  it('новый «до 100 тыс» снимает старый «от 150 тыс», который ему противоречит', () => {
    const p = params('а пробег до 100 тыс?', { mileageMin: 150000, brands: ['bmw'] })
    expect(p.mileageMin ?? null).toBeNull()
    expect(p.mileageMax).toBe(100000)
  })
})

describe('возраст машины → годы выпуска', () => {
  it.each(['od 3 do 5 lat', 'auto 3-5 letnie', 'машина от 3 до 5 лет'])('%s', (text) => {
    expect(params(text)).toMatchObject({ yearMin: thisYear - 5, yearMax: thisYear - 3 })
  })
})

describe('модели и «класс»', () => {
  it.each(['business class', 'klasa biznes', 'бизнес-класс'])('%s — не Mercedes', (text) => {
    expect(readTextFacts(text).brands).toEqual([])
  })

  it.each([
    ['mercedes klasa c', ['mercedes-benz/klasa c']],
    ['mercedes klasa a', ['mercedes-benz/klasa a']],
    ['мерс ц класс', ['mercedes-benz/klasa c']],
    ['mercedes c-class', ['mercedes-benz/klasa c']],
  ])('%s → только %j', (text, models) => {
    expect(readTextFacts(text).models).toEqual(models)
  })
})
