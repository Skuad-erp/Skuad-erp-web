// 목록 표 상자. 화면 상태(로딩, 내용, 빈 상태, 오류)를 여기서 나눔
import type { ReactNode } from 'react'
import { IconArrowDown, IconArrowsSort, IconArrowUp, IconRefresh } from '@tabler/icons-react'
import { formatNumber, type ListControls } from '@/shared/lib'
import { Button } from './Button'
import { ColGroup } from './ColGroup'
import { PageSizeSelect, Pagination } from './Pagination'
import { StateMessage } from './StateMessage'
import { useColumnWidths } from './useColumnWidths'

export type Column<T, S extends string = string> = {
    key: string
    header: string
    render: (row: T) => ReactNode
    sortField?: S // 있으면 머리줄로 정렬(API 정렬 필드 이름)
    align?: 'right' // 행 메뉴 칸과 금액 칸(12/21, 자릿수가 세로로 맞게). 그 밖의 글자와 숫자는 왼쪽
    tone?: 'strong' | 'muted' // 강조(부품명 등), 보조(SKU 등)
    // 1440 화면에서의 열 너비(px). 표가 더 넓으면 고정이 아닌 열이 비율대로 늘어남(useColumnWidths)
    width: number
    fixed?: boolean // 늘지 않는 칸(상태 버튼, [수정], ⋮)
    // 머리칸과 칸에 함께 붙음
    className?: string
    // 줄 고르기 버튼(키보드, 화면 읽기 프로그램용)을 둘 칸. 없으면 첫 칸
    rowButton?: boolean
}

type DataTableProps<T, S extends string> = {
    label: string // 표 이름(화면 읽기 프로그램용)
    columns: readonly Column<T, S>[]
    rowKey: (row: T) => string
    data: { items: T[]; totalCount: number; totalPages: number } | undefined
    isError: boolean
    // isFetching은 받지 않음. 실패한 조회를 다시 부르면 pending이 돼 로딩 줄이 대신 보임
    onRefresh: () => void // 숫자 상자도 함께 부를지는 화면이 정함
    list: ListControls<S>
    emptyAction?: ReactNode // 정상 0건일 때 등록 버튼
    emptyHint?: string // 정상 0건 아래 줄. 기본 기간이 있는 목록이 정말 없음으로 읽히지 않게
    // 검색 결과 없음의 [필터 초기화]. 필터 줄 [초기화]와 같은 동작을 넘김. 없으면 검색, 필터만 지움
    onResetFilters?: () => void
    countUnit?: string // 기본 '건', 사용자 목록은 '명'
    // 줄 고르기(오른쪽 상세 패널이 있는 목록)
    onRowClick?: (row: T) => void
    isRowSelected?: (row: T) => boolean
}

type View = 'loading' | 'rows' | 'empty' | 'no-result' | 'error'

const SKELETON_ROWS = 10
const TONE = { strong: 'text-body-strong text-text', muted: 'text-body text-text-secondary' } as const
// 칸 좌우 여백: 가장자리 16, 열 사이 6 + 6. 더 넓으면 상세 패널 옆 표에서 긴 부품명이 잘림
const CELL_X = 'px-1.5 first:pl-4 last:pr-4'
// 고른 줄 왼쪽 막대. tr에는 위치 기준을 두기 어려워 첫 칸에 그림
const SELECTED_BAR = 'relative before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-primary'

export function DataTable<T, S extends string>({
    label,
    columns,
    rowKey,
    data,
    isError,
    onRefresh,
    list,
    emptyAction,
    emptyHint,
    onResetFilters,
    countUnit = '건',
    onRowClick,
    isRowSelected,
}: DataTableProps<T, S>) {
    const { page, size, sort, direction } = list.params
    const view = viewOf(data, isError, list.hasFilters)
    const buttonColumn = Math.max(
        columns.findIndex((col) => col.rowButton),
        0,
    )
    const { tableRef, minWidth, widths } = useColumnWidths(columns)

    return (
        // 높이는 행만큼, 화면을 넘으면 본문만 스크롤. 쓰는 화면은 바깥을 flex h-app flex-col로
        <section aria-label={label} className="flex min-h-0 flex-initial flex-col overflow-hidden rounded-lg border border-divider bg-white">
            <div className="flex h-11 shrink-0 items-center justify-between pr-2.5 pl-4">
                <p className="text-caption text-text-secondary">{countText(view, data, page, size, countUnit)}</p>
                <div className="flex items-center gap-2">
                    <PageSizeSelect size={size} sizes={list.sizes} onChange={list.setSize} />
                    {view === 'loading' ? (
                        <p role="status" className="sr-only">
                            불러오는 중
                        </p>
                    ) : (
                        <button
                            type="button"
                            onClick={onRefresh}
                            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-md pr-3.5 pl-3 text-body text-text"
                        >
                            <IconRefresh size={16} aria-hidden />
                            새로고침
                        </button>
                    )}
                </div>
            </div>

            {/* isolate: 머리줄 z-10을 이 안에 가둠. 없으면 필터 줄의 펼친 목록이 머리줄에 가려짐 */}
            <div className="isolate flex min-h-0 flex-1 flex-col overflow-auto">
                {/* table-fixed: 페이지마다 글자 길이에 따라 열 너비가 바뀌지 않게 */}
                <table ref={tableRef} className="w-full table-fixed border-collapse" style={{ minWidth }}>
                    <ColGroup widths={widths} />
                    {/* z-10: 없으면 스크롤할 때 고른 줄 막대가 머리줄 위에 그려짐 */}
                    <thead className="sticky top-0 z-10 bg-divider">
                        <tr>
                            {columns.map((col) => {
                                const field = col.sortField
                                const sorted = field !== undefined && field === sort
                                return (
                                    <th
                                        key={col.key}
                                        scope="col"
                                        aria-sort={sorted ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
                                        className={`h-10 ${CELL_X} truncate text-caption-strong text-text-secondary ${
                                            col.align === 'right' ? 'text-right' : 'text-left'
                                        } ${col.className ?? ''}`}
                                    >
                                        {field === undefined ? (
                                            col.header
                                        ) : (
                                            // 정렬할 수 있는 열은 늘 화살표 자리를 둠. 정렬 전에는 흐린 위아래 화살표라 눌러 볼 수 있는 열이 보이고,
                                            // 정렬해도 글자가 움직이지 않음. 오른쪽 맞춤 열은 화살표를 글자 앞에 둬 머리 글자 끝이 숫자 끝과 맞게
                                            <button
                                                type="button"
                                                onClick={() => list.toggleSort(field)}
                                                className={`inline-flex max-w-full cursor-pointer items-center gap-1 align-middle ${
                                                    col.align === 'right' ? 'flex-row-reverse' : ''
                                                } ${sorted ? 'text-text' : ''}`}
                                            >
                                                <span className="truncate">{col.header}</span>
                                                <SortIcon sorted={sorted ? direction : null} />
                                            </button>
                                        )}
                                    </th>
                                )
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {view === 'rows' &&
                            data?.items.map((row) => {
                                const selected = isRowSelected?.(row) ?? false
                                return (
                                    // 마우스는 줄 어디든, 키보드는 칸 안 버튼으로 고름. 표 줄에는 aria-selected를 못 써서 버튼에 aria-current
                                    <tr
                                        key={rowKey(row)}
                                        // 행 메뉴 클릭은 줄 고르기로 치지 않음. 메뉴는 popover라도 React 트리상 이 줄 안이라 클릭이 올라옴
                                        onClick={
                                            onRowClick &&
                                            ((e) => {
                                                if (!(e.target as Element).closest('[aria-haspopup=menu], [role=menu]')) onRowClick(row)
                                            })
                                        }
                                        // 행 메뉴가 열린 줄은 연회색(RowMenu 버튼의 aria-expanded로 봄)
                                        className={`has-[[aria-haspopup=menu][aria-expanded=true]]:bg-surface-subtle ${
                                            onRowClick ? 'cursor-pointer hover:bg-surface-subtle' : ''
                                        } ${selected ? 'bg-surface-subtle' : ''}`}
                                    >
                                        {columns.map((col, i) => (
                                            <td
                                                key={col.key}
                                                className={`h-11 truncate border-b border-divider ${CELL_X} ${
                                                    col.tone ? TONE[col.tone] : 'text-body text-text'
                                                } ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.className ?? ''} ${
                                                    selected && i === 0 ? SELECTED_BAR : ''
                                                }`}
                                            >
                                                {onRowClick && i === buttonColumn ? (
                                                    // 클릭은 tr로 올라가 한 번만 처리됨. Enter, Space도 같은 길
                                                    <button
                                                        type="button"
                                                        aria-current={selected || undefined}
                                                        className="w-full cursor-pointer truncate text-left"
                                                    >
                                                        {col.render(row)}
                                                    </button>
                                                ) : (
                                                    col.render(row)
                                                )}
                                            </td>
                                        ))}
                                    </tr>
                                )
                            })}
                        {view === 'loading' &&
                            Array.from({ length: SKELETON_ROWS }, (_, i) => (
                                <tr key={i} aria-hidden>
                                    <td colSpan={columns.length} className="h-11 border-b border-divider px-4">
                                        <div className={`h-3 rounded-xs bg-divider ${i % 2 === 0 ? 'w-full' : 'w-7/8'}`} />
                                    </td>
                                </tr>
                            ))}
                    </tbody>
                </table>

                {view === 'empty' && <StateMessage title="아직 등록된 항목이 없습니다" description={emptyHint} action={emptyAction} />}
                {view === 'no-result' && (
                    <StateMessage
                        title="조회 결과가 없습니다"
                        action={
                            <Button variant="secondary" onClick={onResetFilters ?? (() => list.resetFilters())} className="w-30">
                                필터 초기화
                            </Button>
                        }
                    />
                )}
                {view === 'error' && (
                    <StateMessage
                        tone="danger"
                        title="목록을 불러오지 못했습니다"
                        description="잠시 후 다시 시도해 주세요."
                        action={
                            <Button variant="secondary" onClick={onRefresh} className="w-30">
                                다시 시도
                            </Button>
                        }
                    />
                )}
            </div>

            {view === 'rows' && <Pagination page={page} totalPages={data?.totalPages} onPageChange={list.setPage} />}
        </section>
    )
}

// 데이터를 먼저 봄. 다시 불러오기가 실패해도 보던 목록을 지우지 않게
// 정렬 화살표. 셋 다 같은 크기라 바뀌어도 자리가 같음
function SortIcon({ sorted }: { sorted: 'asc' | 'desc' | null }) {
    if (sorted === 'asc') return <IconArrowUp size={14} aria-hidden className="shrink-0" />
    if (sorted === 'desc') return <IconArrowDown size={14} aria-hidden className="shrink-0" />
    return <IconArrowsSort size={14} aria-hidden className="shrink-0 text-text-hint" />
}

function viewOf(data: { items: unknown[]; totalCount: number } | undefined, isError: boolean, hasFilters: boolean): View {
    if (data) {
        if (data.items.length > 0) return 'rows'
        if (data.totalCount > 0) return 'loading' // 범위 밖 페이지라 useLastPageFallback이 다시 부르는 중
        return hasFilters ? 'no-result' : 'empty'
    }
    return isError ? 'error' : 'loading'
}

// 조회 실패는 0건으로 보이지 않게 숫자 대신 대시
function countText(view: View, data: { items: unknown[]; totalCount: number } | undefined, page: number, size: number, unit: string) {
    if (view === 'error') return `전체 —${unit}`
    if (view === 'loading' || !data) return ''
    if (data.totalCount === 0) return `전체 0${unit}`
    const from = (page - 1) * size + 1
    return `전체 ${formatNumber(data.totalCount)}${unit} 중 ${formatNumber(from)}–${formatNumber(from + data.items.length - 1)}`
}
