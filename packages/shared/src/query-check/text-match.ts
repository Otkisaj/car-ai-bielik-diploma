/**
 * Простое сравнение слов «на слух» — для опечаток и русского написания марок.
 *
 * Идея: русское и польское/английское слово переводим в один «ключ» латиницей и
 * упрощаем (o→a, w→v, y→i, двойные буквы → одна). Тогда «шкода», «škoda» и «skoda»
 * дают один ключ, а «актавия» и «octavia» — тоже один ("aktavia").
 * Библиотеки не используем: правил немного, и так понятнее, что происходит.
 */

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e',
  ю: 'iu', я: 'ia', і: 'i', ї: 'i', є: 'e', ґ: 'g',
}

/** Нижний регистр, без польских/чешских значков: "Škoda Łódź" → "skoda lodz". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
}

/** Ключ слова для сравнения «на слух». */
export function soundKey(word: string): string {
  let s = [...fold(word)].map((ch) => CYRILLIC[ch] ?? ch).join('')
  s = s
    .replace(/sch|sz|sh/g, 's')
    .replace(/zh/g, 'z')
    .replace(/ch/g, 'h')
    .replace(/ph/g, 'f')
    .replace(/c(?=[eiy])/g, 's') // citroen ≈ ситроен
    .replace(/ck|c|q/g, 'k') // octavia ≈ октавия
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/[yj]/g, 'i')
    .replace(/o/g, 'a') // «аканье»: актавия ≈ октавия
    .replace(/[^a-z0-9]/g, '')
    .replace(/(.)\1+/g, '$1') // королла → karala, corolla → karala
  return s
}

/** Расстояние Левенштейна (сколько букв поменять/вставить/удалить). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    prev = cur
  }
  return prev[b.length]
}

/** Слова текста. Точку оставляем ради "id.3", дефис режем ("cx-5" → "cx", "5"). */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}.]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean)
}

// частые слова, которые случайно похожи на марки/модели («можно» ≈ «mazda», «cargo»/«карта» ≈ «corsa»). Их не исправляем.
const COMMON_WORDS = new Set([
  'mazna', 'magu', 'mage', 'moze', 'mozet', 'nada', 'hanta', 'kanda', 'palas', 'tata',
  'kars', 'seni', 'kambi', 'karga', 'karta', 'marka', 'miasta', 'mesta', 'garad', 'spart', 'vagan',
]) // уже в виде ключей soundKey

// окончания падежей после перевода в ключ: тойоту, шкоду, мерседесом, форда, октавию…
const ENDINGS = /^(a|u|e|i|am|ai|ei|ami|ah|av|iu|em|ie|iem)?$/

/**
 * Похоже ли слово (или пара соседних слов) на заданное название.
 * fuzzy=false — только точное совпадение ключа (так было раньше, для сравнения).
 * allowShortTypo=false — не допускать 1-буквенную замену для коротких (5 символов) моделей без указанной марки.
 */
export function sameName(textKey: string, nameKey: string, fuzzy = true, allowShortTypo = true): boolean {
  if (!textKey || !nameKey) return false
  if (textKey === nameKey) return true
  if (!fuzzy) return false
  // падежное окончание: «тойоту» = «тойота» + другое окончание
  const stem = nameKey.length >= 4 && /[aeiu]$/.test(nameKey) ? nameKey.slice(0, -1) : nameKey
  // Одно лишь совпадение с укороченной основой не считается названием:
  // английское "cars" иначе превращалось в модель Corsa.
  if (stem.length >= 3 && textKey.startsWith(stem) && textKey.length > stem.length && ENDINGS.test(textKey.slice(stem.length))) return true
  // опечатка в одну букву — только для длинных слов, иначе слишком много ложных совпадений.
  // В кодах моделей цифры важны: xc60 и xc90 — разные машины
  if (/\d/.test(textKey + nameKey) || COMMON_WORDS.has(textKey)) return false
  const minLen = allowShortTypo ? 5 : 6
  if (nameKey.length >= minLen && Math.abs(textKey.length - nameKey.length) <= 1) {
    return editDistance(textKey, nameKey) <= 1
  }
  return false
}

/** Все фразы из 1–3 соседних слов, уже в виде ключей (для «seria 3», «model y», «c-класс»). */
export function phraseKeys(text: string): { key: string; start: number; size: number }[] {
  const list = words(text)
  const out: { key: string; start: number; size: number }[] = []
  for (let i = 0; i < list.length; i++) {
    for (let size = 1; size <= 3 && i + size <= list.length; size++) {
      out.push({ key: soundKey(list.slice(i, i + size).join('')), start: i, size })
    }
  }
  return out
}
