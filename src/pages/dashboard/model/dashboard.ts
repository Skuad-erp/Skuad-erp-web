// DA-01 대시보드 표시 계산. 화면(ui)은 여기서 만든 값만 그림(설계 docs/designs/da-01-dashboard.md)
import { useTenancies, useWarehouseOptions, type PurchaseOrderDelay, type SalesOrderDelay } from '@/shared/api'
import type { TabOption } from '@/shared/ui'

export type TodoTab = 'REQUESTED' | 'APPROVED'

// 할 일 탭(화면 명세 DA-01 '승인 대기, 출고 대기 최신 7건'). 처음엔 승인 대기, 고른 탭은 화면 상태(설계 7장 E1)
export const TODO_TABS = [
    { value: 'REQUESTED', label: '승인 대기' },
    { value: 'APPROVED', label: '출고 대기' },
] as const satisfies readonly TabOption<TodoTab>[]

// 탭마다 기준일 열 이름(서버 referenceDate: 요청됨이면 요청일, 승인됨이면 승인일)과 0건 안내
export const TODO_TAB_TEXT: Record<TodoTab, { dateHeader: string; empty: string }> = {
    REQUESTED: { dateHeader: '요청일', empty: '승인 대기 중인 발주 요청이 없습니다' },
    APPROVED: { dateHeader: '승인일', empty: '출고 대기 중인 발주 요청이 없습니다' },
}

// 도착 지연 한 줄. 구매와 판매의 지연 줄은 번호, 창고, 날짜 칸 이름만 달라 같은 모양으로 바꿔 한 표에 그림
export type DelayedRow = {
    orderType: 'PO' | 'SO'
    orderNumber: string
    warehouseCode: string // PO 납품 창고, SO 수령 지점
    dueDate: string // PO 도착 예정일, SO 도착 희망일
    itemSummary: string
    delayDays: number
    to: string // 상세 주소(PO-03, SO-02)
}

// 두 서비스의 지연 줄을 합쳐 정렬(요구사항 723행 '프론트가 합친다'): 지연 일수 큰 순 → 업무 구분(PO 먼저) → 주문번호 오름차순.
// 한쪽 조회가 실패하면 그쪽은 빈 배열로 받아 받은 쪽 줄만 그림(설계 7장 B1, 실패 안내는 화면이)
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

// 코드 → 이름. 못 찾거나(비활성, 받기 전) 이름 조회가 실패하면 코드를 그대로(위젯 실패로 치지 않음, 설계 2장).
// SO 지점은 소속 목록 비활성 포함(SO-01과 같은 기준), PO 납품 창고는 활성 창고 선택지(PO-03과 같은 기준)
export function useBranchName() {
    const { data } = useTenancies({ includeInactive: true })
    return (code: string) => data?.find((t) => t.code === code)?.name ?? code
}

export function useWarehouseName() {
    const { data } = useWarehouseOptions({ throwOnError: false })
    return (code: string) => data?.find((w) => w.code === code)?.name ?? code
}
