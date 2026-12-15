import { applyQueryRules, decideTool, dialogContext, readTextFacts, removedFilters, type CarSearchParams } from '@car/shared'

/** Типичные выдумки Bielik: правила не должны пропустить ни одну. */
const guess: CarSearchParams = { brands: ['dacia'], colors: ['czerwony'], city: 'Warszawa', mileageMax: 100000, transmission: 'Automatic', priceMin: -1 }

/** Прогоняет разговор и возвращает непустые фильтры после последней реплики. */
function talk(...turns: string[]) {
  let previous: CarSearchParams | undefined
  for (const text of turns) previous = applyQueryRules(guess, text, { previous }).params
  return Object.fromEntries(Object.entries(previous ?? {}).filter(([, v]) => v != null))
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
  ])('%j', (turns, expected) => expect(talk(...turns)).toEqual(expected))

  it('«не BMW» исключает BMW', () => {
    expect(readTextFacts('Ищу не BMW').brands).toEqual([])
    expect(talk('Ищу не BMW').brands).not.toContain('bmw')
  })

  it('фильтры берутся из результата инструмента, «да» принимает предложение', () => {
    const ctx = dialogContext([
      { role: 'user', parts: [{ type: 'text', text: 'Toyota kombi do 5 tys. zł' }] },
      { role: 'assistant', parts: [
        { type: 'tool-searchCars', state: 'output-available', output: { appliedParams: { brands: ['toyota'], bodyTypes: ['kombi'], priceMax: 5000 } } },
        { type: 'text', text: 'Nie znalazłem aut. Usunąć filtr ceny?' },
      ] },
      { role: 'user', parts: [{ type: 'text', text: 'tak' }] },
    ])
    expect(decideTool(ctx.userText, 'none', { hasSearch: true, offer: ctx.offer })).toBe('searchCars')
    expect(applyQueryRules({}, ctx.userText, ctx).params).toMatchObject({ brands: ['toyota'], bodyTypes: ['kombi'], priceMax: null })
  })

  it('предложения снять фильтр понятны на трёх языках', () => {
    for (const t of ['Убрать фильтр города?', 'Usunąć filtr miasta?', 'Remove the city filter?']) expect(removedFilters(t)).toEqual(['city'])
    for (const t of ['Убрать фильтр коробки?', 'Usunąć filtr skrzyni?', 'Remove the gearbox filter?']) expect(removedFilters(t)).toEqual(['gearbox'])
  })
})

describe('выбор инструмента', () => {
  const ctx = { hasSearch: true }
  it.each([
    ['только дизель', 'none', 'searchCars'], ['Убери цену', 'getPriceStats', 'searchCars'],
    ['Сколько стоит Golf?', 'searchCars', 'getPriceStats'], ['спасибо', 'searchCars', 'none'],
    ['Напиши стих про BMW', 'searchCars', 'none'],
  ] as const)('%s: модель %s → %s', (text, model, tool) => expect(decideTool(text, model, ctx)).toBe(tool))
})
