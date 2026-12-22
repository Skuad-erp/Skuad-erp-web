// 부품: 부품 선택 검색(SO-05, PO-02, IV-02)과 부품 관리(IM-01, IM-02)
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, isOutcomeUnknown, type PageData } from './http'
import { stockKeys } from './inventory'
import { waitForRefresh } from './refreshWait'

// 단위(서버 enum 순서). 등록한 뒤에는 바꿀 수 없음
export const ITEM_UNITS = ['EA', 'SET', 'L', 'BOX'] as const
export type ItemUnit = (typeof ITEM_UNITS)[number]

// 부품 목록 한 줄. 설명과 version은 상세에만 있음
export type ItemRow = {
    sku: string
    name: string
    category: string
    // ItemUnit이 아니라 string: 이 줄을 담는 양식 스키마가 단위를 z.string으로 받음
    unit: string
    unitPrice: number // 원, 0 이상 정수
    defaultSafetyStock: number // 창고별 안전재고가 없을 때 쓰는 값
    active: boolean
    createdAt: string // 서울 오프셋이 붙은 일시
    updatedAt: string
}

// 상세: 줄 + 설명 + 수정용 version
export type ItemDetail = ItemRow & { description: string | null; version: number }

// 정렬 값. 단가는 서버 정렬에 없음
export const ITEM_SORT_FIELDS = ['name', 'sku', 'category', 'unit', 'defaultSafetyStock', 'active', 'createdAt', 'updatedAt'] as const
export type ItemSortField = (typeof ITEM_SORT_FIELDS)[number]

// 상태 조건. 빼면 서버가 활성만 주고 전체는 ALL이라 늘 보냄(빼먹어 활성만 받는 일이 없게 필수)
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

// 등록 본문. 서버가 앞뒤 공백을 지우고 SKU를 대문자로 바꿔 저장. SKU 중복은 400 ITEM_SKU_DUPLICATED(details 없음)
export type CreateItemBody = {
    sku: string
    name: string
    category: string
    unit: ItemUnit
    unitPrice: number
    defaultSafetyStock: number
    description: string | null
}

// 수정: 보낸 칸만 바뀌고 version은 필수. SKU와 단위는 못 바꿈. 설명은 빈 문자열이면 지움
export type UpdateItemBody = {
    name?: string
    category?: string
    unitPrice?: number
    defaultSafetyStock?: number
    description?: string
    version: number
}

// 활성 변경. 본문은 { active }(바꿀 값, 뒤집기가 아님)이고 SKU는 주소에만 씀
export type ItemActiveChange = {
    sku: string
    active: boolean
}

// 부품 목록 페이지 크기 최대값
const ITEM_MAX_PAGE_SIZE = 50

// 부품을 바꾸면 목록, 분류, 검색, 대시보드 총 SKU를 함께 무효화하므로 all을 둠
export const itemKeys = {
    all: ['items'] as const,
    lists: ['items', 'list'] as const,
    list: (params: ItemListParams) => ['items', 'list', params] as const,
    search: (keyword: string) => ['items', 'search', keyword] as const,
    categories: ['items', 'categories'] as const,
    detail: (sku: string) => ['items', 'detail', sku] as const,
}

// SKU를 경로에 넣으므로 인코딩
const itemPath = (sku: string) => `/api/items/${encodeURIComponent(sku)}`

export const itemsApi = {
    list: (params: ItemListParams, signal?: AbortSignal) =>
        http.get<PageData<ItemRow>>('/api/items', { params, signal }).then((res) => res.data),
    // 검색에 맞는 활성 부품 전부. 페이지 크기가 최대 50이라 나머지 페이지를 한꺼번에 받아 합침
    // 사이에 부품이 추가되면 한 줄이 두 번 올 수 있어 SKU로 한 번만 남김
    search: async (keyword: string, signal?: AbortSignal) => {
        const base = { size: ITEM_MAX_PAGE_SIZE, keyword: keyword || undefined, status: 'ACTIVE' } as const
        const first = await itemsApi.list({ ...base, page: 1 }, signal)
        const rest = await Promise.all(
            Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, i) => itemsApi.list({ ...base, page: i + 2 }, signal)),
        )
        const rows = [first, ...rest].flatMap((p) => p.items)
        const items = [...new Map(rows.map((item) => [item.sku, item])).values()]
        return { items, totalCount: items.length }
    },
    // 분류 목록: 비활성 부품의 분류까지, 가나다순
    categories: (signal?: AbortSignal) =>
        http.get<{ items: string[]; totalCount: number }>('/api/items/categories', { signal }).then((res) => res.data.items),
    detail: (sku: string, signal?: AbortSignal) => http.get<ItemDetail>(itemPath(sku), { signal }).then((res) => res.data),
    create: (body: CreateItemBody) => http.post<ItemDetail>('/api/items', body).then((res) => res.data),
    update: ({ sku, body }: { sku: string; body: UpdateItemBody }) => http.patch<ItemDetail>(itemPath(sku), body).then((res) => res.data),
    setActive: ({ sku, active }: ItemActiveChange) =>
        http.patch<ItemDetail>(`${itemPath(sku)}/activation`, { active }).then((res) => res.data),
}

// 부품 선택 검색: 맞는 활성 부품을 모두 받음. 디바운스는 부르는 쪽에서.
// 403이어도 throwOnError를 끔: 던지면 입력하던 등록 양식이 통째로 사라져서
export function useItemSearch(keyword: string, enabled = true) {
    const trimmed = keyword.trim()
    return useQuery({
        queryKey: itemKeys.search(trimmed),
        queryFn: ({ signal }) => itemsApi.search(trimmed, signal),
        // 검색어를 바꾸는 동안 이전 결과를 보임. 실패 뒤에 숨기는 건 ItemPicker가 함
        placeholderData: keepPreviousData,
        enabled,
        throwOnError: false,
    })
}

// 관리 목록: 조건을 바꾸는 동안 이전 페이지를 보임
export function useItems(params: ItemListParams) {
    return useQuery({
        queryKey: itemKeys.list(params),
        queryFn: ({ signal }) => itemsApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 숫자 상자 하나: 그 상태의 목록을 받아 totalCount만 씀. active-count는 본사 전용이라 지점도 보는 이 화면엔 못 씀
export function useItemCount(status: Exclude<ItemStatusFilter, 'ALL'>) {
    const params: ItemListParams = { page: 1, size: 10, status }
    return useQuery({
        queryKey: itemKeys.list(params),
        queryFn: ({ signal }) => itemsApi.list(params, signal),
        select: (data) => data.totalCount,
    })
}

export function useItemCategories() {
    return useQuery({ queryKey: itemKeys.categories, queryFn: ({ signal }) => itemsApi.categories(signal) })
}

// 부품 상세. 모달을 열 때마다 새로 받음(staleTime 0): 옛 version으로 채우면 저장이 409가 됨
export function useItem(sku: string | null) {
    const queryClient = useQueryClient()
    return useQuery({
        queryKey: itemKeys.detail(sku ?? ''),
        queryFn: ({ signal }) =>
            itemsApi.detail(sku ?? '', signal).catch((error: unknown) => {
                // 404면 목록에 있던 부품이 없어진 것이라 목록을 새로 받음
                if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: itemKeys.lists })
                throw error
            }),
        enabled: sku !== null,
        staleTime: 0,
    })
}

// 부품 키 전체를 다시 받음. 수정과 활성 변경은 재고 화면이 부품 이름, 기본 안전재고를 보여 줘 재고 키도.
// 발주, 구매 주문은 주문 때 저장한 부품 값을 써서 건드리지 않음
function useRefreshItems(alsoInvalidate: readonly QueryKey[] = []) {
    const queryClient = useQueryClient()
    return () => Promise.all([itemKeys.all, ...alsoInvalidate].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

// 등록, 수정 공통. 성공이면 다시 받기를 3초까지 기다림.
// 실패는 결과 모름, 404, 409만 다시 받고 기다리지 않음
function useItemSave<V, R>(request: (variables: V) => Promise<R>, alsoInvalidate: readonly QueryKey[] = []) {
    const refresh = useRefreshItems(alsoInvalidate)
    return useMutation({
        mutationFn: request,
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

// 활성 변경: 성공이든 실패든 다시 받음. 성공만 3초까지 기다림
export function useSetItemActive() {
    const refresh = useRefreshItems([stockKeys.all])
    return useMutation({
        mutationFn: itemsApi.setActive,
        onSuccess: () => waitForRefresh(refresh()),
        onError: () => void refresh(),
    })
}
