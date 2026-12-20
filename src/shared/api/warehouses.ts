// 창고: 선택 목록(IV-01, IV-02, PO), 비활성 포함 전체(IV-03 필터), 관리(WH-01)
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, isOutcomeUnknown, type PageData } from './http'
import { stockKeys } from './inventory'
import { waitForRefresh } from './refreshWait'
import { tenancyKeys } from './tenancies'

// 서버 enum WarehouseType 순서 그대로(본사 권역 창고, 지점 창고)
export const WAREHOUSE_TYPES = ['HQ', 'BRANCH'] as const
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number]

// 재고 조회용 선택 목록 한 줄. 활성 창고만, 본사 창고 먼저 코드 오름차순, 지점 사용자는 자기 지점 창고 하나(서버가 거름)
export type WarehouseOption = {
    code: string // WH-HQ-001, WH-BR-001
    name: string // 서울 창고, 서울 강남지점
    type: WarehouseType // 본사 창고와 지점 창고를 나눌 때 코드 앞부분 대신 이 값을 봄
}

// 정렬: 코드(서버 기본), 창고명, 유형, 상태
export const WAREHOUSE_SORT_FIELDS = ['code', 'name', 'type', 'active'] as const
export type WarehouseSortField = (typeof WAREHOUSE_SORT_FIELDS)[number]

// 상태 조건. 빼면 서버가 활성만 주고 전체는 ALL이라 늘 보냄(빼먹어 활성만 받는 일이 없게 필수)
export type WarehouseStatusFilter = 'ACTIVE' | 'INACTIVE' | 'ALL'

export type WarehouseRow = {
    code: string
    name: string
    type: WarehouseType
    supplyWarehouse: { code: string; name: string } | null // 지점이 발주할 때 출고하는 담당 본사 창고. 본사 창고는 null
    address: string | null
    active: boolean // 비활성이면 IV-03 필터 줄 이름 뒤 "(비활성)"
}

// 상세: 목록 값 + 수정용 version
export type WarehouseDetail = WarehouseRow & { version: number }

export type WarehouseListParams = {
    page: number
    size: number // 10, 20, 50(최대 50)
    status: WarehouseStatusFilter
    type?: WarehouseType // 빼면 전체(유형은 기본값이 없음)
    keyword?: string // 창고명, 코드
    sort?: WarehouseSortField // 빼면 서버 기본 순서(숫자 상자, IV-03 필터처럼 순서가 상관없는 곳)
    direction?: SortDirection
}

// 등록 본문. 담당 창고는 지점만 보내고(필수) 본사는 뺌. 주소는 빈칸이면 null
export type CreateWarehouseBody = {
    code: string
    name: string
    type: WarehouseType
    supplyWarehouseCode?: string
    address: string | null
}

// 수정: 보낸 칸만 바뀌고 version은 필수. 코드와 유형은 못 바꿈.
// 화면은 바뀐 칸만 보냄: 담당 창고를 보내면 같은 값이어도 서버가 활성 본사 창고인지 다시 검사해서
export type UpdateWarehouseBody = {
    name?: string
    supplyWarehouseCode?: string // 지점만(본사에 보내면 400)
    address?: string | null // 빈 문자열이면 지움, null이나 빠지면 그대로
    version: number
}

// 활성 변경. 본문은 { active }(바꿀 값, 뒤집기가 아님)이고 코드는 주소에만 씀
export type WarehouseActiveChange = {
    code: string
    active: boolean
}

// 창고 목록 페이지 크기 최대값
const WAREHOUSE_MAX_PAGE_SIZE = 50

// 창고를 바꾸면 관리 목록, 선택지, 전체 목록을 함께 무효화하므로 all을 둠
export const warehouseKeys = {
    all: ['warehouses'] as const,
    options: ['warehouses', 'options'] as const,
    everyStatus: ['warehouses', 'every-status'] as const,
    lists: ['warehouses', 'list'] as const,
    list: (params: WarehouseListParams) => ['warehouses', 'list', params] as const,
    detail: (code: string) => ['warehouses', 'detail', code] as const,
}

// 코드를 경로에 넣으므로 인코딩
const warehousePath = (code: string) => `/api/warehouses/${encodeURIComponent(code)}`

// 유형 순서(본사 → 지점), 같으면 코드 순. 선택 목록이 서버에서 오는 순서와 같음
const hqFirst = (a: WarehouseRow, b: WarehouseRow) =>
    WAREHOUSE_TYPES.indexOf(a.type) - WAREHOUSE_TYPES.indexOf(b.type) || a.code.localeCompare(b.code)

export const warehousesApi = {
    // 활성 창고만, 지점 사용자는 자기 지점 창고만(서버가 거름)
    options: (signal?: AbortSignal) =>
        http.get<{ items: WarehouseOption[]; totalCount: number }>('/api/warehouses/options', { signal }).then((res) => res.data.items),
    list: (params: WarehouseListParams, signal?: AbortSignal) =>
        http.get<PageData<WarehouseRow>>('/api/warehouses', { params, signal }).then((res) => res.data),
    // 비활성까지 모든 창고. 페이지 크기가 최대 50이라 나머지 페이지를 한꺼번에 받아 합침.
    // 사이에 창고가 추가되면 한 줄이 두 번 올 수 있어 코드로 한 번만 남기고, 본사 먼저로 다시 늘어놓음
    everyStatus: async (signal?: AbortSignal) => {
        const base = { size: WAREHOUSE_MAX_PAGE_SIZE, status: 'ALL' } as const
        const first = await warehousesApi.list({ ...base, page: 1 }, signal)
        const rest = await Promise.all(
            Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, i) => warehousesApi.list({ ...base, page: i + 2 }, signal)),
        )
        const rows = [first, ...rest].flatMap((p) => p.items)
        return [...new Map(rows.map((w) => [w.code, w])).values()].sort(hqFirst)
    },
    detail: (code: string, signal?: AbortSignal) => http.get<WarehouseDetail>(warehousePath(code), { signal }).then((res) => res.data),
    create: (body: CreateWarehouseBody) => http.post<WarehouseDetail>('/api/warehouses', body).then((res) => res.data),
    update: ({ code, body }: { code: string; body: UpdateWarehouseBody }) =>
        http.patch<WarehouseDetail>(warehousePath(code), body).then((res) => res.data),
    setActive: ({ code, active }: WarehouseActiveChange) =>
        http.patch<WarehouseDetail>(`${warehousePath(code)}/activation`, { active }).then((res) => res.data),
}

// 이름 표시만 하는 곳은 throwOnError false를 넘겨 403이어도 코드를 보임.
// 옵션은 펼쳐서 넣음: throwOnError: undefined를 직접 적으면 기본값을 덮어써 다른 화면의 403 → CM-01이 꺼짐
export function useWarehouseOptions(options: { throwOnError?: false } = {}) {
    return useQuery({ queryKey: warehouseKeys.options, queryFn: ({ signal }) => warehousesApi.options(signal), ...options })
}

// 비활성까지 모든 창고(IV-03 필터). 선택 목록(options)은 활성만이라 못 씀
export function useEveryWarehouse() {
    return useQuery({ queryKey: warehouseKeys.everyStatus, queryFn: ({ signal }) => warehousesApi.everyStatus(signal) })
}

// 창고 코드 → 이름(구매 주문, 발주, 대시보드 공통, 12/21). 비활성 창고도 찾게 위와 같은 상태 전체 목록으로 봄.
// 선택 목록(options)은 활성만이라 비활성 창고가 코드로 보였음. 못 찾거나 조회가 실패하면 코드.
// 이름 표시만 하므로 403이어도 화면을 CM-01로 바꾸지 않음
export function useWarehouseName() {
    const { data } = useQuery({
        queryKey: warehouseKeys.everyStatus,
        queryFn: ({ signal }) => warehousesApi.everyStatus(signal),
        throwOnError: false,
    })
    return (code: string) => data?.find((w) => w.code === code)?.name ?? code
}

// 관리 목록: 조건을 바꾸는 동안 이전 목록을 보여 줌
export function useWarehouses(params: WarehouseListParams) {
    return useQuery({
        queryKey: warehouseKeys.list(params),
        queryFn: ({ signal }) => warehousesApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 숫자 상자 하나: 그 조건의 목록을 받아 totalCount만 씀
export function useWarehouseCount(condition: { type?: WarehouseType; status: WarehouseStatusFilter }) {
    const params: WarehouseListParams = { page: 1, size: 10, ...condition }
    return useQuery({
        queryKey: warehouseKeys.list(params),
        queryFn: ({ signal }) => warehousesApi.list(params, signal),
        select: (data) => data.totalCount,
    })
}

// 담당 본사 창고 후보(활성 본사 창고). 시드 5곳이라 한 페이지로 충분하다고 봄
const ACTIVE_HQ_PARAMS: WarehouseListParams = {
    page: 1,
    size: WAREHOUSE_MAX_PAGE_SIZE,
    type: 'HQ',
    status: 'ACTIVE',
    sort: 'code',
    direction: 'asc',
}
export function useActiveHqWarehouses() {
    return useQuery({
        queryKey: warehouseKeys.list(ACTIVE_HQ_PARAMS),
        queryFn: ({ signal }) => warehousesApi.list(ACTIVE_HQ_PARAMS, signal),
        select: (data) => data.items,
    })
}

// 창고 상세. 모달을 열 때마다 새로 받음(staleTime 0): 옛 version으로 채우면 저장이 409가 됨
export function useWarehouse(code: string | null) {
    const queryClient = useQueryClient()
    return useQuery({
        queryKey: warehouseKeys.detail(code ?? ''),
        queryFn: ({ signal }) =>
            warehousesApi.detail(code ?? '', signal).catch((error: unknown) => {
                // 404면 목록에 있던 창고가 없어진 것이라 목록을 새로 받음
                if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: warehouseKeys.lists })
                throw error
            }),
        enabled: code !== null,
        staleTime: 0,
    })
}

// 창고 키와 소속 목록(지점 소속 이름이 창고에서 옴)을 다시 받음. 수정은 창고 이름이 바뀌어 재고 키도
function useRefreshWarehouses(alsoInvalidate: readonly QueryKey[] = []) {
    const queryClient = useQueryClient()
    return () =>
        Promise.all([warehouseKeys.all, tenancyKeys.all, ...alsoInvalidate].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

// 등록, 수정 공통. 성공이면 다시 받기를 3초까지 기다림.
// 실패는 결과 모름, 404, 409만 다시 받고 기다리지 않음. 400은 서버가 안 받은 것이라 다시 받지 않음
function useWarehouseSave<V, R>(request: (variables: V) => Promise<R>, alsoInvalidate: readonly QueryKey[] = []) {
    const refresh = useRefreshWarehouses(alsoInvalidate)
    return useMutation({
        mutationFn: request,
        onSuccess: () => waitForRefresh(refresh()),
        onError: (error) => {
            if (isOutcomeUnknown(error) || (error instanceof ApiError && (error.status === 404 || error.status === 409))) void refresh()
        },
    })
}

export function useCreateWarehouse() {
    return useWarehouseSave(warehousesApi.create)
}

export function useUpdateWarehouse() {
    return useWarehouseSave(warehousesApi.update, [stockKeys.all])
}

// 활성 변경: 성공이든 실패든 다시 받음. 성공만 3초까지 기다림
export function useSetWarehouseActive() {
    const refresh = useRefreshWarehouses()
    return useMutation({
        mutationFn: warehousesApi.setActive,
        onSuccess: () => waitForRefresh(refresh()),
        onError: () => void refresh(),
    })
}
