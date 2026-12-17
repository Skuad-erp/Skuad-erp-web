// 구매 주문(PO, Procurement): 목록(PO-API-01, PO-01), 위쪽 숫자(PO-API-02, PO-01), 상세(PO-API-03, PO-03), 초안 작성과 수정(PO-API-04, 05, PO-02),
// 확정, 취소, 입고(PO-API-06~08, PO-03, PO-01 행 메뉴). 번호는 API 명세 요약(docs/specs/api-main.md 55~62행).
// 이름과 모양은 Procurement 레포 main의 DTO 그대로 씀(조회와 작성 d9a9c29, 수정 883a71c, 발주 #73과 같은 방식): Network 탭 응답과
// 화면 코드가 같은 이름이고, 400 details 키를 그대로 칸에 붙임. 확정, 취소, 입고는 서버에 아직 없어 주소와 본문은 가정
// (설계 docs/designs/po-purchase-orders.md 2장)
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

// 서버 정렬 항목(주소 sort 값 = 서버 sort 값): 등록일, 도착 예정일, 총금액. 다른 값이면 서버가 400. 기본은 등록일 최신순
export const PURCHASE_ORDER_SORT_FIELDS = ['createdAt', 'expectedArrivalDate', 'totalAmount'] as const
export type PurchaseOrderSortField = (typeof PURCHASE_ORDER_SORT_FIELDS)[number]

// 기간(등록일 기준). 서버는 시작일을 빼면 '종료일 90일 전부터'(그날 포함 91일)로 거르고, 시작일과 종료일이 365일 넘게
// 벌어지면 400(그날 포함 366일까지 받음, PurchaseOrderService). 칸에 보이는 기본 기간이 서버가 실제로 거르는 기간과 같도록
// 그날 포함 일수로 적음. 발주(Sales)는 90일, 365일이라 숫자가 하나씩 다름
export const PURCHASE_ORDER_DEFAULT_DAYS = 91
export const PURCHASE_ORDER_MAX_DAYS = 366

// 목록 한 줄(서버 PurchaseOrderListItemResponse)
export type PurchaseOrderRow = {
    poNumber: string
    vendorCode: string // 지금 공급사 코드(주문은 공급사 id로 이어져, 공급사 코드를 바꾸면 바뀐 코드로 보임)
    vendorName: string // 주문할 때 저장한 공급사 이름(스냅샷)
    // 등록 일시, LocalDateTime('2026-12-11T10:30:00', 오프셋 없음, 서울). 백엔드 시드 주문은 값을 넣지 않아 null
    // (그래서 등록일로 거르는 목록에 시드 주문이 나오는지 확인 대기, handoff 7장 신다솔)
    createdAt: string | null
    expectedArrivalDate: string | null // 도착 예정일 yyyy-MM-dd. 임시저장은 비어 있을 수 있음
    lineCount: number // 품목 수
    // 총 수량: 품목 단위가 하나면 합계와 그 단위, 섞이면 둘 다 null(화면 "—", 공통 규칙 '총 수량 표기')
    totalQuantity: number | null
    totalQuantityUnit: string | null
    totalAmount: number // 총금액(원) = 품목 금액의 합
    status: PurchaseOrderStatus
    delayed: boolean // 서버가 셈: 확정(CONFIRMED)이고 도착 예정일이 서울 오늘보다 앞섬(AC-13, 오늘이면 지연 아님)
}

// 위쪽 숫자: 들어올 때 한 번, 서버가 등록일 최근 기간(위 기본 기간)으로 셈. 검색, 필터와 상관없음(D-09, AC-13)
export type PurchaseOrderSummary = {
    totalCount: number // 전체(취소 제외)
    draftCount: number // 확정 대기(DRAFT)
    confirmedCount: number // 도착 예정(CONFIRMED)
    delayedCount: number // 지연(목록 줄 delayed와 같은 기준)
}

// 빈 값은 '전체'라 보내지 않음(axios가 undefined를 뺌). 상태는 같은 이름 되풀이(http.ts paramsSerializer).
// 이름은 서버 PurchaseOrderListRequest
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
    // 지연 숫자 상자를 눌렀을 때만(설계 5장 ③). 서버에 아직 없는 파라미터라 실제 서버는 무시함(목만 거름, handoff 7장 신다솔)
    delayed?: true
}

// 상세 품목 줄(서버 PurchaseOrderLineResponse)
export type PurchaseOrderLine = {
    lineNo: number
    sku: string
    itemName: string // 주문할 때 부품명(스냅샷)
    unit: string
    unitPrice: number // 주문할 때 단가(원, 스냅샷, 사용자가 못 바꿈, AC-06)
    orderedQuantity: number
    receivedQuantity: number // 입고 수량. 서버 칸이 0 기본값이라 입고 전에도 null이 아니라 0(화면은 입고 완료일 때만 보임)
    lineAmount: number // 금액(원) = 단가 x 주문 수량
}

// 구매 주문 상세(서버 PurchaseOrderDetailResponse). 담당자는 사번 문자열(이름 칸 없음), 일시는 LocalDateTime(서울)이라
// 화면은 formatDateTime으로 보임. 시드 주문은 받은 값만 있고 나머지는 null(D-11 '시드에 없는 처리 정보 임의 보완 금지').
// 취소한 사람과 시각 칸은 없어 표시하지 않음(설계 2장)
export type PurchaseOrderDetail = {
    poNumber: string
    vendorCode: string
    vendorName: string
    targetWarehouseCode: string // 납품 창고 코드(본사 창고). 이름 칸이 없어 화면이 창고 선택지에서 찾음(설계 5장 ⑨)
    status: PurchaseOrderStatus
    // 주문 버전: 저장할 때마다 서버가 올림. 수정 요청에 화면에서 본 값을 그대로 넣어, 그사이 다른 저장이 있었으면 서버가
    // 409 PO_VERSION_CONFLICT로 거절(공통 규칙 '수정 요청에는 version', 883a71c에서 생김, 12/11 설계 때는 없었음)
    version: number
    expectedArrivalDate: string | null
    note: string | null
    createdBy: string // 작성자 사번
    createdAt: string | null // 목록과 같음(시드 주문은 null)
    confirmedBy: string | null // 확정자 사번
    confirmedDate: string | null // 확정일 yyyy-MM-dd
    confirmedAt: string | null // 확정 처리 시각, 시드 주문은 없음
    receivedBy: string | null // 입고 담당 사번, 시드 주문은 없음
    receivedDate: string | null // 실제 입고일(업무일)
    receivedAt: string | null // 입고 처리 시각
    totalAmount: number
    lines: PurchaseOrderLine[]
}

// 초안 작성 본문(서버 PurchaseOrderCreateRequest). 단가는 보내지 않음: 서버가 Item에서 지금 단가를 가져와 주문에 저장(FR-PO-07, AC-06).
// 서버 검사: 공급사는 활성, 납품 창고는 활성 본사, 도착 예정일은 넣었다면 서울 오늘부터 1년 뒤까지, 메모 500자, 품목 100줄까지,
// 같은 SKU 한 번, 활성 부품만, 수량은 1 이상 정수. 어긋나면 400 VALIDATION_ERROR + details(칸 이름 그대로, 품목은 lines[보낸 순서].sku)
export type PurchaseOrderDraftLine = { sku: string; orderedQuantity: number }
export type CreatePurchaseOrderBody = {
    vendorCode: string
    targetWarehouseCode: string
    expectedArrivalDate: string | null // yyyy-MM-dd. 초안은 비워도 됨(null), 확정할 때 필요(FR-PO-08)
    note: string | null
    lines: PurchaseOrderDraftLine[] // 초안은 비어도 됨
}

// 초안 작성 성공(201): 새 번호와 DRAFT. 화면은 이 번호의 상세(PO-03)로 감
export type CreatePurchaseOrderResult = {
    poNumber: string
    status: PurchaseOrderStatus
}

// 초안 수정 본문(서버 PurchaseOrderUpdateRequest, 883a71c): version은 꼭 넣고, 나머지 칸은 안 보내면 그대로, 보내면 바꿈.
// 예정일과 메모는 null을 보내면 비움, 공급사와 창고는 보냈는데 비었으면 400. lines는 보내면 남길 품목 전체: 이미 담긴 SKU는 저장 단가를
// 그대로 쓰고(수량만 바뀜) 새 SKU만 지금 단가로 담음(FR-PO-07, AC-06). 임시저장(DRAFT)만 고칠 수 있음(아니면 409 PO_STATUS_CONFLICT)
export type UpdatePurchaseOrderBody = { version: number } & Partial<CreatePurchaseOrderBody>

// 입고 본문(서버에 아직 없어 가정, 발주 도착 본문과 같은 꼴, 설계 2장과 7장 ④): 실제 입고일과 줄마다 입고 수량.
// 전량만 받아(D-02, AC-14 일부 수량은 전체 거절) 입고 수량 = 주문 수량. 화면이 본 수량을 그대로 보내므로 그사이 주문이 바뀌었으면 서버가 거절
export type ReceivePurchaseOrderBody = {
    receivedDate: string // 실제 입고일(업무일) yyyy-MM-dd, 서울 기준 오늘 또는 지난 날. 아래 한계는 명세에 없음(설계 7장 ④)
    lines: { lineNo: number; receivedQuantity: number }[] // 모든 줄, 상세 줄 순서 그대로
}

// 확정, 취소, 입고 성공 응답: 서버에 아직 없어 가정(발주 처리 응답과 같은 꼴, 설계 7장 ⑤). 화면은 쓰지 않고 상세와 목록을 다시 받음
export type PurchaseOrderActionResult = {
    poNumber: string
    status: PurchaseOrderStatus
}

// 쿼리 키: [도메인, 종류, 조건]. 확정, 취소, 입고가 구매 주문 전체(목록, 숫자, 상세)를 무효화하므로 all을 둠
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
    // 주소의 번호를 그대로 경로에 넣으므로 인코딩('/', '?'가 섞인 주소로 다른 API를 부르지 않게, 발주 상세와 같음)
    detail: (poNumber: string, signal?: AbortSignal) =>
        http.get<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}`, { signal }).then((res) => res.data),
    // 초안 작성(PO-02 등록). 응답은 번호와 상태만
    create: (body: CreatePurchaseOrderBody) => http.post<CreatePurchaseOrderResult>('/api/purchase-orders', body).then((res) => res.data),
    // 초안 수정(PO-02 수정 모드). 응답은 저장 뒤 상세 전체(상세 조회와 같은 toDetailResponse, version도 올린 값, Procurement 3dc8b15).
    // 수정 훅이 이 응답을 상세 캐시에 넣음(useUpdatePurchaseOrder, PR #119 리뷰)
    update: ({ poNumber, body }: { poNumber: string; body: UpdatePurchaseOrderBody }) =>
        http.patch<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}`, body).then((res) => res.data),
    // 본문 없음(취소는 사유 없음, FR-PO-09). 응답은 처리된 상세 전체(서버 cc5e74a)지만 화면은 쓰지 않고 다시 받음(받기 전에는 refreshFrom 잠금)
    confirm: (poNumber: string) =>
        http.post<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}/confirm`).then((res) => res.data),
    cancel: (poNumber: string) =>
        http.post<PurchaseOrderDetail>(`/api/purchase-orders/${encodeURIComponent(poNumber)}/cancel`).then((res) => res.data),
    // 입고는 서버에 아직 없어 응답을 { poNumber, status }로 가정
    receive: ({ poNumber, body }: { poNumber: string; body: ReceivePurchaseOrderBody }) =>
        http.post<PurchaseOrderActionResult>(`/api/purchase-orders/${encodeURIComponent(poNumber)}/receive`, body).then((res) => res.data),
}

// 구매 주문 목록: 조건을 바꾸는 동안 이전 페이지를 그대로 보여 줌(keepPreviousData, 발주 목록과 같음)
export function usePurchaseOrders(params: PurchaseOrderListParams) {
    return useQuery({
        queryKey: purchaseOrderKeys.list(params),
        queryFn: ({ signal }) => purchaseOrdersApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 위쪽 숫자: 조건이 없어 키 하나. [새로고침]과 처리 뒤 무효화로만 다시 받음(필터를 바꿔도 그대로, D-09)
export function usePurchaseOrderSummary() {
    return useQuery({ queryKey: purchaseOrderKeys.summary, queryFn: ({ signal }) => purchaseOrdersApi.summary(signal) })
}

// 상세 받기: 404면 보던 상세를 비움(null), 5xx나 응답 없음은 보던 값을 둠. null은 보낸 때와 로그인 세대가 같을 때만 씀.
// 규칙과 이유는 발주 상세(salesOrders.ts fetchDetail)와 같음: 404는 '이 사용자에게 없는 주문'이라는 서버의 답이라
// 캐시에 남은 상세와 그걸로 그린 버튼을 더 보이면 안 되고, 그사이 다른 사람이 로그인했으면 이전 사용자의 답이 새 캐시를 지우면 안 됨.
// 오류는 그대로 던짐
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

// 구매 주문 상세(PO-03). 404(없는 번호)는 재시도하지 않음(queryClient 기본값: 4xx 재시도 없음)
export function usePurchaseOrder(poNumber: string) {
    const queryClient = useQueryClient()
    return useQuery<PurchaseOrderDetail | null>({
        queryKey: purchaseOrderKeys.detail(poNumber),
        queryFn: ({ signal }) => fetchDetail(queryClient, poNumber, signal),
    })
}

// 처리 결과 확인(CM-08)용: 그 주문 상세를 서버에서 새로 받아 돌려줌(404면 null). 화면의 조회를 이어받지 않고, abort 신호 없이 받고,
// 이 확인이 시작한 뒤에 받은 상세가 아니면 실패로 던짐. 이유는 발주 useFetchSalesOrder와 같음(화면이 내려가며 취소된 조회가
// 처리 전 옛 상세를 돌려주는 것을 막음, #62)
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

// 처리나 결과 확인 뒤 다시 받기 전에 진행 중인 목록, 숫자, 그 주문 상세 조회를 끊음. 처리 전에 시작한 조회가 처리 뒤에 끝나
// 처리 전 상태를 '새로 받은 것'으로 보지 않게(발주 cancelSalesOrderRefetches와 같은 이유). 다른 주문 상세는 그 주문의 결과 확인이
// 받는 중일 수 있어 끊지 않음
export function cancelPurchaseOrderRefetches(queryClient: QueryClient, poNumber?: string) {
    return Promise.all([
        queryClient.cancelQueries({ queryKey: purchaseOrderKeys.lists }),
        queryClient.cancelQueries({ queryKey: purchaseOrderKeys.summary }),
        poNumber ? queryClient.cancelQueries({ queryKey: purchaseOrderKeys.detail(poNumber), exact: true }) : undefined,
    ])
}

// 처리 결과 + 다시 받기 경계(refreshFrom = 응답 뒤 진행 중인 조회를 끊은 시각, 발주 SalesOrderActionOutcome과 같음)
export type PurchaseOrderActionOutcome = PurchaseOrderActionResult & { refreshFrom: number }

// 확정, 취소, 입고 공통(발주 useSalesOrderAction과 같은 흐름): 다시 보내지 않음(queryClient 기본값).
// 성공이면 끊고 구매 주문 캐시 전체를 무효화한 뒤 다시 받을 때까지 기다림(모달은 그동안 '처리 중…', 닫힐 때 바뀐 상태가 그려져 있음).
// 기다림은 3초까지만(refreshWait, #118): 넘으면 모달을 닫고 다시 받기는 뒤에서 이어지며, 그동안 화면은 refreshFrom 경계로 버튼을 잠금.
// 실패면 무효화만 걸고 기다리지 않음(토스트를 바로 띄우고 다시 받은 상태로 버튼을 그림, 12/2).
// 구매 주문 키 말고 더 다시 받을 키는 alsoRefresh로: 확정, 취소는 재고를 바꾸지 않아 없음, 입고는 납품 창고 재고를 더해서 재고 키 전체
// (IV-01 목록, 숫자, 패널 최근 이동, 단건 version, 발주 출고와 같음). 재고 이력(IV-03)과 대시보드 키는 그 화면을 만들 때 더함
// networkMode 'always'(발주 처리와 같음, #118): 오프라인에서 누르면 미루지 않고 바로 실패(상태 0, 결과 모름 안내)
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

// 초안 작성(PO-02 [임시저장], [확정]의 첫 요청): 다시 보내지 않음(queryClient 기본값). 같은 요청의 중복 반영을 막는 장치가 명세에 없어
// 응답만 잃었을 때 다시 보내면 주문이 두 건 생길 수 있음(발주 제출 useCreateSalesOrder와 같은 판단).
// 성공하면 구매 주문 캐시 전체(목록, 숫자)를 무효화하고 기다림: 화면이 PO-03으로 갈 때 PO-01 목록과 숫자도 새 주문을 셈.
// 실패해도 무효화(기다리지 않음): 결과를 모르면(응답 없음, 503) 화면이 '구매 목록에서 확인'으로 보내는데, 30초 캐시가 남아 있으면
// 다시 받지 않은 옛 목록이 보여 '안 만들어졌다'고 보고 다시 저장할 수 있어서(PR #86 리뷰). 재고는 그대로(작성은 재고를 바꾸지 않음).
// 성공 뒤 기다림은 3초까지만(refreshWait, #118, 넘으면 PO-03으로 가고 다시 받기는 뒤에서 이어짐)
// networkMode 'always'(발주 처리와 같음, #118): 오프라인에서 누르면 미루지 않고 바로 실패(상태 0, 결과 모름 안내)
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

// 초안 수정(PO-02 수정 모드): 작성과 같이 다시 보내지 않음. 성공이든 실패든 구매 주문 캐시 전체를 무효화:
// 성공이면 바뀐 상세, 목록 금액과 예정일을 다시 받고, 실패(409 그사이 확정, 취소, 다른 저장)면 화면이 PO-03으로 가서 지금 상태를 보여 줌(명세 PO-02 오류 처리).
// 성공 때만 다시 받기를 기다림(3초까지만 #118), 실패는 오류 처리를 바로 하도록 기다리지 않음(확정, 취소와 같음).
// 성공 응답(저장 뒤 상세)은 받자마자 상세 캐시에 넣음: 다시 받기가 3초를 넘어 PO-03으로 먼저 가도 수정 전 상세로 [확정]을 열어 두지
// 않게(PR #119 리뷰. 처리 훅은 refreshFrom 잠금이 이 틈을 덮지만 수정에는 그 잠금이 없음). 서버가 확정한 값이라 낙관적 업데이트가 아님.
// 넣는 것은 캐시에 상세가 없거나 캐시 상세의 version이 응답보다 작을 때만(PR #119 리뷰 3차): 서버는 수정, 확정, 취소, 입고마다 version을
// 올려서 같은 주문에서는 version이 클수록 최신. 받은 시각으로는 서버가 언제 읽었는지 몰라, 보낸 뒤에 끝난 저장 전 조회를 새 상세로 봄.
// 응답이 늦는 사이 화면을 나가 확정, 취소를 마쳤으면 캐시의 처리 뒤 상세가 version이 커서 그대로 둠.
// 받은 시각은 보낸 시각으로 찍음(리뷰 2차): 확정 뒤 다시 받기가 아직 안 끝나 넣더라도 refreshFrom보다 일러 처리 잠금이 풀리지 않게.
// 진행 중인 상세 조회를 끊지 않음(리뷰 3차): 끊기(되돌리기)는 같은 키로 받는 결과 확인(CM-08) 조회까지 옛 상세로 끝내 확인을 실패시킴.
// 저장 전 조회가 응답을 덮을 틈은 없음: 바로 뒤 onSuccess의 무효화가 같은 순간에 화면 조회를 끊고 새로 보냄(cancelRefetch, 조용한
// 끊기라 결과 확인은 새 조회를 이어받음). 화면이 없는 조회는 화면이 내려갈 때 이미 끊김(signal).
// 로그인이 바뀌었으면 넣지 않음(fetchDetail과 같음). 그 뒤 무효화로 다시 받는 것은 그대로
// networkMode 'always'(발주 처리와 같음, #118): 오프라인에서 누르면 미루지 않고 바로 실패(상태 0, 결과 모름 안내)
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

// 확정(PO-API-06 가정): 임시저장만. 확정하려면 품목 1줄 이상, 도착 예정일(오늘부터 1년 안), 모든 품목이 활성(FR-PO-06, PO-02 오류 처리)
export const useConfirmPurchaseOrder = () => usePurchaseOrderAction(purchaseOrdersApi.confirm, (poNumber: string) => poNumber)
// 취소(PO-API-07 가정): 임시저장이나 확정에서, ADMIN과 HQ_MANAGER만(HQ_STAFF는 403, AC-03). 사유 없음, 재고 변화 없음(FR-PO-09)
export const useCancelPurchaseOrder = () => usePurchaseOrderAction(purchaseOrdersApi.cancel, (poNumber: string) => poNumber)
// 입고(PO-API-08 가정): 본사 세 역할, 확정만, 주문당 한 번, 전량만(FR-PO-10, AC-05, AC-14). 입고일이 틀리면 400 VALIDATION_ERROR +
// details { receivedDate: 문구 }, 이미 입고됐거나 확정이 아니면 409, 같은 처리가 이미 반영됐으면 422 STOCK_CHANGE_KEY_MISMATCH(가정, 7장 ④)
export const useReceivePurchaseOrder = () => usePurchaseOrderAction(purchaseOrdersApi.receive, ({ poNumber }) => poNumber, [stockKeys.all])
