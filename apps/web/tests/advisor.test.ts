/**
 * Тесты советчика и чипов фильтров. Запуск: pnpm --filter web test
 * Используется встроенный в Node модуль node:test — отдельная библиотека не нужна.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Car } from '@car/shared'
import type { ChatMessage } from '@/lib/chat'
import { advisorAnswer, nextQuestion, preferJustAdded } from '@/lib/advisor'
import { filterChips, formatEngine } from '@/lib/car-format'

// Небольшая карточка: только поля, которые читает советчик
const car = (name: string, price: number, median: number, year: number, km: number) =>
  ({ carId: name, name, price_zl: price, market_median: median, year, mileage_km: km }) as Car

const user = (text: string): ChatMessage => ({ id: text, role: 'user', parts: [{ type: 'text', text }] }) as ChatMessage
const searchResult = (cars: Car[], answer: string): ChatMessage =>
  ({
    id: answer,
    role: 'assistant',
    parts: [
      { type: 'tool-searchCars', state: 'output-available', output: { docs: cars, appliedParams: {} } },
      { type: 'text', text: answer },
    ],
  }) as unknown as ChatMessage

const shown = [
  car('Toyota Yaris', 30000, 39000, 2020, 90000),
  car('Fiat Panda', 20000, 21000, 2015, 300000),
  car('Kia Rio', 35000, 34000, 2019, 60000),
]
const chat = [user('toyota do 40 tys'), searchResult(shown, 'Найдено машин: 3.')]

test('«какая лучше?» выбирает самую выгодную и не берёт машину с огромным пробегом', () => {
  const answer = advisorAnswer('какая из них лучше?', chat, 'ru')
  assert.ok(answer?.includes('Toyota Yaris'), answer ?? '')
})

test('«какая лучше» с опечатками: najleprza, лутше', () => {
  for (const q of ['która z nich najleprza', 'ktora najlepsza?', 'która lepiej?', 'какая из них лутше']) {
    assert.ok(advisorAnswer(q, chat, 'pl')?.includes('Toyota Yaris'), q)
  }
})

test('«pokaż ją» после совета даёт ссылку на ту машину, которую назвал советчик', () => {
  const advice = advisorAnswer('która najlepsza?', chat, 'pl')!
  const withAdvice = [...chat, user('która najlepsza?'), { id: 'a', role: 'assistant', parts: [{ type: 'text', text: advice }] } as ChatMessage]
  for (const q of ['a pokaż ją', 'покажи её', 'show it']) {
    assert.ok(advisorAnswer(q, withAdvice, 'pl')?.includes('/listing/'), q)
  }
  // без названной машины — переспрашиваем, какую показать
  assert.ok(advisorAnswer('a pokaż ją', chat, 'pl')?.startsWith('Które auto'))
})

test('живые диалоги: «ktura najlebsza», «покажи» одним словом, «покажи вторую», «сколько ей лет?»', () => {
  assert.ok(advisorAnswer('ktura najlebsza', chat, 'pl')?.includes('Toyota Yaris'))
  const advice = advisorAnswer('какая лучше?', chat, 'ru')!
  const withAdvice = [...chat, user('какая лучше?'), { id: 'b', role: 'assistant', parts: [{ type: 'text', text: advice }] } as ChatMessage]
  assert.ok(advisorAnswer('покажи', withAdvice, 'ru')?.includes('/listing/Toyota%20Yaris'))
  assert.ok(advisorAnswer('а сколько ей лет?', withAdvice, 'ru')?.startsWith('Toyota Yaris'))
  assert.ok(advisorAnswer('pokaż drugą', chat, 'pl')?.includes('/listing/Fiat%20Panda'))
  // машину не называли — переспрашиваем, а не здороваемся
  assert.ok(advisorAnswer('покажи эту', chat, 'ru')?.startsWith('Какую именно'))
})

test('две машины с одним названием — ссылка на ту, чью цену назвал советчик', () => {
  const twins = [car('Dacia Jogger', 43500, 43700, 2022, 56000), { ...car('Dacia Jogger', 38400, 43700, 2022, 42000), carId: 'cheap' } as Car]
  const talk = [user('kombi'), searchResult(twins, 'Znaleziono: 2.')]
  const advice = advisorAnswer('która najlepsza?', talk, 'pl')!
  const withAdvice = [...talk, user('która najlepsza?'), { id: 'c', role: 'assistant', parts: [{ type: 'text', text: advice }] } as ChatMessage]
  assert.ok(advisorAnswer('pokaż ją', withAdvice, 'pl')?.includes('/listing/cheap'))
})

test('«покажи самую дешёвую» — ссылка на самую дешёвую из показанных; совет заканчивается конкретным предложением', () => {
  assert.ok(advisorAnswer('покажи самую дешёвую', chat, 'ru')?.includes('/listing/Fiat%20Panda'))
  assert.ok(advisorAnswer('какая лучше?', chat, 'ru')?.endsWith('Ограничить пробег до 100 000 км?'))
})

test('«вот эта первая норм?» оценивает первую карточку, «а вторая?» — вторую', () => {
  assert.ok(advisorAnswer('вот эта первая норм?', chat, 'ru')?.startsWith('Toyota Yaris'))
  assert.ok(advisorAnswer('а вторая?', chat, 'ru')?.startsWith('Fiat Panda'))
})

test('«что по пробегу у них?» отвечает по показанным машинам', () => {
  const answer = advisorAnswer('а чё по пробегу у них?', chat, 'ru') ?? ''
  assert.match(answer, /60 000/)
  assert.match(answer, /300 000/)
})

test('обычный поиск — не вопрос к советчику', () => {
  assert.equal(advisorAnswer('а дизельные?', chat, 'ru'), null)
})

test('следующий вопрос: сначала бюджет, и второй раз его не задаём', () => {
  assert.equal(nextQuestion({}, 500, 'ru', []), 'Какой у тебя бюджет?')
  const asked = [searchResult([], 'Найдено машин: 500. Какой у тебя бюджет?')]
  assert.notEqual(nextQuestion({}, 500, 'ru', asked), 'Какой у тебя бюджет?')
})

test('«сузить» не предлагает уже выбранную коробку', () => {
  const q = nextQuestion({ priceMax: 30000, bodyTypes: ['kombi'], transmission: 'Automatic' }, 500, 'ru', [])
  assert.ok(q.startsWith('Вариантов много'), q)
  assert.ok(!q.includes('коробка'), q)
})

test('при нуле первым предлагаем снять только что добавленный фильтр', () => {
  const hints = [
    { filter: 'brand', countWithout: 50 },
    { filter: 'year', countWithout: 10 },
  ]
  const sorted = preferJustAdded(hints, { brands: ['bmw'], yearMin: 2015 }, { brands: ['bmw'] })
  assert.equal(sorted[0].filter, 'year')
})

test('чипы: объём двигателя и пробег «от – до»', () => {
  assert.equal(formatEngine(2998), '3.0 l')
  const chips = filterChips({ engineMin: 2950, engineMax: 3049, mileageMin: 50000, mileageMax: 90000 }, 'ru')
  assert.ok(chips.includes('3.0 l'), chips.join(' | '))
  assert.ok(chips.some((c) => c.includes('50') && c.includes('90')), chips.join(' | '))
})

test('«а какие города есть?» — список городов, а не «не понял»', () => {
  for (const [text, locale] of [['а какие города есть?', 'ru'], ['w jakich miastach?', 'pl'], ['which cities do you have?', 'en']] as const) {
    const answer = advisorAnswer(text, chat, locale) ?? ''
    assert.match(answer, /Warszawa/, text)
    assert.match(answer, /Gdańsk/, text)
  }
})

test('«в Гданьске» — это фильтр, а не вопрос про список городов', () => {
  assert.equal(advisorAnswer('в гданьске', chat, 'ru'), null)
})

test('чипы мощности: «от», «до» и диапазон', () => {
  assert.ok(filterChips({ horsepowerMin: 120 }, 'pl').includes('≥ 120 HP'))
  assert.ok(filterChips({ horsepowerMax: 200 }, 'pl').includes('≤ 200 HP'))
  assert.ok(filterChips({ horsepowerMin: 120, horsepowerMax: 200 }, 'pl').includes('120 – 200 HP'))
})
