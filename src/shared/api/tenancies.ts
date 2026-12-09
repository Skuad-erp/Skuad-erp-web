// 소속 목록(TN-API-01 · FR-TN-01) — 소속 코드(HQ · WH-BR-001)를 이름으로 바꿔 보여 줄 때 씀
import { useQuery } from '@tanstack/react-query'
import { http } from './http'

// 상세 명세 대기 — 가정: 필드 이름. FR-TN-01은 '유형 · 코드 · 이름 · 활성 여부'까지만 정함 → User/Auth와 같은 이름을 씀
export type Tenancy = {
    tenancyType: 'HQ' | 'BRANCH'
    tenancyCode: string // 본사 HQ, 지점은 지점 창고 코드
    name: string // 본사 '본사', 지점은 창고명(예: 서울 강남지점)
    active: boolean
}

// 비활성 포함은 이름 바꾸기용(폐점 지점 소속 사용자 — MY-01 · US-01), 활성만은 고르기용(US-02 소속 칸)
type TenancyListParams = { includeInactive: boolean }

export const tenancyKeys = {
    list: (params: TenancyListParams) => ['tenancies', 'list', params] as const,
}

export const tenanciesApi = {
    // 페이지 없이 전체 배열(FR-TN-01). 상세 명세 대기 — 가정: 파라미터 이름 includeInactive, 활성만이면 빼고 보냄
    list: ({ includeInactive }: TenancyListParams, signal?: AbortSignal) =>
        http
            .get<Tenancy[]>('/api/tenancies', { params: includeInactive ? { includeInactive: true } : undefined, signal })
            .then((res) => res.data),
}

// 403이어도 화면 전체를 CM-01로 바꾸지 않음(app/queryClient 기본값 throwOnError를 끔) — 소속 목록은 코드를 이름으로
// 바꾸는 보조 조회라, 처음 불러오기가 실패하면 그 칸만 "—"(화면 명세 MY-01 '소속 목록만 실패: 소속 칸만 —', PR #12 리뷰).
// 다시 불러오기(창 포커스 등)가 실패하면 이전 data가 남아 보던 이름을 그대로 둠 — 쓰는 화면이 data를 먼저 보는 규칙(MY-01 12/7)
export function useTenancies(params: TenancyListParams) {
    return useQuery({
        queryKey: tenancyKeys.list(params),
        queryFn: ({ signal }) => tenanciesApi.list(params, signal),
        throwOnError: false,
    })
}

// 소속 코드 → 이름. 폐점 지점 소속일 수 있어 비활성 포함으로 부름(화면 명세 MY-01).
// 불러오는 중이면 빈칸, 소속 목록 처음 불러오기가 실패하면 "—"(화면의 다른 내용까지 실패로 보이지 않게).
// 다시 불러오기가 실패하면 보던 이름 유지 — '데이터 → 오류 → 로딩' 순서(PR #12 리뷰 2차).
// MY-01에만 있던 것을 SO-05(요청 지점 · 받는 창고)도 쓰게 되어 여기로 옮김(pages끼리는 import할 수 없음)
export function useTenancyName(tenancyCode: string) {
    const { data, isPending } = useTenancies({ includeInactive: true })
    return data?.find((t) => t.tenancyCode === tenancyCode)?.name ?? (isPending ? '' : '—')
}
