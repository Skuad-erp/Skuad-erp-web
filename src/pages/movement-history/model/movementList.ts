// IV-03 재고 이력 목록 조건과 표시 이름. useListParams는 렌더마다 같은 객체를 받아야 해서 상수로 둠
import {
    MOVEMENT_DEFAULT_DAYS,
    MOVEMENT_DEFAULT_PAGE_SIZE,
    MOVEMENT_MAX_DAYS,
    MOVEMENT_PAGE_SIZES,
    MOVEMENT_SORT_FIELDS,
    MOVEMENT_TYPES,
    type MovementReason,
    type MovementRow,
    type MovementSortField,
    type MovementType,
} from '@/shared/api'
import { addDays, addMonths, type ListConfig, type PeriodRule } from '@/shared/lib'
import type { PeriodPreset, SelectOption } from '@/shared/ui'

// 주소 이름은 API 파라미터 이름과 같음. 유형은 'multi'로 받고 typesOf로 거름
export const MOVEMENT_LIST = {
    filters: { keyword: 'text', warehouseCodes: 'multi', types: 'multi', startDate: 'text', endDate: 'text' },
    sortFields: MOVEMENT_SORT_FIELDS,
    defaultSort: { sort: 'occurredAt', direction: 'desc' }, // 기본 일시 최신순
    sizes: MOVEMENT_PAGE_SIZES,
    defaultSize: MOVEMENT_DEFAULT_PAGE_SIZE,
} as const satisfies ListConfig<
    { keyword: 'text'; warehouseCodes: 'multi'; types: 'multi'; startDate: 'text'; endDate: 'text' },
    MovementSortField
>

// 조회 기간: 기본 최근 30일, 최대 365일
export const MOVEMENT_PERIOD: PeriodRule = { defaultDays: MOVEMENT_DEFAULT_DAYS, maxDays: MOVEMENT_MAX_DAYS }

// 빠른 기간(KPI 3 '임의 부품 6개월 이동 즉시 조회', 12/21 팀 요청). 끝은 오늘
// 7일, 30일은 오늘 포함 그 날수(기본 30일과 같은 셈), 6개월은 6개월 전 같은 날부터
export const MOVEMENT_PERIOD_PRESETS: readonly PeriodPreset[] = [
    { label: '7일', startOf: (today) => addDays(today, -6) },
    { label: '30일', startOf: (today) => addDays(today, -(MOVEMENT_DEFAULT_DAYS - 1)) },
    { label: '6개월', startOf: (today) => addMonths(today, -6) },
]

// 유형 이름과 색. 재고 상세 패널에도 같은 표가 있지만 짧아서 shared로 올리지 않음
export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = { INBOUND: '입고', OUTBOUND: '출고', ADJUST: '조정', FIELD_USE: '현장 사용' }
export const MOVEMENT_TYPE_TONE: Record<MovementType, string> = {
    INBOUND: 'text-success',
    OUTBOUND: 'text-danger',
    ADJUST: 'text-text',
    FIELD_USE: 'text-danger',
}

export const MOVEMENT_TYPE_OPTIONS: readonly SelectOption<MovementType>[] = MOVEMENT_TYPES.map((value) => ({
    value,
    label: MOVEMENT_TYPE_LABEL[value],
}))

// 사유 이름. 현장 사용 사유는 백엔드 명세(FR-US-01) 이름. 주문이 만든 이동과 시드는 명세에 글자가 없어 메뉴 이름에 맞춰 정함
export const MOVEMENT_REASON_LABEL: Record<MovementReason, string> = {
    PO_RECEIPT: '구매 입고',
    SO_SHIPMENT: '발주 출고',
    SO_ARRIVAL: '발주 도착',
    MISSING_INBOUND: '입고 누락',
    DAMAGED: '파손',
    STOCKTAKE: '실재고 보정',
    RETURNED: '반품',
    OTHER: '기타',
    INITIAL_STOCK: '초기 재고',
    REPAIR: '수리',
    EXCHANGE: '교환',
    INSPECTION: '검사',
}

// 초기 재고의 실행자 사번. 사람이 아니라 담당자 칸에 사번을 붙이지 않음
export const SYSTEM_ACTOR = 'SYSTEM'

// 출처 주문의 상세 주소. 구매 주문 화면은 본사 전용이라 지점은 발주만
export function sourceUrlOf({ sourceType, sourceNo }: Pick<MovementRow, 'sourceType' | 'sourceNo'>, isBranch: boolean): string | null {
    if (!sourceNo) return null
    if (sourceType === 'SO') return `/sales-orders/${sourceNo}`
    if (sourceType === 'PO' && !isBranch) return `/purchase-orders/${sourceNo}`
    return null
}

// 주소의 유형 중 서버가 받는 값만 남김: 손으로 고친 주소나 옛 주소로 400이 나지 않게
export function typesOf(values: readonly string[] | undefined): MovementType[] | undefined {
    const known = values?.filter((v): v is MovementType => (MOVEMENT_TYPES as readonly string[]).includes(v))
    return known && known.length > 0 ? known : undefined
}
