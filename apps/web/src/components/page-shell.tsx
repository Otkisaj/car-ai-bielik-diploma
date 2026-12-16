import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Logo } from '@/components/logo'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'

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
      <header className="border-border bg-background/80 sticky top-0 z-30 flex h-12 items-center justify-between border-b px-6 backdrop-blur-md">
        <Link
          href="/"
          className="text-muted-foreground hover:bg-muted/70 hover:text-foreground -ml-2 flex items-center gap-2 rounded-lg px-2.5 py-1 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" /> {backLabel}
        </Link>
        <div className="flex items-center gap-3">
          <ThemeSwitcher />
          <LanguageSwitcher compact />
          <Logo size="sm" />
        </div>
      </header>
      <div className={wide ? 'mx-auto max-w-7xl p-6 sm:p-8' : 'mx-auto max-w-6xl p-6 sm:p-8'}>{children}</div>
    </main>
  )
}
