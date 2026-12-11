// 구매 목록(PO-01) 조건과 상태 표시. 상태 이름과 색은 PO-03 상세도 씀(이 슬라이스 안이라 import 가능)
import {
    PURCHASE_ORDER_DEFAULT_DAYS,
    PURCHASE_ORDER_MAX_DAYS,
    PURCHASE_ORDER_STATUSES,
    type PurchaseOrderSortField,
    type PurchaseOrderStatus,
} from '@/shared/api'
import type { ListConfig, PeriodRule, SortDirection } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 상태 이름: 명세는 '임시저장'만 적어서 나머지는 설계 5장 ④(Figma 대조 때 확정)
export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
    DRAFT: '임시저장',
    CONFIRMED: '확정',
    RECEIVED: '입고 완료',
    CANCELED: '취소됨',
}

// 색: 확정 대기라 할 일이 남은 임시저장은 주황, 진행 중인 확정은 남색, 끝난 입고 완료는 초록, 취소는 회색
// (발주 상태 색과 같은 기준, 설계 5장 ④)
export const PURCHASE_ORDER_STATUS_TONE: Record<PurchaseOrderStatus, StatusTone> = {
    DRAFT: 'warning',
    CONFIRMED: 'default',
    RECEIVED: 'success',
    CANCELED: 'muted',
}

// 상태 필터 후보: 진행 순서(임시저장 → 확정 → 입고 완료), 끝으로 취소(서버 상태 목록 순서와 같음)
export const PURCHASE_ORDER_STATUS_OPTIONS: readonly SelectOption<PurchaseOrderStatus>[] = PURCHASE_ORDER_STATUSES.map((value) => ({
    value,
    label: PURCHASE_ORDER_STATUS_LABEL[value],
    tone: PURCHASE_ORDER_STATUS_TONE[value],
}))

// PO-01 목록 조건. 주소 이름 = API 파라미터 이름. 공급사(vendorCode), 지연(숫자 상자로만 켬, 값은 'true' 하나).
// 정렬은 등록일, 도착 예정일, 총금액(화면 명세 PO-01, 서버도 이 셋만 받음), 기본 등록일 최신순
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

// 지연 숫자 상자를 눌렀을 때의 정렬: 도착 예정일 오름차순(설계 5장 ③). 실제 서버는 delayed를 몰라 확정 전체를 주는데,
// 예정일이 이른 지연 주문이 맨 위에 오도록
export const DELAYED_SORT: { sort: PurchaseOrderSortField; direction: SortDirection } = { sort: 'expectedArrivalDate', direction: 'asc' }

// 주소의 상태 중 아는 값만: 'multi' 필터는 후보를 모르고 받아서, 손으로 고친 주소로 400이 나지 않게 여기서 거름
export function statusesOf(values: readonly string[] | undefined): PurchaseOrderStatus[] | undefined {
    const known = values?.filter((v): v is PurchaseOrderStatus => (PURCHASE_ORDER_STATUSES as readonly string[]).includes(v))
    return known && known.length > 0 ? known : undefined
}

// 기간 규칙: 등록일 기준, 서버가 실제로 거르는 기본 기간과 같게(shared/api purchaseOrders.ts 주석)
export const PURCHASE_ORDER_PERIOD: PeriodRule = { defaultDays: PURCHASE_ORDER_DEFAULT_DAYS, maxDays: PURCHASE_ORDER_MAX_DAYS }
