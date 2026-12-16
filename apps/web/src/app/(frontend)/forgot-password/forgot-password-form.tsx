'use client'

import { useState } from 'react'
import Link from 'next/link'
import { forgotPassword } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { Logo } from '@/components/logo'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { useLanguage } from '@/components/language-provider'

export function ForgotPasswordForm({ initialEmail }: { initialEmail: string }) {
  const { t } = useLanguage()
  const [email, setEmail] = useState(initialEmail)
  const [sent, setSent] = useState(false)
  const [pending, setPending] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPending(true)
    await forgotPassword({ email })
    setPending(false)
    // всегда показываем generic-успех — не раскрываем, существует ли email (анти-энумерация)
    setSent(true)
  }

  return (
    <main className="brand-glow bg-background relative flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <div className="absolute right-6 top-6 flex items-center gap-3"><ThemeSwitcher /><LanguageSwitcher /></div>
      <Logo size="lg" />
      <Card className="surface-card corner-ticks relative w-full max-w-sm p-7">
        <h1 className="mb-1 text-xl font-semibold tracking-tight">{t('resetPassword')}</h1>
        {sent ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {t('resetSent')}
          </p>
        ) : (
          <>
            <p className="text-muted-foreground mb-6 text-sm">
              {t('resetHint')}
            </p>
            <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
              <Input
                type="email"
                placeholder={t('email')}
                className="h-9"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <Button type="submit" size="lg" className="mt-1 h-9" disabled={pending}>
                {pending ? t('sending') : t('sendReset')}
              </Button>
            </form>
          </>
        )}
        <p className="text-muted-foreground mt-5 text-sm">
          <Link href="/login" className="text-brand underline-offset-4 hover:underline">
            {t('backToSignIn')}
          </Link>
        </p>
      </Card>
    </main>
  )
}
