import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import {
  PaginatedCarsSchema,
  applyQueryRules,
  decideTool,
  dialogContext,
  isUnclearInput,
  needsRemovalClarification,
  readTextFacts,
  removedFilters,
  resolveChatIntent,
  type CarSearchParams,
  type CarWhere,
} from '@car/shared'
import { createCarMcpServer } from './mcp-server'
import type { CarsService } from '../cars/cars.service'

/** Типичные выдумки Bielik: правила не должны пропустить ни одну. */
const guess: CarSearchParams = { brands: ['dacia'], colors: ['czerwony'], city: 'Warszawa', mileageMax: 100000, transmission: 'Automatic', priceMin: -1 }

/** Прогоняет разговор и возвращает непустые фильтры после последней реплики. */
function talk(...turns: string[]) {
  let previous: CarSearchParams | undefined
  for (const text of turns) previous = applyQueryRules(guess, text, { previous }).params
  return Object.fromEntries(Object.entries(previous ?? {}).filter(([, v]) => v != null))
}

/** Очищает служебные поля DialogContext, которые не входят в строгую схему MCP (как car-mcp.ts). */
function mcpContext(ctx: ReturnType<typeof dialogContext>) {
  const { userText, earlier, previous, lastTotalDocs, offer, offeredRemoval } = ctx
  return {
    userText,
    earlier,
    ...(previous ? { previous } : {}),
    ...(lastTotalDocs != null ? { lastTotalDocs } : {}),
    ...(offer ? { offer } : {}),
    ...(offeredRemoval ? { offeredRemoval } : {}),
  }
}

describe('разговор из нескольких сообщений', () => {
  it.each<[string[], object]>([
    [['Покажи BMW до 80 тысяч', 'А теперь Toyota', 'только дизель'], { brands: ['toyota'], priceMax: 80000, fuelTypes: ['diesel'] }],
    [['Ищу Toyota до 40000 злотых', 'Убери ограничение по цене', 'только дизель'], { brands: ['toyota'], fuelTypes: ['diesel'] }],
    [['Красные BMW в Варшаве', 'А чёрные?', 'любой город'], { brands: ['bmw'], colors: ['czarny'] }],
    [['Audi A4 на автомате', 'до 60 тысяч'], { brands: ['audi'], model: 'a4', transmission: 'Automatic', priceMax: 60000 }],
    [['Golf do 50 tys.', 'Audi', 'bez limitu ceny'], { brands: ['audi'] }],
    [['Toyota до 40 тысяч', 'от 60 тысяч'], { brands: ['toyota'], priceMin: 60000 }],
    [['BMW', 'добавь Audi', 'убери BMW'], { brands: ['audi'] }],
    [['BMW X5', 'начнём заново', 'Toyota'], { brands: ['toyota'] }],
    [['Diesel kombi', 'usuń diesel'], { bodyTypes: ['kombi'] }],
    [['BMW без ДТП, цена до 40000'], { brands: ['bmw'], priceMax: 40000 }],
    [['Audi дороже 50 тысяч'], { brands: ['audi'], priceMin: 50000 }],
    [['X5'], { brands: ['bmw'], model: 'x5' }],
    [['Покажи чёрные Audi', 'покажи только на скидках'], { brands: ['audi'], colors: ['czarny'], priceDropped: true }],
    [['Покажи чёрные Audi', 'покажи только на скидках', 'без скидок'], { brands: ['audi'], colors: ['czarny'] }],
    [['подешевевшие машины'], { priceDropped: true }],
    [['auta po obniżce'], { priceDropped: true }],
    [['price dropped cars'], { priceDropped: true }],
  ])('%j', (turns, expected) => expect(talk(...turns)).toEqual(expected))

  it('«не BMW» исключает BMW', () => {
    expect(readTextFacts('Ищу не BMW').brands).toEqual([])
    expect(talk('Ищу не BMW').brands).not.toContain('bmw')
  })

  it('фильтры берутся из результата инструмента, «да» принимает предложение', () => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Toyota kombi do 5 tys. zł' }] },
      { role: 'assistant', parts: [
        { type: 'tool-searchCars', state: 'output-available', output: { totalDocs: 0, appliedParams: { brands: ['toyota'], bodyTypes: ['kombi'], priceMax: 5000 }, notes: { emptyHint: [{ filter: 'price', countWithout: 42 }] } } },
        { type: 'text', text: 'Nie znalazłem aut. Usunąć filtr ceny?' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: 'tak' }] },
    ])
    expect(ctx.offeredRemoval).toBe('price')
    expect(ctx.lastTotalDocs).toBe(0)
    expect(decideTool(ctx.userText, 'none', { hasSearch: true, offer: ctx.offer, offeredRemoval: ctx.offeredRemoval })).toBe('searchCars')
    const checked = applyQueryRules({}, ctx.userText, ctx)
    expect(checked.params).toMatchObject({ brands: ['toyota'], bodyTypes: ['kombi'], priceMax: null })
    expect(checked.userAction).toBe('accept_remove_offer')
    expect(checked.removedFields).toEqual(['priceMax'])
  })

  it.each([
    ['pl', 'Nie znalazłem aut. Usunąć filtr ceny?', 'usuń'],
    ['pl', 'Nie znalazłem aut. Usunąć filtr ceny?', 'tak'],
    ['pl', 'Nie znalazłem aut. Usunąć filtr ceny?', 'tak, usuń'],
    ['ru', 'Машин нет. Убрать фильтр цены?', 'убери'],
    ['ru', 'Машин нет. Убрать фильтр цены?', 'да'],
    ['ru', 'Машин нет. Убрать фильтр цены?', 'да, убери'],
    ['en', 'No cars matched. Remove the price filter?', 'remove it'],
    ['en', 'No cars matched. Remove the price filter?', 'yes'],
    ['en', 'No cars matched. Remove the price filter?', 'yes, remove it'],
  ])('(%s) короткий ответ «%s» → «%s» снимает предложенный фильтр цены и сохраняет семейные кузова', (_lang, offerText, reply) => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'pokaż samochód rodzinny do 3000 zł' }] },
      { role: 'assistant', parts: [
        {
          type: 'tool-searchCars',
          state: 'output-available',
          output: {
            totalDocs: 0,
            appliedParams: { bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 3000 },
            notes: { emptyHint: [{ filter: 'price', countWithout: 3500 }] },
          },
        },
        { type: 'text', text: offerText },
      ] },
      { role: 'user', parts: [{ type: 'text', text: reply }] },
    ])

    expect(ctx.offeredRemoval).toBe('price')
    expect(needsRemovalClarification(ctx.userText, ctx)).toBe(false)
    expect(decideTool(ctx.userText, 'none', { hasSearch: true, offer: ctx.offer, offeredRemoval: ctx.offeredRemoval })).toBe('searchCars')

    const checked = applyQueryRules({ priceMax: 3000, brands: ['dacia'] }, ctx.userText, ctx)
    expect(checked.params.bodyTypes).toEqual(['kombi', 'suv', 'minivan'])
    expect(checked.params.priceMax).toBeNull()
    expect(checked.params.brands).toBeNull()
    expect(checked.previousParams).toEqual({ bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 3000 })
    expect(checked.userAction).toBe('accept_remove_offer')
    expect(checked.removedFields).toEqual(['priceMax'])
  })

  it.each(['usuń', 'убери', 'remove it', 'сними фильтр'])('без предложения снять фильтр «%s» не угадывает поле, а требует уточнения', (reply) => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Pokaż BMW do 40000 zł w Warszawie' }] },
      { role: 'assistant', parts: [
        {
          type: 'tool-searchCars',
          state: 'output-available',
          output: { totalDocs: 15, appliedParams: { brands: ['bmw'], priceMax: 40000, city: 'Warszawa' } },
        },
        { type: 'text', text: 'Znaleziono ofert: 15 (BMW, ≤ 40 000 zł, Warszawa). Karty aut są poniżej.' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: reply }] },
    ])

    expect(ctx.offeredRemoval).toBeUndefined()
    expect(needsRemovalClarification(ctx.userText, ctx)).toBe(true)
    expect(decideTool(ctx.userText, 'searchCars', { hasSearch: true, offer: ctx.offer, offeredRemoval: ctx.offeredRemoval })).toBe('none')
  })

  it('самостоятельный новый поиск после нулевой выдачи не тащит старый лимит цены', () => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'pokaż samochód rodzinny do 3000 zł' }] },
      { role: 'assistant', parts: [
        {
          type: 'tool-searchCars',
          state: 'output-available',
          output: { totalDocs: 0, appliedParams: { bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 3000 } },
        },
        { type: 'text', text: 'Nie znalazłem aut. Usunąć filtr ceny?' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: 'pokaż samochód rodzinny' }] },
    ])

    const checked = applyQueryRules({ bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 30000 }, ctx.userText, ctx)
    expect(checked.params.bodyTypes).toEqual(['kombi', 'suv', 'minivan'])
    expect(checked.params.priceMax).toBeNull()
    expect(checked.userAction).toBe('new_search')
    expect(checked.removedFields).toContain('priceMax')
  })

  it.each([
    'pokaż mi samochody do przewożenia sprzętu',
    'покажи машины для перевозки оборудования',
    'show me cars for carrying equipment',
  ])('новая задача «%s» после Audi до 15000 не наследует Audi и 15000, подбирает dostawczy/kombi и предупреждает о багажнике', (query) => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Pokaż Audi do 15000 zł' }] },
      { role: 'assistant', parts: [
        {
          type: 'tool-searchCars',
          state: 'output-available',
          output: { totalDocs: 104, appliedParams: { brands: ['audi'], priceMax: 15000 } },
        },
        { type: 'text', text: 'Znaleziono ofert: 104 (Audi, ≤ 15 000 zł). Karty aut są poniżej.' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: query }] },
    ])

    expect(decideTool(ctx.userText, 'none', { hasSearch: true })).toBe('searchCars')
    const checked = applyQueryRules({ brands: ['audi'], priceMax: 15000, bodyTypes: ['hatchback'] }, ctx.userText, ctx)
    expect(checked.userAction).toBe('new_search')
    expect(checked.params.brands).toBeNull()
    expect(checked.params.priceMax).toBeNull()
    expect(checked.params.bodyTypes).toEqual(['dostawczy', 'kombi'])
    expect(checked.limits).toContain('cargo')
    expect(checked.removedFields).toEqual(expect.arrayContaining(['brands', 'priceMax']))
  })

  it('предложения снять фильтр понятны на трёх языках (включая скидку)', () => {
    for (const t of ['Убрать фильтр города?', 'Usunąć filtr miasta?', 'Remove the city filter?']) expect(removedFilters(t)).toEqual(['city'])
    for (const t of ['Убрать фильтр коробки?', 'Usunąć filtr skrzyni?', 'Remove the gearbox filter?']) expect(removedFilters(t)).toEqual(['gearbox'])
    for (const t of ['Убрать фильтр снижения цены?', 'Usunąć filtr obniżki ceny?', 'Remove the price drop filter?']) expect(removedFilters(t)).toEqual(['discount'])
  })
})

describe('разговорные реплики и непонятный ввод', () => {
  it('различает приветствие, вопрос о делах, благодарность, прощание, расплывчатый запрос и непонятный ввод', () => {
    expect(resolveChatIntent('привет', 'greeting')).toBe('greeting')
    expect(resolveChatIntent('как дела', 'greeting')).toBe('how_are_you')
    expect(resolveChatIntent('как ваши дела?', 'greeting')).toBe('how_are_you')
    expect(resolveChatIntent('спасибо', 'off_topic')).toBe('thanks')
    expect(resolveChatIntent('пока', 'off_topic')).toBe('farewell')
    expect(resolveChatIntent('спасибо, пока', 'greeting')).toBe('farewell')
    expect(resolveChatIntent('dzięki, na razie', 'greeting')).toBe('farewell')
    expect(resolveChatIntent('thanks, bye', 'greeting')).toBe('farewell')
    expect(resolveChatIntent('хочу машину', 'greeting')).toBe('need_criteria')
    expect(resolveChatIntent('szukam auta', 'car_search')).toBe('need_criteria')
    expect(resolveChatIntent('ы', 'off_topic')).toBe('unclear')
    expect(resolveChatIntent('???', 'off_topic')).toBe('unclear')
    expect(isUnclearInput('ы')).toBe(true)
    expect(isUnclearInput('A4')).toBe(false)
    expect(isUnclearInput('да')).toBe(false)
  })

  it('не путает «cargo van» с Opel Corsa, отбрасывает выдуманные города («покажи», «miasto») и предупреждает про полный привод', () => {
    const cargo = readTextFacts('cargo van')
    expect(cargo.brands).toEqual([])
    expect(cargo.models).toEqual([])
    expect(cargo.bodyTypes).toEqual(['dostawczy'])

    const plCity = applyQueryRules({ city: 'miasto', priceMax: 25000 }, 'szukam małego auta do miasta do 25 tys')
    expect(plCity.params.city).toBeNull()
    expect(plCity.params.bodyTypes).toEqual(['hatchback'])
    expect(plCity.params.priceMax).toBe(25000)

    const ruDiscount = applyQueryRules(
      { city: 'покажи', priceDropped: true },
      'покажи только на скидках',
      { previous: { bodyTypes: ['suv'], priceMax: 60000 } },
    )
    expect(ruDiscount.params.city).toBeNull()
    expect(ruDiscount.params.priceDropped).toBe(true)

    const sopot = applyQueryRules({ city: 'Sopot' }, 'BMW в Сопоте')
    expect(sopot.params.city).toBe('Sopot')

    const awd = applyQueryRules({}, 'нужен полноприводный кроссовер до 60 тысяч')
    expect(awd.params.bodyTypes).toEqual(['suv'])
    expect(awd.params.priceMax).toBe(60000)
    expect(awd.limits).toContain('drive')
  })

  it('«nie pasuje mi, coś innego: sedan czarny do 40 tys» не тащит прежнюю марку', () => {
    const other = applyQueryRules(
      { brands: ['bmw'], bodyTypes: ['sedan'], colors: ['czarny'], priceMax: 40000 },
      'mam takie wrażenie że nie pasuje mi takie auto, znaleziemy coś innego jakiś sedan czarny do 40 tys',
      { previous: { brands: ['bmw'] } },
    )
    expect(other.userAction).toBe('new_search')
    expect(other.params.brands).toBeNull()
    expect(other.params.bodyTypes).toEqual(['sedan'])
    expect(other.params.priceMax).toBe(40000)
  })

  it('«передумал» сбрасывает прежний цвет и цену; «а Audi A4?» после вопроса о цене остаётся getPriceStats', () => {
    const mindChange = applyQueryRules(
      { brands: ['audi'], colors: ['żółty'], priceMax: 15000 },
      'не, передумал, покажи лучше Porsche Cayenne',
      { previous: { colors: ['żółty'], priceMax: 15000 } },
    )
    expect(mindChange.userAction).toBe('new_search')
    expect(mindChange.missingBrands).toEqual(['porsche'])
    expect(mindChange.params.colors).toBeNull()
    expect(mindChange.params.priceMax).toBeNull()
    expect(mindChange.params.brands).toBeNull()

    expect(decideTool('а Audi A4?', 'searchCars', { hasSearch: true, lastTool: 'getPriceStats' })).toBe('getPriceStats')
    expect(decideTool('покажи их до 50 тысяч', 'getPriceStats', { hasSearch: true, lastTool: 'getPriceStats' })).toBe('searchCars')
    expect(decideTool('хочу машину', 'searchCars', { hasSearch: false })).toBe('none')

    // Несовместимый кузов из прошлого поиска (hatchback) снимается при переходе на Audi A4 (sedan/kombi)
    const a4AfterHatch = applyQueryRules(
      { brands: ['audi'], model: 'a4' },
      'а Audi A4?',
      { previous: { bodyTypes: ['hatchback'], priceMax: 35000 }, forStats: true },
    )
    expect(a4AfterHatch.params.brands).toEqual(['audi'])
    expect(a4AfterHatch.params.model).toBe('a4')
    expect(a4AfterHatch.params.bodyTypes).toBeNull()
    expect(a4AfterHatch.params.priceMax).toBeNull()

    // Совместимый кузов (kombi) при переходе на Audi A4 сохраняется
    const a4AfterKombi = applyQueryRules(
      { brands: ['audi'], model: 'a4' },
      'а Audi A4?',
      { previous: { bodyTypes: ['kombi'], priceMax: 60000 } },
    )
    expect(a4AfterKombi.params.bodyTypes).toEqual(['kombi'])

    // Самостоятельный вопрос «сколько в среднем стоит Golf?» после хэтчбека для города не наследует старый кузов
    const golfStats = applyQueryRules(
      { brands: ['volkswagen'], model: 'golf' },
      'сколько в среднем стоит Golf?',
      { previous: { bodyTypes: ['hatchback'], priceMax: 35000 }, forStats: true },
    )
    expect(golfStats.params.brands).toEqual(['volkswagen'])
    expect(golfStats.params.model).toBe('golf')
    expect(golfStats.params.bodyTypes).toBeNull()
    expect(golfStats.params.priceMax).toBeNull()
  })

  it('стресс-регрессия: диапазоны, мощность/пробег, двойные отрицания, кириллица моделей, Warsaw и снятие сортировки', () => {
    expect(applyQueryRules({}, 'от 150 лошадей').params.horsepowerMin).toBe(150)
    expect(applyQueryRules({}, 'хочу что-то до 30к, не старше 2015, с пробегом не больше 150 тысяч').params).toMatchObject({
      priceMax: 30000,
      yearMin: 2015,
      mileageMax: 150000,
    })
    expect(applyQueryRules({}, 'przebieg poniżej 100 tys i moc powyżej 180').params).toMatchObject({
      mileageMax: 100000,
      horsepowerMin: 180,
    })
    expect(applyQueryRules({}, 'szukam czegoś małego do miasta, budżet 20-30 tys').params).toMatchObject({
      bodyTypes: ['hatchback'],
      priceMin: 20000,
      priceMax: 30000,
    })
    expect(applyQueryRules({}, 'Audi 2017-2021 года').params).toMatchObject({
      brands: ['audi'],
      yearMin: 2017,
      yearMax: 2021,
    })
    expect(applyQueryRules({}, 'без дизеля и без газа').params.fuelTypes).toEqual(['benzyna', 'hybryda', 'elektryczny'])
    expect(applyQueryRules({}, 'bez koloru czarnego').params.colors).not.toContain('czarny')
    expect(applyQueryRules({}, 'what about in Warsaw?').params.city).toBe('Warszawa')
    expect(applyQueryRules({}, 'BMW 3 серии от 2018 года').params).toMatchObject({ brands: ['bmw'], model: 'seria 3', yearMin: 2018 })
    expect(readTextFacts('мерс ешка')).toMatchObject({ brands: ['mercedes-benz'], models: ['mercedes-benz/klasa e'] })
    expect(readTextFacts('мерс цешка')).toMatchObject({ brands: ['mercedes-benz'], models: ['mercedes-benz/klasa c'] })
    expect(readTextFacts('бмв х5')).toMatchObject({ brands: ['bmw'], models: ['bmw/x5'] })
    expect(readTextFacts('вольво хс60')).toMatchObject({ brands: ['volvo'], models: ['volvo/xc60'] })
    expect(readTextFacts('мазда сх-5')).toMatchObject({ brands: ['mazda'], models: ['mazda/cx-5'] })
    expect(applyQueryRules({}, 'убери сортировку', { previous: { brands: ['bmw'], sort: 'price_asc' } }).params.sort).toBeNull()
    expect(resolveChatIntent('кто ты?', 'off_topic')).toBe('help')
    expect(resolveChatIntent('what can you do?', 'off_topic')).toBe('help')
    expect(resolveChatIntent('давай', 'off_topic')).toBe('unclear')
    expect(resolveChatIntent('прив', 'off_topic')).toBe('greeting')
    expect(resolveChatIntent('siemka, jak tam?', 'off_topic')).toBe('how_are_you')
    expect(resolveChatIntent('cheers, bye!', 'off_topic')).toBe('farewell')
  })

  it('оффтоп-реплика между поисками («напиши стих про Audi в Варшаве») не отравляет состояние фильтров', () => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Покажи BMW до 50 тысяч' }] },
      {
        role: 'assistant',
        parts: [
          { type: 'tool-searchCars', state: 'output-available', output: { totalDocs: 40, appliedParams: { brands: ['bmw'], priceMax: 50000 } } },
          { type: 'text', text: 'Найдено машин: 40 (BMW, ≤ 50 000 zł). Карточки ниже.' },
        ],
      },
      { role: 'user', parts: [{ type: 'text', text: 'Напиши стих про Audi в Варшаве' }] },
      { role: 'assistant', parts: [{ type: 'text', text: 'Я помогаю только с подбором подержанных автомобилей.' }] },
      { role: 'user', parts: [{ type: 'text', text: 'только дизель' }] },
    ])
    expect(ctx.earlier).toBe('')
    const checked = applyQueryRules({}, ctx.userText, ctx)
    expect(checked.params).toMatchObject({ brands: ['bmw'], priceMax: 50000, fuelTypes: ['diesel'], city: null })
  })

  it('«убери цвет и скидки» реально снимает оба фильтра, а «ок» после вопроса уточнения не запускает пустой поиск', () => {
    const removedBoth = applyQueryRules(
      { priceDropped: true },
      'убери цвет и скидки',
      { previous: { bodyTypes: ['hatchback'], colors: ['czarny'], priceDropped: true, priceMax: 45000 } },
    )
    expect(removedBoth.params.colors).toBeNull()
    expect(removedBoth.params.priceDropped).toBeNull()
    expect(removedBoth.params.bodyTypes).toEqual(['hatchback'])
    expect(removedBoth.removedFields).toEqual(expect.arrayContaining(['colors', 'priceDropped']))

    // Вопрос-уточнение («какую машину ищешь?») — не actionable offer: ответ «ок» не должен запускать поиск по всей базе
    expect(
      decideTool('ок', 'searchCars', {
        hasSearch: false,
        offer: 'Уточни, пожалуйста: какую машину ищешь или какой фильтр изменить?',
      }),
    ).toBe('none')
    // Вопрос выбора («универсал или фургон?») — тоже не да/нет предложение
    expect(
      decideTool('ок', 'searchCars', {
        hasSearch: true,
        offer: 'Нужен универсал для небольшого оборудования или грузовой фургон?',
      }),
    ).toBe('none')

    // Галлюцинация Bielik model="150" на фразе «от 150 лошадей» не должна затирать прошлую модель
    const hpKeepModel = applyQueryRules(
      { model: '150', horsepowerMin: 150 },
      'от 150 лошадей',
      { previous: { brands: ['mercedes-benz'], model: 'klasa e', priceMax: 90000 } },
    )
    expect(hpKeepModel.params).toMatchObject({ brands: ['mercedes-benz'], model: 'klasa e', priceMax: 90000, horsepowerMin: 150 })

    // Оценка цены относительно рынка («tylko te co powyżej rynku», «tylko poniżej rynku», «только выше рынка»)
    expect(decideTool('tylko te co powyżej rynku', 'none', { hasSearch: true })).toBe('searchCars')
    expect(decideTool('tylko poniżej rynku', 'none', { hasSearch: true })).toBe('searchCars')
    expect(decideTool('tylko dobra cena', 'getPriceStats', { hasSearch: true })).toBe('searchCars')
    expect(decideTool('Is 60 000 zł a good price for a 2017 Volkswagen Golf?', 'searchCars', { hasSearch: false })).toBe('getPriceStats')

    const aboveMarket = applyQueryRules(
      {},
      'tylko te co powyżej rynku',
      { previous: { brands: ['audi'], priceMax: 80000 } },
    )
    expect(aboveMarket.params).toMatchObject({ brands: ['audi'], priceMax: 80000, priceRating: 'high' })

    const belowMarket = applyQueryRules(
      {},
      'только ниже рынка',
      { previous: { brands: ['audi'], priceRating: 'high' } },
    )
    expect(belowMarket.params).toMatchObject({ brands: ['audi'], priceRating: 'good' })

    const dropRating = applyQueryRules(
      {},
      'usuń filtr oceny ceny',
      { previous: { brands: ['audi'], priceRating: 'high' } },
    )
    expect(dropRating.params.priceRating).toBeNull()
    expect(dropRating.params.brands).toEqual(['audi'])
  })
})

describe('многоходовые сценарии через MCP-сервер', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
  })

  it('нулевая выдача → usuń → новый поиск без priceMax и без price_zl в SQL → следующий ход не возвращает 3000', async () => {
    const sampleCar = {
      id: 1,
      carId: 'car-1',
      name: 'Skoda Octavia Kombi',
      brand: 'skoda',
      model: 'octavia',
      year: 2019,
      price_zl: 48000,
      previous_price_zl: 52000,
      mileage_km: 120000,
      body_type: 'kombi',
      fuel_type: 'diesel',
      transmission: 'Manual',
      color: 'czarny',
      horsepower: 150,
      city: 'Warszawa',
      is_active: true,
    }
    const cars = {
      search: async ({ where }: { where: CarWhere }) => {
        const maxPrice = (where.price_zl as { less_than_or_equal?: number } | undefined)?.less_than_or_equal
        const matches = maxPrice != null && maxPrice < sampleCar.price_zl ? [] : [sampleCar]
        return { docs: matches, totalDocs: matches.length, limit: 6, page: 1, totalPages: matches.length ? 1 : 0, hasNextPage: false, hasPrevPage: false }
      },
      stats: async () => ({ count: 0, avgPrice: null, minPrice: null, maxPrice: null, medianPrice: null, avgMileage: null, avgYear: null }),
    } as unknown as CarsService

    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await createCarMcpServer(cars).connect(serverSide)
    const client = new Client({ name: 'dialog-test', version: '1.0.0' })
    await client.connect(clientSide)

    type Out = {
      result: { docs: unknown[]; totalDocs: number }
      appliedParams: CarSearchParams
      previousParams: CarSearchParams
      userAction: string
      removedFields: string[]
      emptyHint: { filter: string; countWithout: number }[]
      sql: { where: string; params: unknown[] }
    }

    // Ход 1: семейная машина до 3000 zł → 0 машин, подсказка убрать цену
    const r1 = (await client.callTool({
      name: 'searchCars',
      arguments: { userText: 'pokaż samochód rodzinny do 3000 zł', earlier: '' },
    })).structuredContent as Out
    expect(r1.result.totalDocs).toBe(0)
    expect(r1.appliedParams).toMatchObject({ bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 3000 })
    expect(r1.emptyHint[0]).toEqual({ filter: 'price', countWithout: 1 })

    const history: { role: string; parts: unknown[] }[] = [
      { role: 'user', parts: [{ type: 'text', text: 'pokaż samochód rodzinny do 3000 zł' }] },
      {
        role: 'assistant',
        parts: [
          { type: 'tool-searchCars', state: 'output-available', output: { ...r1.result, appliedParams: r1.appliedParams, notes: { emptyHint: r1.emptyHint } } },
          { type: 'text', text: 'Nie znalazłem aut. Bez jednego filtra ofert byłoby 1. Usunąć filtr ceny?' },
        ],
      },
      { role: 'user', parts: [{ type: 'text', text: 'usuń' }] },
    ]

    // Ход 2: usuń → снимает priceMax, SQL не ограничивает цену, возвращает машину
    const ctx2 = dialogContext(history)
    expect(decideTool(ctx2.userText, 'none', { hasSearch: true, offer: ctx2.offer, offeredRemoval: ctx2.offeredRemoval })).toBe('searchCars')
    const r2 = (await client.callTool({
      name: 'searchCars',
      arguments: { priceMax: 3000, ...mcpContext(ctx2) },
    })).structuredContent as Out
    expect(r2.previousParams).toEqual({ bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 3000 })
    expect(r2.userAction).toBe('accept_remove_offer')
    expect(r2.removedFields).toEqual(['priceMax'])
    expect(r2.appliedParams.priceMax).toBeNull()
    expect(r2.appliedParams.bodyTypes).toEqual(['kombi', 'suv', 'minivan'])
    expect(r2.sql.where).not.toContain('price_zl')
    expect(r2.sql.params).not.toContain(3000)
    expect(r2.result.totalDocs).toBe(1)
    expect(r2.result.docs).toHaveLength(1)

    // Ход 3: pokaż samochód rodzinny → старый бюджет 3000 не возвращается
    history.push(
      {
        role: 'assistant',
        parts: [
          { type: 'tool-searchCars', state: 'output-available', output: { ...r2.result, appliedParams: r2.appliedParams, notes: { emptyHint: r2.emptyHint } } },
          { type: 'text', text: 'Znaleziono ofert: 1 (kombi, suv, minivan). Karty aut są poniżej.' },
        ],
      },
      { role: 'user', parts: [{ type: 'text', text: 'pokaż samochód rodzinny' }] },
    )
    const ctx3 = dialogContext(history)
    const r3 = (await client.callTool({
      name: 'searchCars',
      arguments: { bodyTypes: ['kombi', 'suv', 'minivan'], priceMax: 30000, ...mcpContext(ctx3) },
    })).structuredContent as Out
    expect(r3.appliedParams.priceMax).toBeNull()
    expect(r3.appliedParams.bodyTypes).toEqual(['kombi', 'suv', 'minivan'])
    expect(r3.sql.where).not.toContain('price_zl')
    expect(r3.sql.params).not.toContain(3000)
    expect(r3.result.totalDocs).toBe(1)

    // Ход 4: «покажи только на скидках» добавляет SQL-условие снижения цены
    const r4 = (await client.callTool({
      name: 'searchCars',
      arguments: {
        userText: 'покажи только на скидках',
        earlier: '',
        previous: { brands: ['audi'], colors: ['czarny'] },
      },
    })).structuredContent as Out
    expect(r4.appliedParams).toMatchObject({ brands: ['audi'], colors: ['czarny'], priceDropped: true })
    expect(r4.sql.where).toContain('previous_price_zl IS NOT NULL AND price_zl < previous_price_zl')

    // Ход 5: отсутствующая марка (Porsche) возвращает валидный PaginatedCars (с pagingCounter) и не роняет схему
    const r5 = (await client.callTool({
      name: 'searchCars',
      arguments: {
        userText: 'не, передумал, покажи лучше Porsche Cayenne',
        earlier: '',
        previous: { colors: ['żółty'], priceMax: 15000 },
      },
    })).structuredContent as Out & { missingBrands: string[] }
    expect(() => PaginatedCarsSchema.parse(r5.result)).not.toThrow()
    expect(r5.result.totalDocs).toBe(0)
    expect(r5.missingBrands).toEqual(['porsche'])
    expect(r5.appliedParams.colors).toBeNull()
    expect(r5.appliedParams.priceMax).toBeNull()
  })
})

describe('выбор инструмента', () => {
  const ctx = { hasSearch: true }
  it.each([
    ['только дизель', 'none', 'searchCars'], ['Убери цену', 'getPriceStats', 'searchCars'],
    ['покажи только на скидках', 'none', 'searchCars'],
    ['pokaż mi samochody do przewożenia sprzętu', 'none', 'searchCars'],
    ['Сколько стоит Golf?', 'searchCars', 'getPriceStats'], ['спасибо', 'searchCars', 'none'],
    ['пока', 'searchCars', 'none'], ['ы', 'searchCars', 'none'],
    ['Напиши стих про BMW', 'searchCars', 'none'],
    ['usuń', 'searchCars', 'none'], ['убери', 'searchCars', 'none'], ['remove it', 'searchCars', 'none'],
  ] as const)('%s: модель %s → %s', (text, model, tool) => expect(decideTool(text, model, ctx)).toBe(tool))
})
