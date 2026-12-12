// 공급사(Procurement). 활성 선택지(VD-06)는 PO-01 공급사 필터와 PO-02 공급사 칸이, 관리(목록, 상세, 등록, 수정, 활성 변경,
// VD-01~05)는 PO-04, PO-05가 씀. 칸 이름과 꼴은 서버 코드(Procurement main cc5e74a, 설계 docs/designs/po-vendors.md 1장)
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiError, http, type PageData } from './http'
import { purchaseOrderKeys } from './purchaseOrders'

// 서버 VendorOptionResponse
export type VendorOption = {
    vendorCode: string // VD-001
    name: string // 모비스코리아
}

// 목록 한 행(VendorListItemResponse). 담당자, 전화번호, 주소는 목록 응답에 없어 수정 모달이 상세로 받음(#95 결정 A)
export type VendorRow = {
    vendorCode: string
    name: string
    active: boolean // 비활성도 목록에 옴(관리 목록. 활성만 주는 선택지와 다름)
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

// 등록과 수정 본문(VendorCreateRequest, VendorUpdateRequest, 두 꼴이 같음). 수정은 전체 교체라 다섯 칸을 늘 보냄
// (빼면 서버가 그 칸을 null로 지움). 활성 여부는 여기서 못 바꿈(활성 변경 API로만)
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
    active: boolean // 바꿀 값(뒤집기가 아님, 설계 문서 5장 12/3)
}

// 목록: 검색, 필터, 정렬 파라미터가 없고 서버가 코드 오름차순으로 고정. page는 1부터, size는 10, 20, 50만(VendorListRequest)
export type VendorListParams = {
    page: number
    size: number
}

// 쿼리 키: [도메인, 종류, 조건]. 공급사를 바꾸면 목록과 선택지(PO-01, PO-02)를 함께 무효화하므로 all을 둠(handoff 5장 12/3)
export const vendorKeys = {
    all: ['vendors'] as const,
    activeOptions: ['vendors', 'activeOptions'] as const,
    lists: ['vendors', 'list'] as const,
    list: (params: VendorListParams) => ['vendors', 'list', params] as const,
    detail: (vendorCode: string) => ['vendors', 'detail', vendorCode] as const,
}

// 코드를 경로에 그대로 넣으므로 인코딩(서버에 코드 형식 규칙이 없어 '/', '?'가 섞일 수 있음. 구매 주문 번호와 같은 이유)
const vendorPath = (vendorCode: string) => `/api/vendors/${encodeURIComponent(vendorCode)}`

export const vendorsApi = {
    // 활성 공급사만, 페이지 없는 배열
    activeOptions: (signal?: AbortSignal) =>
        http.get<VendorOption[]>('/api/vendors/active-options', { signal }).then((res) => res.data),
    list: (params: VendorListParams, signal?: AbortSignal) =>
        http.get<PageData<VendorRow>>('/api/vendors', { params, signal }).then((res) => res.data),
    detail: (vendorCode: string, signal?: AbortSignal) => http.get<VendorDetail>(vendorPath(vendorCode), { signal }).then((res) => res.data),
    create: (body: VendorBody) => http.post<CreatedVendor>('/api/vendors', body).then((res) => res.data),
    // URL은 수정 전 코드, 본문 vendorCode는 저장할 코드(코드 칸을 고쳐도 URL이 따라 바뀌지 않게, 설계 문서 5장 12/3)
    update: ({ vendorCode, body }: { vendorCode: string; body: VendorBody }) =>
        http.patch<VendorDetail>(vendorPath(vendorCode), body).then((res) => res.data),
    setActive: ({ vendorCode, active }: VendorActivation) =>
        http.patch<VendorActivation>(`${vendorPath(vendorCode)}/activation`, { active }).then((res) => res.data),
}

// 응답 없음(http.ts가 status 0)과 503: 서버가 받았는지 모름
const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

// 기본값(staleTime 30초) 그대로: 창고 선택지(useWarehouseOptions)와 같은 이유로 다르게 둘 근거가 없음
export function useActiveVendorOptions() {
    return useQuery({ queryKey: vendorKeys.activeOptions, queryFn: ({ signal }) => vendorsApi.activeOptions(signal) })
}

// 공급사 목록(PO-04): 페이지를 바꾸는 동안 이전 페이지를 그대로 보여 줌(다른 목록과 같음)
export function useVendors(params: VendorListParams) {
    return useQuery({
        queryKey: vendorKeys.list(params),
        queryFn: ({ signal }) => vendorsApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 공급사 상세(PO-05 수정 모달). 모달을 열 때마다 서버 값을 다시 받음(staleTime 0, 모달은 다시 받는 중이 끝난 값으로만 양식을 채움):
// 수정은 version 없는 전체 교체라 캐시의 옛 값으로 채워 저장하면 그사이 다른 사람이 바꾼 칸을 되돌림. 닫혀 있으면(코드 없음) 부르지 않음
export function useVendor(vendorCode: string | null) {
    const queryClient = useQueryClient()
    return useQuery({
        queryKey: vendorKeys.detail(vendorCode ?? ''),
        queryFn: ({ signal }) =>
            vendorsApi.detail(vendorCode ?? '', signal).catch((error: unknown) => {
                // 404: 그사이 다른 사람이 코드를 바꿈. 목록의 옛 코드 줄을 새로 받음(저장 404와 같음)
                if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: vendorKeys.lists })
                throw error
            }),
        enabled: vendorCode !== null,
        staleTime: 0,
    })
}

// 등록, 수정 공통: 다시 보내지 않음(queryClient 기본값).
// 성공이면 목록과 활성 선택지를 무효화하고 다시 받을 때까지 기다림(모달은 그동안 '저장 중…', 닫힐 때 목록이 바뀌어 있음).
// 상세는 무효화하지 않음: 열린 수정 모달의 상세 쿼리가 수정 전 코드로 다시 불려 코드를 바꿨으면 404가 남. 상세는 모달을 열 때마다
// 새로 받으므로(useVendor) 남은 캐시를 쓰지 않음.
// 실패면 결과를 모를 때(응답 없음, 503)와 그 공급사가 없어졌을 때(404)만 성공과 같은 범위를 다시 받음: 결과를 모르면 서버엔 반영됐을 수
// 있어 목록만 받으면 활성 선택지(PO-01, PO-02)와 구매 주문 캐시가 옛 값으로 남음(PR #96 리뷰). 404는 그사이 다른 사람이 코드를 바꾼
// 것이라 같이 받음. 코드 중복 409와 400은 서버가 받지 않았다고 확정한 답이라 다시 받지 않음(입력값을 둔 채 칸 아래 문구, 12/3)
function useVendorSave<V, R>(request: (variables: V) => Promise<R>, alsoInvalidate: readonly QueryKey[] = []) {
    const queryClient = useQueryClient()
    const refreshAffected = () =>
        Promise.all(
            [vendorKeys.lists, vendorKeys.activeOptions, ...alsoInvalidate].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        )
    return useMutation({
        mutationFn: request,
        onSuccess: refreshAffected,
        onError: (error) => {
            if (isOutcomeUnknown(error) || (error instanceof ApiError && error.status === 404)) void refreshAffected()
        },
    })
}

export function useCreateVendor() {
    return useVendorSave(vendorsApi.create)
}

// 수정은 구매 주문 캐시도 무효화: 서버가 PO와 공급사를 id로 이어, 코드를 바꾸면 이미 만든 PO의 목록과 상세에도 새 코드로 보임
// (이름은 주문 때 값이 남음, 설계 docs/designs/po-vendors.md 1장)
export function useUpdateVendor() {
    return useVendorSave(vendorsApi.update, [purchaseOrderKeys.all])
}

// 활성 변경(VD-05): 성공이든 실패든 공급사 캐시 전체(목록, 활성 선택지)를 다시 받음. 실패도 오류 코드와 상관없이(처리 요청 공통 규칙 12/2),
// 결과를 모를 때 서버엔 반영됐을 수 있어 선택지도 같이(PR #96 리뷰).
// 성공은 다시 받을 때까지 기다리고(확인 모달은 그동안 '처리 중…'), 실패는 기다리지 않음: 연결이 끊겨 실패했으면 다시 받기가 연결이
// 돌아올 때까지 멈춰(paused) 모달이 '처리 중…'에 머묾
export function useSetVendorActive() {
    const queryClient = useQueryClient()
    const refreshAll = () => queryClient.invalidateQueries({ queryKey: vendorKeys.all })
    return useMutation({
        mutationFn: vendorsApi.setActive,
        onSuccess: refreshAll,
        onError: () => void refreshAll(),
    })
}
