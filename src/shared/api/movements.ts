// 재고 이동 이력(IV-03). 지점은 자기 지점만
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { http, type PageData } from './http'
import type { MovementType } from './inventory'

// 정렬 항목. name, warehouse는 재고 목록과 같은 이름
export const MOVEMENT_SORT_FIELDS = ['occurredAt', 'name', 'warehouse', 'type', 'quantity', 'actor'] as const
export type MovementSortField = (typeof MOVEMENT_SORT_FIELDS)[number]

// 페이지 크기: 기본 50, 허용값 20, 50, 100(다른 목록과 다름)
export const MOVEMENT_PAGE_SIZES = [20, 50, 100] as const
export const MOVEMENT_DEFAULT_PAGE_SIZE = 50

// 조회 기간: 기본 최근 30일, 최대 365일(그날 포함, 서버와 같음)
export const MOVEMENT_DEFAULT_DAYS = 30
export const MOVEMENT_MAX_DAYS = 365

// 사유(서버 enum 그대로). 앞 셋은 주문이 만든 이동, 다음 다섯은 조정 사유, 초기 재고, 끝 셋은 현장 사용 사유
// 현장 사용의 기타는 조정과 같은 OTHER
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
    'REPAIR',
    'EXCHANGE',
    'INSPECTION',
] as const
export type MovementReason = (typeof MOVEMENT_REASONS)[number]

// 출처 종류. USE는 현장 사용 번호
export type MovementSourceType = 'PO' | 'SO' | 'ADJ' | 'SEED' | 'USE'

export type MovementRow = {
    movementId: number // 표의 행 키로만 씀(같은 시각, 같은 부품 줄이 여러 개일 수 있어서)
    occurredAt: string // 서울 오프셋 일시
    sku: string
    itemName: string
    warehouseCode: string
    warehouseName: string
    type: MovementType
    quantity: number // 변동량, 부호 포함(0 없음)
    reason: MovementReason
    sourceType: MovementSourceType
    sourceNo: string | null // PO, SO, ADJ, USE 번호. 초기 재고(SEED)는 null. 화면에는 안 보임(12/20)
    actorEmployeeNo: string // 실행자 사번 스냅샷. 초기 재고는 'SYSTEM'
    actorName: string // 실행자 이름 스냅샷. 초기 재고는 '시스템'
}

// 주소 이름 = 요청 파라미터 이름
export type MovementListParams = {
    page: number
    size: number
    sort: MovementSortField
    direction: SortDirection
    keyword?: string // 부품명, SKU 통합 검색, 50자 이내
    warehouseCodes?: string[]
    types?: MovementType[]
    startDate?: string // yyyy-MM-dd. 둘 다 안 보내면 서버 기본 기간(최근 30일)
    endDate?: string
}

// 키를 stocks 아래에 둠: 재고를 무효화하는 처리마다 따로 적지 않아도 이력도 다시 받게
export const movementKeys = {
    all: ['stocks', 'movements'] as const,
    list: (params: MovementListParams) => ['stocks', 'movements', params] as const,
}

export const movementsApi = {
    list: (params: MovementListParams, signal?: AbortSignal) =>
        http.get<PageData<MovementRow>>('/api/stock-movements', { params, signal }).then((res) => res.data),
}

// 조건을 바꾸는 동안 이전 페이지를 보여 줌
export function useMovements(params: MovementListParams) {
    return useQuery({
        queryKey: movementKeys.list(params),
        queryFn: ({ signal }) => movementsApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}
