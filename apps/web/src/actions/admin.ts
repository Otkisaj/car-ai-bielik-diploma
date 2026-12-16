'use server'

import { revalidatePath } from 'next/cache'
import {
  AdminCarsPageSchema,
  AdminStatsSchema,
  AdminUsersPageSchema,
  DataQualityReportSchema,
  type AdminCarCreate,
  type AdminCarPatch,
  type AdminCarsQuery,
  type AdminUserPatch,
  type AdminUsersQuery,
} from '@car/shared'
import { z } from 'zod'
import { apiFetch } from '@/lib/api'

/** Wynik akcji w panelu — błąd API trafia do UI zamiast wywracać stronę. */
export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string }

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn()
    revalidatePath('/admin')
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

const OkSchema = z.object({ ok: z.literal(true) })
const qs = (o: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ).toString()

export async function getAdminStats() {
  return apiFetch('/admin/stats', AdminStatsSchema)
}

/** Один вызов инструмента MCP из чата: что прислала модель и что выполнил сервер. */
const McpCallSchema = z.object({
  tool: z.string(),
  input: z.record(z.string(), z.unknown()).nullable(),
  previous: z.record(z.string(), z.unknown()).nullable().optional(),
  userAction: z.string().nullable().optional(),
  removedFields: z.array(z.string()).optional(),
  applied: z.record(z.string(), z.unknown()).optional(),
  changes: z.array(z.object({ field: z.string(), from: z.unknown(), to: z.unknown(), rule: z.string() })).optional(),
  sql: z.object({ where: z.string(), params: z.array(z.unknown()) }).optional(),
  totalDocs: z.number().nullable(),
  ms: z.number(),
  error: z.string().nullable().optional(),
})

const McpLogSchema = z.array(
  z.object({
    id: z.number(),
    createdAt: z.string(),
    model: z.string(),
    userMessage: z.string().nullable(),
    tools: z.array(McpCallSchema),
  }),
)
export type McpLogEntry = z.infer<typeof McpLogSchema>[number]

/** Последние 30 ответов ассистента с вызовами MCP (вкладка «ИИ → MCP»). */
export async function getMcpLog() {
  return apiFetch('/analytics/mcp-log', McpLogSchema)
}

export async function getDataQuality() {
  return apiFetch('/admin/data-quality', DataQualityReportSchema)
}

export async function getAdminUsers(q: Partial<AdminUsersQuery>) {
  return apiFetch(`/admin/users?${qs(q)}`, AdminUsersPageSchema)
}

export async function getAdminCars(q: Partial<AdminCarsQuery>) {
  return apiFetch(`/admin/cars?${qs(q)}`, AdminCarsPageSchema)
}

export async function patchUser(id: number, patch: AdminUserPatch) {
  return run(() => apiFetch(`/admin/users/${id}`, OkSchema, { method: 'PATCH', body: JSON.stringify(patch) }))
}

export async function deleteUser(id: number) {
  return run(() => apiFetch(`/admin/users/${id}`, OkSchema, { method: 'DELETE' }))
}

export async function patchCar(carId: string, patch: AdminCarPatch) {
  return run(() =>
    apiFetch(`/admin/cars/${encodeURIComponent(carId)}`, OkSchema, { method: 'PATCH', body: JSON.stringify(patch) }),
  )
}

export async function deleteCar(carId: string) {
  return run(() => apiFetch(`/admin/cars/${encodeURIComponent(carId)}`, OkSchema, { method: 'DELETE' }))
}

export async function createCar(body: AdminCarCreate) {
  return run(() =>
    apiFetch('/admin/cars', z.object({ carId: z.string() }), { method: 'POST', body: JSON.stringify(body) }),
  )
}

export async function backfillImages() {
  return run(() => apiFetch('/admin/images/backfill', z.object({ assigned: z.number() }), { method: 'POST' }))
}

export async function runIngest() {
  return run(() =>
    apiFetch(
      '/ingest/run',
      z.object({
        added: z.number(),
        deactivated: z.number(),
        priceDrops: z.number().default(0),
        notifications: z.number().default(0),
        active: z.number(),
      }),
      { method: 'POST' },
    ),
  )
}
