// 부품(Item). 부품 선택 검색(FR-IT-10: SO-05, PO-02, IV-02의 부품 고르기는 부품 목록 IT-API-02를 활성 필터로)과
// 부품 관리(IM-01 목록, IM-02 추가와 수정, 활성 변경, IT-API-01부터 06까지). 설계 docs/designs/im-items.md.
// 칸 이름, 파라미터, 오류 코드는 Item main 0399572 코드로 확인(ItemController, ItemSearchRequest, ItemCreateRequest, ItemUpdateRequest)
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
import { stockKeys } from './inventory'
import { waitForRefresh } from './refreshWait'

// 단위(D-06, 서버 enum ItemUnit 순서). 등록한 뒤에는 바꿀 수 없음
export const ITEM_UNITS = ['EA', 'SET', 'L', 'BOX'] as const
export type ItemUnit = (typeof ITEM_UNITS)[number]

// 부품 목록 한 줄(IT-API-02, FR-IT-03). 설명과 version은 상세에만 있음
export type ItemRow = {
    sku: string
    name: string
    category: string
    // EA, SET, L, BOX(ItemUnit). 좁은 타입으로 두지 않는 이유: 이 줄에서 고른 부품을 담는 SO-05, PO-02 양식 스키마가 단위를
    // 글자(z.string)로 받아 타입이 어긋남. 값을 고르는 곳(IM-02 등록 본문)만 ItemUnit
    unit: string
    unitPrice: number // 원, 0 이상 정수(FR-IT-01). SO-05 예상 금액(#64), IM-01 단가 열
    defaultSafetyStock: number // 창고별 안전재고가 없을 때 쓰는 값(FR-ST-02)
    active: boolean
    createdAt: string // 서울 OffsetDateTime 'yyyy-MM-ddTHH:mm:ss+09:00'
    updatedAt: string
}

// 상세(IT-API-03): 줄 + 설명(목록에 없어 IM-02 모달에서만 보임) + 수정용 version
export type ItemDetail = ItemRow & { description: string | null; version: number }

// 정렬(IT-API-02). 단가는 서버 정렬 값에 없음. 값이 같으면 서버가 SKU 오름차순으로 순서를 고정
export const ITEM_SORT_FIELDS = ['name', 'sku', 'category', 'unit', 'defaultSafetyStock', 'active', 'createdAt', 'updatedAt'] as const
export type ItemSortField = (typeof ITEM_SORT_FIELDS)[number]

// 상태 조건. 빼면 서버가 활성만 주고 전체는 ALL(ItemSearchRequest 기본값, 창고와 같은 방식, #116 설계).
// 웹 규칙 '전체는 파라미터를 뺀다'와 다르게 늘 값을 보내므로 칸을 필수로 둠(빼먹어 활성만 받는 일이 없게)
export type ItemStatusFilter = 'ACTIVE' | 'INACTIVE' | 'ALL'

// 빈 값은 보내지 않음(axios가 undefined를 뺌)
export type ItemListParams = {
    page: number
    size: number // 10, 20, 50
    status: ItemStatusFilter
    keyword?: string // 부품명, SKU 부분 일치(대소문자 무시)
    category?: string // 정확히 일치
    sort?: ItemSortField // 빼면 서버 기본(부품명 오름차순)
    direction?: SortDirection
}

// 등록(IT-API-01) → 201 + 상세. 서버가 앞뒤 공백을 지우고 SKU를 대문자로 바꿔 저장, 설명은 비면 null. 새 부품은 활성.
// SKU가 이미 있으면 400 ITEM_SKU_DUPLICATED(details 없음), 예약어(CATEGORIES, ACTIVE-COUNT)면 400 VALIDATION_ERROR(details.sku)
export type CreateItemBody = {
    sku: string
    name: string
    category: string
    unit: ItemUnit
    unitPrice: number
    defaultSafetyStock: number
    description: string | null
}

// 수정(IT-API-04): 보낸 칸만 바뀌고(빠진 칸과 null은 그대로) version은 필수. SKU와 단위는 보내지 않음(바꿀 수 없음, 다른 값이면
// 400 IMMUTABLE_FIELD, D-06). 설명은 빈 문자열이면 지움. 그사이 다른 사람이 고쳤으면 409 ITEM_VERSION_CONFLICT
export type UpdateItemBody = {
    name?: string
    category?: string
    unitPrice?: number
    defaultSafetyStock?: number
    description?: string
    version: number
}

// 활성 변경 요청 재료. 본문은 { active }(바꿀 값, 뒤집기가 아님). SKU는 주소에만 씀.
// 응답은 부품 상세 전체(이미 그 상태면 바꾸지 않고 200). 화면은 응답의 active로 토스트 문구만 고르고 표와 숫자는 다시 받은 값으로 그림
export type ItemActiveChange = {
    sku: string
    active: boolean
}

// 부품 선택 검색에 한 번에 보여 줄 수 — Figma는 '검색 결과 N건'만 정해서, 목록 공통 페이지 크기 중 가장 작은 값(handoff 5장 SO-05 ⑨)
const ITEM_SEARCH_SIZE = 10

// 쿼리 키: [도메인, 종류, 조건]. 부품을 바꾸면 관리 목록, 숫자 상자, 분류, 부품 선택 검색, 대시보드 총 SKU를 함께 무효화하므로 all을 둠
export const itemKeys = {
    all: ['items'] as const,
    lists: ['items', 'list'] as const,
    list: (params: ItemListParams) => ['items', 'list', params] as const,
    categories: ['items', 'categories'] as const,
    detail: (sku: string) => ['items', 'detail', sku] as const,
}

// SKU를 경로에 넣으므로 인코딩(창고, 공급사와 같음)
const itemPath = (sku: string) => `/api/items/${encodeURIComponent(sku)}`

export const itemsApi = {
    list: (params: ItemListParams, signal?: AbortSignal) =>
        http.get<PageData<ItemRow>>('/api/items', { params, signal }).then((res) => res.data),
    // 분류 목록(IT-API-06): 비활성 부품의 분류까지, 가나다순. data는 페이지 없는 { items, totalCount }라 줄 배열만 꺼냄
    categories: (signal?: AbortSignal) =>
        http.get<{ items: string[]; totalCount: number }>('/api/items/categories', { signal }).then((res) => res.data.items),
    detail: (sku: string, signal?: AbortSignal) => http.get<ItemDetail>(itemPath(sku), { signal }).then((res) => res.data),
    create: (body: CreateItemBody) => http.post<ItemDetail>('/api/items', body).then((res) => res.data),
    update: ({ sku, body }: { sku: string; body: UpdateItemBody }) => http.patch<ItemDetail>(itemPath(sku), body).then((res) => res.data),
    setActive: ({ sku, active }: ItemActiveChange) =>
        http.patch<ItemDetail>(`${itemPath(sku)}/activation`, { active }).then((res) => res.data),
}

// 응답 없음(http.ts가 status 0)과 503: 서버가 받았는지 모름
const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

// 부품 선택 검색 — 활성 부품만, 부품명 오름차순(서버 기본 정렬) 첫 10건. 빈 검색어는 조건 없이(앞 10건).
// 디바운스는 부르는 쪽에서(입력 글자마다 부르지 않게). 검색어를 바꾸는 동안 이전 결과를 보여 줌(목록이 비었다 차지 않게).
// 403이어도 화면 전체를 CM-01로 바꾸지 않음(app/queryClient 기본값 throwOnError를 끔): 쓰는 곳이 등록 양식(SO-05 · PO-02 ·
// IV-02)의 품목 줄이라, 던지면 입력하던 양식이 통째로 사라짐 — 검색 상자 안에 조회 실패로 보임(소속 목록 · 단건 재고와 같은 기준).
// 정지 · 비밀번호 변경 필요 403은 http 인터셉터가 세션을 끝내거나 화면을 옮김
export function useItemSearch(keyword: string, enabled = true) {
    const params: ItemListParams = { page: 1, size: ITEM_SEARCH_SIZE, keyword: keyword.trim() || undefined, status: 'ACTIVE' }
    return useQuery({
        queryKey: itemKeys.list(params),
        queryFn: ({ signal }) => itemsApi.list(params, signal),
        // 검색어를 바꾸는 동안은 이전 검색어의 목록을 보임. 실패한 뒤에 이 목록을 숨기는 건 ItemPicker가 함 — 여기 함수가 받는
        // 이전 조회는 '데이터가 있던 마지막 조회'라 데이터 없이 실패한 직전 검색을 알 수 없음(PR #42 리뷰 4차)
        placeholderData: keepPreviousData,
        enabled,
        throwOnError: false,
    })
}

// 부품 관리 목록(IM-01). 조건을 바꾸는 동안 이전 페이지를 보임(창고 목록과 같음)
export function useItems(params: ItemListParams) {
    return useQuery({
        queryKey: itemKeys.list(params),
        queryFn: ({ signal }) => itemsApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 숫자 상자 하나(IM-01): 그 상태의 목록을 크기 10으로 한 번 받아 totalCount만 씀(화면 명세 IM-01 '숫자 상자용 부품 목록 ×2').
// active-count(IT-API-07)는 본사 전용이라 지점도 보는 이 화면엔 못 씀(명세). 활성 상자의 키는 빈 검색어의 부품 선택 검색과 같아
// 캐시를 함께 씀(같은 조건, 같은 응답)
export function useItemCount(status: Exclude<ItemStatusFilter, 'ALL'>) {
    const params: ItemListParams = { page: 1, size: 10, status }
    return useQuery({
        queryKey: itemKeys.list(params),
        queryFn: ({ signal }) => itemsApi.list(params, signal),
        select: (data) => data.totalCount,
    })
}

// 분류 목록(IM-01 분류 필터, IM-02 분류 칸)
export function useItemCategories() {
    return useQuery({ queryKey: itemKeys.categories, queryFn: ({ signal }) => itemsApi.categories(signal) })
}

// 부품 상세(IM-02 수정 모달). 모달을 열 때마다 서버 값을 다시 받음(staleTime 0): 옛 version으로 채우면 저장이 409가 됨.
// 닫혀 있으면(SKU 없음) 부르지 않음
export function useItem(sku: string | null) {
    const queryClient = useQueryClient()
    return useQuery({
        queryKey: itemKeys.detail(sku ?? ''),
        queryFn: ({ signal }) =>
            itemsApi.detail(sku ?? '', signal).catch((error: unknown) => {
                // 404: 목록에 있던 부품이 없어짐. 목록을 새로 받음(저장 404와 같음)
                if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: itemKeys.lists })
                throw error
            }),
        enabled: sku !== null,
        staleTime: 0,
    })
}

// 부품을 바꾸면 다시 받을 것: 부품 키 전체(관리 목록, 숫자 상자, 분류, 부품 선택 검색, 대시보드 총 SKU).
// 수정과 활성 변경은 재고 키도: 재고 목록, 상세, 요약, 이동 이력, 재고 대시보드가 부품 이름, 분류, 활성, 기본 안전재고(창고 값이
// 없으면 적용 안전재고라 부족, 무재고 상태도)를 보여 줌. 추가는 새 부품에 재고 행이 없어 부품 키만.
// 발주, 구매 주문은 주문 때 저장한 부품 값을 써서(DEC-107) 건드리지 않음
function useRefreshItems(alsoInvalidate: readonly QueryKey[] = []) {
    const queryClient = useQueryClient()
    return () => Promise.all([itemKeys.all, ...alsoInvalidate].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

// 등록, 수정 공통(창고 저장 훅과 같은 규칙): 다시 보내지 않음(queryClient 기본값). 성공이면 다시 받기를 3초까지 기다림(모달은
// 그동안 '저장 중…', 닫힐 때 목록이 바뀌어 있음). networkMode 'always': 오프라인에서 누르면 미루지 않고 바로 실패(결과 모름 안내).
// 실패는 결과를 모를 때(응답 없음, 503), 부품이 없어졌을 때(404), version 충돌(409)만 다시 받고 기다리지 않음.
// 400은 서버가 받지 않았다고 확정한 답이라 다시 받지 않음
function useItemSave<V, R>(request: (variables: V) => Promise<R>, alsoInvalidate: readonly QueryKey[] = []) {
    const refresh = useRefreshItems(alsoInvalidate)
    return useMutation({
        mutationFn: request,
        networkMode: 'always',
        onSuccess: () => waitForRefresh(refresh()),
        onError: (error) => {
            if (isOutcomeUnknown(error) || (error instanceof ApiError && (error.status === 404 || error.status === 409))) void refresh()
        },
    })
}

export function useCreateItem() {
    return useItemSave(itemsApi.create)
}

export function useUpdateItem() {
    return useItemSave(itemsApi.update, [stockKeys.all])
}

// 활성 변경(IT-API-05): 성공이든 실패든 다시 받음(처리 요청 공통 규칙 12/2). 성공은 3초까지 기다리고(확인 모달은 그동안 '처리 중…'),
// 실패는 기다리지 않음. 오프라인이면 바로 실패(등록, 수정과 같은 이유)
export function useSetItemActive() {
    const refresh = useRefreshItems([stockKeys.all])
    return useMutation({
        mutationFn: itemsApi.setActive,
        networkMode: 'always',
        onSuccess: () => waitForRefresh(refresh()),
        onError: () => void refresh(),
    })
}
