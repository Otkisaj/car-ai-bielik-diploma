import Image from 'next/image'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { CircleCheck, Lock, Search, TriangleAlert } from 'lucide-react'
import { bodyIllustration, isLocalCarImage, priceDropPercent } from '@car/shared'
import { getCurrentUser } from '@/actions/auth'
import { getAdminCars, getAdminStats, getAdminUsers, getDataQuality, getMcpLog } from '@/actions/admin'
import { CarActions, OverviewActions, UserActions } from '@/components/admin/admin-actions'
import { CreateCarForm } from '@/components/admin/create-car-form'
import { PageShell } from '@/components/page-shell'
import { Card } from '@/components/ui/card'
import { formatKm, formatPrice } from '@/lib/car-format'
import { LOCALE_COOKIE, parseLocale, translate, translateCarTerm, type TranslationKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Tab = 'overview' | 'cars' | 'users' | 'quality' | 'mcp'
type SP = Record<string, string | undefined>

/** Panel administratora: przegląd systemu, zarządzanie ogłoszeniami i użytkownikami. */
export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  const tr = (key: TranslationKey, values?: Record<string, string | number>) => translate(locale, key, values)
  const user = await getCurrentUser()
  const sp = await searchParams
  const tab: Tab = (['cars', 'users', 'quality', 'mcp'] as const).find((t) => t === sp.tab) ?? 'overview'

  if (user?.role !== 'admin') {
    return (
      <PageShell backLabel={tr('backToChat')}>
        <Card className="mx-auto mt-16 max-w-md items-center gap-3 p-8 text-center">
          <Lock className="text-muted-foreground size-6" />
          <p className="font-medium">{tr('adminsOnly')}</p>
          <Link href="/login" className="text-brand text-sm hover:underline">
            {tr('signIn')}
          </Link>
        </Card>
      </PageShell>
    )
  }

  const href = (patch: SP) => {
    const next = new URLSearchParams(
      Object.entries({ ...sp, ...patch }).filter((e): e is [string, string] => !!e[1]),
    )
    return `/admin?${next}`
  }

  return (
    <PageShell backLabel={tr('backToChat')} wide>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">{tr('adminPanel')}</h1>
        <nav className="admin-tabs">
          {(
            [
              ['overview', 'overview'],
              ['cars', 'listingsTab'],
              ['users', 'usersTab'],
              ['quality', 'qualityTab'],
              ['mcp', 'mcpTab'],
            ] as const
          ).map(([key, label]) => (
            <Link key={key} href={`/admin?tab=${key}`} className={cn('admin-tab', tab === key && 'admin-tab-active')}>
              {tr(label)}
            </Link>
          ))}
          <Link href="/insights" className="admin-tab">
            {tr('aiInsights')}
          </Link>
        </nav>
      </div>

      {tab === 'overview' && <Overview tr={tr} locale={locale} />}
      {tab === 'cars' && <Cars sp={sp} tr={tr} locale={locale} href={href} />}
      {tab === 'users' && <Users sp={sp} tr={tr} locale={locale} href={href} selfId={user.id} />}
      {tab === 'quality' && <DataQuality tr={tr} locale={locale} />}
      {tab === 'mcp' && <McpLog tr={tr} locale={locale} />}
    </PageShell>
  )
}

type Tr = (key: TranslationKey, values?: Record<string, string | number>) => string
type Locale = ReturnType<typeof parseLocale>

async function Overview({ tr, locale }: { tr: Tr; locale: Locale }) {
  const s = await getAdminStats()
  const n = (v: number) => v.toLocaleString(locale)
  const photoPct = s.carsActive + s.carsInactive ? Math.round((s.carsWithPhoto / (s.carsActive + s.carsInactive)) * 100) : 0
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={tr('statUsers')} value={n(s.users)} hint={`${tr('statNewUsers', { count: s.newUsers7d })} · ${tr('statAdmins', { count: s.admins })}`} />
        <Tile label={tr('statGuests')} value={n(s.guests)} hint={tr('statBlocked', { count: s.blocked })} />
        <Tile label={tr('statActiveCars')} value={n(s.carsActive)} hint={tr('statInactive', { count: n(s.carsInactive) })} />
        <Tile label={tr('statPhotos')} value={`${photoPct}%`} hint={n(s.carsWithPhoto)} />
        <Tile label={tr('statChats')} value={n(s.chats)} hint={tr('statMessages', { count: s.messages24h })} />
        <Tile label={tr('statAi')} value={n(s.aiRequests24h)} />
        <Tile label={tr('statPriceDrops')} value={n(s.priceDrops7d)} />
        <Tile label={tr('statFavorites')} value={n(s.favorites)} hint={tr('statSaved', { count: s.savedSearches })} />
      </div>
      <Card className="mt-6 p-4">
        <OverviewActions />
      </Card>
    </>
  )
}

async function Cars({ sp, tr, locale, href }: { sp: SP; tr: Tr; locale: Locale; href: (p: SP) => string }) {
  const status = sp.status === 'active' || sp.status === 'inactive' ? sp.status : 'all'
  const sort = (['price_asc', 'price_desc', 'year_desc'] as const).find((s) => s === sp.sort) ?? 'newest'
  const page = Math.max(1, Number(sp.page) || 1)
  const data = await getAdminCars({ q: sp.q, status, sort, page, body: sp.body })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchForm tab="cars" q={sp.q} placeholder={tr('searchListings')} label={tr('search')} keep={{ status, sort }} />
        <Pills
          items={[
            ['all', tr('filterAll')],
            ['active', tr('filterActive')],
            ['inactive', tr('filterInactive')],
          ]}
          current={status}
          href={(v) => href({ status: v, page: undefined })}
        />
        <Pills
          items={[
            ['newest', tr('sortNewest')],
            ['price_asc', tr('sortPriceAsc')],
            ['price_desc', tr('sortPriceDesc')],
            ['year_desc', tr('sortYear')],
          ]}
          current={sort}
          href={(v) => href({ sort: v, page: undefined })}
        />
        <span className="text-muted-foreground ml-auto text-xs">{tr('totalFound', { count: data.total.toLocaleString(locale) })}</span>
      </div>
      <CreateCarForm />
      <Card className="mt-3 gap-0 overflow-x-auto p-0">
        <table className="admin-table">
          <thead>
            <tr>
              <th>{tr('colListing')}</th>
              <th>{tr('colPrice')}</th>
              <th>{tr('colCity')}</th>
              <th>{tr('colPublished')}</th>
              <th className="text-right">{tr('colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {data.docs.map((c) => {
              const drop = priceDropPercent(c.price_zl, c.previous_price_zl)
              const src = isLocalCarImage(c.image) ? c.image! : bodyIllustration({ body_type: c.body_type, color: c.color, model: c.model })
              return (
                <tr key={c.carId} className={c.is_active ? undefined : 'opacity-60'}>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="bg-muted relative h-10 w-16 shrink-0 overflow-hidden rounded">
                        <Image src={src} alt="" fill sizes="64px" className={src.startsWith('/car-models/') ? 'object-cover' : 'object-contain'} />
                      </div>
                      <div className="min-w-0">
                        <Link href={`/listing/${encodeURIComponent(c.carId)}`} target="_blank" className="hover:text-brand block max-w-[22rem] truncate font-medium">
                          {c.name}
                        </Link>
                        <span className="text-muted-foreground">
                          {c.year} · {formatKm(c.mileage_km)} · {translateCarTerm(locale, c.fuel_type)} · {translateCarTerm(locale, c.body_type)} ·{' '}
                          <span className="font-mono">{c.carId}</span>
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="font-medium">{formatPrice(c.price_zl)}</span>
                    {drop && <span className="text-brand ml-1 font-medium">−{drop}%</span>}
                    {c.favorites > 0 && <span className="text-muted-foreground ml-1">· {tr('favCount', { count: c.favorites })}</span>}
                  </td>
                  <td>{c.city}</td>
                  <td className="whitespace-nowrap">
                    {new Date(c.published_at).toLocaleDateString(locale)}
                    {!c.is_active && (
                      <span className="admin-badge ml-1 text-amber-700 ring-amber-500/35 dark:text-amber-400">{tr('inactiveBadge')}</span>
                    )}
                  </td>
                  <td>
                    <CarActions car={c} />
                  </td>
                </tr>
              )
            })}
            {data.docs.length === 0 && (
              <tr>
                <td colSpan={5} className="text-muted-foreground py-6 text-center">
                  {tr('noResults')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={data.page} totalPages={data.totalPages} href={href} tr={tr} />
    </>
  )
}

async function Users({
  sp,
  tr,
  locale,
  href,
  selfId,
}: {
  sp: SP
  tr: Tr
  locale: Locale
  href: (p: SP) => string
  selfId: number
}) {
  const type = (['all', 'guests', 'admins', 'blocked'] as const).find((v) => v === sp.type) ?? 'registered'
  const page = Math.max(1, Number(sp.page) || 1)
  const data = await getAdminUsers({ q: sp.q, type, page })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchForm tab="users" q={sp.q} placeholder={tr('searchUsers')} label={tr('search')} keep={{ type }} />
        <Pills
          items={[
            ['registered', tr('filterRegistered')],
            ['guests', tr('filterGuests')],
            ['admins', tr('filterAdmins')],
            ['blocked', tr('filterBlocked')],
            ['all', tr('filterAll')],
          ]}
          current={type}
          href={(v) => href({ type: v, page: undefined })}
        />
        <span className="text-muted-foreground ml-auto text-xs">{tr('totalFound', { count: data.total.toLocaleString(locale) })}</span>
      </div>
      <Card className="gap-0 overflow-x-auto p-0">
        <table className="admin-table">
          <thead>
            <tr>
              <th>{tr('colUser')}</th>
              <th>{tr('colRole')}</th>
              <th>{tr('colActivity')}</th>
              <th>{tr('colCreated')}</th>
              <th className="text-right">{tr('colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {data.docs.map((u) => (
              <tr key={u.id}>
                <td>
                  <span className="font-medium">{u.is_guest ? `#${u.id}` : u.email}</span>
                  <div className="mt-0.5 flex gap-1">
                    {u.is_guest && <span className="admin-badge text-muted-foreground ring-border">{tr('guestBadge')}</span>}
                    {u.is_blocked && <span className="admin-badge text-destructive ring-destructive/30">{tr('blockedBadge')}</span>}
                    {!u.is_guest && !u.email_verified && (
                      <span className="admin-badge text-amber-700 ring-amber-500/35 dark:text-amber-400">{tr('unverifiedBadge')}</span>
                    )}
                  </div>
                </td>
                <td>
                  {u.role === 'admin' ? (
                    <span className="admin-badge text-brand ring-brand/40">{tr('roleAdmin')}</span>
                  ) : (
                    tr('roleUser')
                  )}
                </td>
                <td className="text-muted-foreground whitespace-nowrap">
                  {tr('chatsCount', { count: u.chats })} · {tr('messagesCount', { count: u.messages })} ·{' '}
                  {tr('favCount', { count: u.favorites })}
                  {u.last_active && <div>{new Date(u.last_active).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</div>}
                </td>
                <td className="whitespace-nowrap">{new Date(u.created_at).toLocaleDateString(locale)}</td>
                <td>
                  <UserActions user={u} isSelf={u.id === selfId} />
                </td>
              </tr>
            ))}
            {data.docs.length === 0 && (
              <tr>
                <td colSpan={5} className="text-muted-foreground py-6 text-center">
                  {tr('noResults')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={data.page} totalPages={data.totalPages} href={href} tr={tr} />
    </>
  )
}

// ───────────────────────── drobne elementy (bez JS — zwykłe linki i formularz GET)

function SearchForm({
  tab,
  q,
  placeholder,
  label,
  keep,
}: {
  tab: string
  q?: string
  placeholder: string
  label: string
  keep: Record<string, string>
}) {
  return (
    <form action="/admin" className="flex items-center gap-1">
      <input type="hidden" name="tab" value={tab} />
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input name="q" defaultValue={q} placeholder={placeholder} className="admin-input w-64" />
      <button type="submit" className="admin-btn h-8" aria-label={label} title={label}>
        <Search className="size-3.5" />
      </button>
    </form>
  )
}

function Pills({
  items,
  current,
  href,
}: {
  items: [string, string][]
  current: string
  href: (v: string) => string
}) {
  return (
    <div className="flex gap-1 text-xs">
      {items.map(([v, label]) => (
        <Link key={v} href={href(v)} className={cn('range-link', current === v && 'range-link-active')}>
          {label}
        </Link>
      ))}
    </div>
  )
}

function Pager({ page, totalPages, href, tr }: { page: number; totalPages: number; href: (p: SP) => string; tr: Tr }) {
  if (totalPages <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm">
      {page > 1 ? (
        <Link href={href({ page: String(page - 1) })} className="range-link">
          {tr('prevPage')}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground text-xs">{tr('pageOf', { page, total: totalPages })}</span>
      {page < totalPages && (
        <Link href={href({ page: String(page + 1) })} className="range-link">
          {tr('nextPage')}
        </Link>
      )}
    </div>
  )
}

/** Отчёт о качестве данных: сколько объявлений нарушает каждое правило + несколько примеров. */
async function DataQuality({ tr, locale }: { tr: Tr; locale: Locale }) {
  const report = await getDataQuality()
  const time = new Date(report.checkedAt).toLocaleString(locale)
  return (
    <>
      <Card className="mb-4 flex-row items-center gap-3 p-4">
        {report.carsWithIssues ? (
          <TriangleAlert className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
        ) : (
          <CircleCheck className="text-brand size-5 shrink-0" />
        )}
        <div>
          <p className="font-medium">
            {report.carsWithIssues
              ? tr('qualitySummary', { bad: report.carsWithIssues.toLocaleString(locale), total: report.totalCars.toLocaleString(locale) })
              : tr('qualityAllGood')}
          </p>
          <p className="text-muted-foreground text-xs">{tr('qualityChecked', { time })}</p>
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        {report.checks.map((check) => (
          <Card key={check.code} className="gap-2 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium">{tr(`dq_${check.code}` as TranslationKey)}</p>
                <p className="text-muted-foreground text-xs">{tr(`dq_${check.code}_hint` as TranslationKey)}</p>
              </div>
              <span className={cn('text-xl font-semibold', check.count ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}>
                {check.count.toLocaleString(locale)}
              </span>
            </div>
            {check.examples.length > 0 && (
              <ul className="border-border mt-1 space-y-1 border-t pt-2 text-xs">
                {check.examples.map((ex) => (
                  <li key={ex.carId} className="flex justify-between gap-3">
                    <Link href={`/listing/${ex.carId}`} className="truncate hover:underline">
                      {ex.name}
                      {!ex.isActive && <span className="text-muted-foreground"> · {tr('qualityRemoved')}</span>}
                    </Link>
                    <span className="text-muted-foreground shrink-0">{ex.value}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </>
  )
}

/**
 * Что ИИ отправляет на сервер MCP. Для каждого вызова видно четыре шага:
 * параметры от модели → что сервер поправил → что выполнено → условие SQL и сколько машин нашлось.
 */
async function McpLog({ tr, locale }: { tr: Tr; locale: Locale }) {
  const log = await getMcpLog()
  if (!log.length) {
    return <Card className="text-muted-foreground p-6 text-sm">{tr('mcpEmpty')}</Card>
  }
  return (
    <>
      <p className="text-muted-foreground mb-4 text-sm">{tr('mcpIntro')}</p>
      <div className="space-y-3">
        {log.map((entry) => (
          <Card key={entry.id} className="gap-3 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">«{entry.userMessage}»</p>
              <span className="text-muted-foreground text-xs">
                {new Date(entry.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })} · {entry.model}
              </span>
            </div>
            {entry.tools.map((call, i) => (
              <details key={i} className="border-border rounded-md border text-xs">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 font-mono">
                  <span className="text-brand">{call.tool}</span>
                  {call.userAction && (
                    <span className="border-border bg-muted/60 text-foreground rounded border px-1.5 py-0.5 text-[10px]">
                      {call.userAction}
                    </span>
                  )}
                  {!!call.removedFields?.length && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-800 ring-1 ring-amber-500/35 dark:text-amber-300">
                      −{call.removedFields.join(', ')}
                    </span>
                  )}
                  <span>{call.totalDocs ?? 'err'} {tr('mcpCars')}</span>
                  {!!call.changes?.length && <span className="text-amber-700 dark:text-amber-400">{tr('mcpFixed', { n: call.changes.length })}</span>}
                  <span className="text-muted-foreground">{call.ms} ms</span>
                </summary>
                <div className="border-border grid gap-3 border-t p-3 md:grid-cols-2">
                  {(call.previous || call.userAction || call.removedFields?.length) && (
                    <div className="bg-muted/40 border-border flex flex-wrap gap-x-5 gap-y-1.5 rounded-md border px-3 py-2 text-[11px] md:col-span-2">
                      <span>
                        <span className="text-muted-foreground">{tr('mcpPrevious')}: </span>
                        <code className="font-mono">{JSON.stringify(call.previous ?? {})}</code>
                      </span>
                      {call.userAction && (
                        <span>
                          <span className="text-muted-foreground">{tr('mcpAction')}: </span>
                          <code className="text-brand font-mono">{call.userAction}</code>
                        </span>
                      )}
                      {!!call.removedFields?.length && (
                        <span>
                          <span className="text-muted-foreground">{tr('mcpRemoved')}: </span>
                          <code className="font-mono text-amber-700 dark:text-amber-300">{call.removedFields.join(', ')}</code>
                        </span>
                      )}
                    </div>
                  )}
                  <McpBlock title={tr('mcpModelSent')} value={call.input} />
                  <McpBlock title={tr('mcpServerRan')} value={call.applied ?? call.input} />
                  <div>
                    <p className="text-muted-foreground mb-1">{tr('mcpFixes')}</p>
                    {call.changes?.length ? (
                      <ul className="space-y-1">
                        {call.changes.map((c, j) => (
                          <li key={j} className="font-mono">
                            {c.field}: {JSON.stringify(c.from)} → {JSON.stringify(c.to)}
                            <span className="text-muted-foreground font-sans"> — {c.rule}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>—</p>
                    )}
                  </div>
                  <div>
                    <p className="text-muted-foreground mb-1">{tr('mcpSql')}</p>
                    {call.sql ? (
                      <pre className="bg-muted overflow-x-auto rounded p-2 whitespace-pre-wrap">
                        {`SELECT … FROM cars\nWHERE ${call.sql.where || 'TRUE'}\n-- ${JSON.stringify(call.sql.params)}`}
                      </pre>
                    ) : (
                      <p>—</p>
                    )}
                  </div>
                  {call.error && <p className="text-destructive md:col-span-2">{call.error}</p>}
                </div>
              </details>
            ))}
          </Card>
        ))}
      </div>
    </>
  )
}

function McpBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <div>
      <p className="text-muted-foreground mb-1">{title}</p>
      <pre className="bg-muted overflow-x-auto rounded p-2">{JSON.stringify(value, null, 2)}</pre>
    </div>
  )
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="metric-tile">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="metric-value">{value}</p>
      {hint && <p className="text-muted-foreground font-mono text-[11px]">{hint}</p>}
    </Card>
  )
}
