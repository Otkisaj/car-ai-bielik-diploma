'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { verifyEmail } from '@/actions/auth'
import { Card } from '@/components/ui/card'
import { Logo } from '@/components/logo'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { useLanguage } from '@/components/language-provider'

export function VerifyEmailForm({ token, code, purpose }: { token: string; code?: string; purpose?: string }) {
  const { t } = useLanguage()
  const [status, setStatus] = useState<'pending' | 'ok' | 'error'>(token ? 'pending' : 'error')
  const [message, setMessage] = useState('')
  const done = useRef(false)

  useEffect(() => {
    if (!token || done.current) return
    done.current = true
    verifyEmail({ token, code, purpose }).then((res) => {
      if ('ok' in res) {
        setStatus('ok')
      } else {
        setStatus('error')
        setMessage(res.error)
      }
    })
  }, [token, code, purpose])

  return (
    <main className="brand-glow bg-background relative flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <div className="absolute right-6 top-6 flex items-center gap-3"><ThemeSwitcher /><LanguageSwitcher /></div>
      <Logo size="lg" />
      <Card className="surface-card corner-ticks relative w-full max-w-sm p-7">
        <h1 className="mb-1 text-xl font-semibold tracking-tight">{t('emailVerification')}</h1>
        {status === 'pending' && (
          <p className="text-muted-foreground mt-2 text-sm">{t('verifying')}</p>
        )}
        {status === 'ok' && (
          <p className="text-muted-foreground mt-2 text-sm">
            {t('verified')}
          </p>
        )}
        {status === 'error' && (
          <p className="text-destructive mt-2 text-sm">
            {message || t('invalidVerifyLink')}
          </p>
        )}
        <p className="text-muted-foreground mt-5 text-sm">
          <Link href="/" className="text-brand underline-offset-4 hover:underline">
            {t('goToApp')}
          </Link>
        </p>
      </Card>
    </main>
  )
}
