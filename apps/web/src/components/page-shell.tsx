import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Logo } from '@/components/logo'
import { LanguageSwitcher } from '@/components/language-switcher'

/** Wspólny układ podstron (ulubione, panel admina): nagłówek z powrotem do czatu. */
export function PageShell({
  children,
  backLabel,
  wide,
}: {
  children: React.ReactNode
  backLabel: string
  wide?: boolean
}) {
  return (
    <main className="brand-glow bg-background min-h-screen">
      <header className="border-border bg-card/90 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="nav-pill -ml-2 text-sm"
          >
            <ArrowLeft className="size-4" /> {backLabel}
          </Link>
          <div className="flex items-center gap-2.5">
            <LanguageSwitcher compact />
            <Logo size="sm" />
          </div>
        </div>
      </header>
      <div className={wide ? 'mx-auto max-w-7xl p-6 sm:p-8' : 'mx-auto max-w-6xl p-6 sm:p-8'}>{children}</div>
    </main>
  )
}
