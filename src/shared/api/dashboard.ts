// 대시보드(DA-01) — 네 서비스를 따로 부름(화면 명세 DA-01 '서비스별로 따로 호출', F-08). 한 서비스가 실패해도
// 그 숫자와 목록만 "—"로 두고 나머지 위젯은 그대로 그리려고. 모두 본사 역할만(지점 403).
// 응답 모양은 백엔드 main 코드(Item 0399572, Inventory 18f4cbd, Procurement 3dc8b15, Sales 808c2c7, 설계 docs/designs/da-01-dashboard.md 1장)
import { useQuery } from '@tanstack/react-query'
import { http } from './http'
import { stockKeys } from './inventory'
import { itemKeys } from './items'
import { purchaseOrderKeys } from './purchaseOrders'
import { salesOrderKeys } from './salesOrders'

// IT-API-07 활성 부품 수(FR-IT-08) — '총 SKU'
export type ActiveItemCount = { count: number }

// KP-API-01 재고 지표(FR-KP-01). 재고 화면 위쪽 숫자(StockSummary)를 본사 범위(활성 창고 전체)로 센 것과 같은 계산(서버 DEC-112).
// 서버는 daily(최근 7일 활동)와 asOf(집계 시각)도 주지만 화면 명세에 없어 적지 않음(handoff 7장 길선아 12/17 ②)
export type InventoryDashboard = {
    shortageCount: number // 부족 (부품 x 창고) 행 수
    outOfStockCount: number // 무재고 행 수
    recentAdjustmentCount: number // 최근 7일 조정 건수(실사 일치 포함, 시드 제외)
}

// 구매 지연 줄. 판매 지연 줄과는 번호, 창고, 날짜 칸 이름만 다르고, 화면이 둘을 합쳐 정렬함(요구사항 723행)
export type PurchaseOrderDelay = {
    poNumber: string
    orderType: 'PO'
    targetWarehouseCode: string // 납품 창고 코드
    expectedArrivalDate: string // yyyy-MM-dd, 오늘보다 앞(지연이라)
    itemSummary: string // 서버가 만든 글자: 부품명, '부품명 외 n건', 줄이 없으면 '품목 없음'
    delayDays: number // 서울 오늘과 예정일의 날짜 차이(서버 계산)
}

// 구매 대시보드(FR-PO-12). 확정(CONFIRMED)만 세고 기간 제한이 없음(목록의 기본 90일을 쓰지 않음)
export type ProcurementDashboard = {
    confirmedCount: number // '진행 중 PO'
    dueWithin7DaysCount: number // 예정일이 오늘부터 7일 뒤까지
    delayedCount: number
    delayedOrders: PurchaseOrderDelay[] // 예정일 오래된 순, 개수 제한 없이 전부
}

// 판매 할 일 줄(승인 대기, 출고 대기)
export type SalesOrderWaiting = {
    soNumber: string
    orderType: 'SO'
    toWarehouseCode: string // 요청 지점 = 소속 코드
    // 요청됨이면 요청일, 승인됨이면 승인일. 서버 정렬이 'NULLS LAST'로 빈 값을 다뤄(승인일 없는 시드) null일 수 있음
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

// 판매 대시보드(FR-SO-14). 기간 제한 없음. 지연 건수 칸은 따로 없어 delayedOrders 길이로 셈
export type SalesDashboard = {
    requestedCount: number // '승인 대기 SO'
    approvedCount: number // '출고 대기 SO'
    requestedOrders: SalesOrderWaiting[] // 최신 7건(기준일, 처리 시각 최신, 주문번호 오름차순)
    approvedOrders: SalesOrderWaiting[]
    delayedOrders: SalesOrderDelay[] // 희망일 오래된 순, 전부
}

// 쿼리 키 — 각 도메인 키 아래에 둠(설계 da-01 7장 A1). 승인, 출고, 도착, 입고, 조정 같은 처리 훅이 이미 도메인 키 전체를
// 무효화해서, 대시보드를 훅마다 따로 적지 않아도 같이 다시 받음(설계 6장 '처리 뒤 다시 불러올 것' 표).
// 이동 이력 키를 ['stocks', 'movements']로 둔 것과 같은 방식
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

// 캐시는 기본값(30초, 창으로 돌아오면 다시). 주기 조회는 하지 않음(명세는 [새로고침]).
// 403은 기본값대로 화면 전체 CM-01(다른 화면과 같은 기준), 그 밖의 실패는 쓰는 화면이 그 위젯만 "—"로 그림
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
