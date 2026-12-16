/** Ассистент отвечает на языке сообщения, а не на языке интерфейса. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ChatMessage } from '@/lib/chat'
import { detectLanguage, replyLanguage } from '@/lib/reply-language'

const user = (text: string): ChatMessage => ({ id: text, role: 'user', parts: [{ type: 'text', text }] }) as ChatMessage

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

test('«bmw» после польского сообщения — ответ по-польски, даже если сайт на русском', () => {
  assert.equal(replyLanguage([user('szukam auta do 50 tys'), user('bmw')], 'ru'), 'pl')
})

test('сменил язык посреди разговора — отвечаем на новом', () => {
  assert.equal(replyLanguage([user('szukam auta do 50 tys'), user('а дизельные есть?')], 'pl'), 'ru')
})

test('ничего не понятно — язык сайта', () => {
  assert.equal(replyLanguage([user('bmw'), user('123')], 'en'), 'en')
})

test('«a druga?» и «dzieki» — польский, а не английский', () => {
  assert.equal(detectLanguage('a druga?'), 'pl')
  assert.equal(detectLanguage('dzieki'), 'pl')
  assert.equal(detectLanguage('show me a car'), 'en')
})
