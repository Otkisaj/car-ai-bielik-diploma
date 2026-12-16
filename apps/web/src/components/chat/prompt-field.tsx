'use client'

import { ArrowUp, Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useLanguage } from '@/components/language-provider'
import { VoiceInput } from '@/components/chat/voice-input'

export function PromptField({
  chatPromptRef,
  value,
  onChange,
  sendMessage,
  disabled,
  isStreaming,
}: {
  chatPromptRef: React.RefObject<HTMLTextAreaElement | null>
  value: string
  onChange: (value: string) => void
  sendMessage: (string: string) => void
  disabled?: boolean
  isStreaming?: boolean
}) {
  const { t } = useLanguage()
  // возвращаем фокус, как только текстареа снова активна (после ответа)
  useEffect(() => {
    if (!disabled) chatPromptRef.current?.focus()
  }, [disabled, chatPromptRef])

  const handleSend = () => {
    if (disabled) return // пока идёт ответ — не отправляем
    if (value.trim()) {
      sendMessage(value)
      onChange('')
    }
  }

  return (
    <div>
      <div className="prompt-shell">
        <form
          className="flex flex-row items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            handleSend()
          }}
        >
          <Textarea
            ref={chatPromptRef}
            className="min-h-12 flex-1 resize-none border-0 bg-transparent px-3 py-2.5 text-[15px]! leading-relaxed shadow-none focus-visible:ring-0 dark:bg-transparent"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t('promptPlaceholder')}
            onKeyDown={(k) => {
              if (k.key === 'Enter' && !k.shiftKey) {
                k.preventDefault()
                handleSend()
              }
            }}
          />
          <div className="flex shrink-0 items-center gap-1 pb-0.5 pr-0.5">
            <VoiceInput
              disabled={disabled}
              onText={(text) => onChange(value.trim() ? `${value.trim()} ${text}` : text)}
            />
            <Button
              type="submit"
              size="icon-lg"
              className="size-9 shrink-0 rounded-xl shadow-xs transition-transform active:scale-95"
              disabled={disabled}
              aria-label={t('send')}
            >
              {isStreaming ? <Loader2 className="animate-spin" /> : <ArrowUp />}
            </Button>
          </div>
        </form>
      </div>
      <p className="text-muted-foreground/80 mt-2 px-2 text-center font-mono text-[11px]">
        {t('promptHelp')}
      </p>
    </div>
  )
}
