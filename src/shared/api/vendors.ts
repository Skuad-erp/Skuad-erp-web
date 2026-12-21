// 공급사: 활성 선택지(PO-01 필터, PO-02)와 관리(PO-04, PO-05)
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiError, http, isOutcomeUnknown, type PageData } from './http'
import { purchaseOrderKeys } from './purchaseOrders'
import { waitForRefresh } from './refreshWait'

// 서버 VendorOptionResponse
export type VendorOption = {
    vendorCode: string // VD-001
    name: string // 모비스코리아
}

// 목록 한 행(VendorListItemResponse). 담당자, 전화번호, 주소는 12/21부터 목록에도 옴(상세와 같은 이름, 비면 null)
export type VendorRow = {
    vendorCode: string
    name: string
    active: boolean // 비활성도 목록에 옴(관리 목록. 활성만 주는 선택지와 다름)
    contactPerson: string | null
    phone: string | null
    address: string | null
}

// 상세(VendorDetailResponse): 수정 모달을 채움. 선택 칸은 비어 있으면 null
export type VendorDetail = {
    vendorCode: string
    name: string
    contactPerson: string | null
    phone: string | null
    address: string | null
    active: boolean
}

// 등록과 수정 본문. 수정은 전체 교체라 다섯 칸을 늘 보냄(빼면 서버가 null로 지움)
export type VendorBody = {
    vendorCode: string
    name: string
    contactPerson: string | null
    phone: string | null
    address: string | null
}

// 등록 응답(VendorCreateResponse). 새 공급사는 늘 활성
export type CreatedVendor = {
    vendorCode: string
    name: string
    active: boolean
}

// 활성 변경: 요청 재료와 응답(VendorActivationResponse)이 같은 꼴
export type VendorActivation = {
    vendorCode: string
    active: boolean // 바꿀 값(뒤집기가 아님)
}

// 목록: 검색, 필터, 정렬 없이 코드 오름차순 고정. size는 10, 20, 50만
export type VendorListParams = {
    page: number
    size: number
}

// 공급사를 바꾸면 목록과 선택지를 함께 무효화하므로 all을 둠
export const vendorKeys = {
    all: ['vendors'] as const,
    activeOptions: ['vendors', 'activeOptions'] as const,
    lists: ['vendors', 'list'] as const,
    list: (params: VendorListParams) => ['vendors', 'list', params] as const,
    detail: (vendorCode: string) => ['vendors', 'detail', vendorCode] as const,
}

// 코드에 '/', '?'가 섞일 수 있어 경로에 넣을 때 인코딩
const vendorPath = (vendorCode: string) => `/api/vendors/${encodeURIComponent(vendorCode)}`

export const vendorsApi = {
    // 활성 공급사만, 페이지 없는 배열
    activeOptions: (signal?: AbortSignal) =>
        http.get<VendorOption[]>('/api/vendors/active-options', { signal }).then((res) => res.data),
    list: (params: VendorListParams, signal?: AbortSignal) =>
        http.get<PageData<VendorRow>>('/api/vendors', { params, signal }).then((res) => res.data),
    detail: (vendorCode: string, signal?: AbortSignal) => http.get<VendorDetail>(vendorPath(vendorCode), { signal }).then((res) => res.data),
    create: (body: VendorBody) => http.post<CreatedVendor>('/api/vendors', body).then((res) => res.data),
    // URL은 수정 전 코드, 본문 vendorCode는 저장할 코드
    update: ({ vendorCode, body }: { vendorCode: string; body: VendorBody }) =>
        http.patch<VendorDetail>(vendorPath(vendorCode), body).then((res) => res.data),
    setActive: ({ vendorCode, active }: VendorActivation) =>
        http.patch<VendorActivation>(`${vendorPath(vendorCode)}/activation`, { active }).then((res) => res.data),
}

export function useActiveVendorOptions() {
    return useQuery({ queryKey: vendorKeys.activeOptions, queryFn: ({ signal }) => vendorsApi.activeOptions(signal) })
}

// 페이지를 바꾸는 동안 이전 페이지를 보여 줌
export function useVendors(params: VendorListParams) {
    return useQuery({
        queryKey: vendorKeys.list(params),
        queryFn: ({ signal }) => vendorsApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 공급사 상세. 열 때마다 새로 받음(staleTime 0): version 없는 전체 교체라 옛 값으로 저장하면 남이 바꾼 칸을 되돌림
export function useVendor(vendorCode: string | null) {
    const queryClient = useQueryClient()
    return useQuery({
        queryKey: vendorKeys.detail(vendorCode ?? ''),
        queryFn: ({ signal }) =>
            vendorsApi.detail(vendorCode ?? '', signal).catch((error: unknown) => {
                // 404면 그사이 코드가 바뀐 것이라 목록을 새로 받음
                if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: vendorKeys.lists })
                throw error
            }),
        enabled: vendorCode !== null,
        staleTime: 0,
    })
}

// 등록, 수정 공통. 성공이면 목록과 선택지 다시 받기를 3초까지 기다림. 실패는 결과 모름, 404만 성공과 같은 범위를 다시 받음.
// 상세는 무효화하지 않음: 열린 모달이 수정 전 코드로 다시 불러 404가 남
function useVendorSave<V, R>(request: (variables: V) => Promise<R>, alsoInvalidate: readonly QueryKey[] = []) {
    const queryClient = useQueryClient()
    const refreshAffected = () =>
        Promise.all(
            [vendorKeys.lists, vendorKeys.activeOptions, ...alsoInvalidate].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        )
    return useMutation({
        mutationFn: request,
        onSuccess: () => waitForRefresh(refreshAffected()),
        onError: (error) => {
            if (isOutcomeUnknown(error) || (error instanceof ApiError && error.status === 404)) void refreshAffected()
        },
    })
}

export function useCreateVendor() {
    return useVendorSave(vendorsApi.create)
}

// 수정은 구매 주문 캐시도 무효화: 코드를 바꾸면 이미 만든 PO에도 새 코드로 보임
export function useUpdateVendor() {
    return useVendorSave(vendorsApi.update, [purchaseOrderKeys.all])
}

// 활성 변경: 성공이든 실패든 공급사 캐시 전체를 다시 받음. 성공만 3초까지 기다림
// (연결이 끊겨 실패했으면 다시 받기가 멈춰 모달이 '처리 중…'에 머물러서)
export function useSetVendorActive() {
    const queryClient = useQueryClient()
    const refreshAll = () => queryClient.invalidateQueries({ queryKey: vendorKeys.all })
    return useMutation({
        mutationFn: vendorsApi.setActive,
        onSuccess: () => waitForRefresh(refreshAll()),
        onError: () => void refreshAll(),
    })
}
