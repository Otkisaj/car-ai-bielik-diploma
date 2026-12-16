'use client'

import { ChatsList } from '@/components/chat/chats-list'
import { ChatHeader } from '@/components/chat/chat-header'
import { Hero } from '@/components/chat/hero'
import { ChatWindow } from '@/components/chat/chat-window'
import { ErrorMessage } from '@/components/chat/error-message'
import { PromptField } from '@/components/chat/prompt-field'
import { VerifyBanner } from '@/components/chat/verify-banner'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { useChatSession } from '@/lib/use-chat-session'

export default function Page() {
  const chat = useChatSession()
  const hasMessages = chat.messages.length > 0
  const needsVerify = chat.emailVerified === false

  return (
    <main className="bg-background flex h-screen flex-row">
      <ChatsList
        chats={chat.chats}
        currentChatId={chat.currentChatId}
        userEmail={chat.userEmail}
        isGuest={chat.isGuest}
        isAdmin={chat.isAdmin}
        onSelect={chat.selectChat}
        onDelete={chat.deleteChat}
      />
      <div className={hasMessages ? 'flex min-w-0 flex-1 flex-col' : 'brand-glow flex min-w-0 flex-1 flex-col'}>
        {hasMessages ? (
          <ChatHeader title={chat.currentChat?.title} />
        ) : (
          <header className="flex h-12 shrink-0 items-center justify-end px-6">
            <ThemeSwitcher showLabel />
          </header>
        )}

        {hasMessages ? (
          <ChatWindow messages={chat.messages} status={chat.status} />
        ) : (
          <Hero onSuggestion={chat.applySuggestion} />
        )}

        {chat.status === 'error' && (
          <div className="mx-auto w-full max-w-4xl px-6 sm:px-8">
            <ErrorMessage error={chat.error} onRetry={() => chat.regenerate()} />
          </div>
        )}

        <div className="mx-auto w-full max-w-4xl px-6 pb-6 sm:px-8">
          {needsVerify && chat.userEmail && <VerifyBanner email={chat.userEmail} />}
          <PromptField
            chatPromptRef={chat.chatPromptRef}
            value={chat.input}
            onChange={chat.setInput}
            disabled={chat.status !== 'ready' || chat.isLoadingChat || needsVerify}
            isStreaming={chat.status === 'streaming' || chat.status === 'submitted'}
            sendMessage={chat.submit}
          />
        </div>
      </div>
    </main>
  )
}
