import { AGREEMENT, DATA_LIMITS, applyQueryRules, decideTool, readTextFacts, resolveChatIntent } from '@car/shared'

/** Разговорная речь из живых диалогов: числа на сленге, «забей на…», поездки в км. */
describe('разговорные числа', () => {
  it.each([
    ['бюджет тыщ 60 где-то', 60000],
    ['ну а до сорокета что есть?', 40000],
    ['денег немного, тысяч 30', 30000],
    ['coś taniego, max 25 koła', 25000],
    ['до полтоса', 50000],
  ])('%s → priceMax %i', (text, max) => {
    expect(applyQueryRules({}, text).params.priceMax).toBe(max)
  })

  it('«до 150 тыщ пробег» — пробег, а не цена', () => {
    const p = applyQueryRules({}, 'ну давай чтоб до 150 тыщ пробег').params
    expect(p.mileageMax).toBe(150000)
    expect(p.priceMax ?? null).toBeNull()
  })

  it('«80 km do pracy» — расстояние поездок, а не мощность', () => {
    expect(readTextFacts('dojeżdżam codziennie 80 km do pracy').numbers).toEqual([])
    expect(readTextFacts('езжу 60 км в день').numbers).toEqual([])
    // а «115 KM» в описании машины — по-прежнему мощность
    expect(readTextFacts('Golf 115 KM').numbers).toEqual([{ field: 'horsepower', value: 115, bound: 'exact' }])
  })

  it('«4 koła» без цены — не бюджет', () => {
    expect(readTextFacts('auto na 4 koła').numbers).toEqual([])
  })
})

describe('отказ от значения разговорными словами', () => {
  it.each(['nah forget diesel, petrol is fine', 'забей на дизель, бензин норм', 'zapomnij o dieslu, benzyna ok'])('%s', (text) => {
    const p = applyQueryRules({ fuelTypes: ['diesel', 'benzyna'] }, text, { previous: { fuelTypes: ['diesel'], priceMax: 40000 } }).params
    expect(p.fuelTypes).toEqual(['benzyna'])
    expect(p.priceMax).toBe(40000)
  })
})

describe('выдуманная моделью модель не проходит', () => {
  it('«make it diesel» не подтверждает Opel Mokka', () => {
    const p = applyQueryRules({ brands: ['opel'], model: 'mokka', fuelTypes: ['diesel'] }, 'actually make it diesel', {
      previous: { bodyTypes: ['suv'], priceMax: 40000 },
    }).params
    expect(p.brands ?? null).toBeNull()
    expect(p.model ?? null).toBeNull()
    expect(p.fuelTypes).toEqual(['diesel'])
  })

  it('«a hybrydy?» — топливо, а не модель «hybrydy»', () => {
    const p = applyQueryRules({ model: 'hybrydy', fuelTypes: ['hybryda'] }, 'a hybrydy?', { previous: { priceMax: 50000 } }).params
    expect(p.model ?? null).toBeNull()
    expect(p.fuelTypes).toEqual(['hybryda'])
  })
})

describe('ещё разговорные фразы из живых диалогов', () => {
  it('«under 20 grand» — бюджет 20 000', () => {
    expect(applyQueryRules({}, 'under 20 grand').params.priceMax).toBe(20000)
  })

  it('«mostly city driving» — городской кузов', () => {
    expect(applyQueryRules({}, 'mostly city driving').params.bodyTypes).toEqual(['hatchback'])
  })

  it('«a coś nowszego?» — сначала новее, остальные фильтры остаются', () => {
    const p = applyQueryRules({}, 'a coś nowszego?', { previous: { bodyTypes: ['minivan'], priceMax: 70000, sort: 'price_asc' } }).params
    expect(p).toMatchObject({ sort: 'year_desc', priceMax: 70000, bodyTypes: ['minivan'] })
    // «новее 2015» — по-прежнему граница года, а не сортировка
    expect(applyQueryRules({}, 'новее 2015').params).toMatchObject({ yearMin: 2015 })
  })

  it('«bus dla rodziny na 7 osób» — минивэн, «bus do firmy» — фургон', () => {
    expect(applyQueryRules({}, 'szukam busa dla rodziny na 7 osób, max 70 koła').params).toMatchObject({ bodyTypes: ['minivan'], priceMax: 70000 })
    expect(applyQueryRules({}, 'bus do firmy').params.bodyTypes).toEqual(['dostawczy'])
  })
})

describe('ещё разговорные фразы (диалоги 2026-12-15, второй круг)', () => {
  it('«budżet koło 40 koła» — бюджет 40 тысяч, а «4 koła zimowe» — колёса', () => {
    expect(readTextFacts('budżet koło 40 koła').numbers).toEqual([{ field: 'price', value: 40000, bound: 'exact' }])
    expect(readTextFacts('4 koła zimowe').numbers).toEqual([])
  })

  it.each(['a coś z mniejszym przebiegiem?', 'с пробегом поменьше', 'lower mileage please'])(
    '%s — сначала машины с меньшим пробегом',
    (text) => {
      expect(readTextFacts(text).sorts).toContain('mileage_asc')
    },
  )

  it('«2 литра дизель» — это объём двигателя, а не вопрос про расход топлива', () => {
    expect(DATA_LIMITS.consumption.words.test('а если 2 литра дизель?')).toBe(false)
    expect(DATA_LIMITS.consumption.words.test('какой у неё расход?')).toBe(true)
  })
})

describe('согласие на предложение другими словами', () => {
  it.each(['ok limit it then', 'давай ограничь', 'tak, ogranicz', 'go ahead', 'да'])('%s — согласие', (text) => {
    expect(AGREEMENT.test(text)).toBe(true)
  })
  it.each(['тогда BMW', 'limit it to 100k'])('%s — не просто согласие, а новое условие', (text) => {
    expect(AGREEMENT.test(text)).toBe(false)
  })
})

describe('третий круг диалогов', () => {
  it('«до 30 косарей» → бюджет 30 тысяч', () => {
    expect(applyQueryRules({}, 'до 30 косарей').params.priceMax).toBe(30000)
  })

  it.each([
    ['бюджет 70-90', 70000, 90000],
    ['budżet 30–40', 30000, 40000],
  ])('%s → цена от %i до %i', (text, min, max) => {
    expect(applyQueryRules({}, text).params).toMatchObject({ priceMin: min, priceMax: max })
  })

  it('«furę dla żony» — это про машину: просим критерии, а не «не по теме»', () => {
    expect(resolveChatIntent('potrzebuję furę dla żony, coś ekonomicznego', 'off_topic')).toBe('need_criteria')
  })

  it.each(['ну ладно, без полного', 'trudno, bez 4x4', 'fine, without it'])(
    '%s — показываем тот же поиск, а не «не понял»',
    (text) => {
      expect(decideTool(text, 'none', { hasSearch: true })).toBe('searchCars')
    },
  )
})
