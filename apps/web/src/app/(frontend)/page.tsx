'use client'

import { EditorialNav } from '@/components/chat/editorial-nav'
import { Hero } from '@/components/chat/hero'
import { ChatWindow } from '@/components/chat/chat-window'
import { ErrorMessage } from '@/components/chat/error-message'
import { PromptField } from '@/components/chat/prompt-field'
import { VerifyBanner } from '@/components/chat/verify-banner'
import { useChatSession } from '@/lib/use-chat-session'

export default function Page() {
  const chat = useChatSession()
  const hasMessages = chat.messages.length > 0
  const needsVerify = chat.emailVerified === false

  const promptBlock = (
    <>
      {needsVerify && chat.userEmail && <VerifyBanner email={chat.userEmail} />}
      <PromptField
        chatPromptRef={chat.chatPromptRef}
        value={chat.input}
        onChange={chat.setInput}
        disabled={chat.status !== 'ready' || chat.isLoadingChat || needsVerify}
        isStreaming={chat.status === 'streaming' || chat.status === 'submitted'}
        sendMessage={chat.submit}
      />
    </>
  )

  return (
    <main className={hasMessages ? 'bg-background flex h-screen flex-col' : 'brand-glow bg-background flex min-h-screen flex-col'}>
      <EditorialNav
        chats={chat.chats}
        currentChatId={chat.currentChatId}
        currentTitle={chat.currentChat?.title}
        hasMessages={hasMessages}
        userEmail={chat.userEmail}
        isGuest={chat.isGuest}
        isAdmin={chat.isAdmin}
        onSelect={chat.selectChat}
        onDelete={chat.deleteChat}
      />

      {hasMessages ? (
        <>
          <ChatWindow messages={chat.messages} status={chat.status} />

          {chat.status === 'error' && (
            <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8">
              <ErrorMessage error={chat.error} onRetry={() => chat.regenerate()} />
            </div>
          )}

          <div className="border-border/70 bg-background/85 border-t backdrop-blur-sm">
            <div className="mx-auto w-full max-w-5xl px-4 py-3.5 sm:px-6 lg:px-8">{promptBlock}</div>
          </div>
        </>
      ) : (
        <Hero onSuggestion={chat.applySuggestion} composer={promptBlock} />
      )}
    </main>
  )
}
