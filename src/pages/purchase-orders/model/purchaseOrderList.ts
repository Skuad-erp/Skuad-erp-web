// 구매 목록(PO-01) 조건과 상태 표시. 상태 이름과 색은 PO-03 상세도 씀
import {
    PURCHASE_ORDER_DEFAULT_DAYS,
    PURCHASE_ORDER_MAX_DAYS,
    PURCHASE_ORDER_STATUSES,
    type PurchaseOrderRow,
    type PurchaseOrderSortField,
    type PurchaseOrderStatus,
} from '@/shared/api'
import type { ListConfig, PeriodRule } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 상태 이름: 명세에는 '임시저장'만 있어 나머지는 화면 설계에서 정함
export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
    DRAFT: '임시저장',
    CONFIRMED: '확정',
    RECEIVED: '입고 완료',
    CANCELED: '취소됨',
}

// 색: 할 일이 남은 임시저장은 주황, 진행 중은 남색, 끝남은 초록, 취소는 회색
export const PURCHASE_ORDER_STATUS_TONE: Record<PurchaseOrderStatus, StatusTone> = {
    DRAFT: 'warning',
    CONFIRMED: 'default',
    RECEIVED: 'success',
    CANCELED: 'muted',
}

// 지연: 서버 상태가 아니라 확정 주문 중 도착 예정일이 지난 것(서버가 정한 delayed).
// 목록의 상태 칸과 상태 필터에서만 상태처럼 씀(12/20 웹 결정). 상세는 서버 상태 그대로
export const DELAYED = 'DELAYED'
export type ListStatus = PurchaseOrderStatus | typeof DELAYED

export const LIST_STATUS_LABEL: Record<ListStatus, string> = { ...PURCHASE_ORDER_STATUS_LABEL, DELAYED: '지연' }
export const LIST_STATUS_TONE: Record<ListStatus, StatusTone> = { ...PURCHASE_ORDER_STATUS_TONE, DELAYED: 'danger' }
export const listStatusOf = (row: Pick<PurchaseOrderRow, 'status' | 'delayed'>): ListStatus => (row.delayed ? DELAYED : row.status)

// 상태 필터 후보: 서버 상태 목록 순서(진행 순서, 끝으로 취소). 지연은 확정 바로 뒤
export const PURCHASE_ORDER_STATUS_OPTIONS: readonly SelectOption<ListStatus>[] = PURCHASE_ORDER_STATUSES.flatMap((status): ListStatus[] =>
    status === 'CONFIRMED' ? [status, DELAYED] : [status],
).map((value) => ({ value, label: LIST_STATUS_LABEL[value], tone: LIST_STATUS_TONE[value] }))

// 목록 조건. 주소 이름 = API 파라미터 이름. 지연은 주소에 delayed로 둠. 정렬은 서버가 받는 셋만
export const PURCHASE_ORDER_LIST = {
    filters: {
        keyword: 'text',
        statuses: 'multi',
        vendorCode: 'text',
        startDate: 'text',
        endDate: 'text',
        delayed: ['true'],
    },
    sortFields: ['createdAt', 'expectedArrivalDate', 'totalAmount'],
    defaultSort: { sort: 'createdAt', direction: 'desc' },
} as const satisfies ListConfig<
    {
        keyword: 'text'
        statuses: 'multi'
        vendorCode: 'text'
        startDate: 'text'
        endDate: 'text'
        delayed: readonly ['true']
    },
    PurchaseOrderSortField
>

// 주소의 상태 중 아는 값만 씀(손으로 고친 주소로 400이 나지 않게)
export function statusesOf(values: readonly string[] | undefined): PurchaseOrderStatus[] | undefined {
    const known = values?.filter((v): v is PurchaseOrderStatus => (PURCHASE_ORDER_STATUSES as readonly string[]).includes(v))
    return known && known.length > 0 ? known : undefined
}

// 기간 규칙: 등록일 기준, 서버가 거르는 기본 기간과 같게
export const PURCHASE_ORDER_PERIOD: PeriodRule = { defaultDays: PURCHASE_ORDER_DEFAULT_DAYS, maxDays: PURCHASE_ORDER_MAX_DAYS }
