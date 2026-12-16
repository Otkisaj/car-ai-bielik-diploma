'use client'

import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import type { ChatMessage } from '@/lib/chat'
import { createChat, deleteChat, getChatMessages, getChats, saveMessages } from '@/actions/chats'
import { getCurrentUser } from '@/actions/auth'

// под этим ключом лежит номер последнего открытого чата (читает кнопка «Назад к чату»)
export const LAST_CHAT_KEY = 'lastChatId'

const titleOf = (messages: ChatMessage[]) =>
  messages
    .find((m) => m.role === 'user')
    ?.parts.map((p) => (p.type === 'text' ? p.text : ''))
    .join('')
    .slice(0, 40) || 'New chat'

// Контроллер чата: владеет состоянием, синхронизацией с БД и хендлерами.
// Тело Page остаётся тонким — только раскладка из возвращённого API.
export function useChatSession() {
  // Номер открытого разговора. Для нового номера useChat создаёт отдельное состояние,
  // поэтому ответ, который ещё идёт в прежнем чате, не попадёт в открытый сейчас.
  const [session, setSession] = useState(0)
  const {
    messages,
    sendMessage,
    status,
    error,
    regenerate,
    stop,
    setMessages: setModelMessages,
  } = useChat<ChatMessage>({
    id: `session-${session}`,
    transport: new DefaultChatTransport({
      api: '/api/chat',
    }),
  })

  const chatPromptRef = useRef<HTMLTextAreaElement>(null)

  const router = useRouter()
  const queryClient = useQueryClient()
  const [currentChatId, setCurrentChatId] = useState<number | null>(null)
  const [input, setInput] = useState('')
  const { data: chats = [] } = useQuery({ queryKey: ['chats'], queryFn: getChats })
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: getCurrentUser })

  const [isLoadingChat, setIsLoadingChat] = useState(false)

  // номер разговора для async-кода: пока шёл запрос, могли открыть другой чат
  const sessionRef = useRef(0)
  // разговор, для которого уже создаётся чат, — защита от двойного создания
  const creatingRef = useRef<number | null>(null)
  // последние сохранённые или загруженные сообщения — повторно их не пишем
  const savedRef = useRef<ChatMessage[] | null>(null)

  // на throw Unauthorized из любого экшена — отправляем на /login
  const onUnauthorized = useCallback(() => router.push('/login'), [router])

  const createChatWith = useCallback(
    async (chatMessages: ChatMessage[]) => {
      const { id } = await createChat(titleOf(chatMessages))
      await saveMessages(id, chatMessages)
      queryClient.invalidateQueries({ queryKey: ['chats'] })
      return id
    },
    [queryClient],
  )

  // Сохраняем разговор, когда ответ закончен
  useEffect(() => {
    if (status !== 'ready' || messages.length === 0 || savedRef.current === messages) return

    if (currentChatId !== null) {
      savedRef.current = messages
      void saveMessages(currentChatId, messages).catch(onUnauthorized)
      return
    }

    // первый ответ в новом разговоре — заводим чат под него
    if (creatingRef.current === session) return
    creatingRef.current = session
    void createChatWith(messages)
      .then((id) => {
        if (sessionRef.current !== session) return
        savedRef.current = messages
        setCurrentChatId(id)
      })
      .catch(onUnauthorized)
      .finally(() => {
        if (creatingRef.current === session) creatingRef.current = null
      })
  }, [currentChatId, session, messages, status, createChatWith, onUnauthorized])

  const openSession = useCallback(
    (id: number | null) => {
      const next = ++sessionRef.current
      savedRef.current = null
      setSession(next)
      setCurrentChatId(id)
      setIsLoadingChat(id !== null)
      chatPromptRef.current?.focus()
      if (id === null) return
      getChatMessages(id)
        .then((loaded) => {
          if (sessionRef.current !== next) return
          savedRef.current = loaded
          setModelMessages(loaded)
          setIsLoadingChat(false)
        })
        .catch(() => {
          if (sessionRef.current !== next) return
          // чат удалён или чужой — просто начинаем новый
          setCurrentChatId(null)
          setIsLoadingChat(false)
        })
    },
    [setModelMessages],
  )

  const selectChat = useCallback(
    (id: number | null) => {
      if (id !== null && id === currentChatId) return
      if (status !== 'ready') {
        // ответ не дождались: останавливаем его, но вопрос пользователя сохраняем
        void stop()
        const finished = messages.at(-1)?.role === 'assistant' ? messages.slice(0, -1) : messages
        if (finished.length) {
          void (currentChatId === null ? createChatWith(finished) : saveMessages(currentChatId, finished)).catch(
            onUnauthorized,
          )
        }
      }
      openSession(id)
    },
    [currentChatId, messages, status, stop, createChatWith, openSession, onUnauthorized],
  )

  const submit = useCallback((text: string) => sendMessage({ text }), [sendMessage])

  const applySuggestion = useCallback((text: string) => {
    setInput(text)
    chatPromptRef.current?.focus()
  }, [])

  const deleteChatById = useCallback(
    async (id: number) => {
      try {
        await deleteChat(id)
      } catch {
        onUnauthorized()
        return
      }
      if (currentChatId === id) {
        void stop()
        openSession(null)
      }
      queryClient.invalidateQueries({ queryKey: ['chats'] })
    },
    [currentChatId, queryClient, stop, openSession, onUnauthorized],
  )

  // Номер открытого чата храним в адресе (/?chat=12) и в localStorage.
  // Карточка машины открывается в новой вкладке, и её кнопка «Назад к чату»
  // по этому номеру возвращает в тот же разговор, а не в новый.
  useEffect(() => {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('chat'))
    if (fromUrl > 0) openSession(fromUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- только при первом открытии страницы
  }, [])

  useEffect(() => {
    if (currentChatId === null) {
      window.history.replaceState(null, '', '/')
      localStorage.removeItem(LAST_CHAT_KEY)
    } else {
      window.history.replaceState(null, '', `/?chat=${currentChatId}`)
      localStorage.setItem(LAST_CHAT_KEY, String(currentChatId))
    }
  }, [currentChatId])

  const currentChat = chats.find((c) => c.id === currentChatId)

  return {
    messages,
    status,
    error,
    regenerate,
    chats,
    isLoadingChat,
    currentChatId,
    currentChat,
    userEmail: me?.email ?? null,
    isGuest: me?.isGuest ?? false,
    isAdmin: me?.role === 'admin',
    // null пока me грузится; false = залогинен, но email не подтверждён (гейт чата)
    emailVerified: me ? me.emailVerified : null,
    input,
    setInput,
    chatPromptRef,
    selectChat,
    deleteChat: deleteChatById,
    applySuggestion,
    submit,
  }
}
