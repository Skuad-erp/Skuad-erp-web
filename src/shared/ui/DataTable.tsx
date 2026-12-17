// 표 상자 — 위 줄(건수 · 새로고침) + 머리줄(정렬) + 본문(표 안 스크롤) + 아래 줄(페이지 넘김)
// Figma IV-01 표 상자 353:3293 · 00 TableHeaderCell · TableCell · CM-03 · 09 · 10.
// 화면 상태(로딩 · 내용 · 빈 상태 · 오류)를 여기서 나눔 — 목록 화면마다 같은 분기를 다시 쓰지 않게
import type { ReactNode } from 'react'
import { IconRefresh } from '@tabler/icons-react'
import { formatNumber, type ListControls } from '@/shared/lib'
import { Button } from './Button'
import { Pagination } from './Pagination'
import { StateMessage } from './StateMessage'

export type Column<T, S extends string = string> = {
    key: string
    header: string
    render: (row: T) => ReactNode
    sortField?: S // 있으면 머리줄을 눌러 정렬 — API 정렬 필드 이름
    align?: 'left' | 'right' // 숫자는 오른쪽(Figma TableCell '숫자')
    tone?: 'strong' | 'muted' // 강조(부품명 등) · 보조(SKU 등) — Figma TableCell
    // 열 너비(px). 표가 고정 배치(table-fixed)라 너비를 준 열은 그 너비 그대로, 안 준 열들이 남은 폭을 나눠 가짐
    // — 보통 가장 긴 글자 열(부품명 등) 하나만 비워 둠. 클래스(w-*)가 아니라 숫자인 이유: 표 최소 폭을 여기서 더해 구해서(아래 minWidth)
    width?: number
    // 너비를 안 준 열의 최소 폭(px, 기본 FLEX_MIN_WIDTH). 표 상자가 '너비 합 + 최소 폭'보다 좁으면 열을 더 줄이지 않고
    // 표 안에서 가로 스크롤. 없으면 이 열이 0까지 줄어 머리칸 글자가 옆 칸에 겹치고 칸 글자는 사라짐(12/16 창 너비 1280 이하)
    minWidth?: number
    // 칸 여백 등 — 머리칸, 칸에 함께
    className?: string
    // 줄 고르기 버튼(키보드, 화면 읽기 프로그램용)을 둘 칸. 없으면 첫 칸. US-01은 이름 칸(화면 명세 '이름은 버튼으로')
    rowButton?: boolean
}

type DataTableProps<T, S extends string> = {
    label: string // 표 이름(화면 읽기 프로그램) — 예: '재고 목록'
    columns: readonly Column<T, S>[]
    rowKey: (row: T) => string
    data: { items: T[]; totalCount: number; totalPages: number } | undefined
    isError: boolean
    // 다시 부르는 중 표시(isFetching)는 받지 않음 — 데이터 없이 실패한 조회를 다시 부르면 TanStack Query가
    // 상태를 pending으로 바꿔 로딩(회색 줄)으로 넘어가서, [다시 시도]의 '처리 중'은 보일 때가 없음(12/7 브라우저 확인)
    onRefresh: () => void // [새로고침] · [다시 시도] — 목록과 숫자 상자를 함께 다시 부르도록 화면이 정함(AC-13)
    list: ListControls<S>
    emptyAction?: ReactNode // 정상 0건 — 권한 있으면 등록 버튼
    emptyHint?: string // 정상 0건 아래 줄 — 기본 조건 자체가 범위를 좁히는 목록(SO 최근 90일)이 '정말 없음'으로 읽히지 않게
    noResultHint?: string // 검색 결과 없음(CM-03) 아래 줄 — 필터가 화면마다 달라 화면이 Figma 문구를 줌
    countUnit?: string // 위 줄 건수 단위. 기본 '건', 사용자 목록은 '명'(목록 표 공통 1)
    // 줄 고르기(오른쪽 상세 패널이 있는 목록 — IV-01 · US-01). 고른 줄은 연회색 + 왼쪽 3px 남색 막대(Figma IV-01)
    onRowClick?: (row: T) => void
    isRowSelected?: (row: T) => boolean
}

type View = 'loading' | 'rows' | 'empty' | 'no-result' | 'error'

const SKELETON_ROWS = 10 // Figma CM-09
// 너비를 안 준 열의 기본 최소 폭: 머리칸 글자(정렬 화살표 포함, 다섯 글자 안팎)와 칸 여백이 들어가는 폭
const FLEX_MIN_WIDTH = 96
const TONE = { strong: 'text-body-strong text-text', muted: 'text-body text-text-secondary' } as const
// 칸 좌우 여백 — 표 상자 가장자리는 16(Figma 표 상자 글자 시작 x16), 열 사이는 6 + 6.
// 모두 16이면 IV-01(상세 패널 옆 740px)에서 7열이 다 들어가지 않음(가장 긴 시드 값 기준 823px 필요, 12/7 측정),
// 8 + 8이어도 세로 스크롤바가 생기면 긴 부품명 8개가 잘림(브라우저로 801행 전부 확인)
const CELL_X = 'px-1.5 first:pl-4 last:pr-4'
// 고른 줄의 왼쪽 3px 남색 막대 — 첫 칸에 그림(줄 tr에는 위치 기준을 두기 어려워서). 선택칸 펼친 목록의 가리킨 줄과 같은 표시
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
    noResultHint,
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
    // 표 최소 폭 = 열 너비 합 + 늘어나는 열의 최소 폭. 넓은 화면(Figma 1440)에서는 상자가 더 넓어 아무것도 바뀌지 않음
    const minWidth = columns.reduce((sum, col) => sum + (col.width ?? col.minWidth ?? FLEX_MIN_WIDTH), 0)

    return (
        // 높이: 행만큼(flex-initial — 행이 적으면 상자가 줄고 아래 줄이 마지막 행 바로 아래), 화면을 넘으면
        // 남은 높이까지만 줄고(min-h-0) 본문만 스크롤(목록 표 공통 3). 쓰는 화면은 바깥을 flex h-screen flex-col로
        <section aria-label={label} className="flex min-h-0 flex-initial flex-col overflow-hidden rounded-lg border border-divider bg-white">
            <div className="flex h-11 shrink-0 items-center justify-between pr-2.5 pl-4">
                <p className="text-caption text-text-secondary">{countText(view, data, page, size, countUnit)}</p>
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

            {/* 이 안만 스크롤 — 머리줄은 위에 붙고, 위 줄 · 아래 줄은 고정(목록 표 공통).
                isolate: 아래 머리줄의 z-10이 이 안에서만 통하게 — 없으면 필터 줄의 펼친 목록(같은 z-10)이
                표 위로 내려올 때 문서 순서상 뒤인 머리줄에 가려짐 */}
            <div className="isolate flex min-h-0 flex-1 flex-col overflow-auto">
                {/* table-fixed: 열 너비를 머리칸 너비로만 정함 — 자동 배치면 검색 · 필터 · 페이지마다 칸 글자 길이에 따라
                    열 너비가 바뀌어 표가 흔들림. 넘치는 글자는 칸 안에서 말줄임 */}
                <table className="w-full table-fixed border-collapse" style={{ minWidth }}>
                    {/* z-10: 고른 줄 막대(첫 칸 relative + ::before)는 위치가 정해진 요소라, 쌓임 순서가 없으면
                        문서 순서상 뒤에 오는 그 칸이 스크롤할 때 고정 머리줄 위에 그려짐 */}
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
                                        // 열 너비는 머리칸에만(고정 배치는 첫 줄로 정함). truncate: 그래도 칸보다 긴 머리글은 옆 칸 위로 넘치지 않고 말줄임
                                        style={{ width: col.width }}
                                        className={`h-10 ${CELL_X} truncate text-caption-strong text-text-secondary ${
                                            col.align === 'right' ? 'text-right' : 'text-left'
                                        } ${col.className ?? ''}`}
                                    >
                                        {field === undefined ? (
                                            col.header
                                        ) : (
                                            // 정렬 버튼도 머리칸 폭 안에서 말줄임(인라인 블록이라 머리칸의 말줄임이 안쪽 글자에 닿지 않음)
                                            <button type="button" onClick={() => list.toggleSort(field)} className="max-w-full cursor-pointer truncate align-middle">
                                                {col.header}
                                                {sorted && <span aria-hidden>{direction === 'asc' ? ' ↑' : ' ↓'}</span>}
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
                                    // 마우스는 줄 어디를 눌러도 고름. 키보드 · 화면 읽기 프로그램은 첫 칸의 버튼으로(아래) —
                                    // 표(table)의 줄에는 '선택됨'(aria-selected)을 쓸 수 없어서 버튼에 aria-current
                                    <tr
                                        key={rowKey(row)}
                                        // 행 메뉴(⋮) 버튼과 펼친 메뉴 안의 클릭은 줄 고르기로 올리지 않음(화면 명세 US-01).
                                        // 메뉴는 popover라 화면에선 표 밖에 떠도 React 트리로는 이 줄 안이라 클릭이 여기까지 올라옴
                                        onClick={
                                            onRowClick &&
                                            ((e) => {
                                                if (!(e.target as Element).closest('[aria-haspopup=menu], [role=menu]')) onRowClick(row)
                                            })
                                        }
                                        // 행 메뉴(⋮)가 열린 줄은 연회색(목록 표 공통 7) — 열림은 RowMenu 버튼의 aria-expanded로 봄.
                                        // 고를 수 있는 줄은 마우스를 올려도 같은 연회색(화면 명세 US-01)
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
                                                    // 클릭은 줄(tr)로 올라가 한 번만 처리 — Enter · Space도 버튼 click으로 같은 길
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
                        description={noResultHint}
                        action={
                            <Button variant="secondary" onClick={() => list.resetFilters()} className="w-30">
                                필터 초기화
                            </Button>
                        }
                    />
                )}
                {view === 'error' && (
                    <StateMessage
                        tone="danger"
                        title="목록을 불러오지 못했습니다"
                        description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
                        action={
                            <Button variant="secondary" onClick={onRefresh} className="w-30">
                                다시 시도
                            </Button>
                        }
                    />
                )}
            </div>

            {view !== 'loading' && (
                <Pagination
                    page={page}
                    totalPages={view === 'rows' ? data?.totalPages : undefined}
                    size={size}
                    sizes={list.sizes}
                    onPageChange={list.setPage}
                    onSizeChange={list.setSize}
                />
            )}
        </section>
    )
}

// 데이터 → 오류 → 로딩 순 — 다시 불러오기가 실패해도 보던 목록을 지우지 않음(MY-01과 같은 기준)
function viewOf(data: { items: unknown[]; totalCount: number } | undefined, isError: boolean, hasFilters: boolean): View {
    if (data) {
        if (data.items.length > 0) return 'rows'
        if (data.totalCount > 0) return 'loading' // 범위 밖 페이지 — useLastPageFallback이 마지막 페이지로 다시 부르는 중
        return hasFilters ? 'no-result' : 'empty'
    }
    return isError ? 'error' : 'loading'
}

// Figma: "전체 801건 중 1–20" · 0건 "전체 0건" · 실패 "전체 —건"(0으로 보이지 않게) · 불러오는 중은 비움(CM-09)
function countText(view: View, data: { items: unknown[]; totalCount: number } | undefined, page: number, size: number, unit: string) {
    if (view === 'error') return `전체 —${unit}`
    if (view === 'loading' || !data) return ''
    if (data.totalCount === 0) return `전체 0${unit}`
    const from = (page - 1) * size + 1
    return `전체 ${formatNumber(data.totalCount)}${unit} 중 ${formatNumber(from)}–${formatNumber(from + data.items.length - 1)}`
}
