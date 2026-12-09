import { authHandlers } from './auth'
import { inventoryHandlers } from './inventory'
import { itemsHandlers } from './items'
import { salesOrdersHandlers } from './salesOrders'
import { tenanciesHandlers } from './tenancies'
import { usersHandlers } from './users'
import { warehousesHandlers } from './warehouses'

// 도메인별 핸들러 — 실제 서버가 준비된 도메인은 여기서 빼면 그 요청은 실제 서버로 간다(onUnhandledFrame: 'bypass')
export const handlers = [
    ...authHandlers,
    ...usersHandlers,
    ...tenanciesHandlers,
    ...warehousesHandlers,
    ...itemsHandlers,
    ...inventoryHandlers,
    ...salesOrdersHandlers,
]
