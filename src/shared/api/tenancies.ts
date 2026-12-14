// 소속 목록(TN-API-01 · FR-TN-01) — 소속 코드(HQ · WH-BR-001)를 이름으로 바꿔 보여 줄 때 씀
import { useQuery } from '@tanstack/react-query'
import { http } from './http'

// 12/12 백엔드 확정(이슈 #87): 항목은 code, type, name, active. 사용자 정보의 tenancyCode 값과 이 code를 비교해 이름을 찾음.
// 줄인 이름(칩용 '강남지점')은 주지 않음
export type Tenancy = {
    type: 'HQ' | 'BRANCH'
    code: string // 본사 HQ, 지점은 지점 창고 코드. 본사 창고(WH-HQ-*)는 소속이 아니라 목록에 없음
    name: string // 본사 '본사', 지점은 창고명(예: 서울 강남지점)
    active: boolean
}

// 응답 data: 팀 목록 규칙의 { items, totalCount }, 페이지 없음(건수가 적어 한 번에 다 줌). 정렬은 HQ 먼저, 지점은 코드 오름차순
type TenancyListResponse = { items: Tenancy[]; totalCount: number }

// 비활성 포함은 이름 바꾸기용(폐점 지점 소속 사용자 — MY-01 · US-01), 활성만은 고르기용(US-02 소속 칸)
type TenancyListParams = { includeInactive: boolean }

// all: 창고를 바꾸면(WH-01) 지점 소속의 이름과 활성이 바뀌어 두 목록(비활성 포함, 활성만)을 함께 무효화
export const tenancyKeys = {
    all: ['tenancies'] as const,
    list: (params: TenancyListParams) => ['tenancies', 'list', params] as const,
}

export const tenanciesApi = {
    // 비활성 포함은 includeInactive=true, 활성만이면 빼고 보냄(서버 기본값이 활성만). 화면은 items만 씀(totalCount는 쓰는 곳 없음)
    list: ({ includeInactive }: TenancyListParams, signal?: AbortSignal) =>
        http
            .get<TenancyListResponse>('/api/tenancies', { params: includeInactive ? { includeInactive: true } : undefined, signal })
            .then((res) => res.data.items),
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
    return data?.find((t) => t.code === tenancyCode)?.name ?? (isPending ? '' : '—')
}
