// 목록 조건(검색 · 필터 · 정렬 · 페이지) ↔ URL 쿼리
// 새로고침 · 뒤로 가기 · 상세 다녀오기에도 조건이 남고, 쿼리 키에 그대로 넣음(설계 6장)
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

// 정렬 방향 — 서버 값 그대로(소문자, 백엔드 요구사항 2.4 '모든 목록 sort=정렬값&direction=asc|desc')
export type SortDirection = 'asc' | 'desc'

// 필터 하나 — 'text'는 자유 입력(검색어 · 코드), 배열은 그 값만 받음(그 밖은 '전체'),
// 'multi'는 값 여러 개(창고 다중 선택 — 후보가 API에서 와서 미리 적을 수 없음). 주소는 같은 이름 되풀이(?wh=A&wh=B)
type FilterSpec = Record<string, 'text' | 'multi' | readonly string[]>
type FilterValues<F extends FilterSpec> = {
    [K in keyof F]?: F[K] extends readonly (infer V extends string)[] ? V : F[K] extends 'multi' ? string[] : string
}

export type ListConfig<F extends FilterSpec, S extends string> = {
    filters: F
    sortFields: readonly S[]
    defaultSort: { sort: S; direction: SortDirection }
    sizes?: readonly number[] // 페이지당 허용값 — API가 받는 값만(User/Auth 10 · 20 · 50)
    defaultSize?: number
}

// DataTable · Pagination이 쓰는 부분 — 화면마다 다른 필터 이름과 상관없음
export type ListControls<S extends string = string> = {
    params: { page: number; size: number; sort: S; direction: SortDirection }
    sizes: readonly number[]
    hasFilters: boolean
    setPage: (page: number, options?: { replace?: boolean }) => void
    setSize: (size: number) => void
    toggleSort: (field: S) => void
    resetFilters: (options?: { sort?: boolean }) => void
}

const DEFAULT_SIZES: readonly number[] = [10, 20, 50]
const DIRECTIONS: readonly SortDirection[] = ['asc', 'desc']

type Patch = Record<string, string | number | string[] | undefined>

// config는 화면 파일 맨 위 상수(as const)로 넘김 — 렌더마다 새 객체면 params도 매번 새로 만들어짐
export function useListParams<F extends FilterSpec, S extends string>(config: ListConfig<F, S>) {
    const { filters: spec, sortFields, defaultSort, sizes = DEFAULT_SIZES } = config
    // 기본 크기는 허용값 안에서만 — 정한 값 → 20 → 첫 허용값 순. 허용값 밖이면 API가 400, 페이지당 칸에도 없는 값이 됨
    const defaultSize = [config.defaultSize, 20].find((s) => s !== undefined && sizes.includes(s)) ?? sizes[0]
    const [searchParams, setSearchParams] = useSearchParams()

    // 주소 값 → 조건. 허용값이 아니면 기본값 — 손으로 고친 주소 때문에 400이 나지 않게(설계 5장)
    const { params, hasFilters } = useMemo(() => {
        const pageValue = Number(searchParams.get('page'))
        const sizeValue = Number(searchParams.get('size'))
        const filters: Record<string, string | string[]> = {}
        for (const [name, allowed] of Object.entries(spec)) {
            if (allowed === 'multi') {
                // 빈 값 · 같은 값 되풀이는 뺌. 하나도 없으면 전체(파라미터를 뺌)
                const values = [...new Set(searchParams.getAll(name).map((v) => v.trim()).filter(Boolean))]
                if (values.length > 0) filters[name] = values
                continue
            }
            const value = searchParams.get(name)?.trim()
            if (!value) continue // 빈 값 = 전체 → 파라미터를 뺌(ALL 금지)
            if (allowed === 'text' || allowed.includes(value)) filters[name] = value
        }
        return {
            params: {
                ...(filters as FilterValues<F>),
                page: Number.isInteger(pageValue) && pageValue >= 1 ? pageValue : 1,
                size: sizes.includes(sizeValue) ? sizeValue : defaultSize,
                sort: sortFields.find((f) => f === searchParams.get('sort')) ?? defaultSort.sort,
                direction: DIRECTIONS.find((d) => d === searchParams.get('direction')) ?? defaultSort.direction,
            },
            hasFilters: Object.keys(filters).length > 0,
        }
    }, [searchParams, spec, sortFields, defaultSort, sizes, defaultSize])

    // 이 목록의 조건만 고치고 다른 쿼리(?selected= 등)는 그대로. undefined면 주소에서 지움
    const update = useCallback(
        (patch: Patch, replace = false) => {
            setSearchParams(
                (prev) => {
                    const next = new URLSearchParams(prev)
                    for (const [key, value] of Object.entries(patch)) {
                        next.delete(key)
                        if (Array.isArray(value)) value.forEach((v) => next.append(key, v))
                        else if (value !== undefined) next.set(key, String(value))
                    }
                    return next
                },
                { replace },
            )
        },
        [setSearchParams],
    )

    // 1페이지 · 기본 크기 · 기본 정렬은 주소에서 뺌 — 같은 조건이 늘 같은 주소가 되게
    const setPage = useCallback(
        (page: number, options?: { replace?: boolean }) => update({ page: page > 1 ? page : undefined }, options?.replace),
        [update],
    )

    // 크기 · 필터 · 정렬을 바꾸면 1페이지부터(백엔드 페이지 규칙 · 목록 표 공통 6)
    const setSize = useCallback(
        (size: number) => update({ size: size === defaultSize ? undefined : size, page: undefined }),
        [update, defaultSize],
    )

    // 빈 값 · 빈 배열은 '전체' — 주소에서 뺌
    // replace — 검색칸이 입력 중에 고칠 때(같은 입력의 두 번째 적용부터). 뒤로 가기 기록이 멈출 때마다 쌓이지 않게
    const setFilter = useCallback(
        <K extends keyof F & string>(name: K, value: FilterValues<F>[K], options?: { replace?: boolean }) =>
            update(
                {
                    [name]: Array.isArray(value) ? (value.length > 0 ? value : undefined) : value ? String(value) : undefined,
                    page: undefined,
                },
                options?.replace,
            ),
        [update],
    )

    // 필터 여러 개를 한 번에 — 기간(시작일 · 종료일)처럼 함께 바뀌는 값. setFilter를 이어 부르면 같은 클릭 안의 두 번째
    // setSearchParams(prev => …)가 첫 번째 결과를 모르는 prev를 받아 한쪽이 사라질 수 있어서(resetFilters 주석과 같은 이유)
    const setFilters = useCallback(
        (values: FilterValues<F>) => {
            const patch: Patch = { page: undefined }
            for (const [name, value] of Object.entries(values)) {
                patch[name] = Array.isArray(value) ? (value.length > 0 ? value : undefined) : value ? String(value) : undefined
            }
            update(patch)
        },
        [update],
    )

    // 머리줄을 누름 — 같은 열이면 방향만 뒤집고, 다른 열이면 오름차순부터
    const toggleSort = useCallback(
        (field: S) => {
            const direction: SortDirection = field === params.sort && params.direction === 'asc' ? 'desc' : 'asc'
            const isDefault = field === defaultSort.sort && direction === defaultSort.direction
            update({ sort: isDefault ? undefined : field, direction: isDefault ? undefined : direction, page: undefined })
        },
        [update, params.sort, params.direction, defaultSort],
    )

    // 정렬을 정해서 바꿈 — 머리줄이 아닌 버튼(IV-01 [안전재고 대비순])용. null이면 기본 정렬.
    // toggleSort와 다른 점: 같은 값을 다시 줘도 방향을 뒤집지 않음(버튼을 다시 누르면 '끄기' = null)
    const setSort = useCallback(
        (next: { sort: S; direction: SortDirection } | null) => {
            const isDefault = !next || (next.sort === defaultSort.sort && next.direction === defaultSort.direction)
            update({
                sort: isDefault ? undefined : next.sort,
                direction: isDefault ? undefined : next.direction,
                page: undefined,
            })
        },
        [update, defaultSort],
    )

    // 초기화 번호 — 검색칸은 아직 적용 전인 글자를 따로 들고 있어서, 적용된 검색어가 원래 없으면(초기화 전후 모두 '')
    // 주소가 바뀌지 않아 그 글자가 남음(PR #19 리뷰). 화면이 <SearchInput key={list.resetVersion}>로 새로 그려 비움
    const [resetVersion, setResetVersion] = useState(0)

    // CM-03 [필터 초기화] · 필터 줄 [초기화] — 검색 · 필터만 지우고 정렬 · 페이지당은 둠.
    // sort: true면 정렬도 기본으로(IV-01 [안전재고 대비순]이 켜져 있을 때). 정렬 값을 주면 그 정렬로(PO-01 지연 상자가
    // 확정 상태와 예정일 오름차순을 같이 넣음, 기본 정렬과 같으면 주소에서 뺌 — setSort와 같은 규칙).
    // filters: 지운 뒤 넣을 값 — 숫자 상자(SO-04 승인 대기 등)가 '그 조건만'으로 바꿀 때. 검색어 · 기간이 남으면 상자 숫자와
    // 목록 건수가 달라져서(목록 표 공통 6 '옮겨 간 목록에서 같은 숫자가 나올 때만'). 같은 이유로 주소 변경 한 번에. 화면에서 resetFilters() 뒤에 setSort(null)을
    // 이어 부르지 않고 한 번에 고치는 이유: 같은 클릭 안의 두 번째 setSearchParams(prev => …)는 첫 번째 결과를 모르는
    // prev를 받아 한쪽 변경이 사라질 수 있음
    const resetFilters = useCallback(
        (options?: { sort?: boolean | { sort: S; direction: SortDirection }; filters?: FilterValues<F> }) => {
            const patch: Patch = { page: undefined }
            for (const name of Object.keys(spec)) patch[name] = undefined
            Object.assign(patch, options?.filters)
            if (options?.sort) {
                const next = options.sort === true ? null : options.sort
                const isDefault = !next || (next.sort === defaultSort.sort && next.direction === defaultSort.direction)
                patch.sort = isDefault ? undefined : next.sort
                patch.direction = isDefault ? undefined : next.direction
            }
            update(patch)
            setResetVersion((v) => v + 1)
        },
        [update, spec, defaultSort],
    )

    return { params, hasFilters, sizes, setPage, setSize, setFilter, setFilters, toggleSort, setSort, resetFilters, resetVersion }
}

// 범위 밖 페이지 — 서버는 200 + 빈 items + totalPages를 줌(백엔드 페이지 규칙).
// 마지막 페이지로 주소를 바꿔 다시 요청. totalCount 0이면 그대로(빈 상태).
// replace — 뒤로 가기에 빈 페이지가 남지 않게.
// 생기는 때: 주소의 page를 손으로 키움 · 다른 사람이 지워 마지막 페이지가 줄어듦
// 조회 결과(useQuery 반환값)를 통째로 받음 — 이전 조건의 응답(keepPreviousData, isPlaceholderData)은 보지 않으려고.
// 안 거르면: 필터 결과(2페이지)를 들고 있는 채로 뒤로 가기 → 주소는 page=30인데 30 > 2라 2페이지로 덮어씀
export function useLastPageFallback(
    list: Pick<ListControls, 'params' | 'setPage'>,
    query: { data?: { totalCount: number; totalPages: number }; isPlaceholderData: boolean },
) {
    const { page } = list.params
    const { setPage } = list
    const data = query.isPlaceholderData ? undefined : query.data
    const totalCount = data?.totalCount
    const totalPages = data?.totalPages
    useEffect(() => {
        if (totalCount && totalPages && page > totalPages) setPage(totalPages, { replace: true })
    }, [page, totalCount, totalPages, setPage])
}
