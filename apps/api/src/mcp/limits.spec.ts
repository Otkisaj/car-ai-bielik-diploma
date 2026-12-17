import { applyQueryRules, decideTool, readTextFacts, resolveChatIntent, toCarWhere, toSort } from '@car/shared'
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

describe('«давай заново» и «крутые машины»', () => {
  const prev = { brands: ['mercedes-benz'], priceMax: 65000, bodyTypes: ['dostawczy' as const], city: 'Warszawa' }

  it.each(['давай заново, покажи мне какие то крутые машины', 'заново', 'давай по новой', 'zacznijmy od nowa', 'start again'])(
    '%s — старые фильтры сброшены',
    (text) => {
      const p = params(text, prev)
      expect(p.brands ?? null).toBeNull()
      expect(p.city ?? null).toBeNull()
      expect(p.priceMax ?? null).toBeNull()
    },
  )

  it.each(['покажи крутые машины', 'хочу крутую машину', 'самые мощные', 'побольше сил под капотом', 'а помощнее есть?', 'pokaż szybkie auta', 'coś mocniejszego', 'show me cool cars', 'more power'])('%s → сначала самые мощные', (text) => {
    expect(params(text).sort).toBe('horsepower_desc')
  })

  it('«быстрая доставка» — не про мощность и не сброс', () => {
    const p = params('мне нужна быстрая доставка', prev)
    expect(p.sort ?? null).toBeNull()
    expect(p.city).toBe('Warszawa')
  })

  it('сортировка по мощности доходит до SQL', () => {
    expect(toSort({ sort: 'horsepower_desc' })).toBe('-horsepower')
  })
})

describe('бюджет без «тысяч», опечатки и «коммерческий»', () => {
  it.each([
    ['бюджет 100 касарей', 100000],
    ['бюджет 100', 100000],
    ['budżet 60', 60000],
    ['бюджет около 50', 50000],
  ])('%s → до %d zł', (text, max) => {
    expect(params(text, { city: 'Słupsk' })).toMatchObject({ priceMax: max, city: 'Słupsk' })
  })

  it('«покажи 10 штук» — не цена', () => {
    expect(params('покажи 10 штук').priceMax ?? null).toBeNull()
  })

  it('«мерседес коммерческий» → фургоны Mercedes', () => {
    expect(params('мерседес коммерческий')).toMatchObject({ brands: ['mercedes-benz'], bodyTypes: ['dostawczy'] })
  })
})

describe('мощность, когда слово стоит после числа', () => {
  const prev = { brands: ['toyota'], priceMax: 60000 }

  it.each([
    ['teraz zostaw tylko powyżej 120 mocy', 120, null],
    ['more than 150 horsepower', 150, null],
    ['do 200 mocy', null, 200],
    ['powyżej 120 koni', 120, null],
  ])('%s', (text, min, max) => {
    const p = params(text, prev)
    expect(p.horsepowerMin ?? null).toBe(min)
    expect(p.horsepowerMax ?? null).toBe(max)
    expect(p.brands).toEqual(['toyota'])
  })

  it('«zostaw tylko powyżej 120 mocy» — это поиск, а не «не по теме»', () => {
    expect(decideTool('teraz zostaw tylko powyżej 120 mocy', 'none', { hasSearch: true })).toBe('searchCars')
  })
})

describe('польский сленг тысяч: klocki, patyki, kafle', () => {
  it.each([
    ['pokaż samochód dobry do 20 klocków', 20000],
    ['bmw do 20 klocków', 20000],
    ['audi za 30 patyków', 30000],
    ['do 50 kafli', 50000],
  ])('%s → до %d zł', (text, max) => {
    expect(params(text).priceMax).toBe(max)
    expect(decideTool(text, 'none', { hasSearch: false })).toBe('searchCars')
  })

  it('«4 klocki hamulcowe» — это тормозные колодки, а не цена', () => {
    expect(params('4 klocki hamulcowe').priceMax ?? null).toBeNull()
  })
})

describe('«покажи просто хонды» — новый поиск только по марке', () => {
  const before = { brands: ['bmw'], priceMax: 15000, bodyTypes: ['sedan'], colors: ['czarny'], sort: 'horsepower_desc' }
  it.each(['а покажи просто хонды', 'все хонды', 'pokaż po prostu hondy', 'just hondas'])('%s', (text) => {
    // всё, кроме марки, сброшено (null = фильтра нет)
    const p = params(text, before) as Record<string, unknown>
    expect(Object.entries(p).filter(([, v]) => v != null)).toEqual([['brands', ['honda']]])
  })
  it('«а теперь хонда» по-прежнему уточнение: бюджет остаётся', () => {
    expect(params('а теперь хонда', before)).toMatchObject({ brands: ['honda'], priceMax: 15000 })
  })
  it('«tylko diesel» — уточнение, а не новый поиск', () => {
    expect(params('tylko diesel', before)).toMatchObject({ brands: ['bmw'], priceMax: 15000, fuelTypes: ['diesel'] })
  })
})

describe('«сначала мощные» одной фразой — сортировка, а не приветствие', () => {
  it.each(['сначала мощные', 'najpierw mocniejsze', 'powerful first'])('%s', (text) => {
    expect(readTextFacts(text).sorts).toContain('horsepower_desc')
    expect(decideTool(text, 'none', { hasSearch: true })).toBe('searchCars')
  })
})

describe('Mercedes «C klasa» и «маленькая тачка в город»', () => {
  it.each([
    ['ile kosztuje średnio mercedes c klasa?', 'klasa c'],
    ['mercedesa klasy C', 'klasa c'],
    ['e-klasa', 'klasa e'],
    ['klasa a', 'klasa a'],
    ['a klasa e', 'klasa e'],
  ])('%s → %s', (text, model) => {
    expect(readTextFacts(text).models).toEqual([`mercedes-benz/${model}`])
  })
  it.each(['нужна тачка в город для жены, маленькая, автомат', 'маленькую машину', 'город', 'ездить в городе'])('%s → городская', (text) => {
    expect(readTextFacts(text).cityCar).toBe(true)
  })
  it.each(['маленький пробег', 'маленькая скидка', 'в городе Краков'])('%s — не городская машина', (text) => {
    expect(readTextFacts(text).cityCar).toBe(false)
  })
})

describe('«расскажи анекдот» — не по теме, а не «не понял»', () => {
  it.each(['расскажи анекдот', 'opowiedz kawał', 'tell me a joke'])('%s', (text) => {
    expect(resolveChatIntent(text, 'unclear')).toBe('off_topic')
  })
})

describe('дизель с опечатками и сленгом', () => {
  it.each(['dłuższe trasy, musi być w dizlu', 'dizel', 'disel', 'na ropę', 'solarka'])('%s → diesel', (text) => {
    expect(readTextFacts(text).fuelTypes).toEqual(['diesel'])
  })
  it.each(['Europa', 'dislike'])('%s — не дизель', (text) => {
    expect(readTextFacts(text).fuelTypes).toEqual([])
  })
})

describe('«посвежее» — моложе машина, «свежие объявления» — по дате объявления; «на соляре» — дизель', () => {
  it('посвежее → year_desc', () => expect(readTextFacts('а что-нибудь посвежее?').sorts[0]).toBe('year_desc'))
  it('свежие объявления → newest', () => expect(readTextFacts('покажи свежие объявления').sorts[0]).toBe('newest'))
  it('на соляре → diesel', () => expect(readTextFacts('седан на соляре').fuelTypes).toEqual(['diesel']))
})

describe('offroad и бездорожье → SUV', () => {
  it.each(['chce samochód dla ofroad', 'no dla ofroad do 40 tys', 'off-road car', 'szukam terenówki', 'auto w teren', 'coś 4x4', 'тачка для бездорожья', 'нужен оффроуд', 'машина 4х4'])(
    '%s → suv',
    (text) => expect(readTextFacts(text).bodyTypes).toEqual(['suv']),
  )
  it.each(['jeżdżę w terenie zabudowanym', 'sedan', 'roadster'])('%s — не SUV', (text) => {
    expect(readTextFacts(text).bodyTypes).not.toContain('suv')
  })
})

describe('болтовня: «jak sprawy?/», «как сам», «спасибо))»', () => {
  it.each([
    ['JAK SpraWy?/', 'how_are_you'],
    ['как сам?', 'how_are_you'],
    ['co u ciebie?', 'how_are_you'],
    ["what's up", 'how_are_you'],
    ['спасибо))', 'thanks'],
    ['привет!!', 'greeting'],
    ['как ты работаешь?', 'help'],
  ])('%s → %s', (text, intent) => {
    expect(resolveChatIntent(text)).toBe(intent)
  })
})
