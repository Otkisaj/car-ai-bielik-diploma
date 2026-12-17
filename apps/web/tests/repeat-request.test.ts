/** «no przecież prosiłem» после ответа — повторяем прошлую просьбу, а не «не понял». */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ChatMessage } from '@/lib/chat'
import { withRepeatedRequest } from '@/lib/repeat-request'

const msg = (role: 'user' | 'assistant', text: string): ChatMessage => ({ id: text, role, parts: [{ type: 'text', text }] }) as ChatMessage
const talk = [msg('user', 'dłuższe trasy, musi być w dizlu'), msg('assistant', 'Znaleziono ofert: 8881 (diesel). Jaki masz budżet?')]
const lastText = (m: ChatMessage[]) => (m.at(-1)!.parts[0] as { text: string }).text

test('жалоба «я же просил» → прошлая просьба', () => {
  for (const complaint of ['no przecież prosiłem', 'я же просил', 'I already said']) {
    assert.equal(lastText(withRepeatedRequest([...talk, msg('user', complaint)])), 'dłuższe trasy, musi być w dizlu', complaint)
  }
})

test('обычное сообщение и жалоба с новыми условиями не трогаем', () => {
  const plain = [...talk, msg('user', 'tak')]
  assert.equal(withRepeatedRequest(plain), plain)
  const longer = [...talk, msg('user', 'я же просил седан')]
  assert.equal(withRepeatedRequest(longer), longer)
})

test('жалоба после предложения бота — это согласие («ok»)', () => {
  const offered = [msg('user', 'dłuższe trasy'), msg('assistant', 'Na długie trasy zwykle opłaca się diesel albo hybryda. Pokazać diesle i hybrydy?')]
  assert.equal(lastText(withRepeatedRequest([...offered, msg('user', 'no przecież prosiłem')])), 'ok')
})
