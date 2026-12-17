// 지점 발주(SO, Sales): 제출(SO-API-01, SO-05), 목록(SO-API-02), 위쪽 숫자(SO-API-03, SO-01/SO-04), 상세(SO-API-04, SO-02),
// 승인/거절/취소(SO-API-05, 06, 09, SO-02), 출고(SO-API-07, SO-03), 도착(SO-API-08, SO-06).
// 목록, 숫자, 상세의 이름과 모양은 Sales 레포 main의 DTO에 맞춤(12/11 대조, #73). 웹 이름을 따로 두지 않고 서버 이름을 그대로 씀
// (재고 정렬 #39와 같은 방식): Network 탭 응답과 화면 코드가 같은 이름이고, 400 details 키를 그대로 씀.
// 백엔드에 아직 없는 칸은 '확인 대기' 선택 칸으로 남김(handoff 7장 신다솔 ⑬부터). 목은 채우고, 실제 서버에서 없으면 화면은 "—".
// 목록 줄의 지점, 요청자, 금액(⑫)은 Sales #15로 생겨 서버 모양 그대로 바꿈(#112)
// 처리 요청(제출, 승인, 거절, 취소, 출고, 도착)은 서버에 POST가 아직 없어 백엔드 요구사항(FR-SO-01~11)에 이름만 붙인 가정
import { useCallback } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { tokenStore } from '@/shared/auth'
import type { Role, SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
import { stockKeys } from './inventory'
import { waitForRefresh } from './refreshWait'

// 발주 상태 — 백엔드 요구사항 상태 값 그대로(도착 완료는 RECEIVED — D-07)
export const SALES_ORDER_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'SHIPPED', 'RECEIVED', 'CANCELED'] as const
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number]

// 서버 정렬 항목(주소 sort 값 = 서버 sort 값). 서버는 목록마다 받는 값이 달라 다른 값이면 400:
// 본사 requestedDate, totalQuantity, totalAmount(FR-SO-03), 지점 requestedDate, requestedDeliveryDate(FR-SO-04). 기본은 요청일 최신순
export const SALES_ORDER_SORT_FIELDS = ['requestedDate', 'requestedDeliveryDate', 'totalQuantity', 'totalAmount'] as const
export type SalesOrderSortField = (typeof SALES_ORDER_SORT_FIELDS)[number]

// 기간 — 기본 요청일 최근 90일, 최대 365일(FR-SO-03 · 04 · D-09). 화면 날짜 칸의 처음 값 · 고를 수 있는 범위에 씀
export const SALES_ORDER_DEFAULT_DAYS = 90
export const SALES_ORDER_MAX_DAYS = 365

// 목록 한 줄(서버 SalesOrderListItemResponse)
export type SalesOrderRow = {
    soNumber: string
    requestedDate: string // 요청일 yyyy-MM-dd
    requestedDeliveryDate: string | null // 도착 희망일 yyyy-MM-dd(자동 발주는 서버가 정함, FR-SO-15). 시드 주문은 없음
    lineCount: number // 품목 수
    // 총 수량: 품목 단위가 하나면 합계와 그 단위, 섞이면 둘 다 null(화면 "—", 공통 규칙 '총 수량 표기')
    totalQuantity: number | null
    totalQuantityUnit: string | null
    status: SalesOrderStatus
    // 아래 다섯은 Sales #15(808c2c7)에서 생김(신다솔 ⑫ 답, #112)
    branchCode: string // 요청 지점 = 수령 지점 창고 코드(= 지점 소속 코드). 이름은 소속 목록으로 바꿔 표시
    totalAmount: number // 총 금액(원): 요청 때 단가 x 수량의 합(거래 시점 단가, FR-SO-02, COM-03)
    // 작성자 사번: 화면에 보이지 않고 SO-04 행 메뉴에서 지점 직원의 취소 권한(본인 작성 건, FR-SO-11)만 판단(상세와 같은 actionsFor)
    requesterEmployeeNumber: string
    // 요청자 이름과 역할: SO-01 '요청자' 열(Figma 353:3505). 본사 조회만 주고 지점 조회는 null. 요청 때 토큰의 이름과 역할을
    // 저장한 값이라 그 칸이 생기기 전 주문(서버 시드)은 둘 다 null, 자동 발주(현장 사용 등록자)는 역할이 null
    requesterName: string | null
    requesterRole: Role | null
}

// 위쪽 숫자 — 들어올 때 한 번, 권한 범위(지점은 자기 지점)의 요청일 최근 90일 기준. 검색 · 필터와 상관없음(D-09 · AC-13).
// 본사(SO-01)는 지연, 지점(SO-04)은 도착 대기를 씀 — 한 응답에 다 온다고 가정. 상세 명세 대기 — 가정: 필드 이름 · 모양
export type SalesOrderSummary = {
    totalCount: number // 전체 — 거절 · 취소 제외
    requestedCount: number // 승인 대기(REQUESTED)
    approvedCount: number // 출고 대기(APPROVED)
    shippedCount: number // 도착 대기(SHIPPED)
    delayedCount: number // 지연 — 도착 희망일이 오늘(서울)보다 앞선 REQUESTED · APPROVED · SHIPPED
}

// 빈 값은 '전체'라 보내지 않음(axios가 undefined를 뺌). 상태는 같은 이름 되풀이(http.ts paramsSerializer).
// 화면 조건 그대로 요청 파라미터(이름은 서버 SalesOrderController)
export type SalesOrderListParams = {
    page: number
    size: number
    sort: SalesOrderSortField
    direction: SortDirection
    keyword?: string // 요청번호, 부품(이름, SKU), 지점(본사만) 검색
    statuses?: SalesOrderStatus[] // 안 보내면 서버 기본(거절, 취소 제외)
    warehouseCode?: string // 요청 지점 창고 코드, 본사만. 지점 사용자는 서버가 이 값을 무시하고 자기 지점으로 거름(FR-SO-04)
    startDate?: string // 요청일 yyyy-MM-dd. 둘 다 안 보내면 서버 기본(최근 90일)
    endDate?: string
    // 지연 숫자 상자를 눌렀을 때만. 확인 대기(신다솔 ⑭): 백엔드 main에 없어 실제 서버는 모르는 파라미터로 무시함(목만 거름)
    delayed?: true
}

export type SalesOrderUrgency = 'NORMAL' | 'URGENT' // 주문 한 건에 하나, 기본 NORMAL(FR-SO-02 · AC-15)

// 상세 명세 대기 — 가정: 필드 이름(handoff 7장 신다솔 ①). 수령 창고 · 출고 창고는 보내지 않음 —
// 서버가 로그인 소속(지점)과 그 지점의 담당 본사 창고로 정함(FR-SO-01 · 08)
export type CreateSalesOrderBody = {
    desiredArrivalDate: string // 도착 희망일 yyyy-MM-dd — 필수, 서울 기준 오늘 ~ 60일 뒤(FR-SO-02)
    urgency: SalesOrderUrgency
    memo: string | null // 최대 500자, 비우면 null
    lines: { sku: string; quantity: number }[] // 1~100줄, 활성 SKU · 양의 정수 · 중복 SKU 금지
}

// 명세는 '201, 주문번호와 REQUESTED'까지만 — 화면은 받은 번호로 SO-02 상세로 가서 나머지는 상세 조회로 받음.
// 상세 명세 대기 — 가정: 필드 이름(handoff 7장 신다솔 ②)
export type CreateSalesOrderResult = {
    soNumber: string
    status: 'REQUESTED'
}

// 반려 사유 — FR-SO-07 코드 그대로(재고 부족 · 정책 위반 · 중복 요청 · 기타, 기타는 메모 필수)
export const SALES_ORDER_REJECT_REASONS = ['OUT_OF_STOCK', 'POLICY_VIOLATION', 'DUPLICATE_REQUEST', 'OTHER'] as const
export type SalesOrderRejectReason = (typeof SALES_ORDER_REJECT_REASONS)[number]

// 도착 차이 사유 — FR-SO-10 배송 누락 · 파손 · 기타. 명세에 코드 이름이 없어 재고 이동 사유 코드(MISSING_INBOUND · DAMAGED · OTHER —
// 12/8 Inventory 확정안)와 같다고 가정(handoff 7장 신다솔)
export const SALES_ORDER_DIFFERENCE_REASONS = ['MISSING_INBOUND', 'DAMAGED', 'OTHER'] as const
export type SalesOrderDifferenceReason = (typeof SALES_ORDER_DIFFERENCE_REASONS)[number]

// 상세 품목 줄(서버 SalesOrderLineResponse)
export type SalesOrderLine = {
    lineNo: number
    sku: string
    itemName: string // 요청 때 부품명(스냅샷, 부품 이름이 바뀌어도 주문에는 그때 이름)
    unit: string
    unitPrice: number // 요청 때 단가(원, 스냅샷, COM-03)
    orderedQuantity: number // 요청 수량 = 승인, 출고 수량(전량, 읽기 전용, FR-SO-09, AC-20)
    receivedQuantity: number | null // 실제 도착량, 도착 확인 뒤에만
    // 서버 값은 요청 수량 - 도착 수량(모자라면 양수). 화면은 도착 - 출고(모자라면 음수, Figma)로 보여서 이 값을 쓰지 않고 셈(differenceOf)
    differenceQuantity: number | null
    // 출고 창고의 가용 재고(= 현재고, 무예약, D-18). 별도 호출 없이 상세에서 받음(12/1 Sales 합의).
    // 서버는 Inventory 연동 전이라 지금 늘 null(확인 대기, 신다솔 ⑯). null이면 화면은 "—"이고 부족 계산을 하지 않음(승인, 출고 409가 막음)
    availableQuantity: number | null
    lineAmount: number // 금액(원) = 단가 x 요청 수량
}

// 발주 상세(서버 SalesOrderDetailResponse). 담당자는 사번 문자열, 일시는 LocalDateTime('2026-05-22T10:30:00', 오프셋 없음,
// 서울 가정, 신다솔 ⑮)이라 화면은 formatDateTime으로 보임. 시드 주문은 받은 값만 있고 나머지는 null(D-11 '시드에 없는 처리 정보 임의 보완 금지')
export type SalesOrderDetail = {
    soNumber: string
    fromWarehouseCode: string // 출고 창고 = 요청 때 지점의 담당 본사 창고(주문에 고정, FR-SO-08, AC-19)
    toWarehouseCode: string // 요청 지점 = 수령 창고 코드(= 지점 소속 코드). 이름은 소속 목록으로 바꿔 표시
    status: SalesOrderStatus
    urgency: SalesOrderUrgency
    requestedBy: string // 요청자 사번. 지점 직원의 취소 권한(본인 작성 건)을 이 값으로 봄
    requestedDate: string // 요청일 yyyy-MM-dd
    requestedAt: string | null // 요청 일시. 목 시드 주문은 시각이 없어 null(목 가정, 날짜는 requestedDate)
    requestedDeliveryDate: string | null // 도착 희망일, 시드 주문은 없음
    note: string | null // 요청 메모
    approvedBy: string | null // 승인자 사번. 거절된 주문은 null(거절한 사람은 표시 안 함, 12/2)
    approvedDate: string | null // 승인일 yyyy-MM-dd
    approvedAt: string | null
    rejectionReasonCode: SalesOrderRejectReason | null // 거절됨만
    rejectionNote: string | null
    canceledBy: string | null // 취소한 사람과 시각: 타입에만 둠, 화면 표시는 따로 이슈(12/2 '상세에 생기면 표시')
    canceledAt: string | null
    shippedBy: string | null // 출고 담당 사번, 시드 주문은 없음
    shippedDate: string | null // 실제 출고일(업무일 yyyy-MM-dd), 출고됨부터
    shippedAt: string | null // 출고 처리 시각(신다솔 ⑨의 답), 화면에는 아직 안 씀
    receivedBy: string | null // 도착 확인자 사번, 시드 주문은 없음
    receivedDate: string | null // 실제 도착일(업무일), 도착완료만
    receivedAt: string | null
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | null // 도착 차이가 있을 때만(FR-SO-10)
    arrivalDifferenceNote: string | null
    totalAmount: number // 총 금액(원) = 품목 금액의 합
    lines: SalesOrderLine[]
    // 아래는 확인 대기(신다솔 ⑬): 백엔드 main 상세에 없음. 목은 채우고, 없으면 화면은 코드나 사번만 보임
    fromWarehouseName?: string // 본사 창고는 소속이 아니라 소속 목록으로 이름을 못 바꿈
    requestedByName?: string // 담당자 이름과 직급(Figma SO-02 요청자 칸, COM-08 담당자 보존). 직급은 요청자만 보임
    requestedByPosition?: string | null
    approvedByName?: string
    shippedByName?: string
    receivedByName?: string
}

// 거절(SO-API-06) 본문 — 사유 코드 + 메모(기타면 필수, 최대 500자 — FR-SO-07). 서버에 거절 API가 아직 없어 가정: 필드 이름
// (handoff 7장 신다솔. 상세 응답은 rejectionReasonCode, rejectionNote라 API가 생기면 같이 확인). 화면 양식 칸 이름도 이것과 같아 서버 400 details 키를 그대로 칸에 붙임
export type RejectSalesOrderBody = {
    reasonCode: SalesOrderRejectReason
    memo: string | null // 비우면 null
}

// 출고(SO-API-07) 본문 — 출고일 하나(필수, 업무일 yyyy-MM-dd, 서울 기준 오늘 또는 지난 날짜 — FR-SO-09). 출고 창고와 수량은 보내지
// 않음: 창고는 주문에 고정이고(FR-SO-08, AC-19) 수량은 요청 수량 전량(AC-20)이라 서버가 주문에서 읽음.
// 상세 명세 대기 — 가정: 필드 이름은 상세 응답 shippedDate와 같게(거절 본문과 같은 방식, handoff 7장 신다솔 ⑦).
// 화면 양식 칸 이름도 이것과 같아 서버 400 details 키를 그대로 칸에 붙임
export type ShipSalesOrderBody = {
    shippedDate: string
}

// 도착(SO-API-08) 본문 — 주문 단위로 한 번(FR-SO-10). 상세 명세 대기 — 가정: 이름은 상세 응답과 같게(출고 본문과 같은 방식,
// handoff 7장 신다솔 ⑱). 모바일 도착 확인(AC-21)도 같은 API라 같은 가정을 씀. 확인자는 보내지 않음(서버가 토큰으로 receivedBy를 기록).
// 화면 양식 칸 이름도 이것과 같아 서버 400 details 키를 그대로 칸에 붙임(줄은 lines[i].receivedQuantity, 신다솔 ⑳)
export type ArriveSalesOrderBody = {
    receivedDate: string // 업무일 yyyy-MM-dd, 실제 출고일부터 서울 기준 오늘까지. 전부 0이면 미수령을 확인한 날
    // 차이가 있는 품목이 하나라도 있으면 사유 필수, 기타면 메모 필수(500자 이하). 차이가 없으면 둘 다 null(신다솔 ⑲)
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | null
    arrivalDifferenceNote: string | null
    // 차이 없는 줄까지 모든 줄, 상세 줄 순서 그대로. 줄은 상세의 키 lineNo로(같은 SKU가 두 줄일 수 있는지 명세에 없어서).
    // 도착량은 0 이상 출고량 이하의 정수, 0인 줄은 재고와 이력을 건너뜀(FR-IF-02)
    lines: { lineNo: number; receivedQuantity: number }[]
}

// 승인, 거절, 취소, 출고, 도착 응답 — 명세는 '200, APPROVED'처럼 바뀐 상태까지만. 화면은 이 값을 쓰지 않고 상세를 다시 받아 그림
// (버튼은 다시 불러온 상태로만 — 12/2). 상세 명세 대기 — 가정: 필드 이름
export type SalesOrderActionResult = {
    soNumber: string
    status: SalesOrderStatus
}

// 승인과 출고의 재고 부족 — 409 STOCK_INSUFFICIENT의 error.details(12/1 Sales 합의). 요청량과 가용량은 서버가 검사한 그 순간 값
export type StockInsufficientDetails = {
    items: { sku: string; requestedQuantity: number; availableQuantity: number }[]
}

// 쿼리 키 — [도메인, 종류, 조건]. 제출 · 승인 · 출고 · 도착 · 취소가 발주 전체(목록 · 숫자 · 상세)를 무효화하므로 all을 둠
export const salesOrderKeys = {
    all: ['salesOrders'] as const,
    lists: ['salesOrders', 'list'] as const, // 조건과 상관없이 목록 전부 — 처리 결과를 확인한 뒤 목록만 다시 받을 때
    list: (params: SalesOrderListParams) => ['salesOrders', 'list', params] as const,
    summary: ['salesOrders', 'summary'] as const,
    detail: (soNumber: string) => ['salesOrders', 'detail', soNumber] as const,
}

export const salesOrdersApi = {
    create: (body: CreateSalesOrderBody) => http.post<CreateSalesOrderResult>('/api/sales-orders', body).then((res) => res.data),
    list: (params: SalesOrderListParams, signal?: AbortSignal) =>
        http.get<PageData<SalesOrderRow>>('/api/sales-orders', { params, signal }).then((res) => res.data),
    summary: (signal?: AbortSignal) => http.get<SalesOrderSummary>('/api/sales-orders/summary', { signal }).then((res) => res.data),
    // 주소의 번호를 그대로 경로에 넣으므로 인코딩('/' · '?'가 섞인 주소로 다른 API를 부르지 않게)
    detail: (soNumber: string, signal?: AbortSignal) =>
        http.get<SalesOrderDetail>(`/api/sales-orders/${encodeURIComponent(soNumber)}`, { signal }).then((res) => res.data),
    // 승인과 취소는 본문 없음 — 승인은 요청 수량 전량(FR-SO-06), 취소는 사유 없음(FR-SO-11)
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

// 발주 목록 — 조건을 바꾸는 동안 이전 페이지를 그대로 보여 줌(keepPreviousData, 재고 목록과 같음)
export function useSalesOrders(params: SalesOrderListParams) {
    return useQuery({
        queryKey: salesOrderKeys.list(params),
        queryFn: ({ signal }) => salesOrdersApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 위쪽 숫자 — 조건이 없어 키 하나. [새로고침] · 처리 뒤 무효화로만 다시 받음(필터를 바꿔도 그대로 — D-09)
export function useSalesOrderSummary() {
    return useQuery({ queryKey: salesOrderKeys.summary, queryFn: ({ signal }) => salesOrdersApi.summary(signal) })
}

// 발주 상세(SO-02) — 404(없는 번호 · 다른 지점 주문)는 재시도하지 않음(queryClient 기본값: 4xx 재시도 없음).
// 404면 보던 상세를 비움(null): 일시 오류가 아니라 '이 사용자에게 없는 주문'이라는 서버의 답이라 캐시에 남은 메모 · 담당자 ·
// 품목과 그걸로 그린 버튼을 더 보이면 안 됨(같은 사원의 소속이 바뀌면 캐시가 안 지워짐 — PR #63 리뷰). 화면에서 오류를 먼저 보는 것만으론
// 다음 다시 불러오기가 5xx면 오류가 그것으로 바뀌어 옛 상세가 되살아남. 5xx나 응답 없음은 보던 값을 둠 — useStockItemDetail과 같은 방식.
// 받기는 화면(useSalesOrder)과 처리 결과 확인(useFetchSalesOrder)이 같이 써서 404 처리가 같게(#62).
// null은 보낸 때와 로그인 세대가 같을 때만 씀 — 결과 확인 조회는 abort 신호 없이 끝까지 받아서, 그사이 로그아웃하고 다른 사람이
// 로그인했으면 이전 사용자의 답이 새 사용자 캐시를 지울 수 있음. 보낸 때의 세대로 거르는 건 http.ts의 401 처리와 같은 규칙(PR #67 리뷰).
// 오류는 그대로 던짐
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

// options: SO-03 출고 처리는 들어올 때 늘 새로 받음(refetchOnMount 'always') — 출고 판단에 쓰는 현재고가 30초 전 캐시가 아니라
// 화면을 연 때 값이 되게(SO-03 설계 결정 ⑩). 같은 키라 캐시 값이 먼저 보이고 새 값으로 바뀜. 넘기지 않으면 기본값 그대로
export function useSalesOrder(soNumber: string, options?: { refetchOnMount?: 'always' }) {
    const queryClient = useQueryClient()
    return useQuery<SalesOrderDetail | null>({
        queryKey: salesOrderKeys.detail(soNumber),
        queryFn: ({ signal }) => fetchDetail(queryClient, soNumber, signal),
        ...options,
    })
}

// 처리 결과 확인(CM-08)용 — 그 주문의 상세를 서버에서 새로 받아 돌려줌. 같은 캐시에 넣으므로 그 상세를 보는 화면도 함께 바뀜.
// 결과 확인은 화면 밖(주문별 복구 상태)에서 돌아, 확인 중에 화면을 나가도 끝까지 받아야 함. 그래서 화면의 조회를 이어받지 않음:
// 화면이 내려가면 query-core가 그 조회를 취소하고(abort 신호를 쓴 조회는 revert) 기다리던 쪽에 받기 전 옛 상세를 돌려줘서,
// 확인이 처리 전 상태로 '되지 않음'을 정함(#62 브라우저 확인에서 찾음).
// - 받는 중인 조회는 취소하고 새로 받음 — 처리 전에 시작했을 수 있고, 위처럼 취소될 수 있어서
// - 새 조회는 abort 신호를 넘기지 않음 — 신호를 쓰지 않은 조회는 화면이 내려가도 취소되지 않음(query-core removeObserver)
// - 그래도 다른 곳이 취소해 옛 상세가 돌아오면(이 확인이 시작한 뒤에 받은 상세가 아니면) 실패로 던짐 — 결과는 '확인 못 함'
// 실패는 던짐(404면 캐시는 null)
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

// 발주 제출 — 다시 보내지 않음(queryClient 기본값: 처리 요청 재시도 없음). 같은 요청의 중복 반영을 막는 장치가 명세에 없어
// 응답만 잃었을 때 다시 보내면 주문이 두 건 생길 수 있음(handoff 5장 SO-05 ②).
// 성공하면 발주 캐시 전체를 오래된 것으로 — 목록(SO-04)에 새 주문이 보이게. 재고 키는 그대로: 제출은 재고를 바꾸지 않음
// (출고 때 본사 차감 · 도착 때 지점 가산 — AC-17)
// 다시 받기는 3초까지만 기다림(refreshWait, #118): 받는 중에 연결이 끊기면 상세로 가지 못하고 확인 모달이 '처리 중…'에 머물지 않게.
// 넘으면 상세로 가고 다시 받기는 뒤에서 이어짐(새 주문 상세는 캐시에 없어 들어갈 때 받음)
// networkMode 'always'(사용자, 창고, 부품 저장과 같음, #118): 오프라인에서 누르면 미루지 않고 바로 실패(상태 0, 결과 모름 안내).
// 기본값('online')은 연결될 때까지 첫 전송을 미뤘다가 연결되면 보내서, 그사이 화면을 떠나면 결과를 알릴 곳 없이 처리됨
export function useCreateSalesOrder() {
    const queryClient = useQueryClient()
    const invalidateAll = () => queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })
    return useMutation({
        mutationFn: salesOrdersApi.create,
        networkMode: 'always',
        onSuccess: () => waitForRefresh(invalidateAll()),
        // 실패해도 무효화(기다리지 않음): 결과를 모르면 SO-05가 '발주 목록에서 확인'으로 보내는데, 캐시가 남아 있으면 옛 목록이
        // 보여 다시 제출할 수 있어서(구매 등록과 같은 이유, PR #86 리뷰)
        onError: () => void invalidateAll(),
    })
}

// 처리나 결과 확인 뒤 다시 받기 전에, 진행 중인 목록, 숫자, 그 주문 상세 조회를 끊음. 무효화는 데이터가 있는 쿼리의 진행 중 조회만
// 끊고 새로 받고(cancelRefetch), 데이터가 없는 쿼리(조건을 바꾼 직후의 첫 목록 조회 — 표에는 keepPreviousData로 이전 줄이 보임,
// 받기에 실패한 숫자, 열리는 중인 상세)는 그 조회를 이어받음(query-core Query.fetch). 처리 전에 시작한 조회가 처리 뒤에 끝나면
// 처리 전 상태를 '새로 받은 것'으로 보게 돼서(#62 리뷰). 다른 주문 상세는 끊지 않음 — 그 주문의 결과 확인(CM-08)이 받는 중일 수 있음.
// 끊기(revert)는 바로 반영돼, 같은 틱에 무효화하면 새 조회가 시작됨
export function cancelSalesOrderRefetches(queryClient: QueryClient, soNumber?: string) {
    return Promise.all([
        queryClient.cancelQueries({ queryKey: salesOrderKeys.lists }),
        queryClient.cancelQueries({ queryKey: salesOrderKeys.summary }),
        soNumber ? queryClient.cancelQueries({ queryKey: salesOrderKeys.detail(soNumber), exact: true }) : undefined,
    ])
}

// 처리 결과 + 다시 받기 경계. refreshFrom = 응답 뒤 진행 중인 조회를 끊은 시각 — 그 뒤에 받은 목록, 숫자, 그 주문 상세는 모두 처리가
// 반영된 뒤에 시작한 조회라, 화면(주문별 복구 상태)이 '처리 전 데이터인지'를 이 시각과 견줌. 어느 화면에 있든 같은 값이라 처리 중에
// 화면을 나가거나 목록 페이지가 바뀌어도 맞음(#62 리뷰 — 그 전에는 화면이 자기 쿼리 상태에서 경계를 읽어, 나간 화면이면 틀림)
export type SalesOrderActionOutcome = SalesOrderActionResult & { refreshFrom: number }

// 승인, 거절, 취소, 출고, 도착 공통 — 다시 보내지 않음(queryClient 기본값). 발주 키 말고 더 다시 받을 키는 alsoRefresh로 받음:
// 승인, 거절, 취소는 재고를 바꾸지 않아 없음(승인은 예약이 없어 그대로 — D-18, 취소는 출고 전이라 그대로 — AC-16),
// 출고는 본사 재고를 빼서 재고 키 전체(IV-01 목록, 숫자, 패널 최근 이동, 단건 version — FR-SO-09, FR-MV-01, #68), 도착은 지점 재고를
// 더해서 같은 재고 키 전체(AC-17, #75). 재고 이력(IV-03)과 대시보드 키는 그 화면을 만들 때 출고와 도착에 같이 더함.
// 더한 키도 발주 키와 똑같이 끊고(아래 끊기 이유와 같음) 무효화함
// - 성공: 진행 중인 조회를 끊고(cancelSalesOrderRefetches, 그 시각이 refreshFrom) 발주 캐시 전체를 무효화한 뒤 다시 받을 때까지 기다림 — 그동안 확인 모달은 '처리 중…'으로 남고,
//   닫힐 때는 바뀐 상태와 버튼이 이미 그려져 있음(낙관적 업데이트 없이 성공 토스트와 화면이 엇갈리지 않게).
//   다시 받기가 실패해도 invalidateQueries는 오류를 삼켜 처리 성공으로 끝남 — 처리 요청이 실패로 바뀌면 서버가 처리한 요청을
//   화면이 실패로 알리게 되어 그대로 둠. 옛 상태가 남는 경우는 화면(SO-02 주문별 복구 상태)이 버튼 잠금과 [다시 확인]으로 다룸(PR #65 리뷰 1차)
//   기다림은 3초까지만(refreshWait, #118): 받는 중에 연결이 끊기면 연결될 때까지 모달이 '처리 중…'으로 잠기지 않게. 넘으면 모달을
//   닫고 다시 받기는 뒤에서 이어짐. 그동안 화면은 refreshFrom 경계로 그 주문 버튼을 잠가 둠(처리했지만 못 받음, 받는 중에는 띠 없이)
// - 실패: 무효화만 걸고 기다리지 않음 — 화면이 토스트를 바로 띄우고, 다시 받은 상태로 버튼을 다시 그림(12/2 '실패 = 토스트 + 재조회').
//   훅 옵션이라 화면이 내려가도 불림 — 목록으로 돌아가면 30초 안이어도 새로 받음. 결과를 모르는 실패(응답 없음, 503)는
//   화면의 CM-08 확인이 상세를 다시 받으며 이 요청을 대신함
// networkMode 'always'(사용자, 창고, 부품 저장과 같음, #118): 오프라인에서 누르면 미루지 않고 바로 실패(상태 0, 결과 모름 안내).
// 기본값('online')은 연결될 때까지 첫 전송을 미뤘다가 연결되면 보내서, 그사이 화면을 떠나면 결과를 알릴 곳 없이 처리됨
function useSalesOrderAction<V>(
    request: (variables: V) => Promise<SalesOrderActionResult>,
    soNumberOf: (variables: V) => string,
    alsoRefresh: readonly QueryKey[] = [],
) {
    const queryClient = useQueryClient()
    const invalidateAll = () =>
        Promise.all([salesOrderKeys.all, ...alsoRefresh].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return useMutation({
        // 끊기는 응답 바로 뒤 여기서(cancelQueries는 실패하지 않아 처리 성공이 실패로 바뀌지 않음), 무효화는 아래 onSuccess에서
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

// 승인(SO-API-05) — 서버가 승인 직전에 출고 창고 재고를 다시 봄. 부족하면 409 STOCK_INSUFFICIENT + details.items
export const useApproveSalesOrder = () => useSalesOrderAction(salesOrdersApi.approve, (soNumber) => soNumber)
// 거절(SO-API-06) — 사유나 메모가 틀리면 400 VALIDATION_ERROR + details { reasonCode | memo: 문구 }
export const useRejectSalesOrder = () => useSalesOrderAction(salesOrdersApi.reject, ({ soNumber }) => soNumber)
// 지점 취소(SO-API-09) — 승인됨에서만, 지점장은 자기 지점 전체, 지점 직원은 본인 작성 건(FR-SO-11)
export const useCancelSalesOrder = () => useSalesOrderAction(salesOrdersApi.cancel, (soNumber) => soNumber)
// 본사 전량 출고(SO-API-07) — 승인됨만, 출고 직전에 Inventory가 출고 창고 재고를 다시 봐서 한 품목이라도 모자라면 전체 거부
// 409 STOCK_INSUFFICIENT + details.items(FR-IF-02, 승인과 같은 꼴). 출고일이 틀리면 400 VALIDATION_ERROR + details { shippedDate: 문구 }
export const useShipSalesOrder = () => useSalesOrderAction(salesOrdersApi.ship, ({ soNumber }) => soNumber, [stockKeys.all])
// 지점 도착 확인(SO-API-08) — 자기 지점 + 출고됨만, 주문당 한 번. 받은 수량만 지점 재고에 더함(0인 줄은 건너뜀, FR-IF-02).
// 이미 도착완료(모바일과 동시 확정 등)나 출고됨이 아니면 409, 칸이 틀리면 400 VALIDATION_ERROR + details { 본문 키: 문구 }
export const useArriveSalesOrder = () => useSalesOrderAction(salesOrdersApi.arrive, ({ soNumber }) => soNumber, [stockKeys.all])
