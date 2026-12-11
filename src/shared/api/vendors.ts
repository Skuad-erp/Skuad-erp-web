// 공급사(Procurement): 지금은 활성 공급사 선택지(VD-06)만. PO-01 공급사 필터와 PO-02 공급사 칸이 씀.
// 공급사 관리(PO-04, PO-05)는 그 화면을 만들 때 여기에 더함
import { useQuery } from '@tanstack/react-query'
import { http } from './http'

// 서버 VendorOptionResponse(Procurement main d9a9c29)
export type VendorOption = {
    vendorCode: string // VD-001
    name: string // 모비스코리아
}

// 공급사 관리(VD-05 활성 변경, PO-05 수정)가 선택지도 무효화하므로 all을 둠(handoff 5장 12/3)
export const vendorKeys = {
    all: ['vendors'] as const,
    activeOptions: ['vendors', 'activeOptions'] as const,
}

export const vendorsApi = {
    // 활성 공급사만, 페이지 없는 배열
    activeOptions: (signal?: AbortSignal) =>
        http.get<VendorOption[]>('/api/vendors/active-options', { signal }).then((res) => res.data),
}

// 기본값(staleTime 30초) 그대로: 창고 선택지(useWarehouseOptions)와 같은 이유로 다르게 둘 근거가 없음
export function useActiveVendorOptions() {
    return useQuery({ queryKey: vendorKeys.activeOptions, queryFn: ({ signal }) => vendorsApi.activeOptions(signal) })
}
