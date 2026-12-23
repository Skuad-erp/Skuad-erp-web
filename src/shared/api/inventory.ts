// 재고: IV-01 목록, 숫자, 부품별 상세, 단건, 안전재고 수정과 IV-02 조정
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
import { waitForRefresh } from './refreshWait'

// 재고 상태. 없음: 현재고 0, 부족: 적용 안전재고 미만, 과잉: 안전재고의 3배 초과, 정상: 그 외
export const STOCK_STATUSES = ['OUT', 'SHORTAGE', 'NORMAL', 'EXCESS'] as const
export type StockStatus = (typeof STOCK_STATUSES)[number]

// 서버가 받는 정렬 값. safetyRatio = 현재고 ÷ 적용 안전재고(화면은 12/20부터 안 씀)
export const STOCK_SORT_FIELDS = [
    'name',
    'sku',
    'warehouse',
    'currentQuantity',
    'safetyStock',
    'safetyRatio',
    'status',
    'lastAdjustedAt',
] as const
export type StockSortField = (typeof STOCK_SORT_FIELDS)[number]

// 재고 목록 한 행(창고 × 부품)
export type StockRow = {
    sku: string
    itemName: string
    category: string
    itemActive: boolean // 비활성 부품이면 이름 뒤 "(비활성)"
    warehouseCode: string
    warehouseName: string
    currentQuantity: number // 현재고
    safetyStock: number // 적용 안전재고: 창고별 값, 없으면 부품 기본값
    safetyStockSource: SafetyStockSource // 부품 기본값이면 "기본" 표시
    status: StockStatus
    location: string | null // 보관 위치. 시드에만 있고 입력, 수정 기능이 없어 화면에 안 씀(12/20)
    lastAdjustedAt: string | null // 최근 조정 일시(서울 오프셋), 없으면 null
}

// 적용 안전재고의 출처. WAREHOUSE: 창고별 값, ITEM_DEFAULT: 부품 기본값
export type SafetyStockSource = 'WAREHOUSE' | 'ITEM_DEFAULT'

// 위쪽 숫자 4개. 조회 범위 전체 기준이라 검색, 필터와 상관없음
export type StockSummary = {
    totalSkuCount: number // 고유 SKU 수(≠ 표의 창고 × SKU 행 수)
    shortageCount: number // 부족 행 수
    outOfStockCount: number // 없음 행 수
    recentAdjustmentCount: number // 최근 7일 완료 조정 건수(실재고 일치 포함, 초기 시드 제외)
}

// 실재고 일치율(AD-API-03, 관리 권한. KPI 2). 기간을 안 보내면 전체 기간
export type StocktakeMatchRate = {
    startDate: string | null
    endDate: string | null
    stocktakeCount: number // 완료한 실재고 보정 수
    matchedCount: number // 변동 0인 실재고 보정 수(실재고 일치)
    matchRate: number | null // 일치 ÷ 실재고 보정 × 100, 소수 첫째 자리 반올림. 실재고 보정 0건이면 null
}
// 화면이 보는 목표(백엔드 요구사항 7.4 프로젝트 KPI)
export const MATCH_RATE_TARGET = 95

// 부품별 재고 상세(IV-01 패널). 지점 사용자는 자기 지점 창고만, 범위 밖 부품은 404
export type StockItemDetail = {
    sku: string
    itemName: string
    category: string
    unit: string // 단위(EA 등), 총계 옆에 표시
    warehouses: StockWarehouseRow[] // 서버가 정한 순서 그대로 그림
    recentMovements: RecentMovement[] // 최신순 최대 5건
}

// 창고별 재고 한 줄: 목록 행에서 부품 정보를 뺀 것
export type StockWarehouseRow = Pick<
    StockRow,
    'warehouseCode' | 'warehouseName' | 'location' | 'currentQuantity' | 'safetyStock' | 'safetyStockSource' | 'status'
>

// 단건 재고(창고, SKU 하나). SO-05 참고 숫자, IV-02 조정의 기준 version
export type SingleStock = {
    currentQuantity: number
    safetyStock: number // 적용 안전재고
    safetyStockSource: SafetyStockSource
    version: number | null // 재고 행이 없으면 null
}

// 이동 유형. 순서는 서버가 유형으로 정렬하는 순서(입고, 출고, 현장 사용, 조정)
export const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'FIELD_USE', 'ADJUST'] as const
export type MovementType = (typeof MOVEMENT_TYPES)[number]

// 최근 이동 한 건. 서버는 창고 코드와 이름도 주지만 화면 명세에 창고 열이 없어 안 씀
export type RecentMovement = {
    movedAt: string // 서울 오프셋 일시(소수 초 포함)
    type: MovementType
    quantity: number // 변동량, 부호 포함(0 없음)
    actorName: string // 실행자 이름 스냅샷. 초기 재고는 시스템
}

// 창고별 안전재고 수정. null이면 창고별 값을 지우고 부품 기본값 사용
export type SafetyStockUpdate = {
    warehouseCode: string
    sku: string
    safetyStock: number | null
}

// 재고 조정 유형과 사유(서버 DB 값 그대로)
export const ADJUST_TYPES = ['INCREASE', 'DECREASE', 'STOCKTAKE'] as const // 증가, 감소, 실재고 보정(명세 이름은 실사 보정)
export type AdjustType = (typeof ADJUST_TYPES)[number]
export const ADJUST_REASONS = ['MISSING_INBOUND', 'DAMAGED', 'STOCKTAKE', 'RETURNED', 'OTHER'] as const // 입고 누락, 파손, 실재고 보정, 반품, 기타
export type AdjustReason = (typeof ADJUST_REASONS)[number]
// 수량 최대(증가, 감소는 1부터, 실재고 보정은 0부터)와 메모 최대 글자 수(DB 제약과 같음)
export const ADJUST_MAX_QUANTITY = 1_000_000
export const ADJUST_MEMO_MAX = 500
// Item을 못 불러 조정 전에 거절한 503(재고 안 바뀜)
export const ADJUST_NOT_APPLIED: readonly string[] = ['ITEM_SERVICE_UNAVAILABLE']

// 조정 요청. version은 화면에서 본 단건 재고 값, 재고 행이 없으면 null. memo는 기타 사유면 필수
export type StockAdjustmentBody = {
    sku: string
    warehouseCode: string
    adjustType: AdjustType
    quantity: number // 증가, 감소는 바꿀 양, 실재고 보정은 센 수량(최종 수량)
    reason: AdjustReason
    memo: string | null
    version: number | null
}

// 조정 성공 응답. 화면은 조정번호, 처리 후 현재고, version만 씀
export type StockAdjustmentResult = {
    adjustmentNo: string // ADJ-2026-0001
    sku: string
    warehouseCode: string
    adjustType: AdjustType
    beforeQuantity: number
    currentQuantity: number // 처리 후 현재고
    delta: number // 0이면 실재고 일치(이동 이력 없음)
    version: number
}

// 빈 값은 '전체'라 보내지 않음(axios가 undefined를 뺌). 화면 조건 그대로 요청 파라미터
export type StockListParams = {
    page: number
    size: number
    sort: StockSortField
    direction: SortDirection
    keyword?: string // 부품명, SKU 통합 검색, 50자 이내
    warehouseCodes?: string[]
    status?: StockStatus
}

// 조정, 입고, 출고, 도착이 재고 전체를 무효화하므로 all을 둠
export const stockKeys = {
    all: ['stocks'] as const,
    list: (params: StockListParams) => ['stocks', 'list', params] as const,
    summary: ['stocks', 'summary'] as const,
    // 재고 키 아래에 둬서 조정(실재고 보정)과 [새로고침]이 같이 다시 받음
    matchRate: ['stocks', 'stocktake-match-rate'] as const,
    itemDetail: (sku: string) => ['stocks', 'item-detail', sku] as const,
    single: (warehouseCode: string, sku: string) => ['stocks', 'single', { warehouseCode, sku }] as const,
}

export const inventoryApi = {
    stocks: (params: StockListParams, signal?: AbortSignal) =>
        http.get<PageData<StockRow>>('/api/stocks', { params, signal }).then((res) => res.data),
    summary: (signal?: AbortSignal) => http.get<StockSummary>('/api/stocks/summary', { signal }).then((res) => res.data),
    matchRate: (signal?: AbortSignal) =>
        http.get<StocktakeMatchRate>('/api/stock-adjustments/stocktake-match-rate', { signal }).then((res) => res.data),
    // 경로에 넣는 값이라 인코딩
    itemDetail: (sku: string, signal?: AbortSignal) =>
        http.get<StockItemDetail>(`/api/stocks/items/${encodeURIComponent(sku)}`, { signal }).then((res) => res.data),
    single: (warehouseCode: string, sku: string, signal?: AbortSignal) =>
        http
            .get<SingleStock>(`/api/stocks/${encodeURIComponent(warehouseCode)}/${encodeURIComponent(sku)}`, { signal })
            .then((res) => res.data),
    // 응답은 쓰지 않음(성공하면 재고 전체를 다시 받음)
    updateSafetyStock: ({ warehouseCode, sku, safetyStock }: SafetyStockUpdate) =>
        http
            .patch(`/api/stocks/${encodeURIComponent(warehouseCode)}/${encodeURIComponent(sku)}/safety-stock`, { safetyStock })
            .then(() => undefined),
    adjust: (body: StockAdjustmentBody) =>
        http.post<StockAdjustmentResult>('/api/stock-adjustments', body).then((res) => res.data),
}

// 재고 목록: 조건을 바꾸는 동안 이전 페이지를 보여 줌(표가 깜빡이지 않게)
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

// 실재고 일치율. 관리 권한만 부름(다른 권한은 403). 실패해도 화면 전체가 아니라 그 상자만 '다시 시도'
export function useStocktakeMatchRate(enabled: boolean) {
    return useQuery({
        queryKey: stockKeys.matchRate,
        queryFn: ({ signal }) => inventoryApi.matchRate(signal),
        enabled,
        throwOnError: false,
    })
}

// 부품별 재고 상세. 이전 부품 숫자가 새 줄 옆에서 잘못 읽히지 않게 keepPreviousData를 쓰지 않음.
// 404면 캐시를 null로 비움: 오류만 보고 가리면 다음 5xx 때 오류가 바뀌어 옛 내용이 되살아남
export function useStockItemDetail(sku: string | undefined) {
    const queryClient = useQueryClient()
    return useQuery<StockItemDetail | null>({
        queryKey: stockKeys.itemDetail(sku ?? ''),
        queryFn: async ({ signal, queryKey }) => {
            try {
                return await inventoryApi.itemDetail(sku!, signal)
            } catch (e) {
                if (e instanceof ApiError && e.status === 404) queryClient.setQueryData(queryKey, null)
                throw e
            }
        },
        enabled: sku !== undefined,
    })
}

// 단건 재고. 줄마다 참고 숫자라 403이어도 throwOnError를 끄고 그 줄만 실패로 보임.
// 403, 404면 null로 비움(옛 값이나 version을 조정에 쓰지 않게). 단 정지, 비밀번호 변경 403은 세션 문제라 비우지 않음
// (세션이 끝나 캐시를 비운 뒤 null이 새로 남으면 다음 로그인 사람이 서버에 묻지 않고 빈 값을 봄)
export function useSingleStock(warehouseCode: string | undefined, sku: string | undefined) {
    const queryClient = useQueryClient()
    return useQuery<SingleStock | null>({
        queryKey: stockKeys.single(warehouseCode ?? '', sku ?? ''),
        queryFn: async ({ signal, queryKey }) => {
            try {
                return await inventoryApi.single(warehouseCode!, sku!, signal)
            } catch (e) {
                if (
                    e instanceof ApiError &&
                    (e.status === 404 ||
                        (e.status === 403 &&
                            e.code !== 'AUTH_ACCOUNT_SUSPENDED' &&
                            e.code !== 'AUTH_PASSWORD_CHANGE_REQUIRED'))
                )
                    queryClient.setQueryData(queryKey, null)
                throw e
            }
        },
        enabled: Boolean(warehouseCode && sku),
        throwOnError: false,
    })
}

// 창고별 안전재고 수정. 성공, 실패 모두 재고 전체를 다시 받고 끝날 때까지 요청 중으로 남김.
// 상한이 없는 이유: 먼저 풀리면 옛 값으로 다시 열려 그대로 저장하면 방금 값을 되돌림(version 없음). 잠기는 건 이 줄뿐
export function useUpdateSafetyStock() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: inventoryApi.updateSafetyStock,
        onSettled: () => queryClient.invalidateQueries({ queryKey: stockKeys.all }),
    })
}

// 재고 조정. 성공, 실패 모두 재고 키 전체를 다시 받고 3초까지 요청 중으로 남김(409면 모달 현재고도 새 값으로)
export function useAdjustStock() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: inventoryApi.adjust,
        onSettled: () => waitForRefresh(queryClient.invalidateQueries({ queryKey: stockKeys.all })),
    })
}
