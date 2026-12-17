// 재고 이동 이력 — IV-03 목록(MV-API-01 GET /api/stock-movements, 전원, 지점은 자기 지점)
// Inventory에 공개 API가 아직 없어(12/17 열림) 요청 파라미터는 IV-01 재고 목록과 같은 이름으로, 행 필드는 Inventory main의
// 원장 엔티티(StockMovement)와 FR-MV-03 응답 항목에 맞춘 가정이다(handoff 7장 길선아). 실서버가 오면 이 파일만 고치게 화면은 여기 타입만 씀
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { http, type PageData } from './http'
import type { MovementType } from './inventory'

// 정렬 항목(화면 명세 IV-03: 일시, 부품, 창고, 유형, 수량, 담당자). 부품과 창고는 IV-01 확정 이름(name = 부품명, warehouse = 창고명)을
// 따르고, 나머지는 가정(occurredAt = 엔티티 필드 이름, actor = 담당자 이름)
export const MOVEMENT_SORT_FIELDS = ['occurredAt', 'name', 'warehouse', 'type', 'quantity', 'actor'] as const
export type MovementSortField = (typeof MOVEMENT_SORT_FIELDS)[number]

// 페이지 크기(화면 명세 IV-03, 백엔드 요구사항 2.4 '이동 이력은 기본 50, 허용값 20, 50, 100'). 다른 목록(10, 20, 50)과 다름
export const MOVEMENT_PAGE_SIZES = [20, 50, 100] as const
export const MOVEMENT_DEFAULT_PAGE_SIZE = 50

// 기간(일시 기준, 그날 포함 일수). 화면 명세 '기본 최근 30일, 최대 365일', FR-MV-03 '365일 초과는 400'.
// 서버 계산 방식이 아직 없어 그날 포함 365일로 둠: 구매 주문 서버처럼 366일까지 받아도, 발주 서버처럼 365일까지만 받아도 거절되지 않는 쪽
export const MOVEMENT_DEFAULT_DAYS = 30
export const MOVEMENT_MAX_DAYS = 365

// 사유(Inventory main MovementReason 그대로). 앞 셋은 주문이 만든 이동, 가운데 다섯은 조정 사유(FR-AD-01), 마지막은 시드 적재.
// 현장 사용(FIELD_USE)의 사유 값은 아직 없음(현장 출고 이슈에서 더해짐)
export const MOVEMENT_REASONS = [
    'PO_RECEIPT',
    'SO_SHIPMENT',
    'SO_ARRIVAL',
    'MISSING_INBOUND',
    'DAMAGED',
    'STOCKTAKE',
    'RETURNED',
    'OTHER',
    'INITIAL_STOCK',
] as const
export type MovementReason = (typeof MOVEMENT_REASONS)[number]

// 출처 종류(Inventory main MovementSource + 현장 사용 USE). USE는 12/8 팀 결정(handoff 5장, 번호 USE-2026-0001)이라 main에는 아직 없음
export type MovementSourceType = 'PO' | 'SO' | 'ADJ' | 'SEED' | 'USE'

// 목록 한 행(FR-MV-01, 03). 상세 명세 대기 — 가정: 필드 이름
export type MovementRow = {
    movementId: number // 원장 id. 화면에 보이지 않고 표의 행 키로만 씀(같은 시각, 같은 부품의 줄이 여러 개일 수 있어서)
    occurredAt: string // '2026-12-14T09:30:00+09:00'. 엔티티는 Instant지만 서버가 서울로 바꿔 줌(Inventory MovementSearchRepository, #110)
    sku: string
    itemName: string
    warehouseCode: string
    warehouseName: string
    type: MovementType
    quantity: number // 변동량, 부호 포함(0 없음). 엔티티 이름은 delta지만 IV-01 최근 이동(quantity)과 맞춤
    reason: MovementReason
    sourceType: MovementSourceType
    sourceNo: string | null // PO, SO, ADJ, USE 번호. 초기 재고(SEED)는 null
    actorEmployeeNo: string // 실행자 사번 스냅샷. 초기 재고는 'SYSTEM'
    actorName: string // 실행자 이름 스냅샷(D-03). 초기 재고는 '시스템'
}

// 조회 조건으로 보낼 수 있는 유형(types) — Inventory main MovementType(입고, 출고, 조정). 현장 사용(FIELD_USE)은 서버에 아직 없어
// 보내면 400이고 목록이 오류 화면이 됨(서버 주석 '현장 출고 이슈에서 추가', #110). 표시 이름은 MOVEMENT_TYPES 그대로라 서버에 생기면 표에는 바로 보임
export const MOVEMENT_SEARCH_TYPES = ['INBOUND', 'OUTBOUND', 'ADJUST'] as const satisfies readonly MovementType[]
export type MovementSearchType = (typeof MOVEMENT_SEARCH_TYPES)[number]

// 주소 이름 = 요청 파라미터 이름. 배열은 같은 이름 되풀이(?types=INBOUND&types=ADJUST, http.ts paramsSerializer)
export type MovementListParams = {
    page: number
    size: number
    sort: MovementSortField
    direction: SortDirection
    keyword?: string // 부품명, SKU 통합 검색, 50자 이내
    warehouseCodes?: string[]
    types?: MovementSearchType[]
    startDate?: string // yyyy-MM-dd. 둘 다 안 보내면 서버 기본 기간(최근 30일)
    endDate?: string
}

// 쿼리 키를 재고(stocks) 아래에 둠: 원장은 재고가 바뀌는 같은 처리에서 쌓이므로(FR-MV-01 '모든 재고 변동은 이동 이력으로'),
// 재고를 무효화하는 곳(입고, 출고, 도착, 결과 확인, 앞으로의 조정)이 따로 적지 않아도 이력도 다시 불러옴.
// IV-01 패널의 최근 이동 5건이 이미 재고 키(itemDetail) 안에 있는 것과 같은 기준
export const movementKeys = {
    all: ['stocks', 'movements'] as const,
    list: (params: MovementListParams) => ['stocks', 'movements', params] as const,
}

export const movementsApi = {
    list: (params: MovementListParams, signal?: AbortSignal) =>
        http.get<PageData<MovementRow>>('/api/stock-movements', { params, signal }).then((res) => res.data),
}

// 이동 이력 목록 — 조건을 바꾸는 동안 이전 페이지를 그대로 보여 줌(재고 목록 useStocks와 같은 이유)
export function useMovements(params: MovementListParams) {
    return useQuery({
        queryKey: movementKeys.list(params),
        queryFn: ({ signal }) => movementsApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}
