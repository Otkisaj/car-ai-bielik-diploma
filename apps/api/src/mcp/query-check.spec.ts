import { readFileSync } from 'fs'
import path from 'path'
import { applyQueryRules, caseErrors, earlierText, readTextFacts, type CarSearchParams, type EvalCase } from '@car/shared'

/**
 * Прогоняем набор проверочных запросов (eval/queries.json) через правила MCP — без модели и БД.
 *
 * badGuess — типичная ошибка модели (кабриолет для семьи из семи, пробег в поле цены…).
 * Проверяем, что после правил ошибки нет. Если badGuess не задан — правила работают
 * с пустыми параметрами, и проверяем то, что они сами должны найти в тексте.
 */
const cases: EvalCase[] = JSON.parse(readFileSync(path.resolve(__dirname, '../../../../eval/queries.json'), 'utf8'))

// поля, которые правила умеют находить сами (тип топлива и коробку оставляем модели)
const RULE_FIELDS = ['brands', 'model', 'colors', 'city', 'bodyTypes', 'priceMin', 'priceMax', 'mileageMax', 'yearMin', 'yearMax', 'horsepowerMin']

describe('правила MCP на проверочном наборе', () => {
  it('в наборе 30–50 запросов на трёх языках', () => {
    expect(cases.length).toBeGreaterThanOrEqual(30)
    expect(cases.length).toBeLessThanOrEqual(50)
    expect(new Set(cases.map((c) => c.lang))).toEqual(new Set(['ru', 'pl', 'en']))
  })

  for (const c of cases) {
    it(`${c.id}: ${c.prompt}`, () => {
      // в уточнении модель обычно переносит прошлые фильтры — без badGuess берём правильный ответ
      // и проверяем, что правила его не испортили
      const modelParams = c.badGuess ?? (c.history ? (c.expect as CarSearchParams) : {})
      const checked = applyQueryRules(modelParams, c.prompt, { earlier: earlierText(c) })
      expect(caseErrors(c, checked.params, RULE_FIELDS)).toEqual([])
      expect([...checked.limits].sort()).toEqual([...(c.limits ?? [])].sort())
      expect(checked.missingBrands).toEqual(c.missing ?? [])
    })
  }
})

describe('уточнения после первого поиска', () => {
  const earlier = 'Ищу Шкоду Октавию до 60 тысяч'

  it('не стирают прошлые фильтры, если в новом сообщении их нет', () => {
    const before = { brands: ['skoda'], model: 'octavia', priceMax: 60000 }
    const { params } = applyQueryRules({ ...before, transmission: 'Automatic' }, 'А теперь только с автоматом', { earlier })
    expect(params).toMatchObject({ ...before, transmission: 'Automatic' })
  })

  it('новый бюджет заменяет старый', () => {
    const { params } = applyQueryRules({ brands: ['bmw'], model: 'x5', priceMax: 120000 }, 'A tańsze, do 90 tysięcy?', { earlier: 'BMW X5 do 120 tys. zł' })
    expect(params.priceMax).toBe(90000)
  })

  it('убирает выдуманный пробег из уточнения, но сохраняет прошлый бюджет', () => {
    const { params } = applyQueryRules(
      { brands: ['toyota'], priceMax: 40000, mileageMax: 100000 },
      'А теперь только дизель',
      { earlier: 'Ищу Toyota до 40000 злотых' },
    )
    expect(params.priceMax).toBe(40000)
    expect(params.mileageMax).toBeNull()
    expect(params.fuelTypes).toEqual(['diesel'])
  })

  it('восстанавливает прошлый бюджет, если модель опустила его в уточнении', () => {
    const { params } = applyQueryRules({ brands: ['toyota'], fuelTypes: ['diesel'] }, 'А теперь только дизель', {
      earlier: 'Ищу Toyota до 40000 злотых',
    })
    expect(params.brands).toEqual(['toyota'])
    expect(params.priceMax).toBe(40000)
    expect(params.fuelTypes).toEqual(['diesel'])
  })

  it('удаляет прошлый бюджет по прямой просьбе пользователя', () => {
    const { params } = applyQueryRules({ brands: ['toyota'], priceMax: 40000 }, 'Убери ограничение по цене', {
      earlier: 'Ищу Toyota до 40000 злотых',
    })
    expect(params.brands).toEqual(['toyota'])
    expect(params.priceMax).toBeNull()
  })

  it('город, которого не было ни в одном сообщении, убирается и в уточнении', () => {
    const { params } = applyQueryRules({ brands: ['skoda'], city: 'Kraków' }, 'А подешевле?', { earlier })
    expect(params.city).toBeNull()
  })
})

it('не принимает название марки за модель автомобиля', () => {
  const { params } = applyQueryRules({ model: 'BMW' }, 'Jaka jest średnia cena BMW w Warszawie?')
  expect(params.brands).toEqual(['bmw'])
  expect(params.model).toBeNull()
  expect(params.city).toBe('Warszawa')
})

describe('кузов', () => {
  it('«BMW для семьи» — не только минивэн, а все семейные кузова', () => {
    const { params, changes } = applyQueryRules({ brands: ['bmw'], bodyTypes: ['minivan'] }, 'Нужна BMW для семьи')
    expect(params.bodyTypes).toEqual(['kombi', 'suv', 'minivan'])
    expect(changes[0].rule).toMatch(/семьи/)
  })

  it('кузов, названный словом, важнее догадки модели', () => {
    expect(applyQueryRules({ bodyTypes: ['suv'] }, 'Универсал для семьи').params.bodyTypes).toEqual(['kombi'])
  })

  it('кузов, который никто не называл, убирается', () => {
    expect(applyQueryRules({ bodyTypes: ['coupe'] }, 'Toyota do 40 tysięcy').params.bodyTypes).toBeNull()
  })

  it('на «давай» остаётся кузов, который предложил ассистент', () => {
    const earlier = 'Audi do 60 tys.\nZnalazłem 40 aut. Pokazać tylko kombi?'
    expect(applyQueryRules({ brands: ['audi'], bodyTypes: ['kombi'] }, 'tak', { earlier }).params.bodyTypes).toEqual(['kombi'])
  })

  it('на «давай» добавляет предложенный кузов, если модель его пропустила', () => {
    const earlier = 'Ищу Toyota до 40000 злотых\nПоказать только универсалы?'
    const { params } = applyQueryRules({ brands: ['toyota'], priceMax: 40000 }, 'давай', { earlier })
    expect(params.bodyTypes).toEqual(['kombi'])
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

  it('английское cars не превращается в Opel Corsa', () => {
    expect(readTextFacts('Show me automatic Toyota cars under 40000 zł').brands).toEqual(['toyota'])
    expect(readTextFacts('Show me automatic Toyota cars under 40000 zł').models).toEqual([])
  })
})
