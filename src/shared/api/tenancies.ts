// 소속 목록: 소속 코드(HQ, WH-BR-001)를 이름으로 바꿔 보여 줄 때 씀
import { useQuery } from '@tanstack/react-query'
import { http } from './http'

// 사용자 정보의 tenancyCode를 이 code와 견줘 이름을 찾음
export type Tenancy = {
    type: 'HQ' | 'BRANCH'
    code: string // 본사 HQ, 지점은 지점 창고 코드. 본사 창고(WH-HQ-*)는 소속이 아니라 목록에 없음
    name: string // 본사 '본사', 지점은 창고명(예: 서울 강남지점)
    active: boolean
}

// 페이지 없이 한 번에 다 줌. 정렬은 HQ 먼저, 지점은 코드 오름차순
type TenancyListResponse = { items: Tenancy[]; totalCount: number }

// 비활성 포함은 이름 바꾸기용(폐점 지점 소속 사용자), 활성만은 고르기용
type TenancyListParams = { includeInactive: boolean }

// 창고를 바꾸면 지점 소속 이름과 활성이 바뀌어 all로 함께 무효화
export const tenancyKeys = {
    all: ['tenancies'] as const,
    list: (params: TenancyListParams) => ['tenancies', 'list', params] as const,
}

export const tenanciesApi = {
    // 활성만이면 파라미터를 뺌(서버 기본값이 활성만)
    list: ({ includeInactive }: TenancyListParams, signal?: AbortSignal) =>
        http
            .get<TenancyListResponse>('/api/tenancies', { params: includeInactive ? { includeInactive: true } : undefined, signal })
            .then((res) => res.data.items),
}

// 보조 조회라 403이어도 화면 전체를 CM-01로 바꾸지 않음(throwOnError 끔). 실패하면 그 칸만 실패로 보임
export function useTenancies(params: TenancyListParams) {
    return useQuery({
        queryKey: tenancyKeys.list(params),
        queryFn: ({ signal }) => tenanciesApi.list(params, signal),
        throwOnError: false,
    })
}

// 소속 코드 → 이름. 폐점 지점일 수 있어 비활성 포함으로 부름. 다시 불러오기가 실패해도 보던 이름은 유지
export function useTenancyName(tenancyCode: string) {
    const { data, isPending } = useTenancies({ includeInactive: true })
    return data?.find((t) => t.code === tenancyCode)?.name ?? (isPending ? '' : '—')
}
