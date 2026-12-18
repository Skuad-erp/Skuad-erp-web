// 구매 주문(PO): 목록, 숫자, 상세, 초안 작성과 수정, 확정, 취소, 입고. 필드 이름은 서버 DTO와 같게 둠
// TODO: 입고는 서버에 아직 없어 주소와 본문은 가정
import { useCallback } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { tokenStore } from '@/shared/auth'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
import { stockKeys } from './inventory'
import { waitForRefresh } from './refreshWait'

// 상태: 서버 PurchaseOrderStatus 그대로(임시저장, 확정, 입고 완료, 취소됨)
export const PURCHASE_ORDER_STATUSES = ['DRAFT', 'CONFIRMED', 'RECEIVED', 'CANCELED'] as const
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number]

// 정렬 값(주소 값 = 서버 값): 등록일, 도착 예정일, 총금액. 다른 값이면 400
export const PURCHASE_ORDER_SORT_FIELDS = ['createdAt', 'expectedArrivalDate', 'totalAmount'] as const
export type PurchaseOrderSortField = (typeof PURCHASE_ORDER_SORT_FIELDS)[number]

// 조회 기간(등록일, 그날 포함 일수). 서버가 기본 '종료일 90일 전부터', 최대 365일 차이라 하나씩 더함
export const PURCHASE_ORDER_DEFAULT_DAYS = 91
export const PURCHASE_ORDER_MAX_DAYS = 366

// 목록 한 줄(서버 PurchaseOrderListItemResponse)
export type PurchaseOrderRow = {
    poNumber: string
    vendorCode: string // 지금 공급사 코드(공급사 코드를 바꾸면 바뀐 코드로 보임)
    vendorName: string // 주문할 때 저장한 공급사 이름(스냅샷)
    // 등록 일시(오프셋 없는 서울 시각). 시드 주문은 null
    // TODO: 등록일로 거르는 목록에 시드 주문이 나오는지 서버 확인 대기
    createdAt: string | null
    expectedArrivalDate: string | null // 도착 예정일 yyyy-MM-dd. 임시저장은 비어 있을 수 있음
    lineCount: number // 품목 수
    // 총 수량: 품목 단위가 하나면 합계와 그 단위, 섞이면 둘 다 null
    totalQuantity: number | null
    totalQuantityUnit: string | null
    totalAmount: number // 총금액(원) = 품목 금액의 합
    status: PurchaseOrderStatus
    delayed: boolean // 확정이고 도착 예정일이 오늘보다 앞섬(서버가 셈)
}

// 위쪽 숫자: 기본 기간으로 서버가 셈. 검색, 필터와 상관없음
export type PurchaseOrderSummary = {
    totalCount: number // 전체(취소 제외)
    draftCount: number // 확정 대기(DRAFT)
    confirmedCount: number // 도착 예정(CONFIRMED)
    delayedCount: number // 지연(목록 줄 delayed와 같은 기준)
}

// 빈 값은 '전체'라 보내지 않음(axios가 undefined를 뺌)
export type PurchaseOrderListParams = {
    page: number
    size: number
    sort: PurchaseOrderSortField
    direction: SortDirection
    keyword?: string // 주문번호, 공급사 검색
    statuses?: PurchaseOrderStatus[] // 안 보내면 서버 기본(취소 제외)
    vendorCode?: string
    startDate?: string // 등록일 yyyy-MM-dd. 둘 다 안 보내면 서버 기본 기간
    endDate?: string
    // 지연 숫자 상자를 눌렀을 때만. TODO: 서버에 아직 없어 무시됨(목만 거름)
    delayed?: true
}

// 상세 품목 줄(서버 PurchaseOrderLineResponse)
export type PurchaseOrderLine = {
    lineNo: number
    sku: string
    itemName: string // 주문할 때 부품명(스냅샷)
    unit: string
    unitPrice: number // 주문할 때 단가(원, 스냅샷)
    orderedQuantity: number
    receivedQuantity: number // 입고 수량. 입고 전에도 0으로 옴
    lineAmount: number // 금액(원) = 단가 x 주문 수량
}

// 구매 주문 상세. 담당자는 사번(이름 칸 없음)이고 시드 주문은 없는 값이 null. 취소한 사람과 시각은 칸이 없음
export type PurchaseOrderDetail = {
    poNumber: string
    vendorCode: string
    vendorName: string
    targetWarehouseCode: string // 납품 창고 코드. 이름은 창고 선택지에서 찾음
    status: PurchaseOrderStatus
    // 저장할 때마다 서버가 올림. 그사이 다른 저장이 있었으면 409 PO_VERSION_CONFLICT
    version: number
    expectedArrivalDate: string | null
    note: string | null
    createdBy: string // 작성자 사번
    createdAt: string | null // 시드 주문은 null
    confirmedBy: string | null // 확정자 사번
    confirmedDate: string | null // 확정일 yyyy-MM-dd
    confirmedAt: string | null // 확정 처리 시각, 시드 주문은 없음
    receivedBy: string | null // 입고 담당 사번, 시드 주문은 없음
    receivedDate: string | null // 실제 입고일(업무일)
    receivedAt: string | null // 입고 처리 시각
    totalAmount: number
    lines: PurchaseOrderLine[]
}

// 초안 작성 본문. 단가는 서버가 지금 값을 가져와 저장해서 보내지 않음.
// 검사에 어긋나면 400 VALIDATION_ERROR + details(품목은 lines[보낸 순서].sku)
export type PurchaseOrderDraftLine = { sku: string; orderedQuantity: number }
export type CreatePurchaseOrderBody = {
    vendorCode: string
    targetWarehouseCode: string
    expectedArrivalDate: string | null // yyyy-MM-dd. 초안은 비워도 됨(null), 확정할 때 필요
    note: string | null
    lines: PurchaseOrderDraftLine[] // 초안은 비어도 됨
}

// 초안 작성 성공: 새 번호와 DRAFT. 화면은 이 번호의 상세로 감
export type CreatePurchaseOrderResult = {
    poNumber: string
    status: PurchaseOrderStatus
}

// 초안 수정 본문: version은 필수, 안 보낸 칸은 그대로. lines는 남길 품목 전체(이미 담긴 SKU는 저장 단가 유지).
// 임시저장만 고칠 수 있음(아니면 409 PO_STATUS_CONFLICT)
export type UpdatePurchaseOrderBody = { version: number } & Partial<CreatePurchaseOrderBody>

// 입고 본문: 실제 입고일과 줄마다 입고 수량(전량만 받아 주문 수량과 같음)
// TODO: 서버에 아직 없어 발주 도착 본문과 같은 꼴로 가정
export type ReceivePurchaseOrderBody = {
    receivedDate: string // 실제 입고일 yyyy-MM-dd, 오늘 또는 지난 날
    lines: { lineNo: number; receivedQuantity: number }[] // 모든 줄, 상세 줄 순서 그대로
}

// 처리 성공 응답(화면은 쓰지 않고 다시 받음). TODO: 서버 확정 전 가정
export type PurchaseOrderActionResult = {
    poNumber: string
    status: PurchaseOrderStatus
}

// 처리가 구매 주문 전체(목록, 숫자, 상세)를 무효화하므로 all을 둠
export const purchaseOrderKeys = {
    all: ['purchaseOrders'] as const,
    lists: ['purchaseOrders', 'list'] as const, // 조건과 상관없이 목록 전부
    list: (params: PurchaseOrderListParams) => ['purchaseOrders', 'list', params] as const,
    summary: ['purchaseOrders', 'summary'] as const,
    detail: (poNumber: string) => ['purchaseOrders', 'detail', poNumber] as const,
}

export const purchaseOrdersApi = {
    list: (params: PurchaseOrderListParams, signal?: AbortSignal) =>
        http.get<PageData<PurchaseOrderRow>>('/api/purchase-orders', { params, signal }).then((res) => res.data),
    summary: (signal?: AbortSignal) => http.get<PurchaseOrderSummary>('/api/purchase-orders/summary', { signal }).then((res) => res.data),
    // 주소의 번호를 경로에 넣으므로 인코딩
    detail: (poNumber: string, signal?: AbortSignal) =>
        http.get<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}`, { signal }).then((res) => res.data),
    // 초안 작성. 응답은 번호와 상태만
    create: (body: CreatePurchaseOrderBody) => http.post<CreatePurchaseOrderResult>('/api/purchase-orders', body).then((res) => res.data),
    // 초안 수정. 응답은 저장 뒤 상세 전체(올린 version 포함)
    update: ({ poNumber, body }: { poNumber: string; body: UpdatePurchaseOrderBody }) =>
        http.patch<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}`, body).then((res) => res.data),
    // 본문 없음. 응답은 처리된 상세 전체지만 화면은 쓰지 않고 다시 받음
    confirm: (poNumber: string) =>
        http.post<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}/confirm`).then((res) => res.data),
    cancel: (poNumber: string) =>
        http.post<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}/cancel`).then((res) => res.data),
    // TODO: 입고는 서버에 아직 없어 응답을 { poNumber, status }로 가정
    receive: ({ poNumber, body }: { poNumber: string; body: ReceivePurchaseOrderBody }) =>
        http.post<PurchaseOrderActionResult>(`/api/purchase-orders/${encodeURIComponent(poNumber)}/receive`, body).then((res) => res.data),
}

// 조건을 바꾸는 동안 이전 페이지를 보여 줌
export function usePurchaseOrders(params: PurchaseOrderListParams) {
    return useQuery({
        queryKey: purchaseOrderKeys.list(params),
        queryFn: ({ signal }) => purchaseOrdersApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 위쪽 숫자: 조건이 없어 키 하나. 필터를 바꿔도 그대로
export function usePurchaseOrderSummary() {
    return useQuery({ queryKey: purchaseOrderKeys.summary, queryFn: ({ signal }) => purchaseOrdersApi.summary(signal) })
}

// 상세 받기: 404면 캐시를 null로 비우고 5xx는 보던 값을 둠. null은 보낸 때와 로그인 세대가 같을 때만 씀
async function fetchDetail(queryClient: QueryClient, poNumber: string, signal?: AbortSignal) {
    const session = tokenStore.getGeneration()
    try {
        return await purchaseOrdersApi.detail(poNumber, signal)
    } catch (e) {
        if (e instanceof ApiError && e.status === 404 && session === tokenStore.getGeneration())
            queryClient.setQueryData<PurchaseOrderDetail | null>(purchaseOrderKeys.detail(poNumber), null)
        throw e
    }
}

export function usePurchaseOrder(poNumber: string) {
    const queryClient = useQueryClient()
    return useQuery<PurchaseOrderDetail | null>({
        queryKey: purchaseOrderKeys.detail(poNumber),
        queryFn: ({ signal }) => fetchDetail(queryClient, poNumber, signal),
    })
}

// 처리 결과 확인(CM-08)용: 상세를 abort 신호 없이 새로 받음. 화면이 내려가며 취소된 조회가 옛 상세를 돌려주지 않게,
// 이 확인이 시작한 뒤에 받은 상세가 아니면 실패로 던짐
export function useFetchPurchaseOrder() {
    const queryClient = useQueryClient()
    return useCallback(
        async (poNumber: string) => {
            const queryKey = purchaseOrderKeys.detail(poNumber)
            await queryClient.cancelQueries({ queryKey, exact: true })
            const startedAt = Date.now()
            const data = await queryClient.fetchQuery<PurchaseOrderDetail | null>({
                queryKey,
                queryFn: () => fetchDetail(queryClient, poNumber),
                staleTime: 0,
            })
            if ((queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0) < startedAt) throw new Error('구매 주문 상세를 새로 받지 못했습니다')
            return data
        },
        [queryClient],
    )
}

// 다시 받기 전에 진행 중인 목록, 숫자, 그 주문 상세 조회를 끊음: 처리 전에 시작한 조회를 새 값으로 보지 않게.
// 다른 주문 상세는 결과 확인 중일 수 있어 끊지 않음
export function cancelPurchaseOrderRefetches(queryClient: QueryClient, poNumber?: string) {
    return Promise.all([
        queryClient.cancelQueries({ queryKey: purchaseOrderKeys.lists }),
        queryClient.cancelQueries({ queryKey: purchaseOrderKeys.summary }),
        poNumber ? queryClient.cancelQueries({ queryKey: purchaseOrderKeys.detail(poNumber), exact: true }) : undefined,
    ])
}

// refreshFrom: 응답 뒤 진행 중인 조회를 끊은 시각
export type PurchaseOrderActionOutcome = PurchaseOrderActionResult & { refreshFrom: number }

// 확정, 취소, 입고 공통. 입고는 재고가 바뀌어 alsoRefresh로 재고 키도 다시 받음.
// 성공: 끊고 무효화한 뒤 3초까지 기다림(넘으면 화면이 refreshFrom으로 버튼을 잠금). 실패: 무효화만 하고 기다리지 않음.
// 'always'라 오프라인이면 미루지 않고 바로 실패
function usePurchaseOrderAction<V>(
    request: (variables: V) => Promise<PurchaseOrderActionResult>,
    poNumberOf: (variables: V) => string,
    alsoRefresh: readonly QueryKey[] = [],
) {
    const queryClient = useQueryClient()
    const invalidateAll = () =>
        Promise.all([purchaseOrderKeys.all, ...alsoRefresh].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return useMutation({
        mutationFn: async (variables: V): Promise<PurchaseOrderActionOutcome> => {
            const result = await request(variables)
            await Promise.all([
                cancelPurchaseOrderRefetches(queryClient, poNumberOf(variables)),
                ...alsoRefresh.map((queryKey) => queryClient.cancelQueries({ queryKey })),
            ])
            return { ...result, refreshFrom: Date.now() }
        },
        networkMode: 'always',
        onSuccess: () => waitForRefresh(invalidateAll()),
        onError: () => void invalidateAll(),
    })
}

// 초안 작성. 응답만 잃었을 때 다시 보내면 주문이 두 건 생길 수 있어 재시도하지 않음.
// 실패해도 무효화: 결과를 모를 때 옛 목록이 보이면 다시 저장할 수 있어서. 성공만 3초까지 기다림
export function useCreatePurchaseOrder() {
    const queryClient = useQueryClient()
    const invalidateAll = () => queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all })
    return useMutation({
        mutationFn: purchaseOrdersApi.create,
        networkMode: 'always',
        onSuccess: () => waitForRefresh(invalidateAll()),
        onError: () => void invalidateAll(),
    })
}

// 초안 수정. 성공이든 실패든 구매 주문 전체를 무효화(409면 화면이 상세로 가서 지금 상태를 보여 줌).
// 응답 상세는 바로 캐시에 넣음(수정 전 상세로 [확정]을 열지 않게). version이 같거나 크면 두고, 받은 시각은 보낸 시각으로
// 진행 중인 상세 조회는 끊지 않음(끊으면 같은 키로 받는 결과 확인 조회가 옛 상세로 끝남)
export function useUpdatePurchaseOrder() {
    const queryClient = useQueryClient()
    const invalidateAll = () => queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all })
    return useMutation({
        mutationFn: async (variables: { poNumber: string; body: UpdatePurchaseOrderBody }) => {
            const session = tokenStore.getGeneration()
            const sentAt = Date.now()
            const detail = await purchaseOrdersApi.update(variables)
            const key = purchaseOrderKeys.detail(variables.poNumber)
            const cached = queryClient.getQueryData<PurchaseOrderDetail | null>(key)
            if (session === tokenStore.getGeneration() && !(cached && cached.version >= detail.version))
                queryClient.setQueryData<PurchaseOrderDetail | null>(key, detail, { updatedAt: sentAt })
            return detail
        },
        networkMode: 'always',
        onSuccess: () => waitForRefresh(invalidateAll()),
        onError: () => void invalidateAll(),
    })
}

// 확정: 임시저장만. 품목 1줄 이상, 도착 예정일(오늘부터 1년 안), 모든 품목이 활성이어야 함
export const useConfirmPurchaseOrder = () => usePurchaseOrderAction(purchaseOrdersApi.confirm, (poNumber: string) => poNumber)
// 취소: 임시저장이나 확정에서, ADMIN과 HQ_MANAGER만. 재고 변화 없음
export const useCancelPurchaseOrder = () => usePurchaseOrderAction(purchaseOrdersApi.cancel, (poNumber: string) => poNumber)
// 입고: 확정만, 주문당 한 번, 전량만. 같은 처리가 이미 반영됐으면 422 STOCK_CHANGE_KEY_MISMATCH
export const useReceivePurchaseOrder = () => usePurchaseOrderAction(purchaseOrdersApi.receive, ({ poNumber }) => poNumber, [stockKeys.all])
