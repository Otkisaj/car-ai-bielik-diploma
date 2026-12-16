'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { LAST_CHAT_KEY } from '@/lib/use-chat-session'

// Кнопка «Назад к чату» на странице объявления.
// Объявление открывается в новой вкладке, поэтому просто вернуться назад нельзя:
// берём номер последнего открытого чата из localStorage и открываем его.
export function BackToChat({ label }: { label: string }) {
  const [href, setHref] = useState('/')

  useEffect(() => {
    const chatId = localStorage.getItem(LAST_CHAT_KEY)
    if (chatId) setHref(`/?chat=${chatId}`)
  }, [])

  return (
    <Link
      href={href}
      className="text-muted-foreground hover:bg-muted/70 hover:text-foreground -ml-2 flex items-center gap-2 rounded-lg px-2.5 py-1 text-sm transition-colors"
    >
      <ArrowLeft className="size-4" /> {label}
    </Link>
  )
}
