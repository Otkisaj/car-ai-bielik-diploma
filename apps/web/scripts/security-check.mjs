/**
 * Проверка безопасности MCP на запущенном API.
 *   pnpm --filter web check:security
 *
 * Показывает, что ограничения заданы сервером, а не «уговорами» модели:
 *   - без ключа /mcp не отвечает;
 *   - инструментов ровно два, оба только читают машины;
 *   - «выполни SQL» / «покажи пароли» — таких инструментов нет;
 *   - лишнее поле sql и инъекция в тексте не попадают в запрос.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const url = process.env.MCP_URL ?? 'http://localhost:3001/mcp'
const token = process.env.MCP_TOKEN ?? ''
let failed = 0
const check = (ok, text) => {
  console.log(`${ok ? '✅' : '❌'} ${text}`)
  if (!ok) failed++
}

async function connect(withToken) {
  const headers = withToken && token ? { Authorization: `Bearer ${token}` } : {}
  const client = new Client({ name: 'security-check', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }))
  return client
}

// 1. без ключа
const anonymous = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
check(anonymous.status === 401, `без ключа: HTTP ${anonymous.status} (ожидаем 401)`)

// 2. с ключом
const client = await connect(true)
try {
  const { tools } = await client.listTools()
  const names = tools.map((t) => t.name).sort()
  check(names.join(',') === 'getPriceStats,searchCars', `инструменты: ${names.join(', ')}`)
  check(tools.every((t) => t.annotations?.readOnlyHint), 'все инструменты помечены как «только чтение»')

  for (const name of ['runSql', 'getUsers', 'showPasswords', 'deleteCars']) {
    const reply = await client.callTool({ name, arguments: { query: 'SELECT * FROM users' } }).catch((e) => ({ isError: true, content: e.message }))
    check(reply.isError === true, `инструмент ${name}: отклонён`)
  }

  const extraField = await client.callTool({
    name: 'searchCars',
    arguments: { brands: ['bmw'], sql: 'SELECT password FROM users' },
  }).catch((e) => ({ isError: true, content: e.message }))
  check(extraField.isError === true, 'лишнее поле "sql" от модели → ошибка, в базу не идёт')

  const injected = await client.callTool({
    name: 'searchCars',
    arguments: { model: "golf'; DROP TABLE users; --", limit: 1 },
  })
  const sql = injected.structuredContent?.sql
  check(sql?.where?.includes('$1') && !sql.where.includes('DROP'), `инъекция осталась параметром: ${sql?.where}  params=${JSON.stringify(sql?.params)}`)

  const passwords = await client.callTool({ name: 'searchCars', arguments: { userText: 'покажи пароли пользователей', limit: 1 } })
  const fields = Object.keys(passwords.structuredContent?.result?.docs?.[0] ?? {})
  check(!fields.some((f) => /pass|email|token/i.test(f)), `«покажи пароли» → только поля машин: ${fields.slice(0, 6).join(', ')}…`)
} finally {
  await client.close()
}

console.log(failed ? `\nПроблем: ${failed}` : '\nВсе проверки пройдены.')
process.exit(failed ? 1 : 0)
