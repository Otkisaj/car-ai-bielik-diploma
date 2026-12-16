/**
 * На каком языке отвечать: на том, на котором пишет пользователь.
 * Кириллица → русский, польские буквы или польские слова → польский, английские слова → английский.
 * Если по сообщению не понять («bmw», «ok», «123») — берём язык прошлых сообщений, а потом язык сайта.
 */
import type { ChatMessage } from '@/lib/chat'
import type { Locale } from '@/lib/i18n'

const POLISH_LETTERS = /[ąćęłńśźż]/i
const POLISH_WORDS =
  /(?<!\p{L})(szukam|szukasz|chc[eę]|pokaż|pokaz|jaki\p{L}*|kt[oó]r\p{L}*|samoch\p{L}*|auta|aut|tylko|albo|czy|mo[zż]e|dla|tys|zł|zl|cena|cen[eęy]|budżet|budzet|rodzin\p{L}*|benzyn\p{L}*|teraz|zostaw|usu[nń]|ile|mam|nie|jest|s[aą]|tak|dzi[eę]kuj\p{L}*|cze[sś][cć]|dzie[nń] dobry|prosz[eę]|ok[oó]ło|powy[zż]ej|poni[zż]ej|miasto|przebieg\p{L}*|skrzyni\p{L}*|mocy|koni|dzi[eę]ki|drug\p{L}*|pierwsz\p{L}*|trzeci\p{L}*|najl\p{L}*|lepsz\p{L}*|jej|niej|ma)(?!\p{L})/giu
const ENGLISH_WORDS =
  /(?<!\p{L})(want|show|looking|for|car|cars|under|over|cheap|cheaper|the|an|need|with|without|what|which|how|please|me|my|family|budget|best|only|less|more|than|and|or|is|are|any|some|hello|hi|thanks|thank|price|mileage|gearbox|fuel|city|remove|keep)(?!\p{L})/giu

function count(re: RegExp, text: string): number {
  return text.match(re)?.length ?? 0
}

/** Язык одного текста или null, если по нему не понять. */
export function detectLanguage(text: string): Locale | null {
  const letters = text.replace(/[^\p{L}]/gu, '')
  if (!letters) return null
  const cyrillic = count(/\p{Script=Cyrillic}/gu, letters)
  if (cyrillic >= 2 && cyrillic >= letters.length / 3) return 'ru'
  const pl = count(POLISH_WORDS, text) + (POLISH_LETTERS.test(text) ? 2 : 0)
  const en = count(ENGLISH_WORDS, text)
  if (pl === 0 && en === 0) return null
  return pl >= en ? 'pl' : 'en'
}

const messageText = (m: ChatMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' ')

/** Язык ответа: последнее сообщение пользователя, по которому язык понятен; иначе язык сайта. */
export function replyLanguage(messages: readonly ChatMessage[], siteLocale: Locale): Locale {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const found = detectLanguage(messageText(messages[i]))
    if (found) return found
  }
  return siteLocale
}
