// 재고 — IV-01 목록(ST-API-01) · 위쪽 숫자(ST-API-02) · 부품별 상세(ST-API-03) · 단건(ST-API-04) · 창고별 안전재고 수정(ST-API-05).
// IV-02 재고 조정(AD-API-01)도 여기
// 정렬 파라미터 · 현재고 · 적용 안전재고 · 출처 · 이동 유형 이름은 12/8 길선아 확정(handoff 7장). 그 밖의 파라미터 · 필드 이름은
// 상세 명세가 아직 없어 메인 API 명세 · 백엔드 요구사항(FR-ST-01 · 02 · 03)의 항목에 이름만 붙인 가정이다(줄마다 '가정' 주석).
// 상세 명세가 오면 이 파일만 고치면 되게 화면은 여기 타입만 씀
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'

// 재고 상태(FR-ST-02) — 없음: 현재고 0 / 부족: 0 < 현재고 < 적용 안전재고 / 과잉: 적용 안전재고 > 0이고 현재고가 3배 초과 / 정상: 그 외
// 상세 명세 대기 — 가정: 값 이름
export const STOCK_STATUSES = ['OUT', 'SHORTAGE', 'NORMAL', 'EXCESS'] as const
export type StockStatus = (typeof STOCK_STATUSES)[number]

// 서버 정렬 항목(FR-ST-01) — 12/8 길선아 확정 값 그대로(서버 sort 파라미터 값 = 화면 주소의 sort 값, 변환표 없음).
// 주소 · 요청 모두 sort=<값>&direction=asc|desc(백엔드 요구사항 2.4 — 모든 목록 같은 형식).
// name = 부품명, warehouse = 창고명, safetyRatio = 현재고 ÷ 적용 안전재고(열 없음 — IV-01 필터 줄의 [안전재고 대비순] 버튼만 씀)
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

// 재고 목록 한 행 = 창고 × 부품(FR-ST-01). currentQuantity · safetyStock · safetyStockSource는 12/8 길선아 확정,
// 그 밖은 상세 명세 대기 — 가정: 필드 이름
export type StockRow = {
    sku: string
    itemName: string
    category: string
    itemActive: boolean // 비활성 부품이면 이름 뒤 "(비활성)"
    warehouseCode: string
    warehouseName: string
    currentQuantity: number // 현재고
    safetyStock: number // 적용 안전재고 — 창고별 값, 없으면 부품 기본값
    safetyStockSource: SafetyStockSource // 부품 기본값이면 "기본" 표시
    status: StockStatus
    location: string | null // 보관 위치 — 목록에서는 뺀 열(상세 패널에서 씀)
    lastAdjustedAt: string | null // 최근 조정 일시 '2026-12-14T09:30:00+09:00'(서울 오프셋, Inventory StockListItemResponse), 없으면 null
}

// 적용 안전재고의 출처 — WAREHOUSE: 창고별 값 / ITEM_DEFAULT: 부품 기본값(12/8 길선아 확정)
export type SafetyStockSource = 'WAREHOUSE' | 'ITEM_DEFAULT'

// 위쪽 숫자 4개(FR-ST-03) — 조회 범위(지점은 자기 지점) 전체 기준, 검색 · 필터와 상관없음. 상세 명세 대기 — 가정: 필드 이름
export type StockSummary = {
    totalSkuCount: number // 고유 SKU 수(≠ 표의 창고 × SKU 행 수)
    shortageCount: number // 부족 행 수
    outOfStockCount: number // 없음 행 수
    recentAdjustmentCount: number // 최근 7일 완료 조정 건수(실사 일치 포함, 초기 시드 제외)
}

// 부품별 재고 상세(ST-API-03 · FR-ST-04) — IV-01 오른쪽 패널. 부품 정보 + 창고별 재고 + 최근 이동 5건.
// 지점 사용자는 자기 지점 창고만 오고, 범위 밖 부품은 404. 상세 명세 대기 — 가정: 필드 이름 · 응답 모양
export type StockItemDetail = {
    sku: string
    itemName: string
    category: string
    unit: string // 단위(EA 등) — 패널 숫자 상자의 총계 옆(교차 결정 21 '수량 총계는 단위별로 표시')
    warehouses: StockWarehouseRow[] // 서버가 정한 순서 그대로 그림
    recentMovements: RecentMovement[] // 최신순 최대 5건
}

// 창고별 재고 한 줄 — 목록 행(StockRow)에서 부품 정보를 뺀 것. 재고 세 필드 이름이 목록과 같다는 건 12/8 길선아 확정
export type StockWarehouseRow = Pick<
    StockRow,
    'warehouseCode' | 'warehouseName' | 'location' | 'currentQuantity' | 'safetyStock' | 'safetyStockSource' | 'status'
>

// 단건 재고(ST-API-04 · FR-ST-05) — (창고, SKU) 하나. SO-05 품목 줄의 참고 숫자, IV-02 조정의 기준 version.
// 필드 이름 · 재고 행이 없을 때 값(현재고 0 · 부품 기본 안전재고 · ITEM_DEFAULT · version null)은 12/8 길선아 확정
export type SingleStock = {
    currentQuantity: number
    safetyStock: number // 적용 안전재고
    safetyStockSource: SafetyStockSource
    version: number | null // 재고 행이 없으면 null
}

// 이동 유형 — 입고 · 출고 · 조정은 백엔드 요구사항 FR-MV-01 그대로, 현장 사용(FIELD_USE)은 12/8 팀 결정(D-25 · 길선아 확정)
export const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'ADJUST', 'FIELD_USE'] as const
export type MovementType = (typeof MOVEMENT_TYPES)[number]

// 최근 이동 한 건 — FR-ST-04 '일시 · 유형 · 수량 · 담당자'(창고는 명세에 없어 받지 않음 — handoff 7장 확인 대기)
export type RecentMovement = {
    movedAt: string // '2026-12-16T14:30:00.123456+09:00'(서울 오프셋, Inventory RecentMovementResponse)
    type: MovementType
    quantity: number // 변동량, 부호 포함(0 없음 — FR-MV-01)
    actorName: string // 실행자 이름 스냅샷(D-03). 초기 재고는 시스템
}

// 창고별 안전재고 수정 요청(ST-API-05 · FR-ST-06). null = 창고별 값을 지우고 부품 기본값 사용.
// version은 보내지 않음 — FR-ST-06 · ST-API-05에 없음(handoff 7장 확인 대기). 상세 명세 대기 — 가정: 필드 이름
export type SafetyStockUpdate = {
    warehouseCode: string
    sku: string
    safetyStock: number | null
}

// 재고 조정(AD-API-01, FR-AD-01~04). 유형과 사유 값은 Inventory main 80579a0 `V1__init.sql`의 adjust_type, adjust_reason 그대로
// (사유 다섯은 이동 이력 사유 MOVEMENT_REASONS의 가운데 다섯과 같은 값). 조정 API 코드는 아직 없음(간트 IV08 12/16~17)
export const ADJUST_TYPES = ['INCREASE', 'DECREASE', 'STOCKTAKE'] as const // 증가, 감소, 실사 보정
export type AdjustType = (typeof ADJUST_TYPES)[number]
export const ADJUST_REASONS = ['MISSING_INBOUND', 'DAMAGED', 'STOCKTAKE', 'RETURNED', 'OTHER'] as const // 입고 누락, 파손, 실사 보정, 반품, 기타
export type AdjustReason = (typeof ADJUST_REASONS)[number]
// 수량 최대(증가, 감소는 1부터, 실사 보정은 0부터 = 최종 수량)와 메모 최대 글자 수. DB 제약 ck_adj_qty, memo VARCHAR(500)과 같음
export const ADJUST_MAX_QUANTITY = 1_000_000
export const ADJUST_MEMO_MAX = 500

// 조정 요청. version = 화면에서 본 단건 재고(ST-API-04)의 version, 재고 행이 없으면 null(FR-AD-04 'null은 최초 행 생성에만').
// memo는 사유가 기타일 때 필수, 그 밖엔 비우면 null.
// 상세 명세 대기 — 가정: 필드 이름(DB 칼럼 adjust_type, requested_qty에서 따옴)
export type StockAdjustmentBody = {
    sku: string
    warehouseCode: string
    adjustType: AdjustType
    quantity: number // 증가, 감소는 바꿀 양, 실사 보정은 센 수량(최종 수량)
    reason: AdjustReason
    memo: string | null
    version: number | null
}

// 조정 성공 응답(AD-API-01 '조정번호, 처리 후 현재고, version'). 상세 명세 대기 — 가정: 필드 이름(현재고는 12/8 확정 이름 currentQuantity)
export type StockAdjustmentResult = {
    adjustmentNo: string // ADJ-2026-0001(D-13)
    currentQuantity: number // 처리 후 현재고
    version: number
}

// 빈 값은 '전체' — 보내지 않음(axios가 undefined를 뺌). 창고는 같은 이름 되풀이(http.ts paramsSerializer).
// 화면 조건(useListParams params) 그대로 요청 파라미터 — 이름 · 값을 바꾸지 않음
export type StockListParams = {
    page: number
    size: number
    sort: StockSortField
    direction: SortDirection
    keyword?: string // 부품명 · SKU 통합 검색, 50자 이내
    warehouseCodes?: string[]
    status?: StockStatus
}

// 쿼리 키 — [도메인, 종류, 조건]. 조정 · 입고 · 출고 · 도착이 재고 전체를 무효화하므로 all을 둠
export const stockKeys = {
    all: ['stocks'] as const,
    list: (params: StockListParams) => ['stocks', 'list', params] as const,
    summary: ['stocks', 'summary'] as const,
    itemDetail: (sku: string) => ['stocks', 'item-detail', sku] as const,
    single: (warehouseCode: string, sku: string) => ['stocks', 'single', { warehouseCode, sku }] as const,
}

export const inventoryApi = {
    stocks: (params: StockListParams, signal?: AbortSignal) =>
        http.get<PageData<StockRow>>('/api/stocks', { params, signal }).then((res) => res.data),
    summary: (signal?: AbortSignal) => http.get<StockSummary>('/api/stocks/summary', { signal }).then((res) => res.data),
    // SKU는 영문 대문자 · 숫자 · 하이픈뿐이지만 경로에 넣는 값이라 인코딩
    itemDetail: (sku: string, signal?: AbortSignal) =>
        http.get<StockItemDetail>(`/api/stocks/items/${encodeURIComponent(sku)}`, { signal }).then((res) => res.data),
    single: (warehouseCode: string, sku: string, signal?: AbortSignal) =>
        http
            .get<SingleStock>(`/api/stocks/${encodeURIComponent(warehouseCode)}/${encodeURIComponent(sku)}`, { signal })
            .then((res) => res.data),
    // 응답 '수정 결과'는 쓰지 않음 — 성공하면 재고 전체를 다시 불러와서(useUpdateSafetyStock)
    updateSafetyStock: ({ warehouseCode, sku, safetyStock }: SafetyStockUpdate) =>
        http
            .patch(`/api/stocks/${encodeURIComponent(warehouseCode)}/${encodeURIComponent(sku)}/safety-stock`, { safetyStock })
            .then(() => undefined),
    adjust: (body: StockAdjustmentBody) =>
        http.post<StockAdjustmentResult>('/api/stock-adjustments', body).then((res) => res.data),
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

// 부품별 재고 상세 — 고른 부품이 없으면(목록 0건 · 실패) 부르지 않음.
// keepPreviousData를 쓰지 않음: 다른 줄을 눌렀는데 이전 부품의 숫자가 새 줄 옆에 남아 있으면 잘못 읽힘 → 잠깐 로딩을 보임.
// 404면 그 부품의 보던 내용을 비움(null): 일시 오류가 아니라 '이 사용자에게 없는 부품'이라는 서버의 답이라 캐시에 남은
// 창고별 재고 · 담당자를 더 보이면 안 됨. 오류만 보고 가리면, 다음 다시 불러오기가 5xx · 응답 없음일 때 오류가 그것으로
// 바뀌어 이전 내용이 되살아남(조회는 마지막 오류 하나만 기억 — PR #21 리뷰). 성공하면 다시 내용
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

// 단건 재고 — 창고 · SKU가 다 있어야 부름(SO-05는 부품을 고른 줄만).
// 403이어도 화면 전체를 CM-01로 바꾸지 않음(app/queryClient 기본값 throwOnError를 끔): 쓰는 곳이 줄마다 참고 숫자라
// 실패하면 그 줄만 "—"(handoff 5장 SO-05 ⑦) — 소속 목록(useTenancies)과 같은 이유.
// 403 · 404면 그 칸의 보던 숫자 · version을 비움(null): '이 사용자에게 없는 재고'라는 서버의 답이라 이전 성공 값을 더 보이거나
// 조정(IV-02)의 version으로 쓰면 안 됨. 403을 던지지 않으니 CM-01 정리(RouteErrorPage)도 거치지 않아 여기서 비워야 함.
// 5xx · 응답 없음은 일시 오류라 보던 값을 둠(데이터 → 오류 → 로딩). 부품별 상세(useStockItemDetail)의 404와 같은 방식 — PR #30 리뷰
// 단 정지 · 비밀번호 변경 필요 403은 '이 재고를 볼 수 없음'이 아니라 세션 문제(http 인터셉터가 세션을 끝내거나 화면을 옮김)라
// 비우지 않음 — 정지면 세션 끝 → 캐시 전체 비움 뒤에 이 null이 새 칸으로 생겨, 30초 안에 로그인한 다음 사람이 서버에 묻지 않고
// "—"를 봄. 나누는 기준은 app/queryClient의 throwOnError와 같음 — PR #30 리뷰 2차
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

// 창고별 안전재고 수정 — 낙관적 업데이트 안 함(상태 판정은 서버가 확정).
// 성공 · 실패 모두 재고 전체를 다시 불러옴: 성공이면 목록의 "기본" 표시 · 상태 · 숫자 상자의 부족 수가 바뀌고,
// 실패면 처리 요청 공통 규칙의 '재조회'. promise를 돌려줘 다시 불러올 때까지 요청 중으로 남김 — 화면의 mutate() 콜백은
// 이 콜백을 기다린 뒤에 불려서, 수정 모드가 닫힐 때 이미 새 값이 보임(이전 숫자가 잠깐 보이지 않게)
export function useUpdateSafetyStock() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: inventoryApi.updateSafetyStock,
        onSettled: () => queryClient.invalidateQueries({ queryKey: stockKeys.all }),
    })
}

// 재고 조정 — 낙관적 업데이트 안 함(재고는 서버 확정 뒤에만). 성공과 실패 모두 재고 키 전체를 다시 받음:
// 성공이면 IV-01 목록, 숫자 상자의 최근 7일 조정, 패널 최근 이동, 단건, IV-03 이력(모두 stocks 아래)이 바뀌고,
// 실패면 처리 요청 공통 규칙의 '재조회'(409면 모달의 현재고가 새 숫자로, 명세 IV-02 '현재 재고로 갱신').
// promise를 돌려줘 다시 받을 때까지 요청 중으로 남김(안전재고 수정과 같음)
export function useAdjustStock() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: inventoryApi.adjust,
        onSettled: () => queryClient.invalidateQueries({ queryKey: stockKeys.all }),
    })
}
