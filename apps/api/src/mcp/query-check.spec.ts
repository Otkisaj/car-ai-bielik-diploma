import { readFileSync } from 'fs'
import path from 'path'
import { applyQueryRules, caseErrors, readTextFacts, type EvalCase } from '@car/shared'

/**
 * Прогоняем набор проверочных запросов (eval/queries.json) через правила MCP — без модели и БД.
 *
 * badGuess — типичная ошибка модели (кабриолет для семьи из семи, пробег в поле цены…).
 * Проверяем, что после правил ошибки нет. Если badGuess не задан — правила работают
 * с пустыми параметрами, и проверяем то, что они сами должны найти в тексте.
 */
const cases: EvalCase[] = JSON.parse(readFileSync(path.resolve(__dirname, '../../../../eval/queries.json'), 'utf8'))

// поля, которые правила умеют находить сами (тип топлива и коробку оставляем модели)
const RULE_FIELDS = ['brands', 'model', 'colors', 'city', 'priceMin', 'priceMax', 'mileageMax', 'yearMin', 'yearMax', 'horsepowerMin']

describe('правила MCP на проверочном наборе', () => {
  it('в наборе 30–50 запросов на трёх языках', () => {
    expect(cases.length).toBeGreaterThanOrEqual(30)
    expect(cases.length).toBeLessThanOrEqual(50)
    expect(new Set(cases.map((c) => c.lang))).toEqual(new Set(['ru', 'pl', 'en']))
  })

  for (const c of cases.filter((x) => !x.history)) {
    it(`${c.id}: ${c.prompt}`, () => {
      const checked = applyQueryRules(c.badGuess ?? {}, c.prompt, { firstTurn: true })
      const seats = readTextFacts(c.prompt).seats ?? 0
      const fields = seats > 5 ? [...RULE_FIELDS, 'bodyTypes'] : RULE_FIELDS
      expect(caseErrors(c, checked.params, fields)).toEqual([])
      expect([...checked.limits].sort()).toEqual([...(c.limits ?? [])].sort())
      expect(checked.missingBrands).toEqual(c.missing ?? [])
    })
  }
})

describe('уточнения после первого поиска', () => {
  it('не стирают прошлые фильтры, если в новом сообщении их нет', () => {
    const before = { brands: ['skoda'], model: 'octavia', priceMax: 60000 }
    const { params } = applyQueryRules({ ...before, transmission: 'Automatic' }, 'А теперь только с автоматом', { firstTurn: false })
    expect(params).toMatchObject({ ...before, transmission: 'Automatic' })
  })

  it('новый бюджет заменяет старый', () => {
    const { params } = applyQueryRules({ brands: ['bmw'], model: 'x5', priceMax: 120000 }, 'A tańsze, do 90 tysięcy?', { firstTurn: false })
    expect(params.priceMax).toBe(90000)
  })
})

describe('сленг и опечатки', () => {
  it.each([
    ['бэха', 'bmw'], ['мерс', 'mercedes-benz'], ['шкода', 'skoda'], ['тойоту', 'toyota'],
    ['фольц', 'volkswagen'], ['toyta', 'toyota'], ['Wolswagen', 'volkswagen'], ['хюндай', 'hyundai'],
  ])('%s → %s', (word, brand) => {
    expect(readTextFacts(word).brands).toContain(brand)
  })

  it('без нормализации сленг не распознаётся (для сравнения)', () => {
    expect(readTextFacts('бэха трешка', false).brands).toEqual([])
    expect(readTextFacts('бэха трешка').models).toEqual(['bmw/seria 3'])
  })

  it('похожие коды моделей не путаются', () => {
    expect(readTextFacts('Volvo XC60').models).toEqual(['volvo/xc60'])
    expect(readTextFacts('Tesla Model 3').models).toEqual(['tesla/model 3'])
  })

  it('обычные слова не превращаются в марки', () => {
    for (const text of ['Хочу красивую модель, можно серую', 'A car to drive to the audit office', 'Нужна машина для поездок на дачу', 'Car for a man who likes driving']) {
      expect(readTextFacts(text).brands).toEqual([])
    }
  })
})
