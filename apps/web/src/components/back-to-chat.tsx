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
      className="nav-pill -ml-2 text-sm"
    >
      <ArrowLeft className="size-4" /> {label}
    </Link>
  )
}
