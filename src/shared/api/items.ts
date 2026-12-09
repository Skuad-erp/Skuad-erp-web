// 부품 — 지금은 부품 선택용 검색(FR-IT-10: SO-05 · PO-02 · IV-02의 부품 고르기는 부품 목록 IT-API-02를 활성 필터로)만.
// 부품 관리(IM-01 · IM-02)는 그 화면을 만들 때 여기에 더함.
// Item 상세 API 명세가 아직 없어 파라미터 · 필드 이름은 메인 API 명세 · 백엔드 요구사항(FR-IT-03)의 항목에 이름만 붙인 가정
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { http, type PageData } from './http'

// 부품 목록 한 행(FR-IT-03). 상세 명세 대기 — 가정: 필드 이름(기본 안전재고는 내부 API 명세의 defaultSafetyStock).
// 단가 · 등록 · 수정 일시도 응답에 오지만 쓰는 화면(IM-01)이 아직 없어 적지 않음
export type ItemRow = {
    sku: string
    name: string
    category: string
    unit: string // EA · SET · L · BOX(D-06)
    defaultSafetyStock: number
    active: boolean
}

// 빈 값은 보내지 않음(axios가 undefined를 뺌). 상세 명세 대기 — 가정: User/Auth 상세 명세의 목록 파라미터와 같은 이름
export type ItemListParams = {
    page: number
    size: number
    keyword?: string // 부품명 · SKU 부분 일치
    status?: 'ACTIVE' | 'INACTIVE' // 빼면 전체(FR-IT-03 '활성 · 비활성 · 전체')
}

// 부품 선택 검색에 한 번에 보여 줄 수 — Figma는 '검색 결과 N건'만 정해서, 목록 공통 페이지 크기 중 가장 작은 값(handoff 5장 SO-05 ⑨)
const ITEM_SEARCH_SIZE = 10

export const itemKeys = {
    all: ['items'] as const,
    list: (params: ItemListParams) => ['items', 'list', params] as const,
}

export const itemsApi = {
    list: (params: ItemListParams, signal?: AbortSignal) =>
        http.get<PageData<ItemRow>>('/api/items', { params, signal }).then((res) => res.data),
}

// 부품 선택 검색 — 활성 부품만, 부품명 오름차순(서버 기본 정렬) 첫 10건. 빈 검색어는 조건 없이(앞 10건).
// 디바운스는 부르는 쪽에서(입력 글자마다 부르지 않게). 검색어를 바꾸는 동안 이전 결과를 보여 줌(목록이 비었다 차지 않게).
// 403이어도 화면 전체를 CM-01로 바꾸지 않음(app/queryClient 기본값 throwOnError를 끔): 쓰는 곳이 등록 양식(SO-05 · PO-02 ·
// IV-02)의 품목 줄이라, 던지면 입력하던 양식이 통째로 사라짐 — 검색 상자 안에 조회 실패로 보임(소속 목록 · 단건 재고와 같은 기준).
// 정지 · 비밀번호 변경 필요 403은 http 인터셉터가 세션을 끝내거나 화면을 옮김
export function useItemSearch(keyword: string, enabled = true) {
    const params: ItemListParams = { page: 1, size: ITEM_SEARCH_SIZE, keyword: keyword.trim() || undefined, status: 'ACTIVE' }
    return useQuery({
        queryKey: itemKeys.list(params),
        queryFn: ({ signal }) => itemsApi.list(params, signal),
        // 검색어를 바꾸는 동안은 이전 검색어의 목록을 보임(keepPreviousData) — 단, 이전 조회가 실패한 상태면 보이지 않음.
        // 실패(일반 403 등)로 숨긴 목록이 다른 검색어의 임시 목록으로 되살아나 마우스로 골라지던 것을 막음(PR #42 리뷰 3차)
        placeholderData: (previousData, previousQuery) => (previousQuery?.state.status === 'error' ? undefined : keepPreviousData(previousData)),
        enabled,
        throwOnError: false,
    })
}
