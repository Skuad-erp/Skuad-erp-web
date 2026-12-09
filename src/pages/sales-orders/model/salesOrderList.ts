// 발주 목록(SO-01 본사 · SO-04 지점) 조건 · 상태 표시. 상태 이름 · 색은 SO-02 상세도 씀(이 슬라이스 안이라 import 가능)
import {
    SALES_ORDER_DEFAULT_DAYS,
    SALES_ORDER_MAX_DAYS,
    SALES_ORDER_STATUSES,
    type SalesOrderListParams,
    type SalesOrderStatus,
} from '@/shared/api'
import { addDays, isValidDate, seoulToday, type ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 상태 이름 — 화면 명세 SO-01 · 02 · 04(RECEIVED = '도착완료', 백엔드 요구사항 12/9 재정리도 같음, 반려는 '거절' — 11/27)
export const SALES_ORDER_STATUS_LABEL: Record<SalesOrderStatus, string> = {
    REQUESTED: '요청됨',
    APPROVED: '승인됨',
    SHIPPED: '출고됨',
    RECEIVED: '도착완료',
    REJECTED: '거절됨',
    CANCELED: '취소됨',
}

// 색 — 할 일이 남은 요청됨은 주황, 진행 중(승인됨 · 출고됨)은 남색, 끝남은 초록, 거절은 빨강, 취소는 회색
// (Figma SO-04 상태 점 385:466~469 · SO-02 취소됨 회색 상태, 12/9 설계)
export const SALES_ORDER_STATUS_TONE: Record<SalesOrderStatus, StatusTone> = {
    REQUESTED: 'warning',
    APPROVED: 'default',
    SHIPPED: 'default',
    RECEIVED: 'success',
    REJECTED: 'danger',
    CANCELED: 'muted',
}

// 상태 필터 후보 — 진행 순서(요청 → 승인 → 출고 → 도착), 끝으로 거절 · 취소
const STATUS_ORDER: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED', 'RECEIVED', 'REJECTED', 'CANCELED']
export const SALES_ORDER_STATUS_OPTIONS: readonly SelectOption<SalesOrderStatus>[] = STATUS_ORDER.map((value) => ({
    value,
    label: SALES_ORDER_STATUS_LABEL[value],
    tone: SALES_ORDER_STATUS_TONE[value],
}))

// SO-04 지점 목록 조건 — 주소 이름 = API 파라미터 이름. 정렬은 요청일 · 도착 희망일만(화면 명세 SO-04, 총 수량 · 금액은 SO-01),
// 기본 요청일 최신순. 상태는 여러 개(같은 이름 되풀이), 기간은 시작일 · 종료일(아래 periodOf가 거름)
export const BRANCH_ORDER_LIST = {
    filters: { keyword: 'text', statuses: 'multi', requestedFrom: 'text', requestedTo: 'text' },
    sortFields: ['requestedAt', 'desiredArrivalDate'],
    defaultSort: { sort: 'requestedAt', direction: 'desc' },
} as const satisfies ListConfig<
    { keyword: 'text'; statuses: 'multi'; requestedFrom: 'text'; requestedTo: 'text' },
    'requestedAt' | 'desiredArrivalDate'
>

// SO-01 본사 목록 조건 — 지점 필터 · 지연(숫자 상자로만 켬, 값은 'true' 하나). 정렬은 요청일 · 총 수량 · 금액(화면 명세 SO-01)
export const HQ_ORDER_LIST = {
    filters: {
        keyword: 'text',
        statuses: 'multi',
        branchCode: 'text',
        requestedFrom: 'text',
        requestedTo: 'text',
        delayed: ['true'],
    },
    sortFields: ['requestedAt', 'totalQuantity', 'totalAmount'],
    defaultSort: { sort: 'requestedAt', direction: 'desc' },
} as const satisfies ListConfig<
    {
        keyword: 'text'
        statuses: 'multi'
        branchCode: 'text'
        requestedFrom: 'text'
        requestedTo: 'text'
        delayed: readonly ['true']
    },
    'requestedAt' | 'totalQuantity' | 'totalAmount'
>

// 주소의 상태 중 아는 값만 — 'multi' 필터는 후보를 모르고 받아서(창고 코드용), 손으로 고친 주소로 400이 나지 않게 여기서 거름
export function statusesOf(values: readonly string[] | undefined): SalesOrderStatus[] | undefined {
    const known = values?.filter((v): v is SalesOrderStatus => (SALES_ORDER_STATUSES as readonly string[]).includes(v))
    return known && known.length > 0 ? known : undefined
}

// 기간 — 칸에 보일 날짜와 요청에 넣을 값. 주소에 없으면 서버 기본(최근 90일, 오늘 포함)이라 요청에서 빼고 칸에는 그 날짜를 보임.
// 하나만 있으면 빠진 쪽은 서버처럼 채움(종료일 없음 = 오늘, 시작일 없음 = 종료일 − 89, 목 서버 가정과 같음 — handoff 7장 ⑤).
// 날짜가 아니거나 거꾸로 · 365일 초과면 기본 기간으로 — 손으로 고친 주소로 400이 나지 않게(칸은 min · max로 이런 값을 못 고름)
export type Period = { from: string; to: string; query: Pick<SalesOrderListParams, 'requestedFrom' | 'requestedTo'> }

export function periodOf(requestedFrom: string | undefined, requestedTo: string | undefined): Period {
    const today = seoulToday()
    const fromValue = requestedFrom && isValidDate(requestedFrom) ? requestedFrom : undefined
    const toValue = requestedTo && isValidDate(requestedTo) ? requestedTo : undefined
    const to = toValue ?? today
    const from = fromValue ?? defaultFrom(to)
    if (from > to || to > addDays(from, SALES_ORDER_MAX_DAYS - 1)) {
        return { from: defaultFrom(today), to: today, query: {} }
    }
    return { from, to, query: { requestedFrom: fromValue, requestedTo: toValue } }
}

// 종료일 기준 기본 시작일(그날 포함 90일)
export const defaultFrom = (to: string) => addDays(to, -(SALES_ORDER_DEFAULT_DAYS - 1))
