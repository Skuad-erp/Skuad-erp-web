// 발주 목록(SO-01 본사, SO-04 지점) 조건과 상태 표시. 상태 이름과 색은 SO-02 상세도 씀
import {
    SALES_ORDER_DEFAULT_DAYS,
    SALES_ORDER_MAX_DAYS,
    SALES_ORDER_STATUSES,
    type SalesOrderStatus,
} from '@/shared/api'
import type { ListConfig, PeriodRule } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 반려는 '거절'로 통일
export const SALES_ORDER_STATUS_LABEL: Record<SalesOrderStatus, string> = {
    REQUESTED: '요청됨',
    APPROVED: '승인됨',
    SHIPPED: '출고됨',
    RECEIVED: '도착완료',
    REJECTED: '거절됨',
    CANCELED: '취소됨',
}

// 할 일이 남은 요청됨만 주황
export const SALES_ORDER_STATUS_TONE: Record<SalesOrderStatus, StatusTone> = {
    REQUESTED: 'warning',
    APPROVED: 'default',
    SHIPPED: 'default',
    RECEIVED: 'success',
    REJECTED: 'danger',
    CANCELED: 'muted',
}

// 상태 필터 후보는 진행 순서로
const STATUS_ORDER: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED', 'RECEIVED', 'REJECTED', 'CANCELED']
export const SALES_ORDER_STATUS_OPTIONS: readonly SelectOption<SalesOrderStatus>[] = STATUS_ORDER.map((value) => ({
    value,
    label: SALES_ORDER_STATUS_LABEL[value],
    tone: SALES_ORDER_STATUS_TONE[value],
}))

// SO-04 지점 목록 조건. 주소 이름은 API 파라미터 이름과 같음, 서버가 받는 정렬은 이 둘뿐
export const BRANCH_ORDER_LIST = {
    filters: { keyword: 'text', statuses: 'multi', startDate: 'text', endDate: 'text' },
    sortFields: ['requestedDate', 'requestedDeliveryDate'],
    defaultSort: { sort: 'requestedDate', direction: 'desc' },
} as const satisfies ListConfig<
    { keyword: 'text'; statuses: 'multi'; startDate: 'text'; endDate: 'text' },
    'requestedDate' | 'requestedDeliveryDate'
>

// SO-01 본사 목록 조건. 지연은 숫자 상자로만 켬, 서버가 받는 정렬은 이 셋뿐
export const HQ_ORDER_LIST = {
    filters: {
        keyword: 'text',
        statuses: 'multi',
        warehouseCode: 'text',
        startDate: 'text',
        endDate: 'text',
        delayed: ['true'],
    },
    sortFields: ['requestedDate', 'totalQuantity', 'totalAmount'],
    defaultSort: { sort: 'requestedDate', direction: 'desc' },
} as const satisfies ListConfig<
    {
        keyword: 'text'
        statuses: 'multi'
        warehouseCode: 'text'
        startDate: 'text'
        endDate: 'text'
        delayed: readonly ['true']
    },
    'requestedDate' | 'totalQuantity' | 'totalAmount'
>

// 'multi' 필터는 아무 값이나 받아서, 손으로 고친 주소로 400이 나지 않게 아는 상태만 남김
export function statusesOf(values: readonly string[] | undefined): SalesOrderStatus[] | undefined {
    const known = values?.filter((v): v is SalesOrderStatus => (SALES_ORDER_STATUSES as readonly string[]).includes(v))
    return known && known.length > 0 ? known : undefined
}

// 조회 기간: 요청일 기준 기본 최근 90일, 최대 365일
export const SALES_ORDER_PERIOD: PeriodRule = { defaultDays: SALES_ORDER_DEFAULT_DAYS, maxDays: SALES_ORDER_MAX_DAYS }
