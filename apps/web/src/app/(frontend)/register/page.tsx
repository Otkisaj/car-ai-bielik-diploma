'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { register } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { Logo } from '@/components/logo'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { useLanguage } from '@/components/language-provider'

export default function RegisterPage() {
  const router = useRouter()
  const { t } = useLanguage()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setPending(true)
    const res = await register({ email, password })
    setPending(false)
    if ('error' in res) {
      setError(res.error)
      return
    }
    router.push('/')
    router.refresh()
  }

  return (
    <main className="brand-glow bg-background relative flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <div className="absolute right-6 top-6 flex items-center gap-3"><ThemeSwitcher /><LanguageSwitcher /></div>
      <Logo size="lg" />
      <Card className="surface-card corner-ticks relative w-full max-w-sm p-7">
        <h1 className="mb-1 text-xl font-semibold tracking-tight">{t('createAccount')}</h1>
        <p className="text-muted-foreground mb-6 text-sm">{t('createAccountHint')}</p>
        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          <Input
            type="email"
            placeholder={t('email')}
            className="h-9"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            type="password"
            placeholder={t('password')}
            className="h-9"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <p className="text-destructive text-sm">{error}</p>}
          <Button type="submit" size="lg" className="mt-1 h-9" disabled={pending}>
            {pending ? t('creating') : t('register')}
          </Button>
        </form>
        <p className="text-muted-foreground mt-5 text-sm">
          {t('haveAccount')}{' '}
          <Link href="/login" className="text-brand underline-offset-4 hover:underline">
            {t('signIn')}
          </Link>
        </p>
      </Card>
    </main>
  )
}
