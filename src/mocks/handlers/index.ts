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

// 도메인별 핸들러. 이름은 .env.local의 VITE_MOCK_OFF에 쓰는 이름이다.
// 거기 적은 도메인은 빼서, 그 요청이 VITE_API_BASE_URL의 실제 서버로 가게 한다(onUnhandledFrame: 'bypass').
// 코드에서 줄을 지우는 대신 .env.local(커밋 안 됨)로 끄는 이유: 끈 상태를 실수로 커밋하면 팀 모두의 목이 꺼짐
const byDomain = {
    // auth(로그인, 재발급)와 users(내 정보, 사용자 관리)는 같은 User/Auth 서비스지만 API가 따로 열려서 따로 끈다.
    // users가 아직 목이어도 auth만 끄면 된다: 목이 실제 Access 토큰의 사번으로 사용자를 찾음(db.ts currentUser)
    auth: authHandlers,
    users: usersHandlers,
    tenancies: tenanciesHandlers,
    // 창고 상태(이름, 활성, 담당 본사)는 소속 목록, 재고, 발주 제출과 출고, 도착, 구매 확정과 입고 검사가 모두 읽음. 목과 실서버는
    // 원장이 달라 WH-01에서 바꾼 창고가 다른 쪽에 안 보임. 창고를 바꾸고 그 결과를 확인할 때는 warehouses, tenancies, inventory,
    // salesOrders, purchaseOrders를 같은 쪽으로 둘 것(PR #98 리뷰)
    warehouses: warehousesHandlers,
    items: itemsHandlers,
    inventory: inventoryHandlers,
    // 이동 이력은 재고와 같은 Inventory 서비스지만 실서버가 여는 날이 달라(재고 12/16, 이력 12/17) 따로 끔.
    // 목과 실서버는 원장이 달라 한쪽에서 한 입고, 출고, 도착이 다른 쪽 재고와 이력에 안 나옴. 흐름을 확인할 때는
    // inventory, movements, purchaseOrders, salesOrders를 같은 쪽(모두 목이나 모두 실서버)으로 둘 것
    movements: movementsHandlers,
    salesOrders: salesOrdersHandlers,
    // 공급사와 구매 주문은 같은 Procurement 서비스지만 주소가 달라 따로 끔(auth, users와 같은 방식).
    // 목과 실서버는 저장소가 달라 한쪽에서 한 공급사 추가, 코드 변경, 활성 변경이 다른 쪽 구매 주문 검사에 안 보임. 공급사를 바꾸고
    // 구매 주문에서 확인할 때는 vendors, purchaseOrders를 같은 쪽으로 둘 것(PR #96 리뷰)
    vendors: vendorsHandlers,
    purchaseOrders: purchaseOrdersHandlers,
}

// 오타가 있으면 그 도메인이 조용히 목으로 남아, 실제 서버에 붙은 줄 알고 목 응답을 보게 됨 → 앱 시작 때 멈춤(env.ts의 required와 같은 방식)
const names = Object.keys(byDomain)
const unknown = env.mockOff.filter((name) => !names.includes(name))
if (unknown.length > 0) {
    throw new Error(`VITE_MOCK_OFF에 없는 도메인 이름이 있습니다: ${unknown.join(', ')}. 쓸 수 있는 이름: ${names.join(', ')}`)
}

export const handlers = Object.entries(byDomain)
    .filter(([name]) => !env.mockOff.includes(name))
    .flatMap(([, domainHandlers]) => domainHandlers)
