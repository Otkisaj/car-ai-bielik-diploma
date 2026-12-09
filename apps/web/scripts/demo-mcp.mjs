import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const url = process.env.MCP_URL ?? 'http://localhost:3001/mcp'
const client = new Client({ name: 'mcp-demo', version: '1.0.0' })

try {
  // ключ MCP_TOKEN — тот же, что у API (apps/web/.env)
  const headers = process.env.MCP_TOKEN ? { Authorization: `Bearer ${process.env.MCP_TOKEN}` } : {}
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }))
  const tools = await client.listTools()
  console.log('Dostępne narzędzia:', tools.tools.map((tool) => tool.name).join(', '))

  const filters = { brands: ['toyota'], priceMax: 40000, limit: 2, userText: 'Toyota do 40 tysięcy zł', firstTurn: true }
  console.log('Parametry wyszukiwania:', filters)
  const reply = await client.callTool({ name: 'searchCars', arguments: filters })
  if (reply.isError) throw new Error(JSON.stringify(reply.content))
  const result = reply.structuredContent.result
  console.log('Liczba pasujących aut:', result.totalDocs)
  console.log('Przykład:', result.docs[0]?.name)
} finally {
  await client.close()
}
