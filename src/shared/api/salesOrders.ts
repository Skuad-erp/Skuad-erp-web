// 지점 발주(SO): 제출, 목록, 숫자, 상세, 승인, 거절, 취소, 출고, 도착. 필드 이름은 서버 DTO와 같게 둠(400 details 키를 그대로 쓰려고)
// TODO: 처리 요청은 서버에 아직 없어 이름만 붙인 가정. 서버에 없는 칸은 선택 칸으로 둠
import { useCallback } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { tokenStore } from '@/shared/auth'
import type { Role, SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
import { stockKeys } from './inventory'
import { waitForRefresh } from './refreshWait'

// 발주 상태(도착 완료는 RECEIVED)
export const SALES_ORDER_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'SHIPPED', 'RECEIVED', 'CANCELED'] as const
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number]

// 정렬 값(주소 값 = 서버 값). 본사는 요청일, 총 수량, 총 금액, 지점은 요청일, 희망일만 받고 다른 값이면 400
export const SALES_ORDER_SORT_FIELDS = ['requestedDate', 'requestedDeliveryDate', 'totalQuantity', 'totalAmount'] as const
export type SalesOrderSortField = (typeof SALES_ORDER_SORT_FIELDS)[number]

// 조회 기간: 기본 최근 90일, 최대 365일
export const SALES_ORDER_DEFAULT_DAYS = 90
export const SALES_ORDER_MAX_DAYS = 365

// 목록 한 줄(서버 SalesOrderListItemResponse)
export type SalesOrderRow = {
    soNumber: string
    requestedDate: string // 요청일 yyyy-MM-dd
    requestedDeliveryDate: string | null // 도착 희망일 yyyy-MM-dd(자동 발주는 서버가 정함). 시드 주문은 없음
    lineCount: number // 품목 수
    // 총 수량: 품목 단위가 하나면 합계와 그 단위, 섞이면 둘 다 null
    totalQuantity: number | null
    totalQuantityUnit: string | null
    status: SalesOrderStatus
    branchCode: string // 요청 지점 창고 코드(= 지점 소속 코드)
    totalAmount: number // 총 금액(원): 요청 때 단가 x 수량의 합
    // 작성자 사번: 지점 직원의 취소 권한(본인 작성 건) 판단에만 씀
    requesterEmployeeNumber: string
    // 본사 조회에만 옴. 시드 주문은 둘 다 null, 자동 발주는 역할이 null
    requesterName: string | null
    requesterRole: Role | null
}

// 위쪽 숫자: 최근 90일 기준, 검색과 필터와 상관없음. 본사는 지연, 지점은 도착 대기를 씀
// TODO: 서버 확정 전 가정(필드 이름, 한 응답에 다 옴)
export type SalesOrderSummary = {
    totalCount: number // 전체(거절, 취소 제외)
    requestedCount: number // 승인 대기(REQUESTED)
    approvedCount: number // 출고 대기(APPROVED)
    shippedCount: number // 도착 대기(SHIPPED)
    delayedCount: number // 지연: 희망일이 오늘보다 앞선 요청됨, 승인됨, 출고됨
}

// 빈 값은 '전체'라 보내지 않음(axios가 undefined를 뺌)
export type SalesOrderListParams = {
    page: number
    size: number
    sort: SalesOrderSortField
    direction: SortDirection
    keyword?: string // 요청번호, 부품(이름, SKU), 지점(본사만) 검색
    statuses?: SalesOrderStatus[] // 안 보내면 서버 기본(거절, 취소 제외)
    warehouseCode?: string // 요청 지점 창고 코드, 본사만. 지점 사용자는 서버가 이 값을 무시하고 자기 지점으로 거름
    startDate?: string // 요청일 yyyy-MM-dd. 둘 다 안 보내면 서버 기본(최근 90일)
    endDate?: string
    // 지연 숫자 상자를 눌렀을 때만. TODO: 서버에 아직 없어 무시됨(목만 거름)
    delayed?: true
}

export type SalesOrderUrgency = 'NORMAL' | 'URGENT' // 주문 한 건에 하나, 기본 NORMAL

// 제출 본문. 수령, 출고 창고는 서버가 로그인 소속으로 정해 보내지 않음
// TODO: 서버 확정 전 가정(필드 이름)
export type CreateSalesOrderBody = {
    desiredArrivalDate: string // 도착 희망일 yyyy-MM-dd, 오늘부터 60일 뒤까지
    urgency: SalesOrderUrgency
    memo: string | null // 최대 500자, 비우면 null
    lines: { sku: string; quantity: number }[] // 1줄부터 100줄까지, 활성 SKU, 양의 정수, 중복 SKU 금지
}

// 제출 결과. 화면은 받은 번호로 상세로 감. TODO: 서버 확정 전 가정(필드 이름)
export type CreateSalesOrderResult = {
    soNumber: string
    status: 'REQUESTED'
}

// 거절 사유: 재고 부족, 정책 위반, 중복 요청, 기타(메모 필수)
export const SALES_ORDER_REJECT_REASONS = ['OUT_OF_STOCK', 'POLICY_VIOLATION', 'DUPLICATE_REQUEST', 'OTHER'] as const
export type SalesOrderRejectReason = (typeof SALES_ORDER_REJECT_REASONS)[number]

// 도착 차이 사유: 배송 누락, 파손, 기타
// TODO: 서버 확정 전 가정(재고 이동 사유 코드와 같다고 봄)
export const SALES_ORDER_DIFFERENCE_REASONS = ['MISSING_INBOUND', 'DAMAGED', 'OTHER'] as const
export type SalesOrderDifferenceReason = (typeof SALES_ORDER_DIFFERENCE_REASONS)[number]

// 상세 품목 줄(서버 SalesOrderLineResponse)
export type SalesOrderLine = {
    lineNo: number
    sku: string
    itemName: string // 요청 때 부품명(스냅샷)
    unit: string
    unitPrice: number // 요청 때 단가(원, 스냅샷)
    orderedQuantity: number // 요청 수량 = 승인, 출고 수량(전량)
    receivedQuantity: number | null // 실제 도착량, 도착 확인 뒤에만
    // 서버 값은 요청 - 도착(모자라면 양수). 화면은 도착 - 출고로 보여 이 값을 쓰지 않고 셈
    differenceQuantity: number | null
    // 출고 창고의 가용 재고(= 현재고). null이면 부족 계산을 하지 않음(승인, 출고 409가 막음)
    // TODO: 서버가 아직 재고 연동 전이라 늘 null
    availableQuantity: number | null
    lineAmount: number // 금액(원) = 단가 x 요청 수량
}

// 발주 상세. 담당자는 사번이고 시드 주문은 없는 값이 null
// TODO: 서버 확정 전 가정(일시는 오프셋 없는 서울 시각)
export type SalesOrderDetail = {
    soNumber: string
    fromWarehouseCode: string // 출고 창고: 요청 때 지점의 담당 본사 창고(주문에 고정)
    toWarehouseCode: string // 요청 지점 = 수령 창고 코드(= 지점 소속 코드)
    status: SalesOrderStatus
    urgency: SalesOrderUrgency
    requestedBy: string // 요청자 사번. 지점 직원의 취소 권한(본인 작성 건)을 이 값으로 봄
    requestedDate: string // 요청일 yyyy-MM-dd
    requestedAt: string | null // 요청 일시. 시드 주문은 null
    requestedDeliveryDate: string | null // 도착 희망일, 시드 주문은 없음
    note: string | null // 요청 메모
    approvedBy: string | null // 승인자 사번. 거절된 주문은 null
    approvedDate: string | null // 승인일 yyyy-MM-dd
    approvedAt: string | null
    rejectionReasonCode: SalesOrderRejectReason | null // 거절됨만
    rejectionNote: string | null
    canceledBy: string | null // 취소한 사람과 시각: 아직 화면에 표시 안 함
    canceledAt: string | null
    shippedBy: string | null // 출고 담당 사번, 시드 주문은 없음
    shippedDate: string | null // 실제 출고일(업무일 yyyy-MM-dd), 출고됨부터
    shippedAt: string | null // 출고 처리 시각, 화면에는 아직 안 씀
    receivedBy: string | null // 도착 확인자 사번, 시드 주문은 없음
    receivedDate: string | null // 실제 도착일(업무일), 도착완료만
    receivedAt: string | null
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | null // 도착 차이가 있을 때만
    arrivalDifferenceNote: string | null
    totalAmount: number // 총 금액(원) = 품목 금액의 합
    lines: SalesOrderLine[]
    // TODO: 아래는 서버 상세에 아직 없음(확인 대기). 없으면 화면은 코드나 사번만 보임
    fromWarehouseName?: string // 본사 창고는 소속이 아니라 소속 목록으로 이름을 못 바꿈
    requestedByName?: string // 담당자 이름과 직급. 직급은 요청자만 보임
    requestedByPosition?: string | null
    approvedByName?: string
    shippedByName?: string
    receivedByName?: string
}

// 거절 요청 본문. 기타 사유면 메모 필수(최대 500자)
// TODO: 서버에 거절 API가 아직 없어 필드 이름은 가정
export type RejectSalesOrderBody = {
    reasonCode: SalesOrderRejectReason
    memo: string | null // 비우면 null
}

// 출고 본문: 출고일 하나(오늘 또는 지난 날짜). 창고와 수량은 주문에 고정이라 보내지 않음
// TODO: 서버 확정 전 가정(필드 이름은 상세 응답과 같게)
export type ShipSalesOrderBody = {
    shippedDate: string
}

// 도착 본문: 주문 단위로 한 번. 확인자는 서버가 토큰으로 기록
// TODO: 서버 확정 전 가정(필드 이름은 상세 응답과 같게)
export type ArriveSalesOrderBody = {
    receivedDate: string // 업무일 yyyy-MM-dd, 실제 출고일부터 서울 기준 오늘까지. 전부 0이면 미수령을 확인한 날
    // 차이가 있는 품목이 하나라도 있으면 사유 필수, 기타면 메모 필수(500자 이하). 차이가 없으면 둘 다 null
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | null
    arrivalDifferenceNote: string | null
    // 차이 없는 줄까지 모든 줄을 lineNo로 보냄(같은 SKU가 두 줄일 수 있어서). 도착량은 0부터 출고량까지
    lines: { lineNo: number; receivedQuantity: number }[]
}

// 처리 응답. 화면은 쓰지 않고 상세를 다시 받아 그림. TODO: 서버 확정 전 가정(필드 이름)
export type SalesOrderActionResult = {
    soNumber: string
    status: SalesOrderStatus
}

// 승인, 출고의 재고 부족 409 STOCK_INSUFFICIENT의 details. 값은 서버가 검사한 순간 값
export type StockInsufficientDetails = {
    items: { sku: string; requestedQuantity: number; availableQuantity: number }[]
}

// 처리가 발주 전체(목록, 숫자, 상세)를 무효화하므로 all을 둠
export const salesOrderKeys = {
    all: ['salesOrders'] as const,
    lists: ['salesOrders', 'list'] as const, // 조건과 상관없이 목록 전부
    list: (params: SalesOrderListParams) => ['salesOrders', 'list', params] as const,
    summary: ['salesOrders', 'summary'] as const,
    detail: (soNumber: string) => ['salesOrders', 'detail', soNumber] as const,
}

export const salesOrdersApi = {
    create: (body: CreateSalesOrderBody) => http.post<CreateSalesOrderResult>('/api/sales-orders', body).then((res) => res.data),
    list: (params: SalesOrderListParams, signal?: AbortSignal) =>
        http.get<PageData<SalesOrderRow>>('/api/sales-orders', { params, signal }).then((res) => res.data),
    summary: (signal?: AbortSignal) => http.get<SalesOrderSummary>('/api/sales-orders/summary', { signal }).then((res) => res.data),
    // 주소의 번호를 경로에 넣으므로 인코딩('/', '?'로 다른 API를 부르지 않게)
    detail: (soNumber: string, signal?: AbortSignal) =>
        http.get<SalesOrderDetail>(`/api/sales-orders/${encodeURIComponent(soNumber)}`, { signal }).then((res) => res.data),
    // 승인과 취소는 본문 없음
    approve: (soNumber: string) =>
        http.post<SalesOrderActionResult>(`/api/sales-orders/${encodeURIComponent(soNumber)}/approve`).then((res) => res.data),
    reject: ({ soNumber, body }: { soNumber: string; body: RejectSalesOrderBody }) =>
        http.post<SalesOrderActionResult>(`/api/sales-orders/${encodeURIComponent(soNumber)}/reject`, body).then((res) => res.data),
    cancel: (soNumber: string) =>
        http.post<SalesOrderActionResult>(`/api/sales-orders/${encodeURIComponent(soNumber)}/cancel`).then((res) => res.data),
    ship: ({ soNumber, body }: { soNumber: string; body: ShipSalesOrderBody }) =>
        http.post<SalesOrderActionResult>(`/api/sales-orders/${encodeURIComponent(soNumber)}/ship`, body).then((res) => res.data),
    arrive: ({ soNumber, body }: { soNumber: string; body: ArriveSalesOrderBody }) =>
        http.post<SalesOrderActionResult>(`/api/sales-orders/${encodeURIComponent(soNumber)}/arrive`, body).then((res) => res.data),
}

// 조건을 바꾸는 동안 이전 페이지를 보여 줌
export function useSalesOrders(params: SalesOrderListParams) {
    return useQuery({
        queryKey: salesOrderKeys.list(params),
        queryFn: ({ signal }) => salesOrdersApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 위쪽 숫자: 조건이 없어 키 하나. 필터를 바꿔도 그대로
export function useSalesOrderSummary() {
    return useQuery({ queryKey: salesOrderKeys.summary, queryFn: ({ signal }) => salesOrdersApi.summary(signal) })
}

// 상세 받기. 404면 캐시를 null로 비움(오류만 보고 가리면 다음 5xx 때 옛 상세가 되살아남). 5xx는 보던 값을 둠.
// null은 보낸 때와 로그인 세대가 같을 때만 씀: 결과 확인 조회는 abort 없이 끝까지 받아 다음 사용자 캐시를 지울 수 있음
async function fetchDetail(queryClient: QueryClient, soNumber: string, signal?: AbortSignal) {
    const session = tokenStore.getGeneration()
    try {
        return await salesOrdersApi.detail(soNumber, signal)
    } catch (e) {
        if (e instanceof ApiError && e.status === 404 && session === tokenStore.getGeneration())
            queryClient.setQueryData<SalesOrderDetail | null>(salesOrderKeys.detail(soNumber), null)
        throw e
    }
}

// SO-03은 refetchOnMount 'always'로 늘 새로 받음(출고 판단에 쓰는 현재고가 30초 전 캐시가 아니게)
export function useSalesOrder(soNumber: string, options?: { refetchOnMount?: 'always' }) {
    const queryClient = useQueryClient()
    return useQuery<SalesOrderDetail | null>({
        queryKey: salesOrderKeys.detail(soNumber),
        queryFn: ({ signal }) => fetchDetail(queryClient, soNumber, signal),
        ...options,
    })
}

// 처리 결과 확인(CM-08)용: 상세를 새로 받아 돌려줌. 화면을 나가도 끝까지 받게 abort 신호를 넘기지 않음.
// 화면 조회를 이어받으면 화면이 내려갈 때 취소돼 옛 상세가 돌아오므로, 먼저 끊고 새로 받음.
// 그래도 이 확인이 시작한 뒤에 받은 상세가 아니면 실패로 던짐
export function useFetchSalesOrder() {
    const queryClient = useQueryClient()
    return useCallback(
        async (soNumber: string) => {
            const queryKey = salesOrderKeys.detail(soNumber)
            await queryClient.cancelQueries({ queryKey, exact: true })
            const startedAt = Date.now()
            const data = await queryClient.fetchQuery<SalesOrderDetail | null>({
                queryKey,
                queryFn: () => fetchDetail(queryClient, soNumber),
                staleTime: 0,
            })
            if ((queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0) < startedAt) throw new Error('발주 상세를 새로 받지 못했습니다')
            return data
        },
        [queryClient],
    )
}

// 발주 제출. 응답만 잃었을 때 다시 보내면 주문이 두 건 생길 수 있어 재시도하지 않음(queryClient 기본값).
// 성공이면 다시 받기를 3초까지 기다림. 'always'라 오프라인이면 미루지 않고 바로 실패
export function useCreateSalesOrder() {
    const queryClient = useQueryClient()
    const invalidateAll = () => queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })
    return useMutation({
        mutationFn: salesOrdersApi.create,
        networkMode: 'always',
        onSuccess: () => waitForRefresh(invalidateAll()),
        // 실패해도 무효화: 결과를 모를 때 옛 목록이 보이면 다시 제출할 수 있어서
        onError: () => void invalidateAll(),
    })
}

// 다시 받기 전에 진행 중인 목록, 숫자, 그 주문 상세 조회를 끊음: 처리 전에 시작한 조회를 새 값으로 보지 않게
// (무효화는 데이터 없는 쿼리의 진행 중 조회를 이어받음). 다른 주문 상세는 결과 확인 중일 수 있어 끊지 않음
export function cancelSalesOrderRefetches(queryClient: QueryClient, soNumber?: string) {
    return Promise.all([
        queryClient.cancelQueries({ queryKey: salesOrderKeys.lists }),
        queryClient.cancelQueries({ queryKey: salesOrderKeys.summary }),
        soNumber ? queryClient.cancelQueries({ queryKey: salesOrderKeys.detail(soNumber), exact: true }) : undefined,
    ])
}

// refreshFrom: 응답 뒤 진행 중인 조회를 끊은 시각. 화면은 이보다 먼저 받은 데이터를 처리 전 데이터로 봄
export type SalesOrderActionOutcome = SalesOrderActionResult & { refreshFrom: number }

// 승인, 거절, 취소, 출고, 도착 공통. 출고와 도착은 재고가 바뀌어 alsoRefresh로 재고 키도 끊고 다시 받음.
// 성공: 조회를 끊고 무효화한 뒤 3초까지 기다림(넘으면 화면이 refreshFrom으로 버튼을 잠금). 실패: 무효화만 하고 기다리지 않음.
// 'always'라 오프라인이면 미루지 않고 바로 실패
function useSalesOrderAction<V>(
    request: (variables: V) => Promise<SalesOrderActionResult>,
    soNumberOf: (variables: V) => string,
    alsoRefresh: readonly QueryKey[] = [],
) {
    const queryClient = useQueryClient()
    const invalidateAll = () =>
        Promise.all([salesOrderKeys.all, ...alsoRefresh].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return useMutation({
        // 끊기는 응답 바로 뒤 여기서, 무효화는 onSuccess에서
        mutationFn: async (variables: V): Promise<SalesOrderActionOutcome> => {
            const result = await request(variables)
            await Promise.all([
                cancelSalesOrderRefetches(queryClient, soNumberOf(variables)),
                ...alsoRefresh.map((queryKey) => queryClient.cancelQueries({ queryKey })),
            ])
            return { ...result, refreshFrom: Date.now() }
        },
        networkMode: 'always',
        onSuccess: () => waitForRefresh(invalidateAll()),
        onError: () => void invalidateAll(),
    })
}

// 승인: 재고가 부족하면 409 STOCK_INSUFFICIENT + details.items
export const useApproveSalesOrder = () => useSalesOrderAction(salesOrdersApi.approve, (soNumber) => soNumber)
// 거절: 사유나 메모가 틀리면 400 VALIDATION_ERROR + details
export const useRejectSalesOrder = () => useSalesOrderAction(salesOrdersApi.reject, ({ soNumber }) => soNumber)
// 지점 취소: 승인됨에서만. 지점장은 자기 지점 전체, 지점 직원은 본인 작성 건
export const useCancelSalesOrder = () => useSalesOrderAction(salesOrdersApi.cancel, (soNumber) => soNumber)
// 본사 전량 출고: 한 품목이라도 모자라면 전체 거부(409 STOCK_INSUFFICIENT)
export const useShipSalesOrder = () => useSalesOrderAction(salesOrdersApi.ship, ({ soNumber }) => soNumber, [stockKeys.all])
// 지점 도착 확인: 출고됨에서 주문당 한 번. 이미 도착완료(모바일과 동시 확정 등)면 409
export const useArriveSalesOrder = () => useSalesOrderAction(salesOrdersApi.arrive, ({ soNumber }) => soNumber, [stockKeys.all])
