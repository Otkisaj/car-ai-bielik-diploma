/** Serwis mówi tylko po polsku: na wiadomość po rosyjsku albo angielsku odpowiadamy, że rozmawiamy po polsku. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectLanguage, writesNotPolish } from '@/lib/reply-language'

test('язык по одному сообщению', () => {
  const cases: [string, string | null][] = [
    ['хочу бмв до 30 тысяч', 'ru'],
    ['бюджет 100 касарей', 'ru'],
    ['szukam auta do 50 tys', 'pl'],
    ['pokaż samochód dobry do 20 klocków', 'pl'],
    ['teraz zostaw tylko powyżej 120 mocy', 'pl'],
    ['toyota albo renault', 'pl'],
    ['I want a family car under 60k', 'en'],
    ['show me cheap diesel cars', 'en'],
    ['more than 150 horsepower', 'en'],
    ['bmw', null],
    ['ok', null],
    ['123', null],
  ]
  for (const [text, lang] of cases) assert.equal(detectLanguage(text), lang, text)
})

test('po rosyjsku i angielsku — „rozmawiam tylko po polsku”; krótkie «bmw», «ok» i polski — normalnie', () => {
  for (const text of ['хочу бмв до 30 тысяч', 'show me cheap diesel cars']) assert.equal(writesNotPolish(text), true, text)
  for (const text of ['szukam auta do 50 tys', 'bmw', 'ok', '123', 'toyota corolla automat']) assert.equal(writesNotPolish(text), false, text)
})

test('«a druga?» и «dzieki» — польский, а не английский', () => {
  assert.equal(detectLanguage('a druga?'), 'pl')
  assert.equal(detectLanguage('dzieki'), 'pl')
  assert.equal(detectLanguage('show me a car'), 'en')
})

test('польская болтовня без польских букв — тоже польский', () => {
  for (const text of ['JAK SpraWy?/', 'jak leci', 'siema, co tam', 'hej, co słychać', 'dobra, jeszcze tańsze']) {
    assert.equal(detectLanguage(text), 'pl', text)
  }
  // английское и русское не ломаем
  assert.equal(detectLanguage('how are you?'), 'en')
  assert.equal(detectLanguage('как дела?'), 'ru')
})
