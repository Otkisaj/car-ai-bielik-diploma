'use client'

import { Car as CarIcon } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { UserMessage } from '@/components/chat/user-message'
import { AssistantMessage } from '@/components/chat/assistant-message'
import type { ChatMessage } from '@/lib/chat'
import { useLanguage } from '@/components/language-provider'

export function ChatWindow({
  messages,
  status,
}: {
  messages: ChatMessage[]
  status: 'submitted' | 'streaming' | 'ready' | 'error'
}) {
  const chatRef = useRef<HTMLDivElement>(null)
  const { t } = useLanguage()
  // карточки показываем только когда сообщение дописано: прячем их у последнего
  // сообщения, пока оно стримится, чтобы они не выскакивали раньше текста
  const lastMessageId = messages[messages.length - 1]?.id
  const isStreaming = status === 'streaming' || status === 'submitted'
  // держим ли низ: обновляется на каждый ручной скролл
  const autoScroll = useRef(true)

  const handleScroll = () => {
    const el = chatRef.current
    if (!el) return
    autoScroll.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100
  }

  // плавный автоскролл вниз при обновлении сообщений — но только если юзер у нижнего края
  useLayoutEffect(() => {
    const el = chatRef.current
    if (!el || !autoScroll.current) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages])

  return (
    <div
      ref={chatRef}
      onScroll={handleScroll}
      className="subtle-scrollbar flex-1 overflow-y-auto overflow-x-hidden scrollbar-gutter-both"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8">
        {messages.map((message) =>
          message.role === 'user' ? (
            <UserMessage key={message.id} message={message} />
          ) : (
            <AssistantMessage
              key={message.id}
              message={message}
              // дописано ли сообщение: либо стрим завершён, либо это не
              // последнее (активно стримящееся) сообщение
              isFinished={!isStreaming || message.id !== lastMessageId}
            />
          ),
        )}
        {/* запрос ушёл, а ответ ещё не начал стримиться — показываем «печатает…» */}
        {status === 'submitted' && messages[messages.length - 1]?.role === 'user' && (
          <div className="msg-enter flex gap-3.5">
            <div className="bg-brand/12 text-brand ring-brand/25 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset">
              <CarIcon className="size-4" />
            </div>
            <p className="text-muted-foreground inline-flex items-center gap-2.5 text-sm">
              <span className="kinetic-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>{t('thinking')}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
