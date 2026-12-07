// 재고 — 지금은 IV-01 목록(ST-API-01) · 위쪽 숫자(ST-API-02)만. 상세(ST-API-03) · 조정(AD-API-01)은 그 화면을 만들 때 더함
// Inventory 상세 API 명세가 아직 없어 파라미터 · 필드 이름은 메인 API 명세 · 백엔드 요구사항(FR-ST-01 · 02 · 03)의 항목에
// 이름만 붙인 가정이다. 상세 명세가 오면 이 파일만 고치면 되게 화면은 여기 타입만 씀
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { http, type PageData } from './http'

// 재고 상태(FR-ST-02) — 없음: 현재고 0 / 부족: 0 < 현재고 < 적용 안전재고 / 과잉: 적용 안전재고 > 0이고 현재고가 3배 초과 / 정상: 그 외
// 상세 명세 대기 — 가정: 값 이름
export const STOCK_STATUSES = ['OUT', 'SHORTAGE', 'NORMAL', 'EXCESS'] as const
export type StockStatus = (typeof STOCK_STATUSES)[number]

// 서버 정렬 항목(FR-ST-01, 안전재고 대비는 IV-01 목록에서 뺀 열이라 제외). 상세 명세 대기 — 가정: 값 이름
export const STOCK_SORT_FIELDS = ['sku', 'itemName', 'warehouseName', 'currentStock', 'appliedSafetyStock', 'status', 'lastAdjustedAt'] as const
export type StockSortField = (typeof STOCK_SORT_FIELDS)[number]

// 재고 목록 한 행 = 창고 × 부품(FR-ST-01). 상세 명세 대기 — 가정: 필드 이름
export type StockRow = {
    sku: string
    itemName: string
    category: string
    itemActive: boolean // 비활성 부품이면 이름 뒤 "(비활성)"
    warehouseCode: string
    warehouseName: string
    currentStock: number
    appliedSafetyStock: number // 창고별 값, 없으면 부품 기본값
    safetyStockSource: 'WAREHOUSE' | 'ITEM_DEFAULT' // 부품 기본값이면 "기본" 표시
    status: StockStatus
    location: string | null // 보관 위치 — 목록에서는 뺀 열(상세 패널에서 씀)
    lastAdjustedAt: string | null // 최근 조정 일시 'yyyy-MM-dd HH:mm'(서울), 없으면 null
}

// 위쪽 숫자 4개(FR-ST-03) — 조회 범위(지점은 자기 지점) 전체 기준, 검색 · 필터와 상관없음. 상세 명세 대기 — 가정: 필드 이름
export type StockSummary = {
    totalSkuCount: number // 고유 SKU 수(≠ 표의 창고 × SKU 행 수)
    shortageCount: number // 부족 행 수
    outOfStockCount: number // 없음 행 수
    recentAdjustmentCount: number // 최근 7일 완료 조정 건수(실사 일치 포함, 초기 시드 제외)
}

// 빈 값은 '전체' — 보내지 않음(axios가 undefined를 뺌). 창고는 같은 이름 되풀이(http.ts paramsSerializer)
export type StockListParams = {
    page: number
    size: number
    sortBy: StockSortField
    direction: SortDirection // 상세 명세 대기 — 가정: User/Auth 상세 명세와 같은 sortBy · direction(ASC · DESC)
    keyword?: string // 부품명 · SKU 통합 검색, 50자 이내
    warehouseCodes?: string[]
    status?: StockStatus
}

// 쿼리 키 — [도메인, 종류, 조건]. 조정 · 입고 · 출고 · 도착이 재고 전체를 무효화하므로 all을 둠
export const stockKeys = {
    all: ['stocks'] as const,
    list: (params: StockListParams) => ['stocks', 'list', params] as const,
    summary: ['stocks', 'summary'] as const,
}

export const inventoryApi = {
    stocks: (params: StockListParams, signal?: AbortSignal) =>
        http.get<PageData<StockRow>>('/api/stocks', { params, signal }).then((res) => res.data),
    summary: (signal?: AbortSignal) => http.get<StockSummary>('/api/stocks/summary', { signal }).then((res) => res.data),
}

// 재고 목록 — 조건을 바꾸는 동안 이전 페이지를 그대로 보여 줌(keepPreviousData, 표가 회색 줄로 깜빡이지 않게)
export function useStocks(params: StockListParams) {
    return useQuery({
        queryKey: stockKeys.list(params),
        queryFn: ({ signal }) => inventoryApi.stocks(params, signal),
        placeholderData: keepPreviousData,
    })
}

export function useStockSummary() {
    return useQuery({ queryKey: stockKeys.summary, queryFn: ({ signal }) => inventoryApi.summary(signal) })
}
