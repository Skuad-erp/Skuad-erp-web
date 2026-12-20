// DA-01 대시보드 표시 계산
import {
    PURCHASE_ORDER_MAX_DAYS,
    SALES_ORDER_MAX_DAYS,
    useTenancies,
    useWarehouseOptions,
    type PurchaseOrderDelay,
    type SalesOrderDelay,
} from '@/shared/api'
import { addDays, seoulToday } from '@/shared/lib'
import type { TabOption } from '@/shared/ui'

export type TodoTab = 'REQUESTED' | 'APPROVED'

// 숫자 상자가 여는 목록 주소. 대시보드 주문 숫자는 기간 제한이 없어 목록도 가장 긴 기간(365일)으로 엶
// 기본 90일로 열면 오래 대기 중인 주문(시드 5월 주문 등)이 빠져 숫자가 달라짐
const fromDaysAgo = (days: number) => addDays(seoulToday(), -(days - 1))
export const salesOrdersUrl = (status: TodoTab) => `/sales-orders?statuses=${status}&startDate=${fromDaysAgo(SALES_ORDER_MAX_DAYS)}`
export const confirmedPurchaseOrdersUrl = () => `/purchase-orders?statuses=CONFIRMED&startDate=${fromDaysAgo(PURCHASE_ORDER_MAX_DAYS)}`
// 최근 7일(오늘 포함) 조정 이력. 실사 일치(변동 0)는 이력이 없어(FR-AD-03) 목록이 숫자보다 적을 수 있음
export const recentAdjustmentsUrl = () => `/inventory/history?types=ADJUST&startDate=${fromDaysAgo(7)}`

// 할 일 탭. 처음엔 승인 대기
export const TODO_TABS = [
    { value: 'REQUESTED', label: '승인 대기' },
    { value: 'APPROVED', label: '출고 대기' },
] as const satisfies readonly TabOption<TodoTab>[]

// 탭마다 기준일 열 이름(referenceDate가 요청일이나 승인일)과 0건 안내
export const TODO_TAB_TEXT: Record<TodoTab, { dateHeader: string; empty: string }> = {
    REQUESTED: { dateHeader: '요청일', empty: '승인 대기 중인 발주 요청이 없습니다' },
    APPROVED: { dateHeader: '승인일', empty: '출고 대기 중인 발주 요청이 없습니다' },
}

// 도착 지연 한 줄. 구매와 판매 줄을 같은 모양으로 바꿔 한 표에 그림
export type DelayedRow = {
    orderType: 'PO' | 'SO'
    orderNumber: string
    warehouseCode: string // PO 납품 창고, SO 수령 지점
    dueDate: string // PO 도착 예정일, SO 도착 희망일
    itemSummary: string
    delayDays: number
    to: string // 상세 주소
}

// 두 서비스의 지연 줄을 합쳐 정렬: 지연 일수 큰 순, PO 먼저, 주문번호 순
// 한쪽 조회가 실패하면 빈 배열로 받아 받은 쪽 줄만 그림
export function mergeDelayedOrders(purchase: readonly PurchaseOrderDelay[], sales: readonly SalesOrderDelay[]): DelayedRow[] {
    const rows: DelayedRow[] = [
        ...purchase.map((o) => ({
            orderType: o.orderType,
            orderNumber: o.poNumber,
            warehouseCode: o.targetWarehouseCode,
            dueDate: o.expectedArrivalDate,
            itemSummary: o.itemSummary,
            delayDays: o.delayDays,
            to: `/purchase-orders/${o.poNumber}`,
        })),
        ...sales.map((o) => ({
            orderType: o.orderType,
            orderNumber: o.soNumber,
            warehouseCode: o.toWarehouseCode,
            dueDate: o.requestedDeliveryDate,
            itemSummary: o.itemSummary,
            delayDays: o.delayDays,
            to: `/sales-orders/${o.soNumber}`,
        })),
    ]
    return rows.sort(
        (a, b) => b.delayDays - a.delayDays || a.orderType.localeCompare(b.orderType) || a.orderNumber.localeCompare(b.orderNumber),
    )
}

// 코드를 이름으로. 못 찾거나 이름 조회가 실패하면 코드를 그대로 보임
export function useBranchName() {
    const { data } = useTenancies({ includeInactive: true })
    return (code: string) => data?.find((t) => t.code === code)?.name ?? code
}

export function useWarehouseName() {
    const { data } = useWarehouseOptions({ throwOnError: false })
    return (code: string) => data?.find((w) => w.code === code)?.name ?? code
}
