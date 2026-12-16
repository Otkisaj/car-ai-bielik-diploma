import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { DATA_LIMITS, activeFilters, clampLimit, toCarWhere, toSort } from '@car/shared'
import type { CarsService } from '../cars/cars.service'
import { buildWhere } from '../cars/car-where.translator'
import { SearchInput, StatsInput, checkParams } from './check-params'
import { explainEmpty } from './empty-result'

/**
 * MCP-сервер поиска машин.
 *
 * У модели есть ровно два инструмента, оба только читают таблицу cars:
 *   searchCars    — найти объявления по фильтрам;
 *   getPriceStats — статистика цен по тем же фильтрам.
 * SQL модель не пишет: она присылает фильтры, сервер проверяет их и сам строит запрос
 * с параметрами $1, $2… по списку разрешённых колонок (car-where.translator.ts).
 * Других таблиц (users, chats) через MCP достать нельзя — таких инструментов просто нет.
 *
 * HTTP-часть (ключ доступа, POST /mcp) — в mount-mcp.ts, поэтому сервер легко проверить в тестах.
 */
export function createCarMcpServer(cars: CarsService) {
  const server = new McpServer({ name: 'car-search', version: '1.1.0' })

  server.registerTool('searchCars', {
    description: 'Search car listings using validated filters. Maximum 6 cars returned.',
    inputSchema: SearchInput,
    annotations: { readOnlyHint: true },
  }, async (raw) => {
    const start = Date.now()
    const { params: p, changes, limits, missingBrands, modelParams, previousParams, userAction, removedFields } = checkParams(raw)
    const where = toCarWhere(p)
    const sql = buildWhere(where)

    // марки нет в базе — честно говорим, а не показываем случайные машины
    const result = missingBrands.length
      ? { docs: [], totalDocs: 0, limit: 6, page: 1, totalPages: 0, pagingCounter: 1, hasNextPage: false, hasPrevPage: false, prevPage: null, nextPage: null }
      : await cars.search({ where, sort: toSort(p), limit: clampLimit(p.limit) })
    const emptyHint = result.totalDocs === 0 && !missingBrands.length ? await explainEmpty(cars, p) : []

    console.log(
      `[mcp] searchCars prev=${JSON.stringify(previousParams)} action=${userAction} ` +
      `removed=${JSON.stringify(removedFields)} model=${JSON.stringify(modelParams)} ` +
      `checked=${JSON.stringify(activeFilters(p))} sql=${JSON.stringify(sql.sql)} ` +
      `sqlParams=${JSON.stringify(sql.params)} fixes=${changes.length} -> ${result.totalDocs} cars (${Date.now() - start} ms)`,
    )
    return {
      content: [{ type: 'text', text: `${result.totalDocs} cars found` }],
      structuredContent: {
        result,
        appliedParams: p,
        modelParams,
        previousParams,
        userAction,
        removedFields,
        changes,
        dataLimits: limits.map((key) => ({ key, text: DATA_LIMITS[key].text })),
        missingBrands,
        emptyHint,
        sql: { where: sql.sql, params: sql.params },
      },
    }
  })

  server.registerTool('getPriceStats', {
    description: 'Price statistics for cars matching validated filters.',
    inputSchema: StatsInput,
    annotations: { readOnlyHint: true },
  }, async (raw) => {
    const start = Date.now()
    const { params: p, changes, limits, missingBrands, modelParams, previousParams, userAction, removedFields } = checkParams(raw, true)
    const where = toCarWhere(p)
    const sql = buildWhere(where)
    // марки нет в базе — не выдаём статистику по всем машинам за её цену
    const result = missingBrands.length
      ? { count: 0, avgPrice: null, minPrice: null, maxPrice: null, medianPrice: null, avgMileage: null, avgYear: null }
      : await cars.stats({ where })
    console.log(
      `[mcp] getPriceStats prev=${JSON.stringify(previousParams)} action=${userAction} ` +
      `removed=${JSON.stringify(removedFields)} checked=${JSON.stringify(activeFilters(p))} ` +
      `sql=${JSON.stringify(sql.sql)} sqlParams=${JSON.stringify(sql.params)} fixes=${changes.length} -> ${result.count} cars (${Date.now() - start} ms)`,
    )
    return {
      content: [{ type: 'text', text: `${result.count} cars in statistics` }],
      structuredContent: {
        result,
        appliedParams: p,
        modelParams,
        previousParams,
        userAction,
        removedFields,
        changes,
        missingBrands,
        dataLimits: limits.map((key) => ({ key, text: DATA_LIMITS[key].text })),
        sql: { where: sql.sql, params: sql.params },
      },
    }
  })

  return server
}
