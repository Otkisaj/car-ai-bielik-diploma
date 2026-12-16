'use client'

import { Car as CarIcon, Search } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import rehypeSanitize from 'rehype-sanitize'
import type { CarSearchParams, PaginatedCars } from '@car/shared'
import { markdownComponents } from '@/components/markdown'
import { CarResults } from '@/components/chat/car-results'
import type { ChatMessage } from '@/lib/chat'
import type { SearchNotes } from '@/lib/car-mcp'
import { useLanguage } from '@/components/language-provider'

// упрощённый вид части сообщения: в истории могут быть и старые имена инструментов
type AnyPart = { type: string; state?: string; input?: unknown; output?: unknown; text?: string }

// 'tool-findCarsTool' — имя инструмента в старых сохранённых чатах, чтобы история не ломалась
const isSearchPart = (p: AnyPart) => p.type === 'tool-searchCars' || p.type === 'tool-findCarsTool'

export function AssistantMessage({
  message,
  isFinished,
}: {
  message: ChatMessage
  isFinished: boolean
}) {
  const parts = message.parts as unknown as AnyPart[]

  // показываем только последний результат поиска — промежуточные ретраи пропускаем
  const lastSearch = [...parts]
    .reverse()
    .find((p) => isSearchPart(p) && p.state === 'output-available')

  // инструмент, который выполняется прямо сейчас (для индикатора «ищу…»)
  const pending = !isFinished
    ? parts.find((p) => p.type.startsWith('tool-') && p.state !== 'output-available' && p.state !== 'output-error')
    : undefined

  const hasText = parts.some((p) => p.type === 'text' && p.text?.trim())

  return (
    <div className="msg-enter flex gap-3.5">
      <div className="bg-brand/12 text-brand ring-brand/25 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset">
        <CarIcon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        {pending ? (
          <ToolStatus part={pending} />
        ) : (
          !isFinished && !hasText && <Thinking />
        )}
        <MessageMarkdown message={message} />
        {isFinished && lastSearch && (
          <CarResults
            output={lastSearch.output as PaginatedCars & { appliedParams?: CarSearchParams }}
            params={
              lastSearch.type === 'tool-searchCars'
                ? ((lastSearch.output as { appliedParams?: CarSearchParams }).appliedParams ?? (lastSearch.input as CarSearchParams | undefined))
                : undefined
            }
            modelParams={lastSearch.type === 'tool-searchCars' ? (lastSearch.input as CarSearchParams | undefined) : undefined}
            notes={(lastSearch.output as { notes?: SearchNotes }).notes}
            canPaginate={lastSearch.type === 'tool-searchCars'}
          />
        )}
      </div>
    </div>
  )
}

function Thinking() {
  const { t } = useLanguage()
  return (
    <p className="text-muted-foreground inline-flex items-center gap-2.5 text-sm">
      <span className="kinetic-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span>{t('thinking')}</span>
    </p>
  )
}

function ToolStatus({ part }: { part: AnyPart }) {
  const { t } = useLanguage()
  const label = part.type === 'tool-getPriceStats' ? t('analysingPrices') : t('searchingListings')
  return (
    <div className="border-border bg-card/80 text-muted-foreground mb-2.5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs">
      <Search className="text-brand size-3.5" />
      <span>{label}</span>
      <span className="kinetic-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
  )
}

function MessageMarkdown({ message }: { message: ChatMessage }) {
  // модель может писать текст на нескольких шагах — разделяем абзацами
  const markdown = message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n\n')

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSanitize, rehypeHighlight]}
      components={markdownComponents}
    >
      {markdown}
    </ReactMarkdown>
  )
}
