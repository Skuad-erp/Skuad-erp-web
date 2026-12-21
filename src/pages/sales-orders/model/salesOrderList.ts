// 발주 목록(SO-01 본사, SO-04 지점) 조건과 상태 표시. 상태 이름과 색은 SO-02 상세도 씀
import {
    SALES_ORDER_DEFAULT_DAYS,
    SALES_ORDER_MAX_DAYS,
    SALES_ORDER_STATUSES,
    type SalesOrderRow,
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

export type OrderSide = 'HQ' | 'BRANCH' // 보는 사람의 소속 유형

// 색은 보는 쪽의 차례로 나눔: 주황 내가 처리할 차례, 파랑 상대 차례, 초록 완료, 빨강 확인할 거절, 회색 끝남
export const SALES_ORDER_STATUS_TONE: Record<OrderSide, Record<SalesOrderStatus, StatusTone>> = {
    // 본사 차례는 승인(요청됨)과 출고(승인됨). 거절은 본사가 끝낸 일
    HQ: { REQUESTED: 'warning', APPROVED: 'warning', SHIPPED: 'default', RECEIVED: 'success', REJECTED: 'muted', CANCELED: 'muted' },
    // 지점 차례는 도착 확인(출고됨). 거절은 사유를 보고 다시 요청할 수 있어 빨강
    BRANCH: { REQUESTED: 'default', APPROVED: 'default', SHIPPED: 'warning', RECEIVED: 'success', REJECTED: 'danger', CANCELED: 'muted' },
}

// 숫자 상자의 숫자 색. 1건 이상이면 그 상태의 목록 점과 같은 색
const KPI_TONE = {
    default: 'primary-vivid',
    success: 'success',
    warning: 'warning',
    danger: 'danger',
    muted: 'muted',
} as const satisfies Record<StatusTone, string>
export const kpiToneOf = (side: OrderSide, status: SalesOrderStatus, count: number | undefined) =>
    count ? KPI_TONE[SALES_ORDER_STATUS_TONE[side][status]] : undefined

// 상태 필터 후보는 진행 순서로. 여러 개 고르는 칸이라 색 점은 안 그림
const STATUS_ORDER: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED', 'RECEIVED', 'REJECTED', 'CANCELED']
export const SALES_ORDER_STATUS_OPTIONS: readonly SelectOption<SalesOrderStatus>[] = STATUS_ORDER.map((value) => ({
    value,
    label: SALES_ORDER_STATUS_LABEL[value],
}))

// 지연(12/21, PO-01과 같게): 서버 상태가 아니라 도착 희망일이 서울 기준 오늘보다 이른 요청됨, 승인됨, 출고됨.
// 목록 응답에는 PO와 달리 delayed가 없어 SO-API-02의 delayed 조건으로 줄마다 셈(서버가 주면 그 값으로 바꿈)
export const DELAYED = 'DELAYED'
export type HqListStatus = SalesOrderStatus | typeof DELAYED
const OPEN_STATUSES: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED']
export const isDelayed = (row: Pick<SalesOrderRow, 'status' | 'requestedDeliveryDate'>, today: string) =>
    OPEN_STATUSES.includes(row.status) && row.requestedDeliveryDate !== null && row.requestedDeliveryDate < today

// 본사 상태 필터 후보. 지연은 진행 중 상태의 조건이라 출고됨 바로 뒤
export const HQ_STATUS_OPTIONS: readonly SelectOption<HqListStatus>[] = STATUS_ORDER.flatMap((status): HqListStatus[] =>
    status === 'SHIPPED' ? [status, DELAYED] : [status],
).map((value) => ({ value, label: value === DELAYED ? '지연' : SALES_ORDER_STATUS_LABEL[value] }))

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
