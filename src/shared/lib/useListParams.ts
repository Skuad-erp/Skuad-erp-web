// 목록 조건(검색, 필터, 정렬, 페이지)을 URL 쿼리에 둠. 새로고침이나 뒤로 가기에도 남음
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

// 서버 값 그대로 소문자
export type SortDirection = 'asc' | 'desc'

// 'text'는 자유 입력, 배열은 그 값만 받음(그 밖은 전체), 'multi'는 값 여러 개(?wh=A&wh=B)
type FilterSpec = Record<string, 'text' | 'multi' | readonly string[]>
type FilterValues<F extends FilterSpec> = {
    [K in keyof F]?: F[K] extends readonly (infer V extends string)[] ? V : F[K] extends 'multi' ? string[] : string
}

export type ListConfig<F extends FilterSpec, S extends string> = {
    filters: F
    sortFields: readonly S[]
    defaultSort: { sort: S; direction: SortDirection }
    sizes?: readonly number[] // 페이지당 허용값(API가 받는 값만)
    defaultSize?: number
}

// DataTable, Pagination이 쓰는 부분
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

// config는 화면 파일 맨 위 상수로 넘김. 렌더마다 새 객체면 params도 매번 새로 만들어짐
export function useListParams<F extends FilterSpec, S extends string>(config: ListConfig<F, S>) {
    const { filters: spec, sortFields, defaultSort, sizes = DEFAULT_SIZES } = config
    // 기본 크기도 허용값 안에서만 고름. 밖이면 API가 400
    const defaultSize = [config.defaultSize, 20].find((s) => s !== undefined && sizes.includes(s)) ?? sizes[0]
    const [searchParams, setSearchParams] = useSearchParams()

    // 허용값이 아니면 기본값. 손으로 고친 주소 때문에 400이 나지 않게
    const { params, hasFilters } = useMemo(() => {
        const pageValue = Number(searchParams.get('page'))
        const sizeValue = Number(searchParams.get('size'))
        const filters: Record<string, string | string[]> = {}
        for (const [name, allowed] of Object.entries(spec)) {
            if (allowed === 'multi') {
                // 빈 값과 중복은 뺌. 하나도 없으면 전체
                const values = [...new Set(searchParams.getAll(name).map((v) => v.trim()).filter(Boolean))]
                if (values.length > 0) filters[name] = values
                continue
            }
            const value = searchParams.get(name)?.trim()
            if (!value) continue // 빈 값은 전체라 파라미터를 뺌(ALL 금지)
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
            // 'ALL'은 기본이 활성인 상태 필터의 '전체'라 조건을 푼 것. 0건이면 검색 결과 없음이 아니라 정상 0건
            hasFilters: Object.values(filters).some((value) => value !== 'ALL'),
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

    // 1페이지, 기본 크기, 기본 정렬은 주소에서 뺌(같은 조건이면 같은 주소)
    const setPage = useCallback(
        (page: number, options?: { replace?: boolean }) => update({ page: page > 1 ? page : undefined }, options?.replace),
        [update],
    )

    // 크기, 필터, 정렬을 바꾸면 1페이지부터
    const setSize = useCallback(
        (size: number) => update({ size: size === defaultSize ? undefined : size, page: undefined }),
        [update, defaultSize],
    )

    // replace: 검색칸 입력 중에 고칠 때. 뒤로 가기 기록이 쌓이지 않게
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

    // 기간처럼 함께 바뀌는 필터는 한 번에 고침. setFilter를 이어 부르면 두 번째 호출이 첫 번째 결과를 몰라 한쪽이 사라짐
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

    // 같은 열이면 방향만 뒤집고, 다른 열이면 오름차순부터
    const toggleSort = useCallback(
        (field: S) => {
            const direction: SortDirection = field === params.sort && params.direction === 'asc' ? 'desc' : 'asc'
            const isDefault = field === defaultSort.sort && direction === defaultSort.direction
            update({ sort: isDefault ? undefined : field, direction: isDefault ? undefined : direction, page: undefined })
        },
        [update, params.sort, params.direction, defaultSort],
    )

    // 머리줄이 아닌 버튼용 정렬. 방향을 뒤집지 않고, null이면 기본 정렬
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

    // 검색칸은 적용 전 글자를 따로 들고 있어 주소가 안 바뀌면 글자가 남음. 화면이 SearchInput key로 써서 비움
    const [resetVersion, setResetVersion] = useState(0)

    // 검색과 필터만 지우고 정렬, 페이지당은 둠. sort를 주면 정렬도 바꿈
    // filters: 지운 뒤 넣을 값(숫자 상자가 그 조건만 보여 줄 때). 정렬까지 주소를 한 번에 고침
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

// 범위 밖 페이지면 서버가 빈 items를 줌. 마지막 페이지로 바꿔 다시 요청하고, totalCount 0이면 그대로 둠
// 이전 조건의 응답(isPlaceholderData)은 안 봄. 안 거르면 뒤로 가기 때 이전 totalPages로 page를 덮어씀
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
