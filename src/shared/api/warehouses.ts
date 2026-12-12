// 창고 — 재고 조회용 선택 목록(WH-API-06)과 창고 목록(WH-API-02). 창고 관리(WH-01)의 검색, 정렬, 등록, 수정은 그 화면을 만들 때 여기에 더함
import { useQuery } from '@tanstack/react-query'
import { http, type PageData } from './http'

// 상세 명세 대기 — 가정: 필드 이름. 메인 API 명세는 '활성 창고 코드 · 이름 목록'까지만 정함 → 소속(Tenancy)과 같은 모양
export type WarehouseOption = {
    warehouseCode: string // WH-HQ-001 · WH-BR-001
    name: string // 서울 창고 · 서울 강남지점
}

// 창고 목록 한 행(FR-WH-02). 지금은 IV-03 창고 필터가 쓰는 칸만. 담당 창고, 주소는 WH-01을 만들 때 더함.
// 상세 명세 대기 — 가정: 필드 이름(선택 목록과 같은 warehouseCode, name)
export type WarehouseRow = {
    warehouseCode: string
    name: string
    type: 'HQ' | 'BRANCH'
    active: boolean // 비활성이면 필터 줄 이름 뒤 "(비활성)"
}

// 상태는 빼면 전체(부품 목록 items.ts, User/Auth 상세 명세 사용자 목록과 같은 규칙, ALL 값 금지). 상세 명세 대기 — 가정: 파라미터 이름
export type WarehouseListParams = {
    page: number
    size: number
    status?: 'ACTIVE' | 'INACTIVE'
}

// 창고 목록의 페이지 크기 최대값(WH-API-02, handoff 6장)
const WAREHOUSE_MAX_PAGE_SIZE = 50

export const warehouseKeys = {
    options: ['warehouses', 'options'] as const,
    everyStatus: ['warehouses', 'every-status'] as const,
}

export const warehousesApi = {
    // 활성 창고만, 지점 사용자는 자기 지점 창고만(서버가 거름). 페이지 없이 배열(상세 명세 대기 — 가정)
    options: (signal?: AbortSignal) => http.get<WarehouseOption[]>('/api/warehouses/options', { signal }).then((res) => res.data),
    list: (params: WarehouseListParams, signal?: AbortSignal) =>
        http.get<PageData<WarehouseRow>>('/api/warehouses', { params, signal }).then((res) => res.data),
    // 비활성까지 모든 창고(상태를 빼고, 모든 페이지를 합침). 페이지 크기가 최대 50이라 첫 페이지의 totalPages를 보고
    // 나머지 페이지를 한꺼번에 부름(시드 85곳이면 두 번). 페이지 사이에 창고가 추가되면 한 줄이 두 페이지에 걸쳐 올 수 있어 코드로 한 번만 남김
    everyStatus: async (signal?: AbortSignal) => {
        const size = WAREHOUSE_MAX_PAGE_SIZE
        const first = await warehousesApi.list({ page: 1, size }, signal)
        const rest = await Promise.all(
            Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, i) => warehousesApi.list({ page: i + 2, size }, signal)),
        )
        const rows = [first, ...rest].flatMap((p) => p.items)
        return [...new Map(rows.map((w) => [w.warehouseCode, w])).values()]
    },
}

// 창고 이름이 바뀔 일이 드물어 30초보다 길게 둬도 되지만, 기본값(staleTime 30초)과 다르게 둘 근거가 없어 그대로
export function useWarehouseOptions() {
    return useQuery({ queryKey: warehouseKeys.options, queryFn: ({ signal }) => warehousesApi.options(signal) })
}

// 비활성까지 모든 창고 — IV-03 창고 필터(FR-MV-03 '비활성 창고 포함', handoff 5장 12/2). 선택 목록(options)은 활성만이라 못 씀
export function useEveryWarehouse() {
    return useQuery({ queryKey: warehouseKeys.everyStatus, queryFn: ({ signal }) => warehousesApi.everyStatus(signal) })
}
