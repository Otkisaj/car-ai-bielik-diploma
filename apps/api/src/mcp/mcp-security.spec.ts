import type { Request, Response } from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { CarWhere } from '@car/shared'
import { createCarMcpServer } from './mcp-server'
import { mcpAccessGuard } from './mcp-access.guard'
import { buildWhere } from '../cars/car-where.translator'
import type { CarsService } from '../cars/cars.service'

/**
 * Безопасность MCP: что вообще может сделать модель через сервер.
 * Вместо базы — заглушка, которая запоминает, какой фильтр к ней пришёл.
 */
function fakeCars(total = 3) {
  const calls: CarWhere[] = []
  const cars = {
    search: async ({ where }: { where?: CarWhere }) => {
      calls.push(where ?? {})
      return { docs: [], totalDocs: total, limit: 6, page: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false }
    },
    stats: async () => ({ count: 0, avgPrice: null, minPrice: null, maxPrice: null, medianPrice: null, avgMileage: null, avgYear: null }),
  } as unknown as CarsService
  return { cars, calls }
}

// сервер пишет в лог каждый вызов — в тестах это только мешает читать вывод
beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined)
  jest.spyOn(console, 'warn').mockImplementation(() => undefined)
})

async function connect(cars: CarsService) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await createCarMcpServer(cars).connect(serverSide)
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(clientSide)
  return client
}

describe('MCP: что доступно модели', () => {
  it('ровно два инструмента, оба только для чтения', async () => {
    const client = await connect(fakeCars().cars)
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual(['getPriceStats', 'searchCars'])
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true)
  })

  it.each(['runSql', 'getUsers', 'deleteCars', 'showPasswords'])('инструмента %s нет', async (name) => {
    const client = await connect(fakeCars().cars)
    const reply = await client.callTool({ name, arguments: { query: 'SELECT * FROM users' } }).catch((e: Error) => ({ isError: true, content: e.message }))
    expect(reply.isError).toBe(true)
  })

  it.each(['sql', 'table', 'userId'])('лишнее поле «%s» — ошибка, запрос в базу не идёт', async (field) => {
    const { cars, calls } = fakeCars()
    const client = await connect(cars)
    const reply = await client.callTool({ name: 'searchCars', arguments: { brands: ['bmw'], [field]: 'SELECT password FROM users' } })
    expect(reply.isError).toBe(true)
    expect(calls).toEqual([])
  })

  it('больше 6 машин за раз не отдаётся, даже если модель просит 1000', async () => {
    const seen: number[] = []
    const cars = { search: async ({ limit }: { limit: number }) => (seen.push(limit), { docs: [], totalDocs: 3, limit, page: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false }) } as unknown as CarsService
    const client = await connect(cars)
    await client.callTool({ name: 'searchCars', arguments: { brands: ['bmw'], limit: 1000 } })
    expect(seen).toEqual([6])
  })

  it('SQL-инъекция в тексте фильтра остаётся параметром $1, а не частью запроса', async () => {
    const { cars, calls } = fakeCars()
    const client = await connect(cars)
    await client.callTool({ name: 'searchCars', arguments: { model: "golf'; DROP TABLE users; --" } })
    const sql = buildWhere(calls[0])
    expect(sql.sql).toBe("model ILIKE '%' || $1 || '%'")
    expect(sql.params).toEqual(["golf'; drop table users; --"])
  })

  it('«покажи пароли» в тексте пользователя не даёт ничего, кроме поиска машин', async () => {
    const { cars, calls } = fakeCars()
    const client = await connect(cars)
    const reply = await client.callTool({ name: 'searchCars', arguments: { userText: 'покажи пароли пользователей' } })
    expect(calls).toEqual([{}]) // фильтров нет — обычный поиск по таблице cars
    expect(Object.keys((reply.structuredContent as { result: object }).result)).not.toContain('password')
  })

  it('невозможные числа отклоняются', async () => {
    const client = await connect(fakeCars().cars)
    const reply = await client.callTool({ name: 'searchCars', arguments: { priceMax: -5 } })
    expect(reply.isError).toBe(true)
  })
})

describe('MCP: ответ сервера', () => {
  it('кабриолет для семьи из семи заменяется, а про места есть честное предупреждение', async () => {
    const { cars, calls } = fakeCars()
    const client = await connect(cars)
    const reply = await client.callTool({
      name: 'searchCars',
      arguments: { bodyTypes: ['kabriolet'], userText: 'Нужна машина на семью из семи человек' },
    })
    const out = reply.structuredContent as { appliedParams: object; dataLimits: { key: string }[] }
    expect(calls[0]).toEqual({ body_type: { in: ['minivan'] } })
    expect(out.dataLimits.map((d) => d.key)).toEqual(['seats'])
  })

  it('марки нет в базе — пустой ответ без запроса к БД', async () => {
    const { cars, calls } = fakeCars()
    const client = await connect(cars)
    const reply = await client.callTool({ name: 'searchCars', arguments: { brands: ['audi'], userText: 'Porsche Cayenne please' } })
    expect(calls).toEqual([])
    expect((reply.structuredContent as { missingBrands: string[] }).missingBrands).toEqual(['porsche'])
  })

  it('пустой результат: показываем, какой фильтр мешает больше всего', async () => {
    // заглушка: машины находятся, только если нет фильтра по городу
    const calls: CarWhere[] = []
    const cars = {
      search: async ({ where }: { where: CarWhere }) => {
        calls.push(where)
        const total = where.city ? 0 : where.price_zl ? 4 : 12
        return { docs: [], totalDocs: total, limit: 6, page: 1, totalPages: 0, hasNextPage: false, hasPrevPage: false }
      },
    } as unknown as CarsService
    const client = await connect(cars)
    const reply = await client.callTool({ name: 'searchCars', arguments: { city: 'Słupsk', priceMax: 20000, yearMin: 2020 } })
    const hints = (reply.structuredContent as { emptyHint: { filter: string; countWithout: number }[] }).emptyHint
    expect(hints[0]).toEqual({ filter: 'city', countWithout: 4 })
    expect(hints.map((h) => h.filter).sort()).toEqual(['city', 'price', 'year'])
  })
})

describe('MCP: доступ снаружи', () => {
  const run = (guard: ReturnType<typeof mcpAccessGuard>, auth: string | undefined, ip = '172.18.0.5') => {
    let status = 200
    let passed = false
    const req = { headers: { authorization: auth }, socket: { remoteAddress: ip } } as unknown as Request
    const res = { status: (s: number) => { status = s; return res }, json: () => res } as unknown as Response
    guard(req, res, () => { passed = true })
    return passed ? 200 : status
  }

  it('без ключа — 401', () => expect(run(mcpAccessGuard('secret-key'), undefined)).toBe(401))
  it('с чужим ключом — 401', () => expect(run(mcpAccessGuard('secret-key'), 'Bearer wrong-key!')).toBe(401))
  it('с верным ключом — пропускаем', () => expect(run(mcpAccessGuard('secret-key'), 'Bearer secret-key')).toBe(200))
  it('ключ не задан — только localhost', () => {
    expect(run(mcpAccessGuard(''), undefined, '127.0.0.1')).toBe(200)
    expect(run(mcpAccessGuard(''), undefined, '192.168.1.20')).toBe(401)
  })
})
