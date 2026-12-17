// IV-03 재고 이력 목록 조건과 표시 이름 — 화면 파일 맨 위 상수(useListParams는 렌더마다 같은 객체를 받아야 함)
import {
    MOVEMENT_DEFAULT_DAYS,
    MOVEMENT_DEFAULT_PAGE_SIZE,
    MOVEMENT_MAX_DAYS,
    MOVEMENT_PAGE_SIZES,
    MOVEMENT_SEARCH_TYPES,
    MOVEMENT_SORT_FIELDS,
    type MovementReason,
    type MovementSearchType,
    type MovementSortField,
    type MovementType,
} from '@/shared/api'
import type { ListConfig, PeriodRule } from '@/shared/lib'
import type { SelectOption } from '@/shared/ui'

// 주소 이름 = API 파라미터 이름. 유형은 후보를 알지만 여러 개라 'multi'로 받고 typesOf로 거름(PO-01 상태와 같은 방식).
// 페이지 크기는 20, 50, 100(기본 50 — 다른 목록과 다름, shared/api movements.ts)
export const MOVEMENT_LIST = {
    filters: { keyword: 'text', warehouseCodes: 'multi', types: 'multi', startDate: 'text', endDate: 'text' },
    sortFields: MOVEMENT_SORT_FIELDS,
    defaultSort: { sort: 'occurredAt', direction: 'desc' }, // 화면 명세 IV-03 '기본 일시 최신순'
    sizes: MOVEMENT_PAGE_SIZES,
    defaultSize: MOVEMENT_DEFAULT_PAGE_SIZE,
} as const satisfies ListConfig<
    { keyword: 'text'; warehouseCodes: 'multi'; types: 'multi'; startDate: 'text'; endDate: 'text' },
    MovementSortField
>

// 기간 규칙: 일시 기준, 기본 최근 30일, 최대 365일(그날 포함, shared/api movements.ts 주석)
export const MOVEMENT_PERIOD: PeriodRule = { defaultDays: MOVEMENT_DEFAULT_DAYS, maxDays: MOVEMENT_MAX_DAYS }

// 유형 이름과 색 — IV-01 상세 패널의 최근 이동과 같은 값(화면 명세 IV-01 '입고 초록, 출고 빨강, 조정 기본색', 현장 사용은 출고처럼 빨강).
// 패널(inventory 슬라이스)과 같은 표인데 따로 둠: pages 슬라이스끼리는 import할 수 없고, 쓰는 곳이 둘뿐인 4줄이라 shared로 올리지 않음
export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = { INBOUND: '입고', OUTBOUND: '출고', ADJUST: '조정', FIELD_USE: '현장 사용' }
export const MOVEMENT_TYPE_TONE: Record<MovementType, string> = {
    INBOUND: 'text-success',
    OUTBOUND: 'text-danger',
    ADJUST: 'text-text',
    FIELD_USE: 'text-danger',
}

// 유형 필터 후보: 서버가 조회 조건으로 받는 유형만(입고, 출고, 조정). 현장 사용은 서버에 생길 때까지 고를 수 없음 — 전에는 고르면
// 실서버에서 400이었음(#110). 이름과 색 표는 현장 사용까지 그대로 둠(서버에 생기면 표의 줄은 바로 보임)
export const MOVEMENT_TYPE_OPTIONS: readonly SelectOption<MovementSearchType>[] = MOVEMENT_SEARCH_TYPES.map((value) => ({
    value,
    label: MOVEMENT_TYPE_LABEL[value],
}))

// 사유 이름. 조정 사유 다섯은 명세 그대로(FR-AD-01: 입고 누락, 파손, 실사 보정, 반품, 기타).
// 주문이 만든 이동과 시드는 명세에 글자가 없어 정함(handoff 7장 12/10 길선아 질문, 이슈 #89): 구매 주문 입고는 '구매 입고',
// 지점 발주의 출고와 도착은 '발주 출고', '발주 도착'(웹 메뉴 이름 '구매 주문', '발주'에 맞춤), 시드는 '초기 재고'(D-14)
export const MOVEMENT_REASON_LABEL: Record<MovementReason, string> = {
    PO_RECEIPT: '구매 입고',
    SO_SHIPMENT: '발주 출고',
    SO_ARRIVAL: '발주 도착',
    MISSING_INBOUND: '입고 누락',
    DAMAGED: '파손',
    STOCKTAKE: '실사 보정',
    RETURNED: '반품',
    OTHER: '기타',
    INITIAL_STOCK: '초기 재고',
}

// 초기 재고의 실행자 사번(Inventory 시드 적재 값). 사람이 아니라 담당자 칸에 사번을 붙이지 않음
export const SYSTEM_ACTOR = 'SYSTEM'

// 주소의 유형 중 서버가 받는 값만: 'multi'는 후보를 모르고 받아서, 손으로 고친 주소나 전에 저장한 주소(types=FIELD_USE)로
// 400이 나지 않게 여기서 거름(#110)
export function typesOf(values: readonly string[] | undefined): MovementSearchType[] | undefined {
    const known = values?.filter((v): v is MovementSearchType => (MOVEMENT_SEARCH_TYPES as readonly string[]).includes(v))
    return known && known.length > 0 ? known : undefined
}
