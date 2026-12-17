/**
 * «Живой» ответ: факты считает код (черновик из шаблона поиска, «не нашёл» или медианы цены;
 * ответы советчика уже написаны полными предложениями и идут клиенту сразу),
 * а Bielik пишет по этим фактам ответ своими словами — можно подробнее и ближе к словам клиента.
 *
 * Модели мы не доверяем, код работает как редактор (editLiveReply):
 *   1) каждое предложение проверяем отдельно — с выдуманным числом, маркой, оценкой, ссылкой
 *      или вопросом предложение вычёркиваем; предложение без единого факта черновика («Chętnie pomogę!»,
 *      «Pozdrawiam», «W Twojej okolicy…») тоже: в нём модель обычно и выдумывает;
 *   2) в оставшемся тексте должны быть главное число черновика и все названия машин
 *      (по названиям чат потом понимает «pokaż ją»), язык — тот же.
 * Опустить второстепенное можно: оно есть на карточках. Выдумать нельзя ничего.
 * Не прошло — ещё одна попытка, потом черновик как есть. Сервис только польский.
 */
import { BRAND_VALUES } from '@car/shared'
import { writesNotPolish } from '@/lib/reply-language'
import { BIELIK_OPTIONS, BIELIK_SYSTEM, liveFormat, livePrompt } from '@/lib/bielik-prompt'

/** Сколько всего ждём живой ответ (обе попытки). Не успел — черновик. */
const LIVE_TIMEOUT_MS = 15000
/** Длиннее не показываем: лишние предложения отрезаем. */
const MAX_SENTENCES = 4

/**
 * Числа текста: «14 700» и «14.700» считаем одним числом 14700.
 * «40 tys.», «40 tysięcy», «30k» — это тысячи: клиенты так пишут бюджет, и модель повторяет за ними.
 * Без этого правильный ответ «do 40 tys. zł» при черновике «≤ 40 000 zł» отклонялся как новое число 40
 * (живые диалоги 2026-12-17: 10 таких отказов из 27).
 */
export function numbersIn(text: string): string[] {
  const thousands = text.replace(/(\d+(?:[.,]\d+)?)\s*(?:tys\.?|tysi[aąeę]c\p{L}*|k)(?!\p{L})/giu, (_, n: string) => String(Math.round(Number(n.replace(',', '.')) * 1000)))
  const joined = thousands.replace(/(\d)[\s\u00a0\u202f.](?=\d{3}(?!\d))/g, '$1')
  return (joined.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.'))
}

/**
 * Оценки, которые модель любит добавлять от себя («rozsądny przebieg» при 341 700 км). Можно, только если они есть в черновике.
 * «Ceny zaczynają się od…», «najtańszy», «najdroższy» — тоже сюда: так модель выдаёт медиану за самую низкую или высокую цену.
 */
const JUDGMENTS = /(rozs[aą]dn|niski|nisk[aie]|ma[lł][yae]\s+przebieg|[sś]wietn|idealn|doskona[lł]|oszcz[eę]dn|niezawodn|ekonomiczn|bezpieczn|komfortow|wyj[aą]tkow|okazj|super|[sś]redni|average|средн|polecam|gwarant|reasonable|great|perfect|reliable|разумн|отличн|идеальн|надёжн|выгодн|median|rynk|rynek|okolic|polsce|zaczyna|najta[nń]sz|najdro[zż]sz)\p{L}*/giu

/**
 * Числа словами: цифры проверяет numbersIn, а «trzy z nich są w przedziale cenowym» модель пишет от себя
 * (живой диалог 2026-12-17, в черновике такого не было). Можно, только если слово есть в черновике.
 */
const NUMBER_WORDS = /(?<!\p{L})(?<!\d\s?)(?:jed(?:en|n[aąeoy]|nego|nej)|dw(?:a|ie|óch|u|oma)|trz(?:y|ech|ema)|czter(?:y|ech|ema)|pi[eę][cć]|sze[sś][cć]|siedem|osiem|dziewi[eę][cć]|dziesi[eę][cć]|kilk(?:a|u|oma)|kilkana[sś]cie|kilkadziesi[aą]t|po[lł]ow\p{L}*|wi[eę]kszo[sś][cć]\p{L}*|setk\p{L}*|setek|tysi[aą]c\p{L}*)(?!\p{L})/giu

/** Марки, которые упомянуты в тексте. */
function brandsIn(text: string): string[] {
  return [...new Set(BRAND_VALUES)].filter((b) => new RegExp(`(?<!\\p{L})${b}(?!\\p{L})`, 'iu').test(text))
}

/** Полные названия машин из черновика («Honda Civic XI 2.0 e:HEV 184 KM Executive») — по ним чат потом понимает «покажи её». */
function carNamesIn(text: string): string[] {
  const brands = [...new Set(BRAND_VALUES)].join('|')
  return text.match(new RegExp(`(?<!\\p{L})(?:${brands})\\s+[^,(—\\n]+`, 'giu'))?.map((s) => s.trim()) ?? []
}

/** Главное число черновика: первое число от 10, не считая названий машин и годов (сколько найдено, цена выбранной машины). */
function mainNumber(draft: string): string | undefined {
  let rest = draft
  for (const name of carNamesIn(draft)) rest = rest.replace(name, ' ')
  return numbersIn(rest).find((n) => Number(n) >= 10 && !(Number(n) >= 1950 && Number(n) <= 2035))
}

/** Черновик делим на текст и вопрос в конце. Вопрос не трогаем: по нему чат понимает ответ «да». */
export function splitQuestion(draft: string): { body: string; question: string } {
  const m = draft.trim().match(/^([\s\S]*[.!…])\s+([^.!?]*\?)$/)
  return m ? { body: m[1], question: m[2] } : { body: draft.trim(), question: '' }
}

/** Предложения текста. Точку в числах («1.2 PureTech») и в сокращениях («2019 r.», «np.») не считаем концом. */
export function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=(?<!(?:^|[\s(])(?:r|np|ok|tj|nr|tzw|ul|wg|m\.in))[.!…?])\s+(?=[\p{Lu}\d])/u)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Что не так с одним предложением модели, или null. */
function sentenceProblem(sentence: string, draft: string): string | null {
  if (/[<>{}]|https?:|\]\(|\?/.test(sentence)) return 'forbidden_symbols'
  const draftNumbers = new Set(numbersIn(draft))
  const extra = numbersIn(sentence).find((n) => !draftNumbers.has(n))
  if (extra) return `new_number:${extra}`
  const draftLower = draft.toLowerCase()
  const numberWord = sentence.match(NUMBER_WORDS)?.find((w) => !draftLower.includes(w.toLowerCase()))
  if (numberWord) return `new_number:${numberWord}`
  const judgment = sentence.match(JUDGMENTS)?.find((w) => !draftLower.includes(w.toLowerCase().slice(0, 5)))
  if (judgment) return `new_judgment:${judgment}`
  const draftBrands = brandsIn(draft)
  const newBrand = brandsIn(sentence).find((b) => !draftBrands.includes(b))
  if (newBrand) return `new_brand:${newBrand}`
  // в предложении нет ни числа, ни марки из черновика — это «вода» или выдумка без цифр
  const hasFact = numbersIn(sentence).some((n) => draftNumbers.has(n)) || brandsIn(sentence).length > 0
  if (!hasFact) return 'no_facts'
  return null
}

/**
 * Редактор ответа модели: вычёркивает предложения с выдумками и проверяет, что главное осталось.
 * problem = null — text можно показать; cut — сколько предложений вычеркнули.
 */
export function editLiveReply(draft: string, live: string): { text: string; problem: string | null; cut: number } {
  if (!live.trim()) return { text: '', problem: 'empty', cut: 0 }
  const sentences = sentencesOf(live)
  const kept: string[] = []
  let firstProblem: string | null = null
  for (const s of sentences) {
    const problem = sentenceProblem(s, draft)
    if (problem) firstProblem ??= problem
    else kept.push(s)
  }
  const text = kept.slice(0, MAX_SENTENCES).join(' ')
  const cut = sentences.length - kept.length
  if (!text) return { text, problem: firstProblem ?? 'empty', cut }
  if (writesNotPolish(text)) return { text, problem: 'language', cut }
  const main = mainNumber(draft)
  if (main && !numbersIn(text).includes(main)) return { text, problem: `lost_number:${main}`, cut }
  // название целиком и без «хвоста»: «Ambition» → «Ambitioni» тоже потеря
  const lostName = carNamesIn(draft).find((name) => !text.split(name).slice(1).some((after) => !/^\p{L}/u.test(after)))
  if (lostName) return { text, problem: `lost_car_name:${lostName}`, cut }
  return { text, problem: null, cut }
}

/** Причина, по которой текст модели нельзя показать, или null — если можно. */
export function checkLiveReply(draft: string, live: string): string | null {
  return editLiveReply(draft, live).problem
}

const GREETING_START = /^\s*(?:dzie[nń]\s+dobry|cze[sś][cć]|witaj\p{L}*|hej|hello|hi)\s*[!,.]?\s*/iu
const PLURAL_FEW: Record<string, string> = { ofert: 'oferty', aut: 'auta', 'samochodów': 'samochody' }

/** Мелкие огрехи модели правим сами: приветствие посреди разговора, «– » между предложениями, «703 ofert» → «703 oferty». */
export function tidyLive(draft: string, live: string): string {
  let text = live
  if (!GREETING_START.test(draft)) text = text.replace(GREETING_START, '')
  text = text.replace(/^[–—-]\s*/, '').replace(/([.!…])\s*[–—-]\s+/g, '$1 ')
  // 2–4 (кроме 12–14) → «oferty»; после предлогов с родительным падежом («z 22 aut», «do 23 aut») не трогаем
  text = text.replace(
    /(?<!(?:z|ze|spośród|wśród|od|do|około|ok\.|dla|bez|blisko)\s)(?<!\d)(\d+(?:[ \u00a0]\d{3})*)\s+(ofert|aut|samochodów)(?!\p{L})/giu,
    (whole: string, n: string, word: string) => {
      const v = Number(n.replace(/\D/g, ''))
      const few = v % 10 >= 2 && v % 10 <= 4 && !(v % 100 >= 12 && v % 100 <= 14)
      return few ? `${n} ${PLURAL_FEW[word.toLowerCase()]}` : whole
    },
  )
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function cleanModelText(text: string): string {
  // модель иногда сначала повторяет JSON из задания разбора, а потом пишет «Odpowiedź: …» — берём только ответ
  const answerAt = text.search(/odpowied[zź]\s*:(?![\s\S]*odpowied[zź]\s*:)/i)
  return (answerAt >= 0 ? text.slice(answerAt) : text)
    .trim()
    .replace(/^(?:odpowied[zź]|answer|ответ|twoj\p{L}*\s+wersj\p{L}*|wersja)\s*:\s*/iu, '')
    .replace(/^["«„]|["»”]$/g, '')
    .replace(/\*\*/g, '')
    // эмодзи модель может сыпать десятками — убираем все
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Текст из ответа модели {"odpowiedz": "..."} (схема liveFormat). Обычный текст без JSON — как есть;
 * битый JSON или JSON без «odpowiedz» — пусто, такой ответ проверка не пропустит.
 */
export function readLiveAnswer(raw: string): string {
  const text = raw.trim()
  if (!text.startsWith('{')) return text
  try {
    const answer = (JSON.parse(text) as { odpowiedz?: unknown }).odpowiedz
    // модель иногда пишет перенос строки дважды экранированным — «\n» дошло бы до клиента буквами
    return typeof answer === 'string' ? answer.replace(/\\[nrt]/g, ' ') : ''
  } catch {
    return ''
  }
}

/**
 * Живой ответ по фактам черновика. Возвращает текст для пользователя и почему выбран он.
 * Две попытки за LIVE_TIMEOUT_MS; любая ошибка (таймаут, Ollama недоступна, проверка не прошла) — черновик.
 */
export async function liveReply(
  draft: string,
  context: { userText: string; earlier: string },
  model: string,
): Promise<{ text: string; status: string; outputTokens: number | null }> {
  // ссылки и пустые шаблоны не пересказываем
  if (process.env.LIVE_REPLY === 'off' || draft.includes('](')) return { text: draft, status: 'skipped', outputTokens: null }
  const { body, question } = splitQuestion(draft)
  if (!body || body.includes('?')) return { text: draft, status: 'skipped', outputTokens: null }
  // без фактов («не по теме», «помогу выбрать») переписывать нечего — модель только добавит своё
  if (!mainNumber(body) && !carNamesIn(body).length && !brandsIn(body).length) return { text: draft, status: 'skipped:no_facts', outputTokens: null }

  const prompt = livePrompt({ body, userText: context.userText, earlier: context.earlier })
  const deadline = Date.now() + LIVE_TIMEOUT_MS
  let outputTokens: number | null = null
  let status = 'error'
  for (let attempt = 1; attempt <= 2 && Date.now() < deadline; attempt++) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), deadline - Date.now())
    try {
      const response = await fetch((process.env.OLLAMA_URL ?? 'http://localhost:11434/v1').replace(/\/v1\/?$/, '/api/generate'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, stream: false, system: BIELIK_SYSTEM, prompt, format: liveFormat(), options: BIELIK_OPTIONS.live }),
        signal: controller.signal,
      })
      if (!response.ok) {
        status = `http_${response.status}`
        continue
      }
      const data = await response.json() as { response?: string; eval_count?: number }
      outputTokens = (outputTokens ?? 0) + (data.eval_count ?? 0)
      const live = tidyLive(body, cleanModelText(readLiveAnswer(data.response ?? '')))
      const edited = editLiveReply(body, live)
      if (edited.problem) {
        status = `rejected:${edited.problem}`
        continue
      }
      const text = question ? `${edited.text} ${question}` : edited.text
      return { text, status: `ok${attempt > 1 ? ':retry' : ''}${edited.cut ? `:cut${edited.cut}` : ''}`, outputTokens }
    } catch {
      status = Date.now() >= deadline ? 'timeout' : 'error'
    } finally {
      clearTimeout(timeout)
    }
  }
  return { text: draft, status, outputTokens }
}
