'use client'

import { Mic, MicOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/components/language-provider'
import { cn } from '@/lib/utils'

// Minimalne typy Web Speech API (brak ich w lib.dom dla wszystkich przeglądarek)
type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionCtor = new () => Recognition

const SPEECH_LANG = { pl: 'pl-PL', en: 'en-US', ru: 'ru-RU' } as const

/**
 * Dyktowanie zapytania głosem (Web Speech API przeglądarki — bez dodatkowego API i kosztów).
 * Tekst trafia do pola czatu; użytkownik może go poprawić przed wysłaniem.
 */
export function VoiceInput({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const { t, locale } = useLanguage()
  const [ctor, setCtor] = useState<RecognitionCtor | null>(null)
  const [listening, setListening] = useState(false)
  const rec = useRef<Recognition | null>(null)

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
    setCtor(() => w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null)
    return () => rec.current?.stop()
  }, [])

  if (!ctor) return null

  const toggle = () => {
    if (listening) {
      rec.current?.stop()
      return
    }
    const r = new ctor()
    r.lang = SPEECH_LANG[locale]
    r.interimResults = false
    r.continuous = false
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((res) => res[0]?.transcript ?? '')
        .join(' ')
        .trim()
      if (text) onText(text)
    }
    r.onend = () => setListening(false)
    r.onerror = () => setListening(false)
    rec.current = r
    setListening(true)
    r.start()
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? t('listening') : t('voiceInput')}
      title={listening ? t('listening') : t('voiceInput')}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50',
        listening ? 'bg-destructive/15 text-destructive animate-pulse' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
    </button>
  )
}
