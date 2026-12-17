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
const chat = [user('toyota do 40 tys'), searchResult(shown, 'Znaleziono ofert: 3.')]
// rozmowa po radzie «która najlepsza?» — do pytań «pokaż ją», «dlaczego ta?»
const afterAdvice = (id: string) => {
  const advice = advisorAnswer('która najlepsza?', chat)!
  return [...chat, user('która najlepsza?'), { id, role: 'assistant', parts: [{ type: 'text', text: advice }] } as ChatMessage]
}

test('«która najlepsza?» wybiera najkorzystniejszą i nie bierze auta z ogromnym przebiegiem', () => {
  const answer = advisorAnswer('która z nich najlepsza?', chat)
  assert.ok(answer?.includes('Toyota Yaris'), answer ?? '')
})

test('«która najlepsza» z literówkami i innymi słowami', () => {
  for (const q of ['jak sam myslisz jakie jest najleprze ze znalezionych', 'które najlepsze spośród pokazanych', 'która z nich najleprza', 'ktora najlepsza?', 'która lepiej?', 'ktura najlebsza']) {
    assert.ok(advisorAnswer(q, chat)?.includes('Toyota Yaris'), q)
  }
})

test('«pokaż ją» po radzie daje link do auta, które wskazał doradca', () => {
  for (const q of ['a pokaż ją', 'pokaż']) {
    assert.ok(advisorAnswer(q, afterAdvice('a'))?.includes('/listing/Toyota%20Yaris'), q)
  }
  // auto nie zostało wskazane — dopytujemy, które pokazać
  assert.ok(advisorAnswer('a pokaż ją', chat)?.startsWith('Które auto'))
  assert.ok(advisorAnswer('pokaż drugą', chat)?.includes('/listing/Fiat%20Panda'))
})

test('dwa auta o tej samej nazwie — link do tego, którego cenę podał doradca', () => {
  const twins = [car('Dacia Jogger', 43500, 43700, 2022, 56000), { ...car('Dacia Jogger', 38400, 43700, 2022, 42000), carId: 'cheap' } as Car]
  const talk = [user('kombi'), searchResult(twins, 'Znaleziono: 2.')]
  const advice = advisorAnswer('która najlepsza?', talk)!
  const withAdvice = [...talk, user('która najlepsza?'), { id: 'c', role: 'assistant', parts: [{ type: 'text', text: advice }] } as ChatMessage]
  assert.ok(advisorAnswer('pokaż ją', withAdvice)?.includes('/listing/cheap'))
})

test('«pokaż najtańszą» — link do najtańszej; rada kończy się konkretną propozycją', () => {
  assert.ok(advisorAnswer('pokaż najtańszą', chat)?.includes('/listing/Fiat%20Panda'))
  assert.ok(advisorAnswer('która najlepsza?', chat)?.endsWith('Ograniczyć przebieg do 100 000 km?'))
})

test('«dlaczego ta?» wyjaśnia wybór; drożej niż rynek — tak piszemy', () => {
  for (const q of ['dlaczego ta?', 'czemu akurat ta?']) {
    assert.ok(advisorAnswer(q, afterAdvice('w'))?.startsWith('Porównuję'), q)
  }
  const pricey = [car('Honda Civic', 141600, 122650, 2026, 1493)]
  const talk = [user('honda'), searchResult(pricey, 'Znaleziono: 1.')]
  assert.ok(advisorAnswer('która najlepsza?', talk)?.includes('15% drożej niż mediana'))
})

test('slang: «która spoko», «co bierzemy», «dawaj link»', () => {
  for (const q of ['która spoko?', 'co bierzemy', 'co byś wziął?']) {
    assert.ok(advisorAnswer(q, chat)?.includes('Toyota Yaris'), q)
  }
  assert.ok(advisorAnswer('dawaj link', afterAdvice('s'))?.includes('/listing/'))
})

test('«a nr 2 warto?» ocenia drugą kartę', () => {
  assert.ok(advisorAnswer('a nr 2 warto?', chat)?.includes('Fiat Panda'))
})

test('«jaki mają przebieg?» odpowiada o pokazanych autach', () => {
  const answer = advisorAnswer('a jaki mają przebieg?', chat) ?? ''
  assert.match(answer, /60 000/)
  assert.match(answer, /300 000/)
})

test('zwykłe szukanie — to nie pytanie do doradcy', () => {
  assert.equal(advisorAnswer('a diesle?', chat), null)
})

test('następne pytanie: najpierw budżet i drugi raz go nie zadajemy', () => {
  assert.equal(nextQuestion({}, 500, 'pl', []), 'Jaki masz budżet?')
  const asked = [searchResult([], 'Znaleziono ofert: 500. Jaki masz budżet?')]
  assert.notEqual(nextQuestion({}, 500, 'pl', asked), 'Jaki masz budżet?')
})

test('«zawęzić» nie proponuje już wybranej skrzyni', () => {
  const q = nextQuestion({ priceMax: 30000, bodyTypes: ['kombi'], transmission: 'Automatic' }, 500, 'pl', [])
  assert.ok(q.startsWith('Ofert jest dużo'), q)
  assert.ok(!q.includes('skrzynia'), q)
})

test('przy zerze najpierw proponujemy usunąć dopiero co dodany filtr', () => {
  const hints = [
    { filter: 'brand', countWithout: 50 },
    { filter: 'year', countWithout: 10 },
  ]
  const sorted = preferJustAdded(hints, { brands: ['bmw'], yearMin: 2015 }, { brands: ['bmw'] })
  assert.equal(sorted[0].filter, 'year')
})

test('chipy: pojemność silnika i przebieg „od – do”', () => {
  assert.equal(formatEngine(2998), '3.0 l')
  const chips = filterChips({ engineMin: 2950, engineMax: 3049, mileageMin: 50000, mileageMax: 90000 }, 'pl')
  assert.ok(chips.includes('3.0 l'), chips.join(' | '))
  assert.ok(chips.some((c) => c.includes('50') && c.includes('90')), chips.join(' | '))
})

test('«w jakich miastach?» — lista miast, a nie „nie rozumiem”', () => {
  const answer = advisorAnswer('w jakich miastach?', chat) ?? ''
  assert.match(answer, /Warszawa/)
  assert.match(answer, /Gdańsk/)
})

test('«w Gdańsku» — to filtr, a nie pytanie o listę miast', () => {
  assert.equal(advisorAnswer('w gdańsku', chat), null)
})

test('chipy mocy: „od”, „do” i zakres', () => {
  assert.ok(filterChips({ horsepowerMin: 120 }, 'pl').includes('≥ 120 HP'))
  assert.ok(filterChips({ horsepowerMax: 200 }, 'pl').includes('≤ 200 HP'))
  assert.ok(filterChips({ horsepowerMin: 120, horsepowerMax: 200 }, 'pl').includes('120 – 200 HP'))
})

test('«porównaj pierwszą i drugą» — porównanie dwóch kart, a nie „nie na temat”', () => {
  const answer = advisorAnswer('porównaj pierwszą i drugą', chat)!
  assert.ok(answer.includes('Nr 1 — Toyota Yaris') && answer.includes('Nr 2 — Fiat Panda'), answer)
  assert.ok(advisorAnswer('porównaj pierwszą i trzecią', chat)!.includes('Nr 3 — Kia Rio'))
  assert.ok(advisorAnswer('porównaj je', chat)!.startsWith('Nr 1 — Toyota Yaris'))
})

test('«na długie trasy» — rada o paliwie i o przeznaczenie już nie pytamy', () => {
  assert.ok(advisorAnswer('na długie trasy', [user('na długie trasy')])?.endsWith('Pokazać diesle i hybrydy?'))
  const talk = [user('na długie trasy'), user('do 60 tys')]
  assert.ok(!nextQuestion({ priceMax: 60000 }, 5000, 'pl', talk).startsWith('Do czego auto'))
})

test('«a jaki ma przebieg?» — w odpowiedzi jest sam przebieg', () => {
  assert.ok(advisorAnswer('a jaki ona ma przebieg?', afterAdvice('m'))?.includes('przebieg 90 000 km'))
})

test('sortowanie widać w chipach', () => {
  assert.deepEqual(filterChips({ sort: 'price_asc' }, 'pl'), ['najtańsze najpierw'])
})

test('«porównaj dwie najlepsze», potem «pokaż ich» i «pokaż nr 2»', () => {
  const four = [...shown, car('Skoda Fabia', 25000, 32000, 2018, 80000)]
  const talk = [user('auta do 40 tys'), searchResult(four, 'Znaleziono ofert: 4.')]
  // dwie najlepsze według tej samej oceny co «która najlepsza» (Yaris i Fabia), a nie dwie pierwsze karty
  const compared = advisorAnswer('a porównaj dwie najleprze', talk)!
  assert.ok(compared.startsWith('Nr 1 — Toyota Yaris') && compared.includes('Nr 4 — Skoda Fabia'), compared)
  const after = [...talk, user('a porównaj dwie najleprze'), { id: 'c', role: 'assistant', parts: [{ type: 'text', text: compared }] } as ChatMessage]
  for (const q of ['pokaż ich', 'pokaż je', 'pokaż obie']) {
    const links = advisorAnswer(q, after) ?? ''
    assert.ok(links.includes('[Toyota Yaris') && links.includes('[Skoda Fabia') && !links.includes('Fiat Panda'), `${q}: ${links}`)
  }
  assert.ok(advisorAnswer('pokaż nr 2', after)?.includes('[Fiat Panda'))
  assert.ok(advisorAnswer('pokaż nr 4', after)?.includes('[Skoda Fabia'))
  assert.ok(advisorAnswer('a nr 3 warto?', after)?.includes('Kia Rio'))
})

test('numer karty nie myli się z liczbami z zapytania', () => {
  assert.equal(advisorAnswer('pokaż auta do 50 tys', chat), null)
  assert.equal(advisorAnswer('pokaż auta z 2015', chat), null)
})
