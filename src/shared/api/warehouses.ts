// 창고 — 지금은 재고 조회용 선택 목록(WH-API-06)만. 창고 관리(WH-01)는 그 화면을 만들 때 여기에 더함
import { useQuery } from '@tanstack/react-query'
import { http } from './http'

// 상세 명세 대기 — 가정: 필드 이름. 메인 API 명세는 '활성 창고 코드 · 이름 목록'까지만 정함 → 소속(Tenancy)과 같은 모양
export type WarehouseOption = {
    warehouseCode: string // WH-HQ-001 · WH-BR-001
    name: string // 서울 창고 · 서울 강남지점
}

export const warehouseKeys = {
    options: ['warehouses', 'options'] as const,
}

export const warehousesApi = {
    // 활성 창고만, 지점 사용자는 자기 지점 창고만(서버가 거름). 페이지 없이 배열(상세 명세 대기 — 가정)
    options: (signal?: AbortSignal) => http.get<WarehouseOption[]>('/api/warehouses/options', { signal }).then((res) => res.data),
}

// 창고 이름이 바뀔 일이 드물어 30초보다 길게 둬도 되지만, 기본값(staleTime 30초)과 다르게 둘 근거가 없어 그대로
export function useWarehouseOptions() {
    return useQuery({ queryKey: warehouseKeys.options, queryFn: ({ signal }) => warehousesApi.options(signal) })
}
