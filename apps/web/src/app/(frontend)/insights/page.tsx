import Link from 'next/link'
import { ArrowLeft, Lock } from 'lucide-react'
import { z } from 'zod'
import { getCurrentUser } from '@/actions/auth'
import { apiFetch } from '@/lib/api'
import { Card } from '@/components/ui/card'
import { Logo } from '@/components/logo'
import { cn } from '@/lib/utils'
import { cookies } from 'next/headers'
import { LOCALE_COOKIE, parseLocale, translate, type TranslationKey } from '@/lib/i18n'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'

// Метрики работы ассистента (tool calling) — для админа и для главы «ewaluacja» в дипломе.

const Dist = z.array(z.object({ key: z.string(), n: z.number() }))
const Num = z.number().nullable().optional()
const SummarySchema = z.object({
  days: z.number(),
  totals: z.object({
    requests: Num,
    users: Num,
    avgMs: Num,
    p50Ms: Num,
    p95Ms: Num,
    avgToolCalls: Num,
    errorRate: Num,
    noToolRate: Num,
    avgInputTokens: Num,
    avgOutputTokens: Num,
  }),
  toolStats: z.object({ calls: Num, avgMs: Num, zeroResultRate: Num, retryRate: Num }),
  brands: Dist,
  fuels: Dist,
  bodies: Dist,
  tools: Dist,
  languages: Dist,
  models: Dist,
  recent: z.array(
    z.object({
      id: z.number(),
      createdAt: z.string(),
      model: z.string(),
      language: z.string().nullable(),
      userMessage: z.string().nullable(),
      tools: z.array(
        z.object({ tool: z.string(), input: z.any(), totalDocs: z.number().nullable(), ms: z.number() }),
      ),
      totalMs: z.number().nullable(),
      error: z.string().nullable(),
    }),
  ),
})

const fmt = (v: number | null | undefined, suffix = '') =>
  v == null ? '—' : `${v.toLocaleString('pl-PL')}${suffix}`
const sec = (ms: number | null | undefined) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`)

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>
}) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  const tr = (key: TranslationKey, values?: Record<string, string | number>) => translate(locale, key, values)
  const user = await getCurrentUser()
  const days = Number((await searchParams).days ?? 30) || 30

  if (user?.role !== 'admin') {
    return (
      <Shell backLabel={tr('backToChat')}>
        <Card className="mx-auto mt-16 max-w-md items-center gap-3 p-8 text-center">
          <Lock className="text-muted-foreground size-6" />
          <p className="font-medium">{tr('adminsOnly')}</p>
          <p className="text-muted-foreground text-sm">
            {tr('adminInsightsHint')}
          </p>
          <Link href="/login" className="text-brand text-sm hover:underline">
            {tr('signIn')}
          </Link>
        </Card>
      </Shell>
    )
  }

  const s = await apiFetch(`/analytics/summary?days=${days}`, SummarySchema)
  const t = s.totals
  const ts = s.toolStats

  return (
    <Shell backLabel={tr('backToChat')}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tr('aiInsights')}</h1>
          <p className="text-muted-foreground text-sm">
            {tr('insightsSubtitle', { days: s.days })}
          </p>
        </div>
        <div className="flex gap-1 text-sm">
          {[1, 7, 30, 90].map((d) => (
            <Link
              key={d}
              href={`/insights?days=${d}`}
              className={cn('range-link', d === s.days && 'range-link-active')}
            >
              {d}d
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={tr('requests')} value={fmt(t.requests)} hint={tr('usersHint', { count: fmt(t.users) })} />
        <Tile label={tr('medianResponse')} value={sec(t.p50Ms)} hint={`p95 ${sec(t.p95Ms)}`} />
        <Tile label={tr('toolCallsPerAnswer')} value={fmt(t.avgToolCalls)} hint={tr('withoutTools', { count: fmt(t.noToolRate, '%') })} />
        <Tile label={tr('errors')} value={fmt(t.errorRate, '%')} hint={tr('errorHint')} tone={t.errorRate ? 'warn' : undefined} />
        <Tile label={tr('searchCalls')} value={fmt(ts.calls)} hint={tr('avgDbTime', { time: fmt(ts.avgMs, ' ms') })} />
        <Tile label={tr('zeroResultSearches')} value={fmt(ts.zeroResultRate, '%')} hint={tr('zeroResultHint')} />
        <Tile label={tr('selfCorrection')} value={fmt(ts.retryRate, '%')} hint={tr('selfCorrectionHint')} />
        <Tile label={tr('tokensPerAnswer')} value={fmt(t.avgInputTokens)} hint={tr('outputTokens', { count: fmt(t.avgOutputTokens) })} />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Bars title={tr('mostRequestedBrands')} data={s.brands} noData={tr('noDataYet')} />
        <Bars title={tr('fuelTypes')} data={s.fuels} noData={tr('noDataYet')} />
        <Bars title={tr('bodyTypes')} data={s.bodies} noData={tr('noDataYet')} />
        <Bars title={tr('toolsUsed')} data={s.tools} noData={tr('noDataYet')} />
        <Bars title={tr('userLanguages')} data={s.languages} noData={tr('noDataYet')} />
        <Bars title={tr('models')} data={s.models} noData={tr('noDataYet')} />
      </div>

      <Card className="mt-6 gap-0 overflow-hidden p-0">
        <div className="border-border border-b px-4 py-3 text-sm font-semibold">{tr('recentRequests')}</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-border border-b">
                <th className="px-4 py-2 font-medium">{tr('time')}</th>
                <th className="px-4 py-2 font-medium">{tr('userMessage')}</th>
                <th className="px-4 py-2 font-medium">{tr('toolCallsDetails')}</th>
                <th className="px-4 py-2 text-right font-medium">{tr('latency')}</th>
              </tr>
            </thead>
            <tbody>
              {s.recent.map((r) => (
                <tr key={r.id} className="border-border border-b align-top last:border-0">
                  <td className="text-muted-foreground px-4 py-2 whitespace-nowrap">
                    {new Date(r.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
                    <div>{r.language}</div>
                  </td>
                  <td className="max-w-64 px-4 py-2">
                    {r.userMessage}
                    {r.error && <div className="text-destructive mt-1">{r.error}</div>}
                  </td>
                  <td className="px-4 py-2">
                    {r.tools.length === 0 && <span className="text-muted-foreground">—</span>}
                    {r.tools.map((c, i) => (
                      <div key={i} className="mb-1 font-mono">
                        <span className="text-brand">{c.tool}</span>
                        <span className="text-muted-foreground">({compact(c.input)})</span>
                        {' → '}
                        <span className={c.totalDocs === 0 ? 'text-amber-400' : ''}>
                          {c.totalDocs ?? 'err'}
                        </span>
                      </div>
                    ))}
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">{sec(r.totalMs)}</td>
                </tr>
              ))}
              {s.recent.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-muted-foreground px-4 py-8 text-center">
                    {tr('noRequestsYet')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </Shell>
  )
}

function compact(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  return Object.entries(input as Record<string, unknown>)
    .filter(([, v]) => v != null)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('|') : String(v)}`)
    .join(', ')
}

function Shell({ children, backLabel }: { children: React.ReactNode; backLabel: string }) {
  return (
    <main className="brand-glow bg-background min-h-screen">
      <header className="border-border bg-background/80 sticky top-0 z-30 flex h-12 items-center justify-between border-b px-6 backdrop-blur-md">
        <Link
          href="/"
          className="text-muted-foreground hover:bg-muted/70 hover:text-foreground -ml-2 flex items-center gap-2 rounded-lg px-2.5 py-1 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" /> {backLabel}
        </Link>
        <div className="flex items-center gap-3"><ThemeSwitcher /><LanguageSwitcher compact /><Logo size="sm" /></div>
      </header>
      <div className="mx-auto max-w-6xl p-6 sm:p-8">{children}</div>
    </main>
  )
}

function Tile({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint?: string
  tone?: 'warn'
}) {
  return (
    <Card className="metric-tile">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn('metric-value', tone === 'warn' ? 'text-amber-400' : 'text-foreground')}>
        {value}
      </p>
      {hint && <p className="text-muted-foreground font-mono text-[11px]">{hint}</p>}
    </Card>
  )
}

function Bars({ title, data, noData }: { title: string; data: { key: string; n: number }[]; noData: string }) {
  const max = Math.max(1, ...data.map((d) => d.n))
  return (
    <Card className="surface-card gap-3 p-4">
      <p className="text-sm font-semibold tracking-tight">{title}</p>
      {data.length === 0 && <p className="text-muted-foreground text-xs">{noData}</p>}
      <ul className="space-y-2">
        {data.map((d) => (
          <li key={d.key} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-2.5 text-xs">
            <span className="truncate font-medium" title={d.key}>
              {d.key}
            </span>
            <span className="bg-muted/80 h-1.5 overflow-hidden rounded-full">
              <span
                className="bg-brand block h-full rounded-full transition-all duration-300"
                style={{ width: `${(d.n / max) * 100}%` }}
              />
            </span>
            <span className="text-muted-foreground text-right font-mono tabular-nums">{d.n}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
