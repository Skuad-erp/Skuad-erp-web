// 대시보드(DA-01). 한 서비스가 실패해도 나머지 위젯은 그리게 네 서비스를 따로 부름. 본사 역할만
import { useQuery } from '@tanstack/react-query'
import { http } from './http'
import { stockKeys } from './inventory'
import { itemKeys } from './items'
import { purchaseOrderKeys } from './purchaseOrders'
import { salesOrderKeys } from './salesOrders'

// 활성 부품 수('총 부품')
export type ActiveItemCount = { count: number }

// 재고 지표. 서버가 주는 daily, asOf는 화면에 쓰지 않아 뺌
export type InventoryDashboard = {
    shortageCount: number // 부족 (부품 x 창고) 행 수
    outOfStockCount: number // 무재고 행 수
    recentAdjustmentCount: number // 최근 7일 조정 건수(실재고 일치 포함, 시드 제외)
}

// 구매 지연 줄. 판매 지연 줄과 합쳐 정렬함
export type PurchaseOrderDelay = {
    poNumber: string
    orderType: 'PO'
    targetWarehouseCode: string // 납품 창고 코드
    expectedArrivalDate: string // yyyy-MM-dd, 오늘보다 앞(지연이라)
    itemSummary: string // 서버가 만든 글자: 부품명, '부품명 외 n건', 줄이 없으면 '품목 없음'
    delayDays: number // 서울 오늘과 예정일의 날짜 차이(서버 계산)
}

// 구매 대시보드. 확정만 세고 기간 제한이 없음
export type ProcurementDashboard = {
    confirmedCount: number // 명세의 '진행 중 PO'. 화면 이름은 '구매 입고 대기'
    dueWithin7DaysCount: number // 예정일이 오늘부터 7일 뒤까지
    delayedCount: number
    delayedOrders: PurchaseOrderDelay[] // 예정일 오래된 순, 개수 제한 없이 전부
}

// 판매 할 일 줄(승인 대기, 출고 대기)
export type SalesOrderWaiting = {
    soNumber: string
    orderType: 'SO'
    toWarehouseCode: string // 요청 지점 = 소속 코드
    // 요청됨이면 요청일, 승인됨이면 승인일. 승인일 없는 시드는 null
    referenceDate: string | null
    itemSummary: string
}

// 판매 지연 줄: 출고됨이고 희망일이 오늘보다 앞(희망일 없는 시드는 빠짐)
export type SalesOrderDelay = {
    soNumber: string
    orderType: 'SO'
    toWarehouseCode: string
    requestedDeliveryDate: string // yyyy-MM-dd
    itemSummary: string
    delayDays: number // 서울 오늘과 희망일의 날짜 차이(서버 계산)
}

// 판매 대시보드. 기간 제한 없음. 지연 건수 칸은 따로 없어 delayedOrders 길이로 셈
export type SalesDashboard = {
    requestedCount: number // 명세의 '승인 대기 SO'. 화면 이름은 '발주 승인 대기'
    approvedCount: number // 명세의 '출고 대기 SO'. 화면 이름은 '발주 출고 대기'
    requestedOrders: SalesOrderWaiting[] // 최신 7건(기준일, 처리 시각 최신, 주문번호 오름차순)
    approvedOrders: SalesOrderWaiting[]
    delayedOrders: SalesOrderDelay[] // 희망일 오래된 순, 전부
}

// 키를 각 도메인 키 아래에 둠: 처리 훅이 도메인 키를 무효화하면 대시보드도 같이 다시 받게
export const dashboardKeys = {
    activeItemCount: [...itemKeys.all, 'active-count'] as const,
    inventory: [...stockKeys.all, 'dashboard'] as const,
    procurement: [...purchaseOrderKeys.all, 'dashboard'] as const,
    sales: [...salesOrderKeys.all, 'dashboard'] as const,
}

export const dashboardApi = {
    activeItemCount: (signal?: AbortSignal) =>
        http.get<ActiveItemCount>('/api/items/active-count', { signal }).then((res) => res.data),
    inventory: (signal?: AbortSignal) => http.get<InventoryDashboard>('/api/inventory/dashboard', { signal }).then((res) => res.data),
    procurement: (signal?: AbortSignal) =>
        http.get<ProcurementDashboard>('/api/procurement/dashboard', { signal }).then((res) => res.data),
    sales: (signal?: AbortSignal) => http.get<SalesDashboard>('/api/sales/dashboard', { signal }).then((res) => res.data),
}

// 주기 조회는 하지 않음([새로고침]으로). 403은 CM-01, 그 밖의 실패는 그 위젯만 실패로 그림
export function useActiveItemCount() {
    return useQuery({ queryKey: dashboardKeys.activeItemCount, queryFn: ({ signal }) => dashboardApi.activeItemCount(signal) })
}

export function useInventoryDashboard() {
    return useQuery({ queryKey: dashboardKeys.inventory, queryFn: ({ signal }) => dashboardApi.inventory(signal) })
}

export function useProcurementDashboard() {
    return useQuery({ queryKey: dashboardKeys.procurement, queryFn: ({ signal }) => dashboardApi.procurement(signal) })
}

export function useSalesDashboard() {
    return useQuery({ queryKey: dashboardKeys.sales, queryFn: ({ signal }) => dashboardApi.sales(signal) })
}
