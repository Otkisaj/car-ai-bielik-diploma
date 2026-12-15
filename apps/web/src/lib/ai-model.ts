import { createGroq } from '@ai-sdk/groq'
import { createOpenAI } from '@ai-sdk/openai'
import { createMistral } from '@ai-sdk/mistral'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { APICallError, wrapLanguageModel, type LanguageModel, type streamText } from 'ai'

type LanguageModelV3 = Parameters<typeof wrapLanguageModel>[0]['model']

type ProviderOptions = Parameters<typeof streamText>[0]['providerOptions']

/**
 * Выбор LLM-провайдера через env — код чата от провайдера не зависит.
 *
 *  AI_PROVIDER=ollama  (в .env.example, локально)  OLLAMA_MODEL, OLLAMA_URL
 *  AI_PROVIDER=groq    (если переменной нет)       GROQ_API_KEY, GROQ_MODEL
 *  AI_PROVIDER=openai                              OPENAI_API_KEY, OPENAI_MODEL
 *  AI_PROVIDER=mistral                             MISTRAL_API_KEY, MISTRAL_MODEL
 *
 * Bielik сюда не попадает: она не умеет tool calling, и чат ведёт bielik-chat.ts.
 */
export type AiProvider = 'groq' | 'openai' | 'mistral' | 'ollama'

/** Bielik не поддерживает tool calling, поэтому скрипты на generateText с ней не работают. */
export const isBielik = () =>
  process.env.AI_PROVIDER === 'ollama' && (process.env.OLLAMA_MODEL ?? '').toLowerCase().includes('bielik')

export function getChatModel(): {
  model: LanguageModel
  providerOptions?: ProviderOptions
  label: string
} {
  const provider = (process.env.AI_PROVIDER ?? 'groq').toLowerCase() as AiProvider

  switch (provider) {
    case 'ollama': {
      const id = process.env.OLLAMA_MODEL ?? 'qwen3:4b-instruct'
      const ollama = createOpenAICompatible({
        name: 'ollama',
        baseURL: process.env.OLLAMA_URL ?? 'http://localhost:11434/v1',
      })
      return { model: ollama.chatModel(id), label: `ollama/${id}` }
    }
    case 'openai': {
      const id = process.env.OPENAI_MODEL ?? 'gpt-4.1-mini'
      return {
        model: createOpenAI({ apiKey: process.env.OPENAI_API_KEY })(id),
        providerOptions: { openai: { parallelToolCalls: false } },
        label: `openai/${id}`,
      }
    }
    case 'mistral': {
      const id = process.env.MISTRAL_MODEL ?? 'mistral-small-latest'
      return {
        model: createMistral({ apiKey: process.env.MISTRAL_API_KEY })(id),
        label: `mistral/${id}`,
      }
    }
    case 'groq':
    default: {
      const id = process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b'
      const fallbackId = process.env.GROQ_FALLBACK_MODEL ?? 'openai/gpt-oss-20b'
      const isGptOss = id.startsWith('openai/gpt-oss') && fallbackId.startsWith('openai/gpt-oss')
      const groq = createGroq({ apiKey: process.env.GROQ_API_KEY })
      return {
        model:
          fallbackId && fallbackId !== id
            ? withRateLimitFallback(groq(id), groq(fallbackId))
            : groq(id),
        providerOptions: {
          groq: {
            // по одному вызову инструмента за шаг — модель видит результат и корректирует запрос
            parallelToolCalls: false,
            // gpt-oss — reasoning-модель: «думает» коротко (быстрее, меньше токенов из лимита)
            // и не возвращает рассуждения в ответ
            ...(isGptOss ? { reasoningEffort: 'low', reasoningFormat: 'hidden' } : {}),
          },
        },
        label: `groq/${id}`,
      }
    }
  }
}

const isRateLimit = (e: unknown) => APICallError.isInstance(e) && e.statusCode === 429

/**
 * Бесплатный Groq ограничивает токены в минуту и в сутки (для gpt-oss-120b — 200k/день).
 * При 429 сразу переключаемся на резервную модель (у неё свой лимит), а не ждём минуты.
 */
function withRateLimitFallback(primary: LanguageModelV3, fallback: LanguageModelV3): LanguageModelV3 {
  return wrapLanguageModel({
    model: primary,
    middleware: {
      specificationVersion: 'v3',
      wrapGenerate: async ({ doGenerate, params }) => {
        try {
          return await doGenerate()
        } catch (e) {
          if (!isRateLimit(e)) throw e
          console.warn(`[ai] ${primary.modelId} rate-limited → fallback ${fallback.modelId}`)
          return fallback.doGenerate(params)
        }
      },
      wrapStream: async ({ doStream, params }) => {
        try {
          return await doStream()
        } catch (e) {
          if (!isRateLimit(e)) throw e
          console.warn(`[ai] ${primary.modelId} rate-limited → fallback ${fallback.modelId}`)
          return fallback.doStream(params)
        }
      },
    },
  })
}
