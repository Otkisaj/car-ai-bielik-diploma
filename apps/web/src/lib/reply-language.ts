/**
 * Сервис говорит только по-польски (так решили с преподавателем: Bielik — польская модель).
 * Здесь только проверка, на каком языке написал клиент: на русское или английское сообщение
 * вежливо отвечаем по-польски, что разговариваем только по-польски.
 */
type Lang = 'pl' | 'en' | 'ru'

const POLISH_LETTERS = /[ąćęłńśźż]/i
const POLISH_WORDS =
  /(?<!\p{L})(szukam|szukasz|chc[eę]|pokaż|pokaz|jaki\p{L}*|kt[oó]r\p{L}*|samoch\p{L}*|auta|aut|tylko|albo|czy|mo[zż]e|dla|tys|zł|zl|cena|cen[eęy]|budżet|budzet|rodzin\p{L}*|benzyn\p{L}*|teraz|zostaw|usu[nń]|ile|mam|nie|jest|s[aą]|tak|dzi[eę]kuj\p{L}*|cze[sś][cć]|dzie[nń] dobry|prosz[eę]|ok[oó]ło|powy[zż]ej|poni[zż]ej|miasto|przebieg\p{L}*|skrzyni\p{L}*|mocy|koni|dzi[eę]ki|drug\p{L}*|pierwsz\p{L}*|trzeci\p{L}*|najl\p{L}*|lepsz\p{L}*|jej|niej|ma|jak|spraw\p{L}*|leci|si[eę]|masz|co|s[lł]ycha[cć]|siema\p{L}*|elo|hej\p{L}*|witam|witaj\p{L}*|dobr\p{L}*|spoko|nara|musi|by[cć]|tras\p{L}*|przecie[zż]|prosi[lł]\p{L}*|jeszcze|wszystk\p{L}*|wi[eę]cej|mniej|ta[nń]sz\p{L}*|dro[zż]sz\p{L}*)(?!\p{L})/giu
const ENGLISH_WORDS =
  /(?<!\p{L})(want|show|looking|for|car|cars|under|over|cheap|cheaper|the|an|need|with|without|what|which|how|please|me|my|family|budget|best|only|less|more|than|and|or|is|are|any|some|hello|hi|thanks|thank|price|mileage|gearbox|fuel|city|remove|keep)(?!\p{L})/giu

function count(re: RegExp, text: string): number {
  return text.match(re)?.length ?? 0
}

/** Язык одного текста или null, если по нему не понять. */
export function detectLanguage(text: string): Lang | null {
  const letters = text.replace(/[^\p{L}]/gu, '')
  if (!letters) return null
  const cyrillic = count(/\p{Script=Cyrillic}/gu, letters)
  if (cyrillic >= 2 && cyrillic >= letters.length / 3) return 'ru'
  const pl = count(POLISH_WORDS, text) + (POLISH_LETTERS.test(text) ? 2 : 0)
  const en = count(ENGLISH_WORDS, text)
  if (pl === 0 && en === 0) return null
  return pl >= en ? 'pl' : 'en'
}

/** Сообщение явно не по-польски (кириллица или английские слова). Короткое «bmw», «ok», «123» — не считаем. */
export function writesNotPolish(text: string): boolean {
  const lang = detectLanguage(text)
  return lang === 'ru' || lang === 'en'
}

export const POLISH_ONLY = 'Rozmawiam tylko po polsku. Napisz proszę po polsku, czego szukasz — np. „kombi diesel do 40 tys.”.'
