import { env } from '@/shared/config'
import { authHandlers } from './auth'
import { inventoryHandlers } from './inventory'
import { itemsHandlers } from './items'
import { movementsHandlers } from './movements'
import { purchaseOrdersHandlers } from './purchaseOrders'
import { salesOrdersHandlers } from './salesOrders'
import { tenanciesHandlers } from './tenancies'
import { usersHandlers } from './users'
import { vendorsHandlers } from './vendors'
import { warehousesHandlers } from './warehouses'

// 도메인별 핸들러. .env.local의 VITE_MOCK_OFF에 적은 도메인은 빼서 실제 서버로 보냄
// 코드에서 지우지 않고 .env.local로 끄는 이유: 끈 상태를 실수로 커밋하면 팀 모두의 목이 꺼짐
const byDomain = {
    // auth와 users는 같은 서비스지만 따로 끔. 목이 실제 토큰의 사번으로 사용자를 찾아 auth만 꺼도 됨
    auth: authHandlers,
    users: usersHandlers,
    tenancies: tenanciesHandlers,
    // 목과 실서버는 원장이 달라, 창고를 바꾸고 확인할 때는
    // warehouses, tenancies, inventory, salesOrders, purchaseOrders를 같은 쪽으로 둘 것
    warehouses: warehousesHandlers,
    items: itemsHandlers,
    inventory: inventoryHandlers,
    // 이동 이력은 실서버가 여는 날이 달라 재고와 따로 끔. 입고, 출고, 도착 흐름을 확인할 때는
    // inventory, movements, purchaseOrders, salesOrders를 같은 쪽으로 둘 것
    movements: movementsHandlers,
    salesOrders: salesOrdersHandlers,
    // 공급사와 구매 주문은 같은 서비스지만 주소가 달라 따로 끔. 공급사를 바꾸고 구매 주문에서 확인할 때는 같은 쪽으로 둘 것
    vendors: vendorsHandlers,
    purchaseOrders: purchaseOrdersHandlers,
}

// 이름 오타면 그 도메인이 조용히 목으로 남으므로 앱 시작 때 멈춤
const names = Object.keys(byDomain)
const unknown = env.mockOff.filter((name) => !names.includes(name))
if (unknown.length > 0) {
    throw new Error(`VITE_MOCK_OFF에 없는 도메인 이름이 있습니다: ${unknown.join(', ')}. 쓸 수 있는 이름: ${names.join(', ')}`)
}

export const handlers = Object.entries(byDomain)
    .filter(([name]) => !env.mockOff.includes(name))
    .flatMap(([, domainHandlers]) => domainHandlers)
