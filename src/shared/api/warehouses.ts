// 창고(Inventory). 재고 조회용 선택 목록(WH-API-06)은 IV-01, IV-02, PO-01~03이, 창고 목록(WH-API-02)의 비활성 포함 전체는 IV-03 창고
// 필터가, 관리(목록, 상세, 등록, 수정, 활성 변경, WH-API-01~05)는 WH-01이 씀. 설계 docs/designs/wh-warehouses.md.
// 칸 이름, 파라미터, 오류 코드는 길선아 12/15 공유(선택 목록, 목록, 상세, 등록, 수정). 활성 변경 응답과 수정 본문 규칙은
// 12/16 Inventory main(30c53bf) 코드로 확인(WarehouseService)
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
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

// 정렬: 코드(서버 기본), 창고명, 유형, 상태(FR-WH-02)
export const WAREHOUSE_SORT_FIELDS = ['code', 'name', 'type', 'active'] as const
export type WarehouseSortField = (typeof WAREHOUSE_SORT_FIELDS)[number]

// 상태 조건. 빼면 활성만 오고 전체는 ALL(FR-WH-02 '기본 활성', 12/15 공유로 확인, #97 결정 A).
// 웹 규칙 '전체는 파라미터를 뺀다'와 다르게 이 목록만 늘 값을 보내므로 칸을 필수로 둠(빼먹어 활성만 받는 일이 없게)
export type WarehouseStatusFilter = 'ACTIVE' | 'INACTIVE' | 'ALL'

// 창고 목록 한 행(FR-WH-02: 코드, 창고명, 유형, 담당 창고(코드, 이름, 지점만), 주소, 활성 여부)
export type WarehouseRow = {
    code: string
    name: string
    type: WarehouseType
    supplyWarehouse: { code: string; name: string } | null // 지점이 발주할 때 출고하는 담당 본사 창고(D-08). 본사 창고는 null
    address: string | null
    active: boolean // 비활성이면 IV-03 필터 줄 이름 뒤 "(비활성)"
}

// 상세: 목록 값 + 수정용 version(FR-WH-02 '상세에는 version을 더한다')
export type WarehouseDetail = WarehouseRow & { version: number }

export type WarehouseListParams = {
    page: number
    size: number // 10, 20, 50(최대 50, WH-API-02)
    status: WarehouseStatusFilter
    type?: WarehouseType // 빼면 전체(유형은 기본값이 없음)
    keyword?: string // 창고명, 코드
    sort?: WarehouseSortField // 빼면 서버 기본 순서(숫자 상자, IV-03 필터처럼 순서가 상관없는 곳)
    direction?: SortDirection
}

// 등록(FR-WH-01) → 201. 담당 창고는 지점만 보냄(필수, 활성 본사 창고). 본사는 칸을 빼서 보냄(FR-WH-01 '본사는 입력 금지').
// 주소는 선택(빈칸이면 null). 새 창고는 서버가 활성으로 만듦. 코드가 이미 있으면 400 WAREHOUSE_CODE_DUPLICATED
export type CreateWarehouseBody = {
    code: string
    name: string
    type: WarehouseType
    supplyWarehouseCode?: string
    address: string | null
}

// 수정(FR-WH-03): 보낸 칸만 바뀌고 version은 필수(12/15 공유). 코드와 유형은 보내지 않음(다른 값이면 400 IMMUTABLE_FIELD, D-09).
// 서버는 빠진 칸과 null을 '그대로'로 읽고, 주소는 빈 문자열이면 지움(12/16 코드 확인). 화면은 바뀐 칸만 보냄(pages/warehouses
// toUpdateBody): 담당 창고를 보내면 서버가 같은 값이어도 활성 본사 창고인지 늘 검사해서, 안 바꾼 칸까지 다시 검사받지 않게.
// 그사이 다른 사람이 고쳤으면 409 WAREHOUSE_VERSION_CONFLICT(details.currentVersion)
export type UpdateWarehouseBody = {
    name?: string
    supplyWarehouseCode?: string // 지점만(본사에 보내면 400)
    address?: string | null // 빈 문자열이면 지움, null이나 빠지면 그대로
    version: number
}

// 활성 변경 요청 재료. 본문은 { active }(바꿀 값, 뒤집기가 아님). 코드는 주소에만 씀.
// 응답은 창고 상세 전체(12/16 코드 확인, 이미 그 상태면 바꾸지 않고 200). 화면은 응답의 active로 토스트 문구만 고르고 표와 숫자는
// 다시 받은 값으로 그림
export type WarehouseActiveChange = {
    code: string
    active: boolean
}

// 창고 목록의 페이지 크기 최대값(WH-API-02, handoff 6장)
const WAREHOUSE_MAX_PAGE_SIZE = 50

// 쿼리 키: [도메인, 종류, 조건]. 창고를 바꾸면 관리 목록, 숫자 상자, 선택지, IV-03 필터용 전체 목록을 함께 무효화하므로 all을 둠
export const warehouseKeys = {
    all: ['warehouses'] as const,
    options: ['warehouses', 'options'] as const,
    everyStatus: ['warehouses', 'every-status'] as const,
    lists: ['warehouses', 'list'] as const,
    list: (params: WarehouseListParams) => ['warehouses', 'list', params] as const,
    detail: (code: string) => ['warehouses', 'detail', code] as const,
}

// 코드를 경로에 넣으므로 인코딩(손으로 고친 주소 등 다른 값이 와도 경로가 깨지지 않게, 공급사와 같음)
const warehousePath = (code: string) => `/api/warehouses/${encodeURIComponent(code)}`

// 유형 순서(본사 → 지점), 같으면 코드 순. 선택 목록이 서버에서 오는 순서와 같음
const hqFirst = (a: WarehouseRow, b: WarehouseRow) =>
    WAREHOUSE_TYPES.indexOf(a.type) - WAREHOUSE_TYPES.indexOf(b.type) || a.code.localeCompare(b.code)

export const warehousesApi = {
    // 활성 창고만, 지점 사용자는 자기 지점 창고만(서버가 거름). data는 소속 목록과 같은 { items, totalCount }(페이지 없음)라
    // 화면이 쓰는 줄 배열만 꺼냄(건수는 줄 수와 같아 안 씀)
    options: (signal?: AbortSignal) =>
        http.get<{ items: WarehouseOption[]; totalCount: number }>('/api/warehouses/options', { signal }).then((res) => res.data.items),
    list: (params: WarehouseListParams, signal?: AbortSignal) =>
        http.get<PageData<WarehouseRow>>('/api/warehouses', { params, signal }).then((res) => res.data),
    // 비활성까지 모든 창고(상태 ALL, 모든 페이지를 합침). 페이지 크기가 최대 50이라 첫 페이지의 totalPages를 보고
    // 나머지 페이지를 한꺼번에 부름(시드 85곳이면 두 번). 페이지 사이에 창고가 추가되면 한 줄이 두 페이지에 걸쳐 올 수 있어 코드로 한 번만 남김.
    // 서버 기본 정렬은 코드 순이라 지점(WH-BR-)이 먼저 옴 → 선택 목록과 같은 순서(본사 먼저)로 다시 늘어놓음(IV-03 창고 필터)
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

// 응답 없음(http.ts가 status 0)과 503: 서버가 받았는지 모름
const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

// 창고 이름이 바뀔 일이 드물어 30초보다 길게 둬도 되지만, 기본값(staleTime 30초)과 다르게 둘 근거가 없어 그대로.
// throwOnError: 코드를 이름으로만 바꾸는 곳(DA-01)은 false를 넘겨 403이어도 화면 전체를 CM-01로 바꾸지 않고 코드를 보임
// (useTenancies와 같은 기준, PR #115 리뷰). 고르는 칸으로 쓰는 화면은 넘기지 않아 앱 기본값 그대로. 관찰자마다 정하는 옵션이라
// 같은 키를 여러 화면이 함께 써도 서로 영향이 없음. 옵션은 펼쳐서 넣음 — throwOnError: undefined를 직접 적으면 기본 옵션을
// 덮어써(TanStack Query가 기본값 위에 펼침) 다른 화면의 403 → CM-01이 꺼지기 때문
export function useWarehouseOptions(options: { throwOnError?: false } = {}) {
    return useQuery({ queryKey: warehouseKeys.options, queryFn: ({ signal }) => warehousesApi.options(signal), ...options })
}

// 비활성까지 모든 창고 — IV-03 창고 필터(FR-MV-03 '비활성 창고 포함', handoff 5장 12/2). 선택 목록(options)은 활성만이라 못 씀
export function useEveryWarehouse() {
    return useQuery({ queryKey: warehouseKeys.everyStatus, queryFn: ({ signal }) => warehousesApi.everyStatus(signal) })
}

// 창고 관리 목록(WH-01): 조건을 바꾸는 동안 이전 목록을 그대로 보여 줌(다른 목록과 같음)
export function useWarehouses(params: WarehouseListParams) {
    return useQuery({
        queryKey: warehouseKeys.list(params),
        queryFn: ({ signal }) => warehousesApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 숫자 상자 하나(WH-01): 그 조건의 목록을 크기 10으로 한 번 받아 totalCount만 씀(화면 명세 WH-01 '숫자 상자용 창고 목록 ×3')
export function useWarehouseCount(condition: { type?: WarehouseType; status: WarehouseStatusFilter }) {
    const params: WarehouseListParams = { page: 1, size: 10, ...condition }
    return useQuery({
        queryKey: warehouseKeys.list(params),
        queryFn: ({ signal }) => warehousesApi.list(params, signal),
        select: (data) => data.totalCount,
    })
}

// 담당 본사 창고 후보(WH-01 모달): 활성 본사 창고. 시드 5곳이라 한 페이지(최대 50)로 충분하다고 봄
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

// 창고 상세(WH-01 수정 모달). 모달을 열 때마다 서버 값을 다시 받음(staleTime 0): 옛 version으로 채우면 저장이 409가 됨.
// 닫혀 있으면(코드 없음) 부르지 않음
export function useWarehouse(code: string | null) {
    const queryClient = useQueryClient()
    return useQuery({
        queryKey: warehouseKeys.detail(code ?? ''),
        queryFn: ({ signal }) =>
            warehousesApi.detail(code ?? '', signal).catch((error: unknown) => {
                // 404: 목록에 있던 창고가 없어짐. 목록을 새로 받음(저장 404와 같음)
                if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: warehouseKeys.lists })
                throw error
            }),
        enabled: code !== null,
        staleTime: 0,
    })
}

// 창고를 바꾸면 다시 받을 것: 창고 키 전체(관리 목록, 숫자 상자, 선택지, IV-03 필터용 전체 목록)와 소속 목록(지점 소속의 이름과
// 활성이 창고 마스터에서 옴, D-02). 수정은 이름이 바뀔 수 있어 재고 키도(재고 목록, 상세, 이동 이력이 창고 이름을 보여 줌)
function useRefreshWarehouses(alsoInvalidate: readonly QueryKey[] = []) {
    const queryClient = useQueryClient()
    return () =>
        Promise.all([warehouseKeys.all, tenancyKeys.all, ...alsoInvalidate].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

// 등록, 수정 공통: 다시 보내지 않음(queryClient 기본값). 성공이면 다시 받을 때까지 기다림(모달은 그동안 '저장 중…', 닫힐 때 목록이
// 바뀌어 있음). 기다림은 3초까지만(refreshWait, 사용자 화면 PR #105와 같음): 다시 받는 중에 연결이 끊기면 연결될 때까지 모달이 잠겨서.
// networkMode 'always': 오프라인에서 누르면 미루지 않고 바로 실패(상태 0, 결과 모름 안내). 기본값('online')은 연결될 때까지 미뤄
// 그동안 모달이 '저장 중…'으로 잠기고, 그사이 화면을 떠나면 결과를 알릴 곳 없이 저장됨(PR #105 리뷰와 같은 이유).
// 실패는 결과를 모를 때(응답 없음, 503), 창고가 없어졌을 때(404), version 충돌(409)만 다시 받고 기다리지 않음
// (연결이 끊겼으면 다시 받기가 멈춰 모달이 '저장 중…'에 머묾, PR #96 리뷰). 400은 서버가 받지 않았다고 확정한 답이라 다시 받지 않음
function useWarehouseSave<V, R>(request: (variables: V) => Promise<R>, alsoInvalidate: readonly QueryKey[] = []) {
    const refresh = useRefreshWarehouses(alsoInvalidate)
    return useMutation({
        mutationFn: request,
        networkMode: 'always',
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

// 활성 변경(WH-API-05): 성공이든 실패든 다시 받음(처리 요청 공통 규칙 12/2). 성공은 3초까지 기다리고(확인 모달은 그동안 '처리 중…'),
// 실패는 기다리지 않음(공급사 활성 변경과 같은 이유). 오프라인이면 바로 실패(등록, 수정과 같은 이유)
export function useSetWarehouseActive() {
    const refresh = useRefreshWarehouses()
    return useMutation({
        mutationFn: warehousesApi.setActive,
        networkMode: 'always',
        onSuccess: () => waitForRefresh(refresh()),
        onError: () => void refresh(),
    })
}
